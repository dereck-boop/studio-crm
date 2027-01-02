# Quiethouse CRM for Mac

A Mac app around the live CRM at crm.quiet.house. It is the same CRM in its own window, plus:

- **Menu bar timer**: the running timer's time ticks in the menu bar, with **Stop timer** in its menu.
- **Alerts and Dock badge**: a Mac notification for each new booking request, lead, quote reply, payment or band message, and the unread count on the Dock icon. The menu bar menu lists the latest ones.
- **Shortcuts**: Go menu with ⌘1 Dashboard, ⌘2 Bookings, ⌘3 Projects, ⌘4 Invoices, ⌘5 Contacts, ⌘6 Time, ⌘7 Notifications, ⌘N New booking, ⌘[ / ⌘] back and forward, ⌘R reload, ⌘P print, ⇧⌘C copy page link, ⇧⌘O open page in browser.
- **Open at login**: tick it in the menu bar menu.
- Closing the window keeps the app running in the menu bar; click the Dock icon to bring it back. ⌘Q quits.
- Links to other sites (Stripe, review.quiet.house, Google, email links) and links that open a new tab open in your normal browser. CSV exports and backups save to Downloads.

- **Masters from WaveLab**: render a mastering job's masters into its Dropbox "03 Masters" folder and they go up to review.quiet.house on their own (see below).

All data stays on the server. Booking pages, pay links, Stripe and emails work exactly as before.

## Install

1. On GitHub, open **Actions > Mac app**, pick the latest green run, and download **Quiethouse-CRM-mac** under Artifacts. Unzip it to get the `.dmg`.
2. Open the `.dmg` and drag **Quiethouse CRM** into Applications.
3. The app isn't signed with an Apple Developer account yet, so the first time macOS blocks it. Open it once, then go to **System Settings > Privacy & Security**, scroll down, and click **Open Anyway**. After that it opens normally.
4. Sign in as usual. The app remembers the sign-in like a browser does.

The first time an alert arrives, macOS asks whether Quiethouse CRM may send notifications. Click Allow.

## Connecting Google, Instagram or YouTube

Those sign-in pages open in your browser, and finish in the browser, so connect them from crm.quiet.house in Safari or Chrome rather than in the app.

## Masters from WaveLab

Set it up once: menu bar icon (or the Go menu) > **Masters from WaveLab…**

1. **Choose folder…**: the Dropbox folder on this Mac that holds the artist folders the CRM makes for mastering jobs (the one named like `DROPBOX_ROOT`, `CLIENTS` unless you changed it). Files already in it are left alone.
2. **Review site password**: the password for review.quiet.house. The app signs in once to check it, then keeps it in the Mac Keychain. macOS may ask to allow Keychain access after an app update; click Always Allow.

Then, while the app is open and signed in to the CRM:

- In WaveLab, render into the job's `Artist / YYYY-MM Title / 03 Masters` folder. About a minute after the last file finishes, the app uploads the new WAV/AIFF/FLAC files to the review project with the order's title and artist (made if it isn't there yet). A file whose song is already on the review site (same name, ignoring track numbers, the artist, "master" and v2/rev3 tags) becomes its next version.
- It reuses the project's share link (no passcode, never expires) or makes one, and the CRM saves it on the order if the order has none yet.
- You get a notification: "Masters on the review site: …". It opens the order on the Mastering page with "Email the review link" ticked. Listen on the review site first, then press it. Nothing reaches the client before that.
- After the client presses Approve all, renders into the same folder are treated as finals: they aren't uploaded, and you get "Finals rendered … Ready to deliver" instead. **Deliver final masters** then sends the Dropbox link as before.
- A folder that no mastering order uses gets a Mac alert and is skipped. If an upload fails (wrong password, no internet), you get an alert and it tries again in 10 minutes.

## Building it yourself

Needs Node 22 and Rust (`rustup`). From this folder:

```sh
npm install
npm run dev               # opens the app against crm.quiet.house
npm run build:universal   # .dmg for Apple Silicon and Intel in src-tauri/target/universal-apple-darwin/release/bundle/dmg
```

`npm run icons` rebuilds the app icons from `icon-source.png` (the Quiethouse logo on a square).

## How it works

- `src-tauri/src/main.rs`: the window, menus, menu bar icon, alerts, downloads, open at login.
- `src-tauri/src/inject.js`: runs inside crm.quiet.house pages. Every 30 seconds it reads `/api/desktop/status` (unread notifications and the running timer, using the normal sign-in) and hands it to the app. It also routes new-tab links to the browser and makes Print work.
- `src-tauri/src/masters.rs`: Masters from WaveLab (folder watching, review-site sign-in, upload, share link). `cargo test` runs its tests.
- `offline/masters.html`: the Masters from WaveLab settings window.
- `src-tauri/capabilities/crm.json`: what crm.quiet.house may call (status, print, open in browser, and the three masters commands: list finished renders, upload them, set them aside). `capabilities/masters.json`: what the local settings window may call.
- `offline/index.html`: shown while crm.quiet.house can't be reached; it retries every 10 seconds.
- The CRM side is `app/api/desktop/status`, `app/api/desktop/timer` and `app/api/desktop/mastering` (which order a folder belongs to; saving the link and notifying you) in the main app.

To share the app with other people without the "Open Anyway" step, it needs signing and notarization with an Apple Developer account ($99 a year).
