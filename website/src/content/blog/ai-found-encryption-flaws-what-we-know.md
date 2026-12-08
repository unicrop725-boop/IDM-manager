---
title: "AI Found Encryption Flaws: What's Confirmed and What to Do"
description: "OpenAI, Anthropic and the NSA spoke within days. What is confirmed, what is still unknown, and a 30-second browser check for post-quantum key exchange."
pubDate: 2026-12-08T06:00:00Z
updatedDate: 2026-12-08T12:00:00Z
tags: ["security", "encryption", "post-quantum", "ai"]
cover: "/img/blog/ai-found-encryption-flaws-what-we-know.jpg"
coverAlt: "A padlock with a thin glowing crack in front of a network of connected dots"
faq:
  - q: "Did AI break encryption?"
    a: "Not in any publicly demonstrated way. OpenAI and Anthropic say their models found weaknesses in underlying mathematics, but they have not named the algorithms or published the methods. Anthropic's separate, public lattice papers describe a theoretical quantum attack that independent reviewers say does not threaten the deployed standards."
  - q: "Is HTTPS still safe?"
    a: "There is no public evidence of an attack on everyday HTTPS, and US officials say the findings do not present an immediate and widespread threat. The details are withheld, so this rests on their word."
  - q: "Do I need to change my passwords because of this?"
    a: "Nothing in the reporting says so. Keep your browser and operating system updated, which is how post-quantum defaults reach you."
  - q: "Does this affect the new NIST post-quantum standards?"
    a: "The companies say the undisclosed weaknesses do not. Separately, Anthropic's public lattice papers target the math under ML-KEM and ML-DSA, but the Cryptography Incident Review Group says the attack is far costlier than existing ones against those standards as deployed. NIST finalized FIPS 203, 204 and 205 on August 13, 2024."
  - q: "What are Anthropic's lattice papers, and are they the same findings?"
    a: "On November 30, 2026, Anthropic published four theoretical papers on lattice cryptography, including a quantum algorithm for some module-lattice problems. Anthropic's December 5 joint statement with OpenAI says the weaknesses behind the government warning are unrelated to those papers. That is Anthropic's own statement, and OpenAI's side could not be checked."
  - q: "What is harvest now, decrypt later?"
    a: "Recording encrypted traffic today so it can be decrypted once the technology exists. It matters most for data that has to stay secret for many years."
  - q: "Why is the NSA involved?"
    a: "It issued the first public warning on December 2, telling operators of US national security systems to accelerate their move to post-quantum cryptography."
---

Did AI break the internet's encryption? Not in any way that has been shown in public. OpenAI and Anthropic say their unreleased AI models found weaknesses in the mathematics behind some internet cryptography, but they have not named the algorithms or published the methods, and US officials say the findings do not present an immediate and widespread threat. A separate, public result is easy to confuse with those: Anthropic's lattice papers, covered below.

Here is what is on the record, what is not, and a 30-second check you can run in your own browser. *Last checked December 8, 2026; updated that day to add Anthropic's lattice papers. This story is moving, so verify the dates below before you act on them.*

## What happened, in order

<img src="/img/blog/ai-encryption-flaws-timeline.jpg" alt="Timeline: December 2, NSA warning; December 5, OpenAI and Anthropic statement; March 15, 2027, Chrome P-256 CA distrust" width="1200" height="288" loading="lazy" />

- **November 30:** Anthropic publishes four theoretical papers on lattice cryptography. This is a separate, public result; see the section below.
- **December 2:** the NSA advises owners, operators and vendors of US National Security Systems to "immediately accelerate" their move to post-quantum cryptography, crediting unnamed AI companies with recent discoveries. A joint statement from the Office of the National Cyber Director, NSA and CISA said the advances "do not present an immediate and widespread threat," according to [The Hacker News](https://thehackernews.com/2026/12/nsa-urges-immediate-post-quantum.html) and [Wikipedia's summary](https://en.wikipedia.org/wiki/Post-quantum_cryptography). I could not open the government's own page, so the wording comes from that coverage.
- **December 5:** OpenAI and Anthropic publish a joint statement confirming they are the source. They say the findings came from testing unreleased models, were reported to the US government, and that they are restricting access and not publishing methods or timelines. ([The Hacker News](https://thehackernews.com/2026/12/openai-and-anthropic-confirm.html), [BleepingComputer](https://www.bleepingcomputer.com/news/security/anthropic-openai-confirm-flaws-in-cryptography-securing-the-internet/))

The statement included the line that sent people searching: the weaknesses are in the underlying mathematics and have always existed.

## Confirmed vs. unknown

| Confirmed (by the companies and several outlets) | Not stated publicly (about the undisclosed findings) |
|---|---|
| Researchers at both companies separately found weaknesses | Which algorithms are affected |
| Found while testing unreleased AI models | Whether an attack needs a quantum computer |
| Reported to the US government | What an attack would cost |
| The weaknesses are in the underlying mathematics | Methods and exact discovery dates (withheld) |
| NIST's post-quantum standards are not affected, per the companies | Whether Chrome's P-256 decision is related |
| No immediate threat to the public, per the companies and officials | |

Both companies say they will move their own systems to post-quantum cryptography in the first half of 2027, earlier than they had planned.

## A separate, public result: Anthropic's lattice papers

Added December 8. Everything above concerns findings that have not been published. There is also one AI-found result that has, and it is easy to mix up with them.

On November 30, 2026, Anthropic published four theoretical papers on lattice cryptography. The lead paper describes a quantum algorithm that attacks certain module-lattice problems, including some versions of Ring-LWE and Module-LWE, in quasi-polynomial time. Anthropic's repository says an internal Claude research model discovered the results, and that AI models wrote the machine-checkable Lean 4 proofs. ([Anthropic's repository](https://github.com/anthropics/formal-math/tree/main/lattices), [CIRG statement](https://cirg.org/statements/1/))

Why this is not the same as "ML-KEM is broken":

- **The speedup depends on ring size.** The Cryptography Incident Review Group (CIRG), which published an assessment the same day, notes that the speedup applies as the ring degree grows, while ML-KEM and ML-DSA keep it fixed at 256 and reach higher security by raising the rank instead. ([CIRG](https://cirg.org/statements/1/))
- **The cost against the real standards is enormous.** CIRG says that against ML-KEM and ML-DSA as standardized, the attack needs vastly more computation than the best attacks already known, and calls its scale "galactic." Cloudflare puts the cost against the smallest ML-DSA setting at around 2^x operations for x above a thousand, versus a 2^128 target, and says it would need at least billions of logical qubits. ([Cloudflare](https://blog.cloudflare.com/pq-is-still-safe/))
- **Anthropic says so itself.** Its repository states that the results are asymptotic and "not practical for the parameter sets of ML-KEM and ML-DSA." ([Anthropic's repository](https://github.com/anthropics/formal-math/tree/main/lattices))

Cloudflare's conclusion is that the research is purely theoretical and does not affect deployed cryptosystems. Its own migration was already under way: it reports that 73% of human traffic to its network is post-quantum encrypted, and in a December 3 update it said it was moving its full post-quantum target from 2029 to 2027. Cloudflare sells these services, so read that as one informed but interested source; CIRG and Anthropic's own repository say the same thing about practicality. ([Cloudflare](https://blog.cloudflare.com/pq-is-still-safe/), [The Hacker News](https://thehackernews.com/2026/12/anthropics-ai-discovers-new-attack-on.html))

**Is this what the NSA warning was about?** Anthropic's December 5 joint statement with OpenAI says the weaknesses behind the warning are "also unrelated to Anthropic's recent papers on lattice cryptography." ([Anthropic](https://www.anthropic.com/news/joint-statement-cryptography)) That is a claim from one of the disclosing companies. I could not read OpenAI's version, and the government statements as reported do not say what triggered the warning. So the lattice papers are public and judged impractical, while the findings behind the warning stay undisclosed.

## So is my encryption broken?

On the evidence available, there is no public sign of an attack on everyday HTTPS. That is a claim from the parties involved, and the details are withheld, so it is not a complete all-clear. Two things keep it open:

1. **Security researcher Bruce Schneier** wrote that a reliable source told him ECC P-256 had been broken, while noting that cryptographers use "broken" in different ways and that he does not know the technical details. This is a single source and is unconfirmed. ([BleepingComputer](https://www.bleepingcomputer.com/news/security/anthropic-openai-confirm-flaws-in-cryptography-securing-the-internet/))
2. **Mozilla** said it understands there has been "a substantial advance in classical cryptanalysis against at least one widely used public-key system," though the discovery has not been shared with it. ([The Hacker News](https://thehackernews.com/2026/12/openai-and-anthropic-confirm.html))

"Classical" means the attack would not need a quantum computer. That is the part to watch, because the NSA's wording is about a migration most people associate with quantum machines. The companies have not said which kind of attack this is.

## Two jobs encryption does

<img src="/img/blog/key-agreement-vs-signatures.jpg" alt="Key agreement means agreeing on a secret; signatures mean proof of who you are" width="1200" height="655" loading="lazy" />

When people say "encryption" they usually mean two separate jobs:

- **Key agreement** is how your browser and a website secretly agree on a key. Attackers can record this traffic today and try to crack it later. That is the "harvest now, decrypt later" risk: data that is not quantum-safe and must stay secret for a long time may be exposed later. ([Wikipedia](https://en.wikipedia.org/wiki/Post-quantum_cryptography))
- **Signatures and certificates** prove that a site is who it says it is. Breaking these lets an attacker impersonate sites, which is a live-attack problem rather than a recorded-traffic problem.

Cloudflare describes key agreement as the urgent migration, and signatures and certificates as the harder one that will take more time. ([Cloudflare](https://blog.cloudflare.com/pq-2025/))

NIST finalized its first three post-quantum standards on August 13, 2024: FIPS 203 (ML-KEM, for key encapsulation), FIPS 204 (ML-DSA, signatures) and FIPS 205 (SLH-DSA, a backup signature method). ([NIST](https://www.nist.gov/news-events/news/2024/08/nist-releases-first-3-finalized-post-quantum-encryption-standards))

## A date for your calendar: March 15, 2027

According to The Hacker News, Chrome will stop trusting CA keys that use ECDSA P-256 on **March 15, 2027**, and sites whose certificate chain includes such a key will need a replacement to stay trusted in Chrome. The same report says Chrome's announcement does not mention the AI discoveries, and BleepingComputer says any link "remains unclear."

The same coverage says Let's Encrypt aims to offer quantum-resistant certificates from early February 2027. Cloudflare's own post confirms it moved its full post-quantum target from 2029 to 2027. Check Chrome's own announcement before you act on any of these dates. ([The Hacker News](https://thehackernews.com/2026/12/openai-and-anthropic-confirm.html))

## Try it: does your browser use post-quantum key agreement?

This takes 30 seconds.

1. Open `https://www.cloudflare.com/cdn-cgi/trace` in the browser you use every day.
2. Find the line that starts with `kex=`.
3. If it says `kex=X25519MLKEM768`, your browser negotiated the hybrid post-quantum key agreement with Cloudflare. If you see a plain classical value, it did not.

When I requested the same page from a command-line client on December 8, it returned `kex=X25519MLKEM768`.

What this does and does not tell you:

- It shows what your browser negotiated with Cloudflare, not with every site.
- It checks key agreement only, not post-quantum certificates.
- Cloudflare reported in October 2025 that over half of human-initiated traffic to it already used post-quantum key agreement, and that recent versions of all major browsers had enabled X25519MLKEM768 by default. That figure is about 13 months old. ([Cloudflare](https://blog.cloudflare.com/pq-2025/))

If you do not see it, update your browser and operating system first. Cloudflare's post lists Chrome desktop (2024), Firefox (2024) and Apple's OS 26 releases (2025) among the defaults. Exact version numbers were not on the page, so check your vendor's release notes.

## What this means for you

**If you are a regular user**

- You do not need to change passwords or rotate anything because of this news. No public evidence points to exploitation, and the companies say there is no immediate threat to the public.
- Keep your browser and operating system updated. That is how post-quantum defaults reach you.
- A habit that protects you more day to day is checking what you download. See [How to check if a downloaded file is safe](/blog/how-to-check-a-downloaded-file-is-safe/).

**If you are a developer or site owner**

- Chrome and Mozilla recommend turning on hybrid key agreement with X25519MLKEM768 on your servers. ([The Hacker News](https://thehackernews.com/2026/12/openai-and-anthropic-confirm.html))
- Check your certificate chain for P-256 CA keys before March 15, 2027.
- Move TLS services to TLS 1.3 if you have not.

**If you run IT at a company**

The NSA's listed steps are a sensible template even outside government: prioritize the CNSA 2.0 algorithms, inventory your quantum-vulnerable cryptography, and ask vendors about their readiness. ([The Hacker News](https://thehackernews.com/2026/12/openai-and-anthropic-confirm.html))

## What to watch next

- Whether the algorithms behind the undisclosed findings get named, and whether the attack is classical or quantum.
- Any follow-up from NIST, CISA or Chrome, and any NIST response to the lattice papers. These are things to watch, not reported developments.
- Reports that the NSA asked the labs to pause cryptography research. Some coverage says this, citing the New York Times, but I could not confirm it on the primary pages I read, so treat it as unverified.
- Separate research from July 2026, in which Anthropic reported a break of HAWK, a signature scheme under NIST review. According to The Hacker News, HAWK was withdrawn a day later. I did not read the primary source for that one.

## The short version

Something real was found, the people who found it say it is not an emergency, and nobody outside the circle can verify either claim yet. The right response is neither panic nor a shrug. Check your browser, keep things updated, and if you run systems, start your cryptography inventory. This post will be updated if the algorithms are named.

The illustrations in this post were generated with an AI image tool.

**Sources:** [The Hacker News](https://thehackernews.com/2026/12/openai-and-anthropic-confirm.html) · [Anthropic and OpenAI joint statement](https://www.anthropic.com/news/joint-statement-cryptography) · [Anthropic lattice papers (repository)](https://github.com/anthropics/formal-math/tree/main/lattices) · [CIRG statement](https://cirg.org/statements/1/) · [Cloudflare: post-quantum is still safe](https://blog.cloudflare.com/pq-is-still-safe/) · [The Hacker News on the lattice papers](https://thehackernews.com/2026/12/anthropics-ai-discovers-new-attack-on.html) · [The Hacker News on the NSA warning](https://thehackernews.com/2026/12/nsa-urges-immediate-post-quantum.html) · [BleepingComputer](https://www.bleepingcomputer.com/news/security/anthropic-openai-confirm-flaws-in-cryptography-securing-the-internet/) · [Wikipedia: Post-quantum cryptography](https://en.wikipedia.org/wiki/Post-quantum_cryptography) · [NIST](https://www.nist.gov/news-events/news/2024/08/nist-releases-first-3-finalized-post-quantum-encryption-standards) · [Cloudflare](https://blog.cloudflare.com/pq-2025/) · [Cloudflare trace](https://www.cloudflare.com/cdn-cgi/trace) · Also useful: [Help Net Security](https://www.helpnetsecurity.com/2026/12/07/openai-anthropic-ai-models-cryptography-flaws/), [Engadget](https://www.engadget.com/2337128/openai-and-anthropic-confirm-their-models-found-weaknesses-in-the-internets-encryption/), [TechCrunch](https://techcrunch.com/2026/12/05/openai-and-anthropic-say-newfound-cryptography-vulnerabilities-arent-an-immediate-threat/)
