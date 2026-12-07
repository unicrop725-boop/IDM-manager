---
title: "IDM not showing in Chrome or not working? Extension fixes"
description: "IDM not showing in Chrome, Edge or Brave, not downloading automatically or not working on YouTube? Check the extension, site access, repair, reinstall and updates."
pubDate: 2026-12-02T00:40:00Z
tags: ["troubleshooting", "idm", "browser extension"]
faq:
  - q: "Why is IDM not showing in Chrome or not downloading automatically?"
    a: "The common reasons are that the browser turned the extension off, the extension is damaged, it is not allowed to read pages on all sites, or a browser update broke compatibility with that version of the extension."
  - q: "Should I download the IDM extension from the web store?"
    a: "Use the link that IDM itself provides, or install it from IDM's own folder. Fake copies with similar names have been reported, so check the publisher before you install."
  - q: "Does the same happen with BoltGrab?"
    a: "Any download manager that relies on a browser extension can be affected by a browser update or a disabled extension. BoltGrab's extension works with Chrome, Edge and Brave and needs the BoltGrab app to be running, as the setup page explains."
---

Internet Download Manager normally pops up a download box when you click a file in your browser. When IDM is not showing in Chrome, Edge or Brave, or is not downloading automatically, the browser takes over and IDM never sees the file. The same checks cover "IDM not working in Chrome" and "IDM not working on YouTube", because the video button comes from the same extension. Here they are, from quickest to most involved.

## 1. IDM not showing in Chrome? Check that the extension is on

Browsers sometimes turn extensions off after an update or if they think an extension is damaged.

1. Open the extensions page: `chrome://extensions` in Chrome, `edge://extensions` in Edge, `brave://extensions` in Brave.
2. Find the IDM extension (named IDM Integration Module) and make sure its switch is on.
3. If you see a message that it was turned off, use the **Enable** or **Repair** option if the browser offers one, then restart the browser.

## 2. Allow it to read pages on all sites

The extension needs permission to see download links on pages. In the extension's details, check that site access is set to allow it on all sites. Without this it sees nothing on pages it is not allowed to read.

## 3. IDM not downloading automatically? Check the integration option

In IDM, open its options and check that browser integration is switched on for the browser you use. If you installed a new browser, it may not be on the list until you tick it. Automatic capture of clicked downloads relies on this setting together with the extension.

## IDM not working on YouTube or other video pages

If downloads from normal links work but the video button is missing on YouTube or another video site, go through the same checks: extension on, allowed on all sites, browser and IDM updated. Video sites change their players often, so a button can stop appearing until IDM publishes an update. If checks 1 to 5 do not help, IDM's support is the place to ask. If IDM stopped catching downloads because its trial ended, read [what to do when the IDM trial period is over](/blog/idm-trial-expired-what-to-do/).

## 4. Remove and reinstall the extension

Remove the extension, restart the browser, and install it again. Use the source IDM itself points to, or the extension file in IDM's install folder. Reports on the web store mention fake copies with similar names, so check the publisher before you install. [How to tell the real IDM from a fake](/blog/is-this-the-real-internet-download-manager-fake-idm-check/) shows what to look for.

## 5. Update your browser (and IDM)

A new browser version can break an older extension. A browser update can also fix a problem caused by an earlier one. Update the browser first. If the problem started right after an update, check whether IDM has a newer version as well.

## 6. Check for a cracked or patched copy

If the extension keeps being turned off or IDM closes by itself, see [the "fake serial number" message](/blog/idm-fake-serial-number-message-fix/). A patched copy is a known cause of odd behaviour.

## 7. Try the browser's own downloads for a moment

If you need a file right now, turn the extension off and let the browser download it. It will not split the file across connections, but you will have it.

## A note on extensions in general

Every download manager that works through a browser extension depends on it being on, up to date and allowed on the pages you visit. BoltGrab works the same way for Chrome, Edge and Brave. The extension hands each download to the app on your PC, so keep BoltGrab running (it can sit in the background). The [setup page](/setup/) has the steps, and [download link expired or 403 error](/blog/download-link-expired-403-error-fix/) explains what happens to files behind a sign-in.

If you are thinking about changing manager, see [how to move from IDM to BoltGrab](/switch-from-idm/) and the [fact-checked comparison](/compare/). BoltGrab is paid, with one lifetime license and no free trial.
