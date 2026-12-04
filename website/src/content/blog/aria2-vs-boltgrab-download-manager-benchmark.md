---
title: "aria2 vs BoltGrab: a download manager benchmark on bad networks"
description: "We timed aria2 1.37.0 and BoltGrab on seven bad-network scenarios, every file checked by SHA-256. aria2 wins on a healthy link. BoltGrab wins when a connection stalls."
pubDate: 2026-12-04T00:00:00Z
tags: ["benchmark", "aria2", "performance"]
featured: true
faq:
  - q: "Is aria2 faster than BoltGrab?"
    a: "On a healthy connection, yes. In our test aria2 finished the 32 MiB file in 2.0 s and BoltGrab in 3.3 s, because aria2 opens all 8 connections at once and BoltGrab starts with 4 and adds more. BoltGrab was faster only when a connection went silent: 4.2 s against 10.9 s."
  - q: "Why does aria2 stop downloading when the internet drops?"
    a: "With its default settings aria2 retries a failed download 5 times with no wait between tries, then exits with an error. In our outage tests it gave up within a second. You can set --max-tries=0 and --retry-wait=1, or rerun the same command with -c to continue."
  - q: "What aria2 settings help on a bad connection?"
    a: "We used --max-tries=0 --retry-wait=1 --connect-timeout=5 --timeout=10 --lowest-speed-limit=64K together with -x8 -s8 -k1M. With those, aria2 finished both outage scenarios. Other values could do better or worse."
  - q: "Did you benchmark IDM?"
    a: "No. IDM cannot be driven reliably or non-intrusively from a script, and we will not publish a number we cannot reproduce. Only aria2 is measured, because it can be run from a script."
  - q: "Is this a real-world test?"
    a: "No. It ran on one Windows 10 PC against a local test server that misbehaves on purpose. That makes it reproducible, but it is not a real WAN. Treat it as a test of how each tool reacts to specific faults."
---

Most download-manager comparisons are written by someone who sells one of them. So we start with the part vendors usually skip: **on a healthy connection, aria2 beat BoltGrab.**

[BoltGrab](/) is our Windows download manager, written in Rust (engine) and Tauri (interface). Its pitch is speed on slow and unstable connections. This post shows what the numbers say against [aria2](https://aria2.github.io/), a mature open-source downloader, including the results that go against us.

## How we tested

- **One PC:** Windows 10, Core i5-7400, 48 GB RAM, Wi-Fi only, in normal use while the tests ran.
- **A local test server that misbehaves on purpose:** it caps each connection, goes silent, drops connections and simulates outages. It is reproducible, but it is **not a real WAN**.
- **Three runs per scenario.** We report medians, and every file was checked against its SHA-256.
- **The contenders:** a single connection, a plain "8 fixed connections" segmented downloader, BoltGrab, and aria2 1.37.0, once with `-x8 -s8 -k1M` and once with settings tuned for bad connections.

The tuned aria2 added `--max-tries=0 --retry-wait=1 --connect-timeout=5 --timeout=10 --lowest-speed-limit=64K`. That is what an informed user might set. It is our choice, and other settings could do better or worse.

## Where BoltGrab wins

| Scenario | 8 fixed connections | BoltGrab |
|---|---|---|
| One connection is slow | 16.3 s | 5.0 s |
| One connection goes silent | 32.0 s | 4.2 s |
| 30-second internet outage | 65.2 s | 35.8 s |

The reason is stall detection plus work stealing. When one connection goes quiet, BoltGrab closes it after about 3 seconds, reopens it, and lets the other connections take over its remaining range. A fixed segmented downloader just waits.

Against aria2 the silent-connection case is still a win: **4.2 s against 10.9 s**, even with aria2 tuned, because aria2 waits for its 10-second timeout.

## aria2 gives up by default

With aria2's default settings, both outage scenarios made it **give up within a second**. It exits with an error once its default retries run out (5 tries, no wait, exit code 1). You need to know to tune it, or to rerun the command with `-c` to continue the partial file. BoltGrab carried on and finished. If you want the full story on continuing interrupted files, see [how to resume a broken download](/blog/how-to-resume-a-broken-download/).

## Where BoltGrab loses

| Scenario | aria2 (8 connections) | BoltGrab |
|---|---|---|
| Healthy server | 2.0 s | 3.3 s |
| One slow connection | 4.0 s | 5.0 s |
| 5-second outage (tuned aria2) | 7.3 s | 11.7 s |
| 30-second outage (tuned aria2) | 32.3 s | 35.8 s |

aria2 opens all 8 connections at once. BoltGrab starts with 4 and adds one at a time, which costs time when the link is healthy. That is a deliberate choice (be polite to servers, adapt to what they tolerate), but it is a real cost. Against our own "8 fixed" baseline, BoltGrab is no faster on a healthy link and about 10% slower through a short outage.

## What we have not measured

- **IDM, Free Download Manager and JDownloader.** IDM cannot be driven reliably from a script, and no IDM figure here is a measurement. For a feature comparison read our [comparison page](/compare/).
- **Turbo Mode.** It needs two network adapters, and the test PC has one.
- **A real lossy or unstable WAN, and 5 GB files.**
- **Real power loss.** A hard kill of the process was tested and the download resumed with a matching SHA-256. A true loss of power was not.

The commands to repeat every run are in the project's `docs/benchmarks.md`, and the curves are on the [performance page](/performance/).

## The Rust-and-Tauri bill

The engine process idles at about 25 MB. The app a user actually sees uses about 342 MB of working set (138 MB private), because Edge WebView2 processes make up most of it. "Rust is lightweight" is true of the engine, not of the whole app.

## What this means for you

- If your connection is healthy, any well-configured manager is fine, and aria2 is very fast.
- If one connection keeps stalling or the internet drops now and then, a tool that detects stalls and waits for the network saves real time. If you use aria2, set a retry policy before you rely on it.
- If you want to understand why downloads crawl in the first place, start with [why is my download so slow](/blog/why-is-my-download-so-slow/).

Spot a flaw in the method? Tell us at the support address on the [contact page](/contact/). We will publish corrections.
