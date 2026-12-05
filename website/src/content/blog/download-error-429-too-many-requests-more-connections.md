---
title: "Download error 429 Too Many Requests: why more connections backfire"
description: "Getting 429 Too Many Requests or a corrupt file when a download is split into parts? Why servers refuse extra connections, a real test, and how to fix it."
pubDate: 2026-12-05T08:00:00Z
tags: ["troubleshooting", "errors", "speed"]
faq:
  - q: "What does error 429 mean when downloading?"
    a: "429 Too Many Requests means the server is refusing you because you sent too many requests or opened too many connections in a short time. Wait a minute, then retry with fewer connections."
  - q: "Why did my download finish but the file is corrupt or too small?"
    a: "When a server refuses one part of a split download it often answers with a small web page instead of data. A program that does not check the response can save that page inside the file. Download the failed part again, or use fewer connections."
  - q: "Does a download manager always make downloads faster?"
    a: "No. Extra connections only help when the server limits each connection separately and also allows several connections from you. If your own line is already full, or the server allows one connection, more parts add nothing and can trigger 429 errors."
  - q: "What is the Retry-After header?"
    a: "Some servers add a Retry-After header to a 429 reply to say how many seconds to wait before trying again. A well-behaved download tool waits at least that long."
---

If a download fails with **429 Too Many Requests**, the server is telling you that you opened too many connections or asked for too much too fast. The fix is nearly always the same: wait a minute, then try again with fewer connections. This post explains why it happens, shows what I saw in a small test, and covers what to do when a "faster" download ends up slower or corrupt.

## What error 429 means

HTTP status 429 is a polite refusal. The server is not down and your link is not broken. It has a rule such as "no more than a few connections per visitor", and you went over it. Some servers send a `Retry-After` header with the reply, which says how many seconds to wait.

You see this most often on free file hosts, public mirrors and sites behind a service that protects against abuse. A single browser download opens one connection and rarely hits the limit. A tool that splits one file into many parts opens many.

## Why splitting a download can trigger it

A download manager speeds things up by asking for the file in parts. Each part is a request with a `Range` header, for example `Range: bytes=0-26214399`, and each one usually uses its own connection. Eight parts means eight connections from your address at the same moment.

If the server only allows, say, four, the rest are refused. (How resuming and ranges work is explained in [how to resume a failed download](/blog/how-to-resume-a-broken-download/).)

## What happened in a small test

I tried this myself with `curl`, not with a download manager, on a public 100 MB test file from a host that supports ranges. This was one run on one server, so treat it as an example, not a benchmark.

- **One connection:** 104,857,600 bytes in 21.6 seconds, about 4.9 MB/s. That nearly filled my line.
- **Eight parts at once:** four finished. The other four came back as a small HTML page that said "429 - Slow down".
- **Four parts, a second try:** still incomplete, about 79 MB of the expected 105 MB, because the server was still refusing some of my connections.

Two lessons. More connections were not faster, because one connection already used most of my line. And the combined file was wrong until the failed parts were fetched again.

## Why the file can end up corrupt

When a server refuses a part, it does not send file data. It sends an error page. A careless tool can write that page into the middle of the file as if it were data, and the file will not open or will fail its checksum.

A careful tool checks every reply. For a part it asked for, a good answer is status `206 Partial Content` with a matching `Content-Range`. Anything else, such as `429`, `403` or an HTML page, should be treated as a failure and retried. (The same "my download is a web page" symptom has other causes, covered in [download link expired or 403 error](/blog/download-link-expired-403-error-fix/).)

## How to fix it

1. **Wait.** Give it a minute or two. If the reply included `Retry-After`, wait at least that long.
2. **Use fewer connections.** Drop from 8 to 4, then to 2, until the errors stop.
3. **Retry only the failed parts.** There is no need to restart the whole file.
4. **Do not hammer.** Retrying instantly makes the server more likely to keep refusing you.
5. **Check one connection first.** If a single connection already fills your line, extra parts add risk and no speed.

You can test a server in a few seconds. This shows whether it supports ranges:

```
curl -sI https://example.com/file.zip
```

Look for `Accept-Ranges: bytes`. Then ask for one small slice:

```
curl -s -r 0-1023 -o /dev/null -w "%{http_code}" https://example.com/file.zip
```

`206` means the range worked, `200` means the server ignored it and `429` means you are going too fast.

## When more connections still help

Splitting is not useless. Some servers cap the speed of each connection but allow several. There, several connections add up to a much higher total. That case is described in [how to increase download speed on a PC](/blog/why-is-my-download-so-slow/). The honest summary is that it helps when the limit is per connection and the server permits more than one, and it does nothing when your own line is the limit.

## A short checklist

- A 429 means slow down, not "the link is broken".
- Wait, then retry with fewer connections.
- A corrupt file after a split download usually means a refused part was saved as data.
- Test a server with the two curl commands above before a very large download.
- Extra connections are a tool for one specific bottleneck, not a guaranteed speed-up.

*Disclosure: BoltGrab is our download manager. The test above used plain `curl`, not BoltGrab.*
