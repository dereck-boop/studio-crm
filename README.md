# Studio CRM

A private, self-hosted business system for recording, mixing, mastering, podcast and rehearsal studios:
leads, contacts, projects, multi-room scheduling, online booking requests, quotes/invoices, Stripe deposits,
file delivery and review, time tracking and equipment.

**Stack:** Next.js 16 (App Router, server actions) · TypeScript · PostgreSQL + Prisma 6 · Tailwind CSS 4 · Recharts.
Auth is built in (bcrypt passwords, signed session cookie, roles Owner / Admin / Engineer / Assistant).
Every table carries a `studioId`, so one install can later host more than one studio.

## Run it locally

```bash
cp .env.example .env          # set DATABASE_URL and AUTH_SECRET (openssl rand -hex 32)
npm install
npx prisma migrate deploy     # create tables
npm run db:seed               # optional demo data: owner@example.com / studio-demo-pass
npm run dev                   # http://localhost:3000
```

Without seed data, the first visit to `/setup` creates your studio and owner account (it locks itself after that).

Set `STUDIO_TIMEZONE` (default `America/New_York`). Dates are stored in UTC and shown/entered in that zone.

## Deploy to Vercel

1. In Vercel, **Add New → Project** and import `dereck-boop/studio-crm`. Framework is detected as Next.js; leave build settings as they are (`scripts/vercel-build.sh` runs `prisma migrate deploy` before `next build`, so the database schema updates on every deploy).
2. Before the first deploy finishes, open the project's **Storage** tab → **Create Database → Neon (Postgres)** and connect it to all environments. This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
3. In **Settings → Environment Variables** add:
   - `AUTH_SECRET`: a long random string (`openssl rand -hex 32`)
   - `APP_URL`: your site URL, e.g. `https://studio-crm.vercel.app` (or your custom domain)
   - `STUDIO_TIMEZONE`: e.g. `America/New_York`
4. **Redeploy**, then visit `/setup` to create your studio and owner login. Setup locks itself after the first account.

### Turn on card payments (Stripe)

1. In the [Stripe dashboard](https://dashboard.stripe.com) copy your **secret key** (start with test mode: `sk_test_…`).
2. **Developers → Webhooks → Add endpoint**: URL `https://<your-site>/api/stripe/webhook`, events `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`. Copy its **signing secret** (`whsec_…`).
3. Add `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in Vercel → Environment Variables, then redeploy.

Invoice and deposit links then show a **Pay by card** button. Payments are recorded automatically, invoices flip to Paid, and paid deposits confirm their booking. Until the keys are set, you can still record cash / check / Venmo payments by hand.

### Turn on email (Resend)

1. Create a free account at [resend.com](https://resend.com). Under **Domains**, add your domain (e.g. `quiethouserecording.com`) and add the DNS records it shows you. Wait until it says **Verified**.
2. Under **API Keys**, create a key with sending access.
3. In Vercel → Environment Variables (Production) add:
   - `RESEND_API_KEY`: the key (`re_…`)
   - `EMAIL_FROM`: e.g. `Quiet House Recording <studio@quiethouserecording.com>` (must be on the verified domain)
   - `CRON_SECRET`: any long random string. Vercel uses it to run the daily reminders job.
4. Redeploy, then open **Administration → Emails** and click **Send me a test email**.

Client replies go to the studio email in **Studio Settings**, which also receives new-lead and booking-request alerts. Each automated email can be edited or turned off on the Emails page. Session reminders and to-do reminders go out each morning at 9am Eastern (`vercel.json`).

Optional: add a custom domain (e.g. `crm.yourstudio.com`) under **Settings → Domains**. Your public booking page is `/book/<studio-slug>`.

### Billing automation

- **Payment reminders**: the daily job emails clients N days before an invoice is due, on the due date, then every N days while it's overdue (max 8). Set the days in Studio Settings; pause them on any invoice.
- **Quote follow-up**: one nudge on a sent quote that hasn't been answered (3 days before it expires, or 5 days after sending).
- **Quote acceptance**: the client types their name and agrees to the terms and studio policies; the name, time and terms are saved on the quote. Unless turned off in Settings, the invoice is then created (deposit % applied at or above the no-deposit amount, never on mastering) and emailed straight away.
- **Deposits come off the final bill**: paid booking deposits are added as a "Deposit paid (INV-…)" credit line on the session's invoice, or the client's/project's next invoice.
- **Bill from the work**: "Create invoice for this session" on a booking, and "Invoice unbilled time" on a band/artist page. Billed sessions and time can't be billed twice. The daily job emails the studio about yesterday's sessions not invoiced yet.
- **Receipts and history**: clients see each payment on their invoice page, get a receipt for cash/check/Venmo payments you record, and a refund email when you refund in Stripe. Invoice and quote pages have a print / save-as-PDF button.
- **Client page** (`/c/<token>`): one private link per client with upcoming sessions, what's owed and paid, quotes and project progress. Linked from invoice and quote pages; send it from the contact page.
- **Reports**: who owes what and how late, payments by month and method, top clients and bands, and CSV exports of payments and invoices.

### Mastering orders

Mastering has no session to book, so it has its own front door and its own client page.

- **Request page** (`/master/<studio-slug>`): the client says how many songs, which formats (streaming, CD, vinyl, cassette), how many alternate versions and whether it's a rush. That makes the contact, a lead and a **draft quote** priced from your mastering rates, and emails you a link to it. Check it and click **Email to client**. The booking page (`/book/<studio-slug>`) no longer offers Mastering and points here instead.
- **Rates** (Studio → Mastering): price per song, an optional price for one-song jobs, an optional flat album price, alternates, vinyl / CD / cassette extras, the rush percentage, the turnaround wording and the standing notes that go on every mastering quote (revision rounds, replaced mixes).
- **After they accept**: the invoice is created and emailed as usual, using the **Mastering invoice with upload link** email. The job also gets a project, and with Dropbox connected, a folder and an upload link.
- **Order page** (`/m/<token>`, linked from that email and from the invoice): pay, list the songs in album order and mark the focus track, add references and notes, upload the mixes (or paste a Drive / Dropbox / WeTransfer link), then press **I've sent everything**. The client gets an email listing the files received. The song titles go onto the project.
- **Ready to master**: when the files are confirmed and the invoice is paid, you get one email with the Dropbox path, track order, focus track, formats, references and notes. Clients marked **trusted** (set automatically for anyone who has paid you before) don't wait for payment.
- **Work that arrives by email**: Studio → Mastering → **New order** makes the invoice straight from your rates (or a quote first), so producers who email you get the same upload page.

- **Review, approval and delivery**: when the masters are on the review site, paste the project link under **Send for review** on the order; the client gets it by email. When they press **Approve all** there, the order shows **Approved: deliver** and you get an email with the folder to render into. **Deliver final masters** emails the client a link to the job's `03 Masters` folder (or a link you paste), with a line for each format they ordered and your credit, and marks the project Delivered. The wrap-up email asking for the release date follows the next morning.

To hear about approvals, set `REVIEW_WEBHOOK_SECRET` in Vercel (any long random string) and, in the review server's `.env`, `APPROVAL_WEBHOOK_URL=https://<your-site>/api/review/approved` with the same string as `APPROVAL_WEBHOOK_SECRET`.

To have mixes land in your Dropbox:

1. At [dropbox.com/developers/apps](https://www.dropbox.com/developers/apps) click **Create app**: Scoped access, **Full Dropbox**. On the **Permissions** tab tick `files.metadata.read`, `files.content.write`, `file_requests.read`, `file_requests.write`, `sharing.read` and `sharing.write`, then **Submit**. (Permissions are fixed into the refresh token, so set them before step 3.)
2. Copy the **App key** and **App secret** from the Settings tab.
3. Get a refresh token (once). Open this in your browser, signed in to the studio's Dropbox, and click Allow; it shows a code:
   `https://www.dropbox.com/oauth2/authorize?client_id=APP_KEY&response_type=code&token_access_type=offline`
   Then in Terminal: `curl https://api.dropboxapi.com/oauth2/token -d code=THE_CODE -d grant_type=authorization_code -u APP_KEY:APP_SECRET` and copy `refresh_token` from the answer.
4. In Vercel → Environment Variables add `DROPBOX_APP_KEY`, `DROPBOX_APP_SECRET`, `DROPBOX_REFRESH_TOKEN` and, if your client folders aren't in `/CLIENTS`, `DROPBOX_ROOT`. Redeploy.

Each job then gets `/CLIENTS/<Artist>/<YYYY-MM Title>/` with `01 Source Mixes` (where uploads land), `02 Session`, `03 Masters` and `04 Docs`. Without Dropbox, order pages ask the client for their own link instead.

### Events and the calendar feed

- **Events** (CRM → Events): release dates, showcases, meetings, workshops, maintenance and closed days. All-day or timed, one day or several, optionally linked to a project (its page lists them under "Release dates & events"). They show as outlined chips on the Bookings calendar and in the next three weeks on the dashboard.
- **Closed days**: an event of kind "Closed" (or any event with "Studio is closed" ticked) stops the public booking page taking requests for those days, and staff bookings on them show a conflict you can override.
- **Calendar feed**: on the Events page an owner or admin clicks **Create calendar address**, then subscribes to it in Google Calendar (Other calendars → From URL) or Apple Calendar. It includes bookings (90 days back, about a year ahead) and events. **New address** revokes the old one.

### Running the business side

- **Backups**: every Monday the daily job emails each owner a full backup (`.json.gz`, without receipt photos). **Settings → Download everything** gets a complete copy any time, photos included. Passwords, two-step keys and the Google connection are never in a backup.
- **Expenses and profit** (Financials → Expenses): log spending with a receipt photo, mark monthly bills to repeat, tie costs to a project (its page shows profit). Stripe's card fees are recorded automatically.
- **Tax time** (Reports → Tax time): the year's income, spending by Schedule C line, profit, the tax set-aside, who needs a 1099-NEC (with W-9 tracking), and CSVs for your accountant or QuickBooks / Wave / Xero.
- **Cancellations and no-shows**: "Cancel" on a booking applies your policy from Settings (late-cancel hours and fee %, no-show fee %): keep the deposit, invoice the rest, or let it go, with the client email shown first. Contact and booking pages show each client's cancel / no-show / reschedule history.
- **Business deadlines** (Financials → Business Deadlines): estimated taxes, 1099s, insurance, licenses and renewals with email reminders before each one; repeating ones roll forward when marked done.
- **Recording agreement** (Administration → Agreement): write it once, send it for an online signature (typed name, time and IP saved), optionally automatically when a session is confirmed. Off until you turn it on in Settings.
- **Credits and split sheets**: on each song, who played and engineered (copy-ready for distributors) and a songwriter split sheet each writer signs from their own link.
- **Follow-ups**: a wrap-up email (with your review link) after a project is delivered, a release check-in, a "past clients to check in with" list and Repeat business report (with where clients came from).
- **Pre-session questionnaire**: sent when a session is confirmed (on by default); answers show on the booking.
- **Session files**: on each project, where the files are archived and how long you keep them; clients are emailed before files are cleared.
- **Packages and gift cards** (Financials → Packages & Gift Cards): sell prepaid days (used one per booking, credited on the session invoice) or gift cards (applied on any invoice by code, printable page at `/gift/<code>`).
- **Money outlook** (dashboard and Reports): the next three months of expected income, usual spending and tax set-aside.
- **Two-step login**: each person turns it on under their name (bottom left) with any authenticator app; 10 backup codes; an owner can reset someone who lost their phone (Administration → Team).
- **Gear**: reserve items on a booking (clash-checked; rentals billed at the item's daily rate), check items out and in on the Scan page with a USB/Bluetooth scanner, a phone camera, or the QR label (Equipment → Print labels), and log damage and repairs (as an expense, and billed to the client if they caused it).

### Google Calendar sync (optional)

Holds and confirmed sessions go onto the owner's Google Calendar, and busy times already there warn about clashes and show on Bookings.

1. Go to [console.cloud.google.com](https://console.cloud.google.com), create a project (e.g. "Studio CRM").
2. **APIs & Services → Library**: enable **Google Calendar API**.
3. **APIs & Services → OAuth consent screen**: External; app name and your email; add the scopes `openid`, `email` and `.../auth/calendar.events`. Then **Publish app** so it's "In production" (in "Testing", Google disconnects it every 7 days). Google will show an "unverified app" warning when you connect; click Advanced → continue, since it's your own app.
4. **APIs & Services → Credentials → Create credentials → OAuth client ID**: Web application; **Authorized redirect URI** `https://<your-site>/api/google/callback` (Settings shows the exact address).
5. Add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in Vercel → Environment Variables (Production), redeploy, then **Settings → Google Calendar → Connect**.

### Growth: content, social, newsletter, releases, sync (optional keys)

Everything under **Growth** in the sidebar works without extra keys; these turn on the automatic parts. Fill in **Growth Settings** first (brand voice, content pillars, posts per week, bio and store intros).

- **AI drafts** (`ANTHROPIC_API_KEY`, from [console.anthropic.com](https://console.anthropic.com)): drafts captions, hooks and hashtags in your voice, suggests ideas from recent projects, and drafts newsletters. A few cents per draft.
- **Instagram stats and posting** (`INSTAGRAM_APP_ID`, `INSTAGRAM_APP_SECRET`): needs an Instagram Business or Creator account. At [developers.facebook.com](https://developers.facebook.com) create an app (type Business), add **Instagram → API setup with Instagram login**, add the permissions `instagram_business_basic`, `instagram_business_manage_insights` and `instagram_business_content_publish`, set the redirect URL to `https://<your-site>/api/instagram/callback`, and add yourself as an Instagram tester (Roles). Then **Growth Settings → Connect Instagram**. The token refreshes itself.
- **YouTube stats**: uses the same Google keys as Calendar sync. Enable **YouTube Data API v3** in the Google project, add the scope `.../auth/youtube.readonly` and the redirect URI `https://<your-site>/api/youtube/callback`, then **Growth Settings → Connect YouTube**.
- **TikTok, YouTube Shorts, Facebook and others** (`AYRSHARE_API_KEY`, optional, paid): posts through [Ayrshare](https://www.ayrshare.com). Without it, posts due that day come in the morning email with the caption ready to paste.
- **Tracked links**: `/go/<name>` counts clicks and credits the booking requests, web forms, clients and payments that follow within 30 days. The link-in-bio page is `/bio/<studio>`, the Work page `/work/<studio>`, and each client's referral link `/r/<code>`.
- **Newsletter**: sends through Resend in batches with an unsubscribe link; people who unsubscribe never get newsletters again (invoices and booking emails still go out).
- The morning email lists posts due, release steps and sync follow-ups; the Monday summary (tick it in Growth Settings) covers money, sessions, posts, inquiries and goals.

### Safety and alerts

- **Error alerts:** when something fails on the live site (a page, a card payment follow-up, the daily job) the studio email gets one alert per problem per 30 minutes. Set `ALERT_EMAIL` to send them somewhere else.
- **Spam protection on /book and web forms:** each email address can send 3 requests a day and each visitor 5 an hour. For an extra invisible "are you a person" check, create a free Cloudflare Turnstile widget (dash.cloudflare.com > Turnstile > Add widget, hostname `crm.quiet.house`, mode Invisible/Managed) and add `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` in Vercel.
- **Sign-in:** 5 wrong passwords or codes in a row pause sign-in for that account for 15 minutes. Account > Sign out everywhere ends every session; changing your password signs out your other devices.
- **Team roles:** money pages (quotes, invoices, expenses, packages, reports, Tax Time, royalties) are for Owner and Admin only.
- **Daily job:** runs at 13:00 UTC, with a catch-up run at 21:00 UTC that retries any client email that failed in the morning.
- **Checks:** `npm run typecheck`, `npm run lint` and `npm test` (they also run on every pull request).

### Restore from a backup

Into a new, empty Postgres database:

```bash
DATABASE_URL="postgresql://…" npx prisma migrate deploy
DATABASE_URL="postgresql://…" npx tsx scripts/restore-backup.ts quiethouse-backup-2026-10-26.json.gz
```

It prints a temporary password for everyone; change it after signing in. Two-step login and the Google connection need setting up again. Then point `DATABASE_URL` in Vercel at the new database and redeploy.

## What's built (phase 1)

| Area | Status |
| --- | --- |
| Login, first-run setup, roles, team management | ✅ |
| Sonido-style navigation (Overview, CRM, Studio, Financials, Administration, Settings), mobile menu | ✅ |
| **Leads**: pipeline board + list, stages, owner, source, budget, band/group, notes log, to-dos, one-click convert to project (creates contact, carries to-dos over) | ✅ |
| **Contacts / Artists & Groups / Companies**: records, members, project + booking + invoice history, conversation log, to-dos | ✅ |
| **Projects**: status, milestones (with optional bill amounts), songs moving through Pre-pro → Done, sessions, budget vs invoiced, booked vs tracked hours, notes, to-dos | ✅ |
| **Bookings**: multi-room day view and week view, click-to-book, session types, engineer assignment, room + engineer conflict detection, recurring sessions (daily / weekly / biweekly / monthly), holds vs confirmed, deposit amount + paid flag | ✅ |
| **Online booking requests**: public page at `/book/<studio-slug>` with packages, rooms and rates; requests land on the calendar for accept / decline and auto-calculate the deposit | ✅ |
| **To-Dos**: global "mine / everyone" view, due dates, reminders field, priorities, linked to leads / contacts / projects | ✅ |
| **Dashboard**: sales pipeline + conversion rate, open / past-due invoices, money received, monthly revenue chart (payments, invoices, quotes), today's bookings, message board, my to-dos, activity feed | ✅ |
| Rooms admin (rates, colors), studio settings (prefixes, deposit %, tax) | ✅ |

## Roadmap

The database already models every module below; these phases add the screens and integrations.

**Phase 2a — get paid ✅**
- Price list (also powers booking-page packages), quotes with a client accept link, quote → invoice
- Invoices with tax, discounts, partial and manual payments, overdue tracking, void
- Milestone billing from projects, deposit invoices from bookings
- Stripe Checkout pay links, webhook-recorded payments and refunds, paid deposits auto-confirm bookings

**Phase 2b — automate ✅**
- Automated, editable emails: booking requested / confirmed / day-before reminder / changed / cancelled, deposit request, quote, invoice, card payment receipt, web form auto-reply; studio alerts for new leads, booking requests and payments; daily to-do reminder emails
- Web forms: build questions, choose where each answer lands on the lead, share a link or embed with a self-resizing snippet
- File review and delivery stay in the studio's own review site (review.quiet.house), linked from the sidebar

**Phase 3 — run the business**
- ✅ Time tracking: timers per band/artist, manual time, unbilled time onto invoices
- ✅ Equipment inventory: serials, purchase price and current value, location, status, insurance CSV
- ✅ Money reports: who owes what and how late, payments by month and method, top clients and bands, CSV exports
- ✅ Events: release dates, showcases, meetings, workshops and closed days, on the Bookings calendar, dashboard and project pages; closed days block online requests and warn on new bookings
- ✅ In-app notifications (bell in the sidebar) for booking requests, new leads, quote replies and card payments
- ✅ Calendar feed: subscribe in Google or Apple Calendar to see bookings and events (read-only, refreshes on the calendar app's schedule)
- ✅ Gear reservations on bookings, barcode / QR check in and out, damage and repair log
- ✅ Two-way Google Calendar sync
- ✅ Business admin: backups, expenses and profit, tax pack and 1099s, cancellation policy, business deadlines, recording agreement, credits and split sheets, follow-ups, pre-session questionnaire, file archive tracking, packages and gift cards, money outlook, two-step login
- Not built yet: room-utilization / engineer-hours reports, a custom report builder
