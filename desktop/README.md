# Quiethouse CRM for Mac

A Mac app around the live CRM at crm.quiet.house. It is the same CRM in its own window, plus:

- **Menu bar timer**: the running timer's time ticks in the menu bar, with **Stop timer** in its menu.
- **Alerts and Dock badge**: a Mac notification for each new booking request, lead, quote reply, payment or band message, and the unread count on the Dock icon. The menu bar menu lists the latest ones.
- **Shortcuts**: Go menu with ⌘1 Dashboard, ⌘2 Bookings, ⌘3 Projects, ⌘4 Invoices, ⌘5 Contacts, ⌘6 Time, ⌘7 Notifications, ⌘N New booking, ⌘[ / ⌘] back and forward, ⌘R reload, ⌘P print, ⇧⌘C copy page link, ⇧⌘O open page in browser.
- **Open at login**: tick it in the menu bar menu.
- Closing the window keeps the app running in the menu bar; click the Dock icon to bring it back. ⌘Q quits.
- Links to other sites (Stripe, review.quiet.house, Google, email links) and links that open a new tab open in your normal browser. CSV exports and backups save to Downloads.

All data stays on the server. Booking pages, pay links, Stripe and emails work exactly as before.

## Install

1. On GitHub, open **Actions > Mac app**, pick the latest green run, and download **Quiethouse-CRM-mac** under Artifacts. Unzip it to get the `.dmg`.
2. Open the `.dmg` and drag **Quiethouse CRM** into Applications.
3. The app isn't signed with an Apple Developer account yet, so the first time macOS blocks it. Open it once, then go to **System Settings > Privacy & Security**, scroll down, and click **Open Anyway**. After that it opens normally.
4. Sign in as usual. The app remembers the sign-in like a browser does.

The first time an alert arrives, macOS asks whether Quiethouse CRM may send notifications. Click Allow.

## Connecting Google, Instagram or YouTube

Those sign-in pages open in your browser, and finish in the browser, so connect them from crm.quiet.house in Safari or Chrome rather than in the app.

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
- `src-tauri/capabilities/crm.json`: crm.quiet.house may call only the app's three commands (status, print, open in browser).
- `offline/index.html`: shown while crm.quiet.house can't be reached; it retries every 10 seconds.
- The CRM side is `app/api/desktop/status` and `app/api/desktop/timer` in the main app.

To share the app with other people without the "Open Anyway" step, it needs signing and notarization with an Apple Developer account ($99 a year).
