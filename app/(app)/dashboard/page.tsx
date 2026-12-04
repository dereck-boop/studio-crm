import Link from "next/link";
import { MoneyOutlook } from "@/components/MoneyOutlook";
import { moneyOutlook } from "@/lib/outlook";
import { addDays, startOfMonth, startOfWeek, startOfYear } from "date-fns";
import { AlertTriangle } from "lucide-react";
import { db } from "@/lib/db";
import { canSeeMoney, requireUser } from "@/lib/auth";
import { ago, fmtTime, format, fullName, inTz, money, parseLocal } from "@/lib/format";
import { bookingTone, INACTIVE_BOOKING } from "@/lib/status";
import { eventColor, eventsBetween, eventWhen } from "@/lib/events";
import { RevenueChart, type RevenuePoint } from "@/components/RevenueChart";
import { winBackList } from "@/lib/followUps";
import { Badge, Card } from "@/components/ui";
import { postMessage } from "./actions";
import { monthProgress } from "@/lib/goals";
import { GoalBars } from "@/components/GoalBars";

const RANGES = { week: "This week", month: "This month", year: "This year" } as const;
type Range = keyof typeof RANGES;

export const metadata = { title: "Dashboard" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ range?: string; year?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const range: Range = sp.range && sp.range in RANGES ? (sp.range as Range) : "week";
  const now = inTz(Date.now());
  const from = range === "week" ? startOfWeek(now, { weekStartsOn: 1 }) : range === "month" ? startOfMonth(now) : startOfYear(now);
  const year = Number(sp.year) || now.getFullYear();
  const yearStart = parseLocal(`${year}-01-01`)!;
  const yearEnd = parseLocal(`${year + 1}-01-01`)!;
  const todayStart = inTz(now.getTime());
  todayStart.setHours(0, 0, 0, 0);
  const sid = user.studioId;

  const [active, converted, lost, openInv, pastDue, received, yrPayments, yrInvoices, yrQuotes, today, tasks, messages, activity, comingUp] = await Promise.all([
    db.lead.count({ where: { studioId: sid, status: { notIn: ["WON", "LOST"] } } }),
    db.lead.count({ where: { studioId: sid, status: "WON", convertedAt: { gte: from } } }),
    db.lead.count({ where: { studioId: sid, status: "LOST", updatedAt: { gte: from } } }),
    db.invoice.aggregate({ where: { studioId: sid, status: { in: ["SENT", "PARTIAL"] } }, _count: true, _sum: { total: true, amountPaid: true } }),
    db.invoice.aggregate({ where: { studioId: sid, status: { in: ["SENT", "PARTIAL"] }, dueDate: { lt: now } }, _count: true, _sum: { total: true, amountPaid: true } }),
    db.payment.aggregate({ where: { studioId: sid, receivedAt: { gte: from } }, _sum: { amount: true, refundedAmount: true } }),
    db.payment.findMany({ where: { studioId: sid, receivedAt: { gte: yearStart, lt: yearEnd } }, select: { amount: true, refundedAmount: true, receivedAt: true } }),
    db.invoice.findMany({ where: { studioId: sid, status: { not: "VOID" }, issueDate: { gte: yearStart, lt: yearEnd } }, select: { total: true, issueDate: true } }),
    db.quote.findMany({ where: { studioId: sid, issueDate: { gte: yearStart, lt: yearEnd } }, include: { items: true } }),
    db.booking.findMany({
      where: { studioId: sid, startsAt: { lt: addDays(todayStart, 1) }, endsAt: { gt: todayStart }, status: { notIn: INACTIVE_BOOKING } },
      orderBy: { startsAt: "asc" },
      include: { room: true, contact: true, engineer: true },
    }),
    db.task.findMany({ where: { studioId: sid, assigneeId: user.id, status: { not: "DONE" } }, orderBy: { dueDate: { sort: "asc", nulls: "last" } }, take: 6 }),
    db.boardMessage.findMany({ where: { studioId: sid }, orderBy: { createdAt: "desc" }, take: 8, include: { user: true } }),
    db.activity.findMany({ where: { studioId: sid }, orderBy: { createdAt: "desc" }, take: 8, include: { user: true } }),
    eventsBetween(sid, todayStart, addDays(todayStart, 21)),
  ]);

  const [deadlines, winBack, outlook, goals] = await Promise.all([
    db.deadline.findMany({ where: { studioId: sid, dueDate: { lt: addDays(todayStart, 30) } }, orderBy: { dueDate: "asc" }, take: 5 }),
    winBackList(sid, 6),
    moneyOutlook(sid),
    monthProgress(user.studio),
  ]);

  const months: RevenuePoint[] = Array.from({ length: 12 }, (_, m) => ({ month: format(new Date(Date.UTC(year, m, 15)), "MMM"), payments: 0, invoices: 0, quotes: 0 }));
  const bucket = (d: Date) => months[inTz(d).getMonth()]!;
  yrPayments.forEach((p) => (bucket(p.receivedAt).payments += (p.amount - p.refundedAmount) / 100));
  yrInvoices.forEach((i) => (bucket(i.issueDate).invoices += i.total / 100));
  yrQuotes.forEach((q) => (bucket(q.issueDate).quotes += q.items.reduce((s, it) => s + Number(it.quantity) * it.unitPrice, 0) / 100));

  const openBalance = (openInv._sum.total ?? 0) - (openInv._sum.amountPaid ?? 0);
  const pastDueBalance = (pastDue._sum.total ?? 0) - (pastDue._sum.amountPaid ?? 0);
  const decided = converted + lost;
  const rate = decided ? Math.round((converted / decided) * 100) : 0;
  const pipelineTotal = active + converted + lost;

  const seesMoney = canSeeMoney(user.role);
  const todayCard = (
    <Card title="Today" actions={<Link href="/bookings?view=day" className="text-sm link">Calendar →</Link>}>
      {today.length === 0 ? <p className="text-sm text-gray-500">No bookings today.</p> : (
        <ul className="space-y-4">
          {today.map((b) => (
            <li key={b.id} className="flex gap-3.5 text-sm">
              <div className="w-[66px] shrink-0 whitespace-nowrap pt-0.5 font-serif text-[13.5px] italic leading-[1.5] text-gray-600">
                {b.timeTbd ? "hours tbd" : <>{fmtTime(b.startsAt)}<br />{fmtTime(b.endsAt)}</>}
              </div>
              <div className="min-w-0 flex-1 border border-l-4 border-gray-300 bg-hover px-2.5 py-1.5" style={{ borderLeftColor: b.room.color }}>
                <div className="flex items-start gap-2">
                  <Link href={`/bookings/${b.id}`} className="font-bold hover:underline">{b.title}</Link>
                  <span className="ml-auto"><Badge tone={bookingTone[b.status]}>{b.status.toLowerCase()}</Badge></span>
                </div>
                <div className="text-[13px] text-gray-600">{b.room.name}{b.engineer && ` · ${b.engineer.name}`}{b.contact && ` · ${fullName(b.contact)}`}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {comingUp.length > 0 && (
        <div className="mt-5 border-t border-dashed border-gray-200 pt-4">
          <div className="mb-2 flex items-center justify-between text-[12px] text-gray-500">
            Events, next 3 weeks <Link href="/events" className="hover:text-black">all →</Link>
          </div>
          <ul className="space-y-1.5 text-sm">
            {comingUp.slice(0, 6).map((e) => (
              <li key={e.id} className="flex items-center gap-2">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: eventColor(e.kind) }} />
                <Link href={`/events/${e.id}`} className="link">{e.title}</Link>
                <span className="text-[12px] text-gray-500">{eventWhen(e)}{e.closed && " · closed"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );

  return (
    <>
      <section aria-label="At a glance" className={`sheet-head mb-5 ${seesMoney ? "lg:grid-cols-[1.4fr_repeat(4,1fr)]" : "lg:grid-cols-[1.4fr_1fr]"}`}>
        <div className="border-t first:border-t-0 lg:border-l lg:border-t-0 lg:first:border-l-0">
          <span className="k">{user.studio.name}</span>
          <span className="v title">{format(now, "MMMM yyyy")}</span>
          <span className="s">
            {format(now, "EEEE 'the' do")}. Welcome back, {user.name.split(" ")[0]}.{" "}
            {today.length === 0 ? "Nothing booked today." : `${today.length} session${today.length === 1 ? "" : "s"} today.`}
          </span>
        </div>
        {seesMoney && (<>
          <Link href="/invoices" className="border-t first:border-t-0 lg:border-l lg:border-t-0 lg:first:border-l-0 hover:bg-hover">
            <span className="k">Received {RANGES[range].toLowerCase()}</span>
            <span className="v">{money((received._sum.amount ?? 0) - (received._sum.refundedAmount ?? 0))}</span>
            <span className="s">{received._sum.amount ? "view payments →" : "no payments yet"}</span>
          </Link>
          <Link href="/invoices" className="border-t first:border-t-0 lg:border-l lg:border-t-0 lg:first:border-l-0 hover:bg-hover">
            <span className="k">Waiting to be paid</span>
            <span className="v">{money(openBalance)}</span>
            <span className="s">{openInv._count} open invoice{openInv._count === 1 ? "" : "s"} →</span>
          </Link>
          <Link href="/invoices" className="border-t first:border-t-0 lg:border-l lg:border-t-0 lg:first:border-l-0 hover:bg-hover">
            <span className="k flex items-center gap-1"><AlertTriangle className="h-3 w-3" />Past due</span>
            <span className={`v ${pastDue._count ? "!text-ember-text" : ""}`}>{pastDue._count ? money(pastDueBalance) : "—"}</span>
            <span className={`s ${pastDue._count ? "!text-ember-text" : ""}`}>{pastDue._count ? `${pastDue._count} overdue →` : "all clear"}</span>
          </Link>
        </>)}
        <Link href="/leads" className="border-t first:border-t-0 lg:border-l lg:border-t-0 lg:first:border-l-0 hover:bg-hover">
          <span className="k">Active leads</span>
          <span className="v">{active}</span>
          <span className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-gray-200">
            <span className="bg-gray-600" style={{ width: `${pipelineTotal ? (active / pipelineTotal) * 100 : 0}%` }} />
            <span className="bg-mark" style={{ width: `${pipelineTotal ? (converted / pipelineTotal) * 100 : 0}%` }} />
          </span>
          <span className="s">{converted} won · {lost} lost · {rate}% {RANGES[range].toLowerCase()}</span>
        </Link>
      </section>

      <div className="mb-3.5 flex flex-wrap items-center gap-2.5">
        <h2 className="text-[22px] leading-tight">Dashboard</h2>
        <span className="flex-1" />
        {(Object.keys(RANGES) as Range[]).map((r) => (
          <Link key={r} href={`/dashboard?range=${r}`} aria-current={r === range ? "page" : undefined} className={r === range ? "btn-primary" : "btn-secondary"}>{RANGES[r]}</Link>
        ))}
        <Link href="/bookings/new" className="btn-primary">+ New booking</Link>
      </div>

      {seesMoney && (<>
      <div className="mb-3.5 grid gap-3.5 lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <Card
          title="Monthly revenue"
          actions={
            <div className="flex items-center gap-1 text-sm">
              <Link href={`/dashboard?range=${range}&year=${year - 1}`} className="btn-secondary btn-sm" aria-label="Previous year">‹</Link>
              <span className="px-2 font-serif text-[15px] italic">{year}</span>
              <Link href={`/dashboard?range=${range}&year=${year + 1}`} className="btn-secondary btn-sm" aria-label="Next year">›</Link>
            </div>
          }
        >
          <RevenueChart data={months} />
        </Card>
        {todayCard}
      </div>

      <div className="mb-3.5"><MoneyOutlook outlook={outlook} compact /></div>

      {goals.rows.length > 0 && (
        <Card className="mb-3.5" title={`${format(now, "MMMM")} goals`} actions={<Link href="/goals" className="text-sm link">Goals →</Link>}>
          <GoalBars rows={goals.rows} elapsed={goals.elapsed} />
        </Card>
      )}

      </>)}

      <div className="grid gap-3.5 lg:grid-cols-2">
        {!seesMoney && todayCard}
        <Card title="Message board">
          <form action={postMessage} className="mb-4 flex gap-2">
            <input aria-label="Share something with the team" name="body" required placeholder="Share something with the team" className="input" />
            <button className="btn-primary">Post</button>
          </form>
          <ul className="space-y-3">
            {messages.map((m) => (
              <li key={m.id} className="text-sm"><span className="font-medium">{m.user.name}</span> <span className="text-xs text-gray-400">{ago(m.createdAt)}</span><p className="text-gray-700">{m.body}</p></li>
            ))}
          </ul>
        </Card>
        <Card title="My to-dos" actions={<Link href="/tasks" className="text-sm link">All →</Link>}>
          {tasks.length === 0 ? <p className="text-sm text-gray-500">Nothing assigned to you.</p> : (
            <ul className="space-y-1.5 text-sm">
              {tasks.map((t) => (
                <li key={t.id} className="flex justify-between"><span>{t.title}</span><span className={`text-xs ${t.dueDate && t.dueDate < now ? "text-red-600" : "text-gray-500"}`}>{t.dueDate ? format(t.dueDate, "MMM d") : ""}</span></li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Business deadlines" actions={<Link href="/deadlines" className="text-sm link">All →</Link>}>
          {deadlines.length === 0 ? <p className="text-sm text-gray-500">Nothing due in the next 30 days.</p> : (
            <ul className="space-y-1.5 text-sm">
              {deadlines.map((d) => (
                <li key={d.id} className="flex justify-between gap-3"><Link href="/deadlines" className="link">{d.title}</Link><span className={`shrink-0 text-xs ${d.dueDate < todayStart ? "text-red-600" : "text-gray-500"}`}>{format(d.dueDate, "MMM d")}</span></li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Past clients to check in with" actions={<Link href="/reports/clients" className="text-sm link">All →</Link>}>
          {winBack.length === 0 ? <p className="text-sm text-gray-500">Everyone who&apos;s paid you has been around in the last 6 months.</p> : (
            <ul className="space-y-1.5 text-sm">
              {winBack.slice(0, 5).map((c) => (
                <li key={c.id} className="flex justify-between gap-3"><Link href={`/contacts/${c.id}`} className="link">{c.name}</Link><span className="shrink-0 text-xs text-gray-500">{money(c.lifetime)} · last {format(c.lastSeen, "MMM yyyy")}</span></li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Recent activity">
          {activity.length === 0 ? <p className="text-sm text-gray-500">No activity yet.</p> : (
            <ul className="space-y-2 text-sm">
              {activity.map((a) => <li key={a.id}>{activityHref(a) ? <Link href={activityHref(a)!} className="text-gray-800 hover:text-brand-700 hover:underline">{a.summary}</Link> : <span className="text-gray-800">{a.summary}</span>} <span className="text-xs text-gray-400">· {a.user?.name ?? "Web"} · {ago(a.createdAt)}</span></li>)}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

const ACTIVITY_ROUTES: Record<string, string> = {
  lead: "leads", contact: "contacts", company: "companies", artist: "artists", project: "projects",
  booking: "bookings", quote: "quotes", invoice: "invoices", event: "events",
};

/** Where a Recent activity line should link, or null when the record type has no page. */
function activityHref(a: { entityType: string; entityId: string }) {
  const base = ACTIVITY_ROUTES[a.entityType];
  return base ? `/${base}/${a.entityId}` : null;
}
