/**
 * How BoltGrab compares with other download managers, in plain facts.
 *
 * RULES (keep them when you edit):
 *  - A cell is `yes` only when the vendor's OWN page says so (sources below, read on `CHECKED`).
 *  - Otherwise it is `na`, shown as "Not stated": that means the vendor's page does not mention it, NOT that it is missing.
 *  - Text cells quote or paraphrase what the vendor's page says, or give BoltGrab's own measured/known value.
 *  - There are NO speed or memory numbers for other products here unless the vendor states them itself. We have not measured
 *    them (see docs/benchmarks.md, section 6). Do not add a number that is not either measured or quoted from the vendor.
 *  - Never quote another product's price: prices change. Say how it is sold instead.
 */
export const CHECKED = "2 December 2026";

export type Cell = { v: "yes" } | { v: "na" } | { v: "text"; t: string };
const yes: Cell = { v: "yes" };
const na: Cell = { v: "na" };
const t = (text: string): Cell => ({ v: "text", t: text });

export interface Product {
  id: "bolt" | "idm" | "fdm" | "jd" | "aria2";
  name: string;
  /** One line on what kind of product it is. */
  kind: string;
  /** Where the facts below were read. */
  source: string;
  sourceLabel: string;
}

export const PRODUCTS: Product[] = [
  { id: "bolt", name: "BoltGrab", kind: "Windows download manager", source: "/features/", sourceLabel: "BoltGrab features page" },
  { id: "idm", name: "Internet Download Manager (IDM)", kind: "Windows download manager", source: "https://www.internetdownloadmanager.com/features.html", sourceLabel: "internetdownloadmanager.com/features.html" },
  { id: "fdm", name: "Free Download Manager (FDM)", kind: "Download manager for Windows, macOS, Android, Linux", source: "https://www.freedownloadmanager.org/", sourceLabel: "freedownloadmanager.org" },
  { id: "jd", name: "JDownloader 2", kind: "Open-source download tool (Java)", source: "https://jdownloader.org/", sourceLabel: "jdownloader.org" },
  { id: "aria2", name: "aria2", kind: "Command-line download utility", source: "https://aria2.github.io/", sourceLabel: "aria2.github.io" },
];

export interface Row {
  label: string;
  /** Optional small explanation under the label. */
  hint?: string;
  /** Cells in the same order as PRODUCTS. */
  cells: [Cell, Cell, Cell, Cell, Cell];
}

export interface Group {
  title: string;
  rows: Row[];
}

export const GROUPS: Group[] = [
  {
    title: "The basics",
    rows: [
      { label: "How it is sold", hint: "We do not quote other products' prices; they change.", cells: [t("One payment, lifetime license. No free trial."), t("Paid. 30-day free trial."), t("Free (“100% free”)"), t("Free, open source"), t("Free to download")] },
      { label: "Where it runs", cells: [t("Windows 10 and 11"), t("Windows (.exe installer)"), t("Windows, macOS, Android, Linux"), t("Windows, Linux, macOS"), t("Windows, macOS, Android and source")] },
      { label: "What you use", cells: [t("Windows app"), t("Windows app"), t("App"), t("App"), t("Command line")] },
      { label: "Installer size", hint: "From each vendor's download page.", cells: [t("11.6 MB"), t("10 MB"), na, t("31 to 81 MB, depending on the bundled Java"), t("2.4 MB zip (Windows)")] },
    ],
  },
  {
    title: "Speed and reliability",
    rows: [
      { label: "Several connections per file", cells: [yes, yes, yes, na, yes] },
      { label: "An idle connection takes over half of the largest remaining part", hint: "Dynamic segmentation. IDM describes it, and BoltGrab does the same.", cells: [yes, yes, na, na, na] },
      { label: "Closes and reopens a connection that goes silent", hint: "BoltGrab: after 3 seconds with no data.", cells: [yes, na, na, na, na] },
      { label: "Waits for the internet and continues on its own", cells: [yes, na, na, na, na] },
      { label: "Resumes interrupted downloads", cells: [yes, yes, yes, na, na] },
      { label: "Speed claim on its own site", hint: "Vendor marketing. Not measured by us.", cells: [t("No blanket claim. Measured results on our performance page."), t("“up to 8 times”"), t("“up to 10×”"), na, na] },
    ],
  },
  {
    title: "Getting downloads in",
    rows: [
      { label: "Browser integration", cells: [t("Chrome, Edge, Brave"), t("Chrome, Edge, Firefox, Opera and many others"), t("Chrome, Firefox, Edge and others"), na, na] },
      { label: "Catches downloads from other programs, not only browsers", hint: "IDM says it does. BoltGrab takes over browser downloads and offers clipboard detection and a Drop Link widget.", cells: [t("No"), yes, na, na, na] },
      { label: "Video download with a quality list", hint: "BoltGrab: a button on the video, plus HLS and DASH. IDM and FDM: for supported sites.", cells: [yes, yes, yes, na, na] },
      { label: "Site grabber / spider", cells: [yes, yes, na, na, na] },
      { label: "Download all links on a page", cells: [yes, yes, na, na, na] },
    ],
  },
  {
    title: "Protocols",
    rows: [
      { label: "HTTP and HTTPS", cells: [yes, yes, yes, na, yes] },
      { label: "FTP", cells: [t("FTP, FTPS, SFTP"), yes, na, na, t("FTP, SFTP")] },
      { label: "Torrents and magnet links", cells: [yes, na, yes, na, yes] },
    ],
  },
  {
    title: "Control and safety",
    rows: [
      { label: "Scheduler and queues", cells: [yes, yes, na, na, na] },
      { label: "Speed limits", cells: [yes, t("Quotas per hour"), na, yes, na] },
      { label: "Warns about risky or disguised files", hint: "BoltGrab: programs, scripts and names like invoice.pdf.exe.", cells: [yes, na, na, na, na] },
      { label: "Hands finished files to an antivirus scanner", cells: [t("Windows Defender, optional. VirusTotal lookup, optional."), yes, na, na, na] },
    ],
  },
  {
    title: "Where BoltGrab is behind",
    rows: [
      { label: "Languages", cells: [t("English, Hindi, Gujarati"), t("30+ languages"), t("24 languages"), na, na] },
      { label: "Track record", cells: [t("New. First release November 2026."), t("Engine developed “since 1999”"), t("“20+ years of development”"), na, na] },
      { label: "Platforms", hint: "BoltGrab is Windows only for now.", cells: [t("Windows only"), t("Windows"), t("Four platforms"), t("Three platforms"), t("Several platforms")] },
    ],
  },
];

/* ------------------------------------------------------------------------------------------------------------------
 * Data for the "Find your match" picker and the visual panels on /compare/. Same rules as above:
 *   y = the vendor's own page says it (or, for BoltGrab, it is how our app works)
 *   n = known not to be the case (BoltGrab's own limits, or the vendor sells it as paid)
 *   u = not stated on the vendor's page (shown as "?", never as "no")
 * Order of the letters = PRODUCTS order: BoltGrab, IDM, FDM, JDownloader, aria2.
 * ---------------------------------------------------------------------------------------------------------------- */
export type Mark = "y" | "n" | "u";
export interface Need {
  key: string;
  label: string;
  marks: [Mark, Mark, Mark, Mark, Mark];
}
const m = (s: string) => s.split("") as [Mark, Mark, Mark, Mark, Mark];

export const NEEDS: Need[] = [
  { key: "mac_linux", label: "Runs on macOS or Linux", marks: m("nuyyy") },
  { key: "free", label: "Free to use", marks: m("nnyyy") },
  { key: "recover", label: "Closes stalled connections and waits out internet drops by itself", marks: m("yuuuu") },
  { key: "video", label: "Video downloads with a quality list", marks: m("yyyuu") },
  { key: "torrents", label: "Torrents and magnet links", marks: m("yuyuy") },
  { key: "ftp", label: "FTP or SFTP", marks: m("yyuuy") },
  { key: "schedule", label: "Scheduler and queues", marks: m("yyuuu") },
  { key: "firefox", label: "Works with Firefox", marks: m("nyyuu") },
  { key: "otherapps", label: "Catches downloads from other programs", marks: m("nyuuu") },
  { key: "warnings", label: "Warns about risky or disguised files", marks: m("yuuuu") },
  { key: "grabber", label: "Site grabber", marks: m("yyuuu") },
  { key: "cli", label: "Command-line tool", marks: m("nuuuy") },
];

export interface Preset {
  label: string;
  keys: string[];
}
export const PRESETS: Preset[] = [
  { label: "I'm on a Mac or Linux", keys: ["mac_linux"] },
  { label: "I want it free", keys: ["free"] },
  { label: "My downloads keep failing", keys: ["recover"] },
  { label: "I download videos", keys: ["video"] },
  { label: "I use torrents", keys: ["torrents"] },
  { label: "I use Firefox", keys: ["firefox"] },
];

export type Platform = "Windows" | "macOS" | "Linux" | "Android";
export const PLATFORM_LIST: Platform[] = ["Windows", "macOS", "Linux", "Android"];
/** Platforms each vendor states (aria2: "OS X, Windows and Android" binaries; Linux via source is not counted). */
export const PLATFORMS: Record<Product["id"], Platform[]> = {
  bolt: ["Windows"],
  idm: ["Windows"],
  fdm: ["Windows", "macOS", "Linux", "Android"],
  jd: ["Windows", "Linux", "macOS"],
  aria2: ["Windows", "macOS", "Android"],
};

/** Installer download sizes in MB from each vendor's download page. FDM states none. [smallest, largest]. */
export const SIZES: Record<Product["id"], { mb: [number, number] | null; note: string }> = {
  bolt: { mb: [11.6, 11.6], note: "Installer" },
  idm: { mb: [10, 10], note: "Installer" },
  fdm: { mb: null, note: "Not stated" },
  jd: { mb: [30.9, 81.2], note: "Depends on the bundled Java" },
  aria2: { mb: [2.4, 2.4], note: "Zip, command line" },
};

/** One short line on how each is sold. */
export const SOLD: Record<Product["id"], { label: string; kind: "paid" | "free" }> = {
  bolt: { label: "One payment, lifetime. No free trial.", kind: "paid" },
  idm: { label: "Paid, with a 30-day free trial", kind: "paid" },
  fdm: { label: "Free (“100% free”)", kind: "free" },
  jd: { label: "Free, open source", kind: "free" },
  aria2: { label: "Free to download", kind: "free" },
};
