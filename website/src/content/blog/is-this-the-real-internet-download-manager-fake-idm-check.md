---
title: "Is this the real Internet Download Manager? How to spot a fake IDM"
description: "Fake IDM installers and a fake Chrome extension have fooled users. How to check the official download, the genuine extension, and what to do if you installed a fake."
pubDate: 2026-12-07T00:00:00Z
tags: ["idm", "security", "windows"]
faq:
  - q: "Is Internet Download Manager safe?"
    a: "The program from IDM's own website (internetdownloadmanager.com) is the one to use. The risk comes from copies that did not come from there: cracked or pre-activated installers, mirror sites that repackage the installer, and look-alike browser extensions."
  - q: "What is the real IDM browser extension called?"
    a: "IDM's own extension is named IDM Integration Module. A different extension called simply Internet Download Manager was reported in 2022 as adware with more than 200,000 installs, and IDM's maker called it fake. If your extensions page shows that name, do not trust it."
  - q: "Where should I download IDM from?"
    a: "From IDM's own download page, https://www.internetdownloadmanager.com/download.html. Type the address yourself or follow it from IDM's home page, rather than clicking an advert or a search result for a download portal."
  - q: "How long is the IDM free trial, and what does a license cost?"
    a: "IDM's download page says you can use it free for 30 days. After that you need a license; IDM says a lifetime license is a one-time payment that never expires and includes 3 years of free updates (licenses bought from April 2016). Prices differ by region, so read the current amount on IDM's purchase page."
  - q: "I installed a fake IDM extension. What do I do?"
    a: "Remove the extension, put your browser's search engine and home page back, uninstall any programs you do not recognise, and run a full Windows Security scan. If you typed passwords while pop-ups were appearing, change them from a clean device."
  - q: "Is a cracked or pre-activated IDM safe if my antivirus says it is clean?"
    a: "No. A clean scan does not tell you what a patched installer changed, and you get no support or trustworthy updates. IDM is paid software; the honest routes are buying it, staying on the 30-day trial, or using a free manager."
---

Searching for "internet download manager" sends you to a lot of pages that are not IDM. Some are legitimate software portals, some repackage the installer, and a few push look-alike downloads. This guide shows how to tell the real Internet Download Manager from a fake, and what to do if you already installed the wrong thing.

IDM is made by Tonec and is a Windows program. Everything below is about checking that what you installed actually came from them.

## Why fakes exist

A download manager is a good target. It sits inside your browser, sees every file you download, and is trusted by the person who installed it. IDM is also paid software with a 30-day trial, and many people search for a free copy. That search leads to cracked installers and fake extensions.

Two cases are well documented:

- **A fake Chrome extension.** In August 2022, [BleepingComputer reported](https://www.bleepingcomputer.com/news/security/fake-chrome-extension-internet-download-manager-has-200-000-installs/) a Chrome extension called "Internet Download Manager" with more than 200,000 users. The article describes it as adware: it opened spammy sites, changed the default search engine and showed pop-ups urging people to install more "patches". Tonec's statement, as quoted there: "This is a fake extension and it should be avoided. Moreover it may contain spyware and adware."
- **Cracked and "pre-activated" installers.** These are the usual way people end up with unwanted software. Public sandbox reports of such installers show them dropping and overwriting executable files on the PC.

That report is from 2022, and we have not tracked how the extension listings have changed since. Treat it as an example of what happens, not as a current list of bad extensions.

## 1. Get the installer from IDM's own site

Open IDM's home page, [internetdownloadmanager.com](https://www.internetdownloadmanager.com/), and follow its Download link, or type the address yourself. IDM's download page says you can use it free for 30 days.

Be careful with:

- **Adverts and search results** that say "IDM free download", "IDM full version" or "IDM crack".
- **Download portals and mirrors.** Some are honest, but you cannot tell whether the file is unchanged. Use the maker's page.
- **Look-alike domains.** Check the address bar for the exact domain before you click Download.
- **Anything that arrives with a "patch", "keygen" or "activator".** That is not IDM.

## 2. Check the file before you run it

1. **Look at the digital signature.** Right-click the downloaded installer, choose **Properties**, and open the **Digital Signatures** tab. A genuine installer should be signed, and the signer should name Tonec, IDM's maker. No signature, or a different publisher name, is a reason to stop.
2. **Scan it.** Run it past Windows Security, or upload it to a multi-engine scanner such as VirusTotal. A clean result is not proof, but a detection is a strong warning. We did not find a checksum published for the installer, so there is nothing to compare against.
3. **Watch the installer.** IDM's installer asks you to accept a license and install. If it also tries to add a toolbar, change your search engine or install other programs, close it.

## 3. Check the browser extension

IDM's own extension is named **IDM Integration Module**. Open your extensions page (`chrome://extensions`, `edge://extensions` or `brave://extensions`) and look at what is installed:

- **IDM Integration Module:** the expected name. It normally arrives with IDM's installer. If it is missing, follow IDM's own FAQ on [fixing browser integration](https://cn.internetdownloadmanager.com/register/new_faq/bi25.html) rather than searching the web store yourself.
- **Internet Download Manager:** this is the name of the extension BleepingComputer reported as fake. If you installed a copy by clicking around in the web store, check it carefully and remove it if you are unsure.
- **Anything with IDM or Download Manager in the name that you did not expect.** Open its details and check the publisher and the permissions it asks for.

If the extension went missing or stopped working, the cause is more often a browser update than a fake. Our guide to [IDM not showing in Chrome or not working](/blog/idm-extension-not-working-chrome-edge-brave/) covers the usual fixes.

## 4. Signs you may have a fake or tampered copy

- Pop-ups or new tabs full of ads after you installed IDM.
- Your default search engine or home page changed.
- A prompt to install another "patch", "update" or "codec" to make IDM work.
- IDM shows a message about a fake or blocked serial number. That has its own explanation in [the IDM "fake serial number" message](/blog/idm-fake-serial-number-message-fix/).
- The extension keeps turning itself off, or IDM closes on its own.

## 5. If you installed a fake: clean up

1. **Remove the extension** from your extensions page, then restart the browser.
2. **Reset browser settings that were changed.** Set your search engine and start page back, and look at the list of site permissions for anything unfamiliar.
3. **Uninstall programs you do not recognise.** Open **Settings > Apps > Installed apps**, sort by install date, and remove anything that appeared around the time you installed IDM.
4. **Run a full scan** with Windows Security (Virus & threat protection > Scan options > Full scan), and consider a second-opinion scanner.
5. **Change passwords** for accounts you used while the unwanted pop-ups were showing, and do it from a clean device if you can.
6. **Install IDM again** from its own page, or move to something else.

If the machine still behaves oddly after a full scan, back up your files and ask a technician. We can't diagnose a particular infection from a description.

## What the real IDM costs

The honest routes are:

- **The 30-day trial.** IDM's download page says you can use it free for 30 days.
- **A license.** IDM's FAQ says a lifetime license is a one-time payment that never expires, with 3 years of free updates for licenses bought from April 2016. One-year licenses expire after a year. Prices vary by region and change, so check the current amount on IDM's purchase page instead of trusting a reseller page.
- **A free manager.** If you do not want to pay, [Free Download Manager](https://www.freedownloadmanager.org/) and JDownloader 2 are free, and aria2 is a free command-line tool.

If your trial has ended, see [what to do when the IDM trial period is over](/blog/idm-trial-expired-what-to-do/) for a way to keep downloading today.

## Checking any download manager, including ours

The checks above apply to any download manager: download from the maker's own site, look at the publisher, and be careful with extensions that sit in your browser. BoltGrab is an alternative to IDM, so take that into account when you read this. It is paid, with one lifetime license and no free trial. The [fact-checked comparison](/compare/) lists what we know and where our information comes from, and [how to move from IDM to BoltGrab](/switch-from-idm/) covers switching.
