import { TRACES, RUN_TIMES, OUTAGE_BANDS } from "./traces";

type Sc = "B" | "C" | "F" | "G";
type Mode = "single" | "fixed" | "bolt";

export const MODE: Record<Mode, { name: string; cls: string }> = {
  single: { name: "One connection", cls: "lc-single" },
  fixed: { name: "Plain 8-part downloader", cls: "lc-fixed" },
  bolt: { name: "BoltGrab", cls: "lc-bolt" },
};

/** Finish time of the plotted (median) run. */
export const finish = (sc: Sc, m: Mode): number => RUN_TIMES[sc][m][1];

/** Series for the line chart of one test. BoltGrab is drawn last so it sits on top. */
export function traceSeries(sc: Sc) {
  return (["single", "fixed", "bolt"] as Mode[]).map((m) => ({
    name: MODE[m].name,
    cls: MODE[m].cls,
    points: TRACES[sc][m],
    note: `finished in ${finish(sc, m).toFixed(1)} s`,
  }));
}

/** A tidy x axis that fits the slowest curve. */
export function axis(sc: Sc) {
  const max = Math.max(...(["single", "fixed", "bolt"] as Mode[]).map((m) => TRACES[sc][m][TRACES[sc][m].length - 1][0]));
  const step = max > 60 ? 10 : max > 30 ? 5 : max > 12 ? 2 : 1;
  const xMax = Math.ceil(max / step) * step;
  const xTicks: number[] = [];
  for (let v = 0; v <= xMax; v += step) xTicks.push(v);
  return { xMax, xTicks };
}

export function bandsFor(sc: Sc) {
  const b = sc === "F" || sc === "G" ? OUTAGE_BANDS[sc] : undefined;
  return b ? [{ from: b[0], to: b[1], label: `Internet off for ${Math.round(b[1] - b[0])} s` }] : [];
}

export const Y_TICKS = [0, 25, 50, 75, 100];
