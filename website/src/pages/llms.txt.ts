import type { APIContext } from "astro";
import { SITE } from "../config";
import { SCENARIOS, MEASURED } from "../lib/perf";
import { EXT_ROWS, summarise } from "../lib/extbench";

// A plain-text summary of the site for AI assistants (the "Ask AI about BoltGrab" buttons point at it).
// Keep every line true: it is read as the product's own description.
export function GET(context: APIContext) {
  const site = String(context.site ?? "https://boltgrab.online/").replace(/\/$/, "");
  const url = (p: string) => `${site}${p}`;

  const body = `# ${SITE.name}

> ${SITE.name} is a download manager for Windows 10 and 11. It splits every file across many connections, carries on after any interruption (Wi-Fi drops, restarts, expired links) and takes over downloads from Chrome, Edge and Brave.

## Key facts

- Price: one payment of $${SITE.priceUsd} (USD) for a lifetime license, valid on up to 2 Windows PCs. No subscription. No free trial. Taxes are calculated at checkout.
- Payments and license keys are handled by Dodo Payments, the merchant of record. There are no ${SITE.name} accounts: the license key is shown after payment and emailed to the buyer.
- Platform: Windows 10 and 11, 64-bit. There is no Mac or Linux version yet.
- Current version: ${SITE.version} (${SITE.releaseDate}). Updates to version 1 are free for people who bought it.
- No ads and no tracking. The app sends no usage statistics or crash reports.
- Browser extension for Chrome, Edge and Brave. It talks only to ${SITE.name} on the user's own PC.

## Measured results

- Run ${MEASURED.comparedOn} on one Windows PC against a local test server, 3 runs each, every file checked against its SHA-256. The comparison is a plain 8-part downloader (not IDM or any named product).
${SCENARIOS.filter((s) => s.id === "C" || s.id === "B" || s.id === "G").map((s) => `- ${s.name}: ${s.bolt.toFixed(1)} s against ${s.fixed.toFixed(1)} s (${s.ratio.toFixed(1)}x faster)`).join("\n")}
- On a healthy link and on a flaky link it is about equal, and in a 5-second outage it was slightly slower.
- Against aria2 1.37.0 (a mature open-source downloader, same server and tests, 3 runs each): ${EXT_ROWS.map((e) => { const sc = SCENARIOS.find((s) => s.id === e.id)!; const a = summarise(e.aria2); const t = summarise(e.tuned); return `${sc.name}: BoltGrab ${sc.bolt.toFixed(1)} s, aria2 ${a.median === null ? "gave up in " + a.failed + " of " + a.total + " runs" : a.median.toFixed(1) + " s"}, tuned aria2 ${t.median!.toFixed(1)} s`; }).join("; ")}. aria2 was faster on a healthy link, with one slow connection, and (tuned) in both outages; BoltGrab was about 2.6x faster when a connection went silent and finished both outages with default settings where untuned aria2 gave up.
- Resources (measured ${MEASURED.resourcesOn}): the download engine uses about 25 MB of memory at idle; the whole app including its Edge WebView2 window is about 342 MB.

## What it does

- Parallel downloads: each file is split into parts fetched at the same time, up to 32 connections. It starts with 4 and adds more while the speed keeps improving.
- Work stealing: when a connection finishes early it takes half of what is left on the slowest part, so one slow connection does not hold the file back.
- Resume: progress is saved about once a second. After a Wi-Fi drop, crash, restart or power cut a download continues from the last saved byte. Expired links are refreshed from the original page when possible.
- Turbo Mode: with two active networks (for example Wi-Fi and a phone hotspot) it spreads a download across both.
- Video: a Download button on videos with a quality list; HLS and DASH streams are joined into one file; conversion to MP4, MP3 or M4A. Videos protected by DRM are not downloaded.
- Control: speed limits, rules by time and day, Slow mode, queues and schedules, metered-connection awareness.
- Safety: warnings for programs and disguised file names such as invoice.pdf.exe, checksum verification (SHA-256, SHA-1, MD5), an optional VirusTotal lookup that sends only the file's fingerprint.
- Other: torrents and magnet links, FTP, FTPS and SFTP, proxies, batch downloads and a site grabber, import from IDM, JDownloader, Free Download Manager and browser history, one-file backup and restore.

## Pages

- [Home](${url("/")}): what ${SITE.name} is, a live demo in the browser, pricing and FAQ
- [Features](${url("/features/")}): the complete feature list
- [Pricing](${url("/pricing/")}): price, what is included, licensing FAQ
- [Performance](${url("/performance/")}): measured speed against a plain downloader, memory and CPU use, crash recovery, and what has not been measured
- [Download](${url("/download/")}): the Windows installer, requirements, SHA-256 checksum and the browser extension
- [Setup guide](${url("/setup/")}): install, activate the license, add the extension, first download
- [Changelog](${url("/update/")}): every version
- [Compare](${url("/compare/")}): fact-checked comparison with IDM, Free Download Manager, JDownloader 2 and aria2, read from each vendor's own page, including where BoltGrab is behind. No speed comparison with IDM, FDM or JDownloader has been measured; aria2 was measured and the result is mixed.
- [Switch from IDM](${url("/switch-from-idm/")}): moving over from Internet Download Manager
- [Blog](${url("/blog/")}): guides to faster, safer downloads
- [Find your license](${url("/license/")}): where to find a license key and how to move it to another PC
- [About](${url("/about/")}): what it is for and how to verify the installer
- [Privacy](${url("/privacy/")}), [Terms](${url("/terms/")}), [Refunds](${url("/refund/")}), [Contact](${url("/contact/")})

## Contact

${SITE.supportEmail}
`;

  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
