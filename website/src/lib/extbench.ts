/**
 * BoltGrab against aria2, a mature open-source downloader, on the SAME local test server and scenarios as src/lib/perf.ts.
 * Measured on 2 December 2026 with `cargo run --release -p flowget-engine --example extbench -- --exe aria2c.exe --runs 3`
 * (src-tauri/engine/examples/extbench.rs). aria2 1.37.0, official Windows build (SHA-256 67d015301eef0b61...a9b288, matching the
 * winget community manifest). Raw runs in seconds; a run is either a time or a failure (the program gave up).
 *
 * How the times differ from BoltGrab's: aria2 is timed until its process EXITS (it cannot be stopped "at the last byte" from
 * outside), BoltGrab is timed until its last byte arrives. That favours BoltGrab by a fraction of a second at most.
 * Do not hand-edit numbers: re-run the tool and paste its json.
 */
export type Run = number | { fail: number; why: string };

export interface ExtRow {
  id: "A" | "B" | "C" | "F" | "G";
  aria2: Run[];
  tuned: Run[];
}

const gaveUp = (s: number): Run => ({ fail: s, why: "gave up (exit code 1)" });

export const ARIA2_VERSION = "1.37.0";
export const ARIA2_RUN_DATE = "2 December 2026";

/** Exact command lines, shown on the page. */
export const ARIA2_COMMANDS = {
  aria2: "aria2c -x8 -s8 -k1M --file-allocation=none --allow-overwrite=true --auto-file-renaming=false --summary-interval=0 --console-log-level=error --download-result=hide --enable-color=false --async-dns=false --dir=<folder> --out=out.bin <url>",
  tuned: "the same, plus --max-tries=0 --retry-wait=1 --connect-timeout=5 --timeout=10 --lowest-speed-limit=64K",
};

export const EXT_ROWS: ExtRow[] = [
  { id: "A", aria2: [2.0, 2.0, 1.98], tuned: [2.02, 1.99, 2.0] },
  { id: "B", aria2: [3.99, 3.97, 3.97], tuned: [4.0, 4.0, 3.98] },
  { id: "C", aria2: [10.91, 10.86, 10.62], tuned: [10.8, 15.12, 10.69] },
  { id: "F", aria2: [gaveUp(0.52), gaveUp(0.71), gaveUp(0.64)], tuned: [7.23, 7.44, 7.3] },
  { id: "G", aria2: [gaveUp(0.53), gaveUp(0.54), gaveUp(0.54)], tuned: [31.94, 32.25, 32.29] },
];

export const isFail = (r: Run): r is { fail: number; why: string } => typeof r !== "number";

export interface Summary {
  /** Median of the finished runs, or null when none finished. */
  median: number | null;
  min: number | null;
  max: number | null;
  failed: number;
  total: number;
  /** Longest a failed run lasted before giving up. */
  failSecs: number | null;
}

export function summarise(runs: Run[]): Summary {
  const ok = runs.filter((r): r is number => !isFail(r)).sort((a, b) => a - b);
  const fails = runs.filter(isFail);
  return {
    median: ok.length ? ok[Math.floor(ok.length / 2)] : null,
    min: ok.length ? ok[0] : null,
    max: ok.length ? ok[ok.length - 1] : null,
    failed: fails.length,
    total: runs.length,
    failSecs: fails.length ? Math.max(...fails.map((f) => f.fail)) : null,
  };
}

/** Who finished sooner, comparing BoltGrab with the best aria2 setting that finished at all. */
export function verdict(bolt: number, ariaBest: number): { text: string; kind: "bolt" | "aria" | "even" } {
  const r = ariaBest / bolt; // above 1: BoltGrab faster
  if (r >= 1.1) return { text: `BoltGrab ${r.toFixed(1)}× faster`, kind: "bolt" };
  if (r <= 1 / 1.1) return { text: `aria2 ${(1 / r).toFixed(1)}× faster`, kind: "aria" };
  return { text: "about equal", kind: "even" };
}
