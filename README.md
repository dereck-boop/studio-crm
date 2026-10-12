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

1. In Vercel, **Add New → Project** and import `dereck-boop/studio-crm`. Framework is detected as Next.js; leave build settings as they are (the `vercel-build` script runs `prisma migrate deploy` before `next build`, so the database schema updates on every deploy).
2. Before the first deploy finishes, open the project's **Storage** tab → **Create Database → Neon (Postgres)** and connect it to all environments. This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
3. In **Settings → Environment Variables** add:
   - `AUTH_SECRET`: a long random string (`openssl rand -hex 32`)
   - `APP_URL`: your site URL, e.g. `https://studio-crm.vercel.app` (or your custom domain)
   - `STUDIO_TIMEZONE`: e.g. `America/New_York`
4. **Redeploy**, then visit `/setup` to create your studio and owner login. Setup locks itself after the first account.

Optional: add a custom domain (e.g. `crm.yourstudio.com`) under **Settings → Domains**. Your public booking page is `/book/<studio-slug>`.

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

**Phase 2 — get paid and deliver**
- Quotes (from price list) → client accept link → invoice; custom invoices; milestone billing
- Stripe: Checkout pay links for invoices and booking deposits, webhooks recording payments
- Automated emails (templates already seeded): booking requested / confirmed / 24h reminder / changed / cancelled, invoice sent
- File storage (S3 / Cloudflare R2): upload mixes, versioned review links with waveform player and timestamped client comments, large final deliveries with download tracking and "hold until paid"
- Custom lead web forms with an embeddable one-line snippet

**Phase 3 — run the business**
- Time tracking (timers, billable hours onto invoices)
- Equipment: inventory with photos and serials, reserve on bookings with conflict warnings, barcode / phone-camera check in/out, damage log, bill gear
- Reports (lead sources, revenue by project / month, outstanding balances, room utilization, engineer hours) and a custom report builder
- Events, in-app notifications, Google Calendar sync
