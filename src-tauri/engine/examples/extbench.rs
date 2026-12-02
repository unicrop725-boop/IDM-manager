//! Benchmark of an EXTERNAL downloader (aria2) against the same misbehaving local test server and the same scenarios
//! as `bench.rs`, so its numbers sit next to BoltGrab's in docs/benchmarks.md.
//!
//!   cargo run --release -p flowget-engine --example extbench -- --exe C:\path\to\aria2c.exe --runs 3 \
//!       --only A,B,C,F,G --json extbench.json --out extbench.md
//!
//! What is timed: from starting the program until it EXITS (a program cannot be stopped "at the last byte" from outside),
//! so each time includes process start-up and its final flush, a fraction of a second. `bench.rs` stops at the last
//! received byte, which is a small advantage for BoltGrab's numbers; the healthy-server scenario A shows how big it is.
//! Every downloaded file is checked against the expected SHA-256. A run that exits with an error, or has not finished
//! after 150 s, is recorded as a failure and shown as such (it is not dropped).
//!
//! Variants (exact command lines are printed in the report):
//!   "aria2, 8 connections"        -x8 -s8, everything else at aria2's defaults (the default is only 1 connection per server).
//!   "aria2, 8 connections, tuned" the same plus --max-tries=0 --retry-wait=1 --connect-timeout=5 --timeout=10
//!                                 --lowest-speed-limit=64K, what an informed user would set for a bad connection.

#[path = "../tests/common/mod.rs"]
mod common;

use std::process::{Command, Stdio};
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};

use common::{ServerConfig, Trouble, TroubleKind};

const MIB: u64 = 1024 * 1024;
const KIB: u64 = 1024;

struct Scenario {
    id: char,
    name: &'static str,
    size: u64,
    server: fn() -> ServerConfig,
    /// Internet outage of this length, starting when 25 % of the file has been sent.
    outage: Option<Duration>,
}

fn scenarios() -> Vec<Scenario> {
    vec![
        Scenario {
            id: 'A',
            name: "A. Healthy server, per-connection speed cap",
            size: 32 * MIB,
            server: || ServerConfig { size: 32 * MIB, rate_per_conn: 4 * MIB, ..Default::default() },
            outage: None,
        },
        Scenario {
            id: 'B',
            name: "B. One slow connection",
            size: 32 * MIB,
            server: || ServerConfig {
                size: 32 * MIB,
                rate_per_conn: 4 * MIB,
                trouble: vec![Trouble { start: 12 * MIB, kind: TroubleKind::Slow(256 * KIB), once: false }],
                ..Default::default()
            },
            outage: None,
        },
        Scenario {
            id: 'C',
            name: "C. A connection goes silent",
            size: 32 * MIB,
            server: || ServerConfig {
                size: 32 * MIB,
                rate_per_conn: 4 * MIB,
                trouble: vec![Trouble { start: 12 * MIB, kind: TroubleKind::StallAfter(MIB), once: true }],
                ..Default::default()
            },
            outage: None,
        },
        Scenario {
            id: 'F',
            name: "F. 5-second internet outage",
            size: 32 * MIB,
            server: || ServerConfig { size: 32 * MIB, rate_per_conn: 4 * MIB, ..Default::default() },
            outage: Some(Duration::from_secs(5)),
        },
        Scenario {
            id: 'G',
            name: "G. 30-second internet outage",
            size: 32 * MIB,
            server: || ServerConfig { size: 32 * MIB, rate_per_conn: 4 * MIB, ..Default::default() },
            outage: Some(Duration::from_secs(30)),
        },
    ]
}

struct Variant {
    key: &'static str,
    label: &'static str,
    extra: &'static [&'static str],
}

const VARIANTS: [Variant; 2] = [
    Variant { key: "aria2", label: "aria2, 8 connections", extra: &[] },
    Variant {
        key: "aria2tuned",
        label: "aria2, 8 connections, tuned",
        extra: &["--max-tries=0", "--retry-wait=1", "--connect-timeout=5", "--timeout=10", "--lowest-speed-limit=64K"],
    },
];

#[derive(Clone, Debug)]
enum Outcome {
    Ok(f64),
    /// Did not deliver a correct file: (seconds until it stopped, reason).
    Failed(f64, String),
}

fn args_for(v: &Variant, dir: &str, url: &str) -> Vec<String> {
    let mut a: Vec<String> = ["-x8", "-s8", "-k1M", "--file-allocation=none", "--allow-overwrite=true", "--auto-file-renaming=false", "--summary-interval=0", "--console-log-level=error", "--download-result=hide", "--enable-color=false", "--async-dns=false"]
        .iter()
        .map(|s| s.to_string())
        .collect();
    a.extend(v.extra.iter().map(|s| s.to_string()));
    a.push(format!("--dir={dir}"));
    a.push("--out=out.bin".to_string());
    a.push(url.to_string());
    a
}

async fn run_once(exe: &str, sc: &Scenario, v: &Variant) -> Outcome {
    let server = common::spawn((sc.server)(), "127.0.0.1:0").await;
    let dir = match tempfile::tempdir() {
        Ok(d) => d,
        Err(e) => return Outcome::Failed(0.0, format!("tempdir: {e}")),
    };
    let dir_s = dir.path().to_string_lossy().to_string();
    let t0 = Instant::now();
    let mut child = match Command::new(exe).args(args_for(v, &dir_s, &server.url())).stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null()).spawn() {
        Ok(c) => c,
        Err(e) => return Outcome::Failed(0.0, format!("could not start: {e}")),
    };

    let deadline = Duration::from_secs(150);
    let mut cut = sc.outage.is_none();
    let mut back_at: Option<Instant> = None;

    let exit = loop {
        if let Some(status) = child.try_wait().ok().flatten() {
            break Some(status);
        }
        if t0.elapsed() > deadline {
            let _ = child.kill();
            let _ = child.wait();
            break None;
        }
        if let Some(outage) = sc.outage {
            if !cut && server.stats.bytes_sent.load(Ordering::SeqCst) * 4 >= sc.size {
                server.set_offline(true);
                cut = true;
                back_at = Some(Instant::now() + outage);
            }
            if let Some(at) = back_at {
                if Instant::now() >= at {
                    server.set_offline(false);
                    back_at = None;
                }
            }
        }
        tokio::time::sleep(Duration::from_millis(10)).await;
    };
    let secs = t0.elapsed().as_secs_f64();
    server.set_offline(false);

    match exit {
        None => Outcome::Failed(secs, "did not finish in 150 s".into()),
        Some(status) if !status.success() => Outcome::Failed(secs, format!("gave up (exit code {})", status.code().map_or("?".into(), |c| c.to_string()))),
        Some(_) => {
            let file = dir.path().join("out.bin");
            if common::sha256_file(&file) != server.expected_sha256() {
                Outcome::Failed(secs, "WRONG FILE (checksum mismatch)".into())
            } else {
                Outcome::Ok(secs)
            }
        }
    }
}

fn arg(args: &[String], name: &str) -> Option<String> {
    args.iter().position(|a| a == name).and_then(|i| args.get(i + 1).cloned())
}

fn median(v: &mut [f64]) -> f64 {
    v.sort_by(|a, b| a.partial_cmp(b).unwrap());
    v[v.len() / 2]
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().collect();
    let exe = arg(&args, "--exe").expect("--exe <path to aria2c.exe> is required");
    let runs: usize = arg(&args, "--runs").and_then(|v| v.parse().ok()).unwrap_or(3).max(1);
    let only = arg(&args, "--only"); // e.g. --only B,C
    let json_path = arg(&args, "--json");
    let out_path = arg(&args, "--out");

    let version = Command::new(&exe).arg("--version").output().ok().map(|o| String::from_utf8_lossy(&o.stdout).lines().next().unwrap_or("").to_string()).unwrap_or_default();
    eprintln!("{version}");

    let mut report = String::new();
    report.push_str(&format!("External downloader: {version}\n\nMedian time until the program exited, over {runs} run(s), min-max in brackets (lower is better). A failure is shown with how long it ran.\n\n"));
    report.push_str("| Scenario | aria2, 8 connections | aria2, 8 connections, tuned |\n|---|---|---|\n");
    let mut json = String::from("{\n");
    let mut first_sc = true;

    for sc in scenarios() {
        if only.as_deref().is_some_and(|o| !o.split(',').any(|x| x.trim().eq_ignore_ascii_case(&sc.id.to_string()))) {
            continue;
        }
        eprintln!("== {} ==", sc.name);
        let mut cells = Vec::new();
        if !first_sc {
            json.push_str(",\n");
        }
        first_sc = false;
        json.push_str(&format!("  \"{}\": {{", sc.id));
        let mut first_v = true;
        for v in VARIANTS.iter() {
            let mut oks = Vec::new();
            let mut fails: Vec<(f64, String)> = Vec::new();
            let mut raw = Vec::new();
            for r in 0..runs {
                let o = run_once(&exe, &sc, v).await;
                match &o {
                    Outcome::Ok(s) => {
                        eprintln!("   {:<30} run {}: {:>6.2}s", v.label, r + 1, s);
                        oks.push(*s);
                        raw.push(format!("{s:.2}"));
                    }
                    Outcome::Failed(s, why) => {
                        eprintln!("   {:<30} run {}: FAILED after {:>6.2}s: {why}", v.label, r + 1, s);
                        fails.push((*s, why.clone()));
                        raw.push(format!("\"FAIL {s:.2} {why}\""));
                    }
                }
            }
            let cell = if oks.len() == runs {
                let (min, max) = (oks.iter().cloned().fold(f64::MAX, f64::min), oks.iter().cloned().fold(0.0, f64::max));
                let m = median(&mut oks.clone());
                format!("{m:.1} s ({min:.1}-{max:.1})")
            } else if oks.is_empty() {
                let secs: Vec<f64> = fails.iter().map(|f| f.0).collect();
                let (min, max) = (secs.iter().cloned().fold(f64::MAX, f64::min), secs.iter().cloned().fold(0.0, f64::max));
                format!("**failed in {} of {} runs**: {} after {min:.0}-{max:.0} s", fails.len(), runs, fails[0].1)
            } else {
                let m = median(&mut oks.clone());
                format!("{m:.1} s median of the {} that finished; **failed in {} of {} runs**", oks.len(), fails.len(), runs)
            };
            cells.push(cell);
            if !first_v {
                json.push(',');
            }
            first_v = false;
            json.push_str(&format!("\"{}\": [{}]", v.key, raw.join(",")));
        }
        json.push('}');
        report.push_str(&format!("| {} | {} | {} |\n", sc.name, cells[0], cells[1]));
    }
    json.push_str("\n}\n");

    report.push_str("\nEvery downloaded file that counts as finished matched the expected SHA-256.\n\nCommand lines (the folder and URL are filled in per run):\n\n");
    for v in VARIANTS.iter() {
        report.push_str(&format!("* {}: `aria2c {}`\n", v.label, args_for(v, "<folder>", "<url>").join(" ")));
    }
    println!("\n{report}");
    if let Some(p) = out_path {
        std::fs::write(&p, &report).expect("write report");
        eprintln!("report written to {p}");
    }
    if let Some(p) = json_path {
        std::fs::write(&p, json).expect("write json");
        eprintln!("raw runs written to {p}");
    }
}
