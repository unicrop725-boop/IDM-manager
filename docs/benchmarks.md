# Benchmarks and measurements (Phase 9)

Everything in this file was measured on the machine below on 2026-11-21 unless it says otherwise.
Earlier versions of this file contained timings against IDM, hotspot results and memory figures that were
not backed by any measurement; they have been removed. Section 6 lists what has **not** been measured.

## Test machine

| | |
|---|---|
| OS | Windows 10 Pro (build 19045) |
| CPU | Intel Core i5-7400, 4 cores / 4 threads, 3.0 GHz |
| RAM | 48 GB |
| Network | One Wi-Fi adapter (Realtek 8822CE, 802.11ac); no second adapter |
| Other load | The machine was in normal use (browsers, editor, Windows Defender). Timing tests were repeated on a quiet machine where a result looked load-sensitive. |
| Build | `cargo build --release` (thin LTO), WebView2 157.0 |

Network behaviour in sections 1 to 3 comes from a local test server that misbehaves in a reproducible way
(caps, silence, dropped connections, outages), not from a real WAN.

## 1. Engine vs. simple strategies, bad-network scenarios

Re-run on **2026-12-02** on the same machine, release build of the current code
(`cargo run --release -p flowget-engine --example bench -- --runs 3`). Median time to receive the whole
file over 3 runs (min-max in brackets, lower is better). "8 fixed" is a plain segmented downloader: 8
connections, fixed segments, ordinary retry. **It is not IDM.** Every file was verified against the
expected SHA-256 (all matched). The 2026-11-21 run is kept at the end of this section.

| Scenario | single connection | 8 fixed connections | adaptive (BoltGrab) | adaptive vs 8 fixed |
|---|---|---|---|---|
| A. Healthy server, each connection capped at 4 MiB/s (32 MiB) | 13.7 s (13.6-14.0) | 3.4 s (3.2-3.5) | 3.3 s (3.2-3.4) | about equal (1.0x) |
| B. One slow connection (256 KiB/s) | 14.4 s (13.5-14.7) | 16.3 s (16.3-16.7) | 5.0 s (4.7-5.0) | 3.3x faster |
| C. A connection goes silent | 14.8 s (14.0-15.4) | 32.0 s (32.0-32.1) | 4.2 s (4.1-4.2) | 7.7x faster |
| D. Server tolerates only 3 connections | 15.3 s (13.9-15.5) | 8.5 s (8.5-9.3) | 7.4 s (6.4-7.6) | 1.1x faster |
| E. Flaky link (responses cut every 1 MiB, 16 MiB) | 9.7 s (9.5-9.7) | 2.2 s (2.1-2.2) | 2.2 s (2.2-2.2) | about equal (1.0x) |
| F. 5-second internet outage | 21.2 s (21.1-22.1) | 10.7 s (10.6-11.7) | 11.7 s (11.7-11.8) | **0.9x (slightly slower)** |
| G. 30-second internet outage | 46.8 s (43.7-80.5) | 65.2 s (35.3-66.7) | 35.8 s (35.7-36.1) | 1.8x faster |

Extra data the server had to send was at most 1% over the file size in every case.

Scenario G varied a lot between runs for the single-connection and fixed modes (44-81 s and 35-67 s),
depending on exactly when the outage hit; the adaptive engine stayed within 35.7-36.1 s.

What this supports: work stealing and stall detection make a large difference when one connection is slow
or dead (B, C), and the network supervisor roughly halves recovery from a long outage (G). It does not
show a gain on a healthy link (A), a flaky link (E) or a short outage (F), where it is slightly slower.

**Repeat with progress traces (2026-12-02).** The bench tool gained `--timeline <dir>`, which also writes
how many bytes had arrived about every 100 ms for each run (`<dir>/<scenario>-<mode>-<run>.csv`). It was run
for scenarios B, C, F and G with 3 runs each; these are the curves and the "every run" dots on the website's
performance page (`website/src/lib/traces.ts`). Medians of this repeat (single / 8 fixed / adaptive):

| Scenario | single | 8 fixed | adaptive | adaptive vs 8 fixed |
|---|---|---|---|---|
| B. One slow connection | 13.8 s | 16.3 s | 5.0 s | 3.3x faster |
| C. A connection goes silent | 14.2 s | 32.1 s | 4.1 s | 7.7x faster |
| F. 5-second internet outage | 21.0 s | 10.7 s | 10.9 s | about equal (1.0x) |
| G. 30-second internet outage | 45.9 s | 64.9 s | 36.8 s | 1.8x faster |

All files matched their SHA-256. F came out about equal here and 0.9x in the first run, so treat F as
"no gain, possibly a little slower". In G the 8-fixed and single modes again varied widely (35.7-66.5 s and
45.2-76.9 s); the adaptive engine stayed at 36.8 s in all three runs.

<details>
<summary>Earlier run, 2026-11-21 (same machine)</summary>

| Scenario | single | 8 fixed | adaptive | adaptive vs 8 fixed |
|---|---|---|---|---|
| A | 14.6 s | 3.7 s | 3.4 s | 1.1x faster |
| B | 14.4 s | 16.5 s | 5.5 s | 3.0x faster |
| C | 15.3 s | 32.0 s | 4.0 s | 8.0x faster |
| D | 14.6 s | 9.2 s | 6.2 s | 1.5x faster |
| E | 9.5 s | 2.1 s | 2.2 s | about equal |
| F | 21.9 s | 10.7 s | 11.5 s | 0.9x (slightly slower) |
| G | 70.3 s | 61.4 s | 36.6 s | 1.7x faster |

</details>

## 1b. Against aria2 (2026-12-02)

aria2 1.37.0 is a mature open-source downloader that can be driven from a script, so it is the one named product
measured here. `src-tauri/engine/examples/extbench.rs` starts it against the same local test server and scenarios as
section 1 (A, B, C, F, G), 3 runs each, and checks every file's SHA-256:

`cargo run --release -p flowget-engine --example extbench -- --exe <path>\aria2c.exe --runs 3 --only A,B,C,F,G`

The binary was the official `aria2-1.37.0-win-64bit-build1.zip` from github.com/aria2/aria2; its SHA-256
(67d015301eef0b612191212d564c5bb0a14b5b9c4796b76454276a4d28d9b288) matches the winget community manifest. Two settings:

* **aria2, 8 connections**: `-x8 -s8 -k1M` and aria2's defaults otherwise (its own default is 1 connection per server).
* **aria2, 8 connections, tuned**: the same plus `--max-tries=0 --retry-wait=1 --connect-timeout=5 --timeout=10
  --lowest-speed-limit=64K`, what an informed user would set for a bad connection. This is our choice; other
  settings could do better or worse.

Median over 3 runs (min-max in brackets, seconds, lower is better). BoltGrab is the section 1 median.

| Scenario | BoltGrab | aria2, 8 connections | aria2, tuned |
|---|---|---|---|
| A. Healthy server | 3.3 | 2.0 (2.0-2.0) | 2.0 (2.0-2.0) |
| B. One slow connection | 5.0 | 4.0 (4.0-4.0) | 4.0 (4.0-4.0) |
| C. A connection goes silent | **4.2** | 10.9 (10.6-10.9) | 10.8 (10.7-15.1) |
| F. 5-second outage | 11.7 | **gave up in 3 of 3 runs** (after 0.5-0.7 s) | 7.3 (7.2-7.4) |
| G. 30-second outage | 35.8 | **gave up in 3 of 3 runs** (after 0.5 s) | 32.3 (31.9-32.3) |

What this supports, and what it does not:

* aria2 is **faster than BoltGrab** on a healthy link (A), with one slow connection (B), and, tuned, through both
  outages (F by 1.6x, G by 1.1x). It opens all 8 connections at once; BoltGrab starts with 4 and adds one at a time.
* BoltGrab is **faster when a connection goes silent** (C): about 2.6x, even against the tuned aria2, because it
  closes and reopens the stalled connection after 3 s while aria2 waits for its 10 s timeout.
* **With no settings changed**, aria2 gave up within a second in both outage scenarios (default: 5 tries, no wait,
  exit code 1) while BoltGrab carried on and finished. A user would need to know to tune it or rerun with `-c`.
* aria2 is timed until its process exits, BoltGrab until its last byte arrives (see bench.rs), a difference of a
  fraction of a second in BoltGrab's favour; scenario A shows the size of the effect is small next to the gaps above.
* Same limits as section 1: one PC, a local server, not a real WAN.

## 2. Hard kill ("power cut") and resume

Real separate processes (`examples/killtest.rs`): a downloader persisting its records to disk is killed
with `taskkill /F`, then a fresh process restores only that record and the partial file and resumes.

* 256 MiB file, killed at 41.6%. The last durable record said 85,327,872 bytes (31.8%).
* The fresh process resumed and finished. **SHA-256 matched the server's value.**

Also passing: the 1 GiB acceptance test (pause at 40.5%, close, reopen, resume: checksum matches), the
30-second network-cut test (resumed 0.32 s after the link returned), and the in-process crash test.

Limit: a process kill leaves the operating system's file buffers intact. A real loss of power (buffers
not flushed) was **not** tested.

## 3. 50 parallel downloads

`fifty_parallel_downloads_all_complete_byte_exact`: 50 downloads of 2 MiB added at once, 4 connections
each, server limited to 256 KiB/s per connection so they genuinely overlap. All 50 completed byte-exact,
got 50 distinct file names, left no temporary files; the server saw **200 simultaneous connections**.

The engine itself has no global cap on simultaneous downloads or sockets; limiting concurrency is done
by queues (*Max Concurrent*).

## 4. Memory and CPU (real app, real process tree)

`flowget.exe` plus its six Microsoft Edge WebView2 processes, sampled once a second for 30 to 40 s after
a 25 s settle. "Working set" counts shared pages the way Task Manager does; "private" does not.

| State | `flowget.exe` alone | Whole app, working set | Whole app, private | CPU (of 4 cores) |
|---|---|---|---|---|
| Idle, 1 download in the list | 25 MB | 342 MB | 138 MB | 0.06% |
| Idle, 10,001 downloads in the list | 41 MB | 367 MB | 167 MB | 1.7% |

**Requirement "idle under 80 MB": met by the Rust process alone (25 MB), not met by the app as a user
sees it** (342 MB working set, 138 MB private), because the WebView2 processes are most of it.

CPU **while downloading** was measured for the download engine in its own process, driving the same
engine code, against the local server (the real window could not be driven safely, see section 6):

| Throughput | CPU, % of all 4 cores | CPU, % of one core | RAM |
|---|---|---|---|
| 69 Mbit/s | 0.41% | 1.6% | 26 MB |
| 113 Mbit/s | 0.51% | 2.1% | 27 MB |
| 219 Mbit/s | 0.76% | 3.0% | 38 MB |

**Requirement "under 5% CPU while downloading": met for the engine**, with margin, even counting against
a single core. It excludes the cost of drawing the window during a download, which was not measured.

## 5. List scale: 10,000 items

Interface only (mock data, no Rust backend), headless Chrome, `?stress=N` test hook:

| Rows | First row | DOM rows drawn | JS heap | Scroll to end | Sort | Search | Main-thread stalls > 100 ms |
|---|---|---|---|---|---|---|---|
| 10,000 | 437 ms | 21 | 7.7 MB (12.7 MB after sort/search) | 44 ms | 73 ms | 377 ms (includes typing) | none |
| 50,000 | 1.4 s | 21 | 55 MB (236 MB after) | 0.5 s | 0.9 s | 4.6 s | 8, up to 254 ms |

The table is virtualized, so 10,000 rows is comfortable; 50,000 is where search and sort start to hurt.
The real app with 10,001 rows in its database started and idled normally (section 4).

## 6. Not measured

| Item | Why not |
|---|---|
| **Comparison with IDM, Free Download Manager, JDownloader** (4 network conditions x 100 MB / 1 GB / 5 GB). aria2 *is* measured, see 1b. | IDM is installed here but cannot be driven reliably or non-intrusively from a script, and the conditions below could not be produced. No IDM figure in this repository is a measurement. |
| **Turbo Mode** (Wi-Fi + hotspot) | The machine has one network adapter. The binding code exists (connections are bound to an adapter's local address) but its speed-up is unmeasured. |
| **Real slow-3G / lossy / unstable WAN** | No network shaper (Clumsy, netem, a router) was available. Sections 1 to 3 use a misbehaving local server instead, which is reproducible but not the same thing. |
| **5 GB files** | Disk write speed on this machine and the time budget; the largest real runs were 1 GiB (acceptance) and 256 MiB (hard kill). |
| **CPU of the window during a download** | The only way to start a download in the real app is through its window; automating that by keystrokes risked sending input to other windows, so it was not done. |
| **Real power loss** | See section 2. |

### How to run the IDM comparison yourself

```powershell
cd D:\I-Download\src-tauri
# Terminal 1: a test server. --rate-mb is per connection and must be an integer; 0 = unlimited.
cargo run --release -p flowget-engine --example testserver -- --size-mb 1024 --rate-mb 2
# It prints the URL and the expected SHA-256.
```

Download the printed URL in FlowGet and in IDM with a stopwatch (same save drive, same connection count),
then compare `Get-FileHash <file> -Algorithm SHA256` with the printed value. For a bad-network condition,
put a shaper such as Clumsy between the machine and the real internet and use a real file instead of the
local server.

## 7. Test suite

`cargo test --workspace --release`: **207 passed, 0 failed**, 5 ignored. Of those, the two long acceptance
tests (1 GiB pause/resume, 30-second network cut) were run separately and passed; the other three need
internet access or outbound UDP (`real_http3`, `diagnose_real_http3`, one connectivity test in
`netwatch.rs`) and were not run.
Before this phase the root crate's tests could not even start on Windows (missing Common Controls
manifest; fixed in `build.rs`), and two engine tests failed: an AIMD connection-growth test (fixed in the
engine and the test) and a QUIC-fallback test that is timing-sensitive under load (passes on a quiet
machine).
