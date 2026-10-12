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

## Deploy

Any Node host with Postgres works. Two easy options:

- **Vercel + Neon/Supabase Postgres:** import the repo, add `DATABASE_URL`, `AUTH_SECRET`, `APP_URL`, `STUDIO_TIMEZONE`, and set the build command to `prisma migrate deploy && next build`.
- **Railway / Render / Fly:** one web service plus a managed Postgres; same env vars; start command `npm start`.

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
