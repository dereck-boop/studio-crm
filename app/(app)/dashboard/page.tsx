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

  return (
    <>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl leading-tight">Welcome back, {user.name.split(" ")[0]}</h1>
          <p className="text-sm text-gray-500">{format(now, "EEEE, MMMM d, yyyy")}</p>
        </div>
        <div className="flex overflow-hidden rounded-md border border-gray-300 bg-white text-sm">
          {(Object.keys(RANGES) as Range[]).map((r) => (
            <Link key={r} href={`/dashboard?range=${r}`} className={`px-3 py-2 ${r === range ? "bg-brand-600 text-white" : "hover:bg-gray-50"}`}>{RANGES[r]}</Link>
          ))}
        </div>
      </div>

      <h2 className="section-title">Sales pipeline</h2>
      <div className="card mb-6 p-6">
        <div className="grid grid-cols-3 gap-4">
          <Link href="/leads" className="block"><div className="font-display text-4xl">{active}</div><div className="text-sm text-gray-500">Active leads</div></Link>
          <div><div className="font-display text-4xl">{converted}</div><div className="text-sm text-gray-500">Converted</div></div>
          <div><div className="font-display text-4xl">{lost}</div><div className="text-sm text-gray-500">Closed / lost</div></div>
        </div>
        <div className="mt-5 flex h-2 overflow-hidden rounded-full bg-gray-200">
          <div className="bg-sky-400" style={{ width: `${pipelineTotal ? (active / pipelineTotal) * 100 : 0}%` }} />
          <div className="bg-emerald-500" style={{ width: `${pipelineTotal ? (converted / pipelineTotal) * 100 : 0}%` }} />
        </div>
        <div className="mt-2 flex justify-between text-xs text-gray-500"><span>{active} in pipeline</span><span>{rate}% conversion rate {RANGES[range].toLowerCase()}</span></div>
      </div>

      {/* Money is for owners and admins; engineers and assistants see the schedule and to-dos. */}
      {canSeeMoney(user.role) && (<>
      <h2 className="section-title">Money</h2>
      <div className="mb-6 grid gap-4 md:grid-cols-3">
        <div className="card p-5">
          <div className="text-sm text-gray-500">Open invoices</div>
          <div className="mt-1 font-display text-3xl">{openInv._count} <span className="text-base font-normal text-gray-500">· {money(openBalance)}</span></div>
          <Link href="/invoices" className="mt-2 inline-block text-sm link">View all →</Link>
        </div>
        <div className="card p-5">
          <div className="flex items-center gap-1.5 text-sm text-gray-500"><AlertTriangle className="h-4 w-4" />Past due</div>
          <div className={`mt-1 font-display text-3xl ${pastDue._count ? "text-red-600" : ""}`}>{pastDue._count ? money(pastDueBalance) : "—"}</div>
          <Link href="/invoices" className="mt-2 inline-block text-sm link">{pastDue._count ? `${pastDue._count} overdue →` : "All clear →"}</Link>
        </div>
        <div className="card p-5">
          <div className="text-sm text-gray-500">Received {RANGES[range].toLowerCase()}</div>
          <div className="mt-1 font-display text-3xl">{money((received._sum.amount ?? 0) - (received._sum.refundedAmount ?? 0))}</div>
          <Link href="/invoices" className="mt-2 inline-block text-sm link">{received._sum.amount ? "View payments →" : "No payments yet →"}</Link>
        </div>
      </div>

      <Card
        className="mb-6"
        title="Monthly revenue"
        actions={
          <div className="flex gap-1 text-sm">
            <Link href={`/dashboard?range=${range}&year=${year - 1}`} className="btn-secondary btn-sm">‹</Link>
            <span className="px-2 py-1 font-medium">{year}</span>
            <Link href={`/dashboard?range=${range}&year=${year + 1}`} className="btn-secondary btn-sm">›</Link>
          </div>
        }
      >
        <RevenueChart data={months} />
      </Card>

      <div className="mb-6"><MoneyOutlook outlook={outlook} compact /></div>

      {goals.rows.length > 0 && (
        <Card className="mb-6" title={`${format(now, "MMMM")} goals`} actions={<Link href="/goals" className="text-sm link">Goals →</Link>}>
          <GoalBars rows={goals.rows} elapsed={goals.elapsed} />
        </Card>
      )}

      </>)}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Today's bookings" actions={<Link href="/bookings?view=day" className="text-sm link">Calendar →</Link>}>
          {today.length === 0 ? <p className="text-sm text-gray-500">No bookings today.</p> : (
            <ul className="divide-y divide-gray-100">
              {today.map((b) => (
                <li key={b.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <span className="h-8 w-1 rounded" style={{ background: b.room.color }} />
                  <div className="flex-1">
                    <Link href={`/bookings/${b.id}`} className="font-medium link">{b.title}</Link>
                    <div className="text-xs text-gray-500">{b.timeTbd ? "Hours not set" : `${fmtTime(b.startsAt)}–${fmtTime(b.endsAt)}`} · {b.room.name}{b.engineer && ` · ${b.engineer.name}`}{b.contact && ` · ${fullName(b.contact)}`}</div>
                  </div>
                  <Badge tone={bookingTone[b.status]}>{b.status.toLowerCase()}</Badge>
                </li>
              ))}
            </ul>
          )}
          {comingUp.length > 0 && (
            <div className="mt-4 border-t border-gray-100 pt-3">
              <div className="mb-1 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-gray-500">
                Events, next 3 weeks <Link href="/events" className="normal-case tracking-normal link">All →</Link>
              </div>
              <ul className="space-y-1 text-sm">
                {comingUp.slice(0, 6).map((e) => (
                  <li key={e.id} className="flex items-center gap-2">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: eventColor(e.kind) }} />
                    <Link href={`/events/${e.id}`} className="link">{e.title}</Link>
                    <span className="text-xs text-gray-500">{eventWhen(e)}{e.closed && " · studio closed"}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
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
