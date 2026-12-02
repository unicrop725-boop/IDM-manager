/**
 * BoltGrab's measurements, in one place. Every number here was measured, not estimated; the method is in
 * docs/benchmarks.md and on the /performance/ page. Update this file only from a new measurement, and change `MEASURED`.
 *
 * Times are the median of 3 runs in seconds to receive the whole file from a local test server that misbehaves in a
 * reproducible way (`cargo run --release -p flowget-engine --example bench -- --runs 3`). "fixed" is a plain
 * 8-connection downloader with fixed segments and ordinary retry. It is NOT IDM. Every downloaded file was checked
 * against its expected SHA-256. `ratio` is the benchmark tool's own figure (fixed / BoltGrab, from unrounded medians).
 */
export const MEASURED = {
  /** When the comparison below was run. */
  comparedOn: "2 December 2026",
  /** When the resource figures (memory, CPU, list size) were taken. */
  resourcesOn: "21 November 2026",
  machine: "Windows 10 Pro (build 19045), Intel Core i5-7400 (4 cores), 48 GB RAM, one Wi-Fi adapter",
  build: "release build (thin LTO), WebView2 157",
};

type Range = [number, number];

export interface Scenario {
  id: string;
  /** Short name shown on the chart. */
  name: string;
  /** One sentence for the table. */
  what: string;
  single: number;
  fixed: number;
  bolt: number;
  /** Fastest and slowest of the 3 runs. */
  range: { single: Range; fixed: Range; bolt: Range };
  /** BoltGrab compared with the plain 8-part downloader (above 1 = BoltGrab faster). */
  ratio: number;
  /** An extra note shown under the table when the runs varied a lot. */
  note?: string;
}

export const SCENARIOS: Scenario[] = [
  { id: "A", name: "Healthy server", what: "Each connection capped at 4 MiB/s, 32 MiB file.", single: 13.7, fixed: 3.4, bolt: 3.3, range: { single: [13.6, 14.0], fixed: [3.2, 3.5], bolt: [3.2, 3.4] }, ratio: 1.0 },
  { id: "B", name: "One slow connection", what: "One connection limited to 256 KiB/s.", single: 14.4, fixed: 16.3, bolt: 5.0, range: { single: [13.5, 14.7], fixed: [16.3, 16.7], bolt: [4.7, 5.0] }, ratio: 3.3 },
  { id: "C", name: "A connection goes silent", what: "One connection stops sending mid-download.", single: 14.8, fixed: 32.0, bolt: 4.2, range: { single: [14.0, 15.4], fixed: [32.0, 32.1], bolt: [4.1, 4.2] }, ratio: 7.7 },
  { id: "D", name: "Server allows only 3 connections", what: "The server refuses a fourth connection.", single: 15.3, fixed: 8.5, bolt: 7.4, range: { single: [13.9, 15.5], fixed: [8.5, 9.3], bolt: [6.4, 7.6] }, ratio: 1.1 },
  { id: "E", name: "Flaky link", what: "Responses cut every 1 MiB, 16 MiB file.", single: 9.7, fixed: 2.2, bolt: 2.2, range: { single: [9.5, 9.7], fixed: [2.1, 2.2], bolt: [2.2, 2.2] }, ratio: 1.0 },
  { id: "F", name: "5-second outage", what: "The internet drops for 5 seconds.", single: 21.2, fixed: 10.7, bolt: 11.7, range: { single: [21.1, 22.1], fixed: [10.6, 11.7], bolt: [11.7, 11.8] }, ratio: 0.9 },
  {
    id: "G", name: "30-second outage", what: "The internet drops for 30 seconds.", single: 46.8, fixed: 65.2, bolt: 35.8,
    range: { single: [43.7, 80.5], fixed: [35.3, 66.7], bolt: [35.7, 36.1] }, ratio: 1.8,
    note: "The other two varied a lot from run to run here (one connection 44 to 81 s, the plain 8-part downloader 35 to 67 s), depending on exactly when the outage hit. BoltGrab stayed between 35.7 and 36.1 s.",
  },
];

/** How many times faster BoltGrab finished than the plain 8-connection downloader. */
export const speedup = (s: Scenario): number => s.ratio;

/** "3.3× faster", "about equal", or "slightly slower". */
export function speedupLabel(s: Scenario): string {
  if (s.ratio >= 1.1) return `${s.ratio.toFixed(1)}× faster`;
  if (s.ratio < 0.95) return "slightly slower";
  return "about equal";
}

/** "13.7 s (13.6 to 14.0)" for the detailed table. */
export const withRange = (v: number, r: Range): string => `${v.toFixed(1)} s (${r[0].toFixed(1)} to ${r[1].toFixed(1)})`;

export const RESOURCES = {
  engineIdleMb: 25,
  engineWith10kMb: 41,
  appWorkingSetMb: 342,
  appPrivateMb: 138,
  idleCpuPct: 0.06,
  downloading: [
    { mbit: 69, cpuAll: 0.41, cpuOne: 1.6, mb: 26 },
    { mbit: 113, cpuAll: 0.51, cpuOne: 2.1, mb: 27 },
    { mbit: 219, cpuAll: 0.76, cpuOne: 3.0, mb: 38 },
  ],
  list10k: { firstRowMs: 437, scrollMs: 44, sortMs: 73, searchMs: 377, jsHeapMb: 7.7 },
};
