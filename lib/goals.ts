import { addDays, startOfMonth } from "date-fns";
import { db } from "./db";
import { inTz } from "./format";

export const GOAL_FIELDS = [
  { key: "revenue", label: "Money in", money: true },
  { key: "bookedDays", label: "Days booked" },
  { key: "newClients", label: "New paying clients" },
  { key: "posts", label: "Posts" },
  { key: "followers", label: "New followers" },
] as const;
export type GoalKey = (typeof GOAL_FIELDS)[number]["key"];

export function goalsOf(s: { goals: unknown }): Partial<Record<GoalKey, number>> {
  const g = s.goals;
  if (!g || typeof g !== "object") return {};
  return Object.fromEntries(Object.entries(g as Record<string, unknown>).map(([k, v]) => [k, Number(v) || 0]).filter(([, v]) => (v as number) > 0));
}

/** Where this month stands against each goal, with how far through the month we are for pacing. */
export async function monthProgress(studio: { id: string; goals: unknown }, now = new Date()) {
  const start = startOfMonth(inTz(now));
  const end = startOfMonth(addDays(start, 40));
  const studioId = studio.id;
  const [payments, income, bookings, firstPaid, posts, followers] = await Promise.all([
    db.payment.aggregate({ where: { studioId, receivedAt: { gte: start, lt: end } }, _sum: { amount: true, refundedAmount: true } }),
    db.incomeEntry.aggregate({ where: { studioId, date: { gte: start, lt: end } }, _sum: { amount: true } }),
    db.booking.findMany({ where: { studioId, status: { in: ["CONFIRMED", "COMPLETED"] }, startsAt: { gte: start, lt: end } }, select: { startsAt: true } }),
    // New paying clients: contacts whose first payment ever landed this month.
    db.$queryRaw<{ n: bigint }[]>`SELECT COUNT(*)::bigint AS n FROM (SELECT i."contactId", MIN(p."receivedAt") AS first FROM "Payment" p JOIN "Invoice" i ON i.id = p."invoiceId" WHERE p."studioId" = ${studioId} AND i."contactId" IS NOT NULL GROUP BY i."contactId") t WHERE t.first >= ${start} AND t.first < ${end}`,
    db.contentPost.count({ where: { studioId, status: "POSTED", postedAt: { gte: start, lt: end } } }),
    followerGrowth(studioId, start, end),
  ]);
  const days = new Set(bookings.map((b) => inTz(b.startsAt).toDateString())).size;
  const actual: Record<GoalKey, number> = {
    revenue: (payments._sum.amount ?? 0) - (payments._sum.refundedAmount ?? 0) + (income._sum.amount ?? 0),
    bookedDays: days,
    newClients: Number(firstPaid[0]?.n ?? 0),
    posts,
    followers,
  };
  const goals = goalsOf(studio);
  const elapsed = (now.getTime() - start.getTime()) / (end.getTime() - start.getTime());
  return { actual, goals, elapsed, rows: GOAL_FIELDS.filter((f) => goals[f.key]).map((f) => ({ ...f, actual: actual[f.key], target: goals[f.key]! })) };
}

/** Followers gained across the studio's own accounts between two dates (latest count minus the one before the start). */
export async function followerGrowth(studioId: string, start: Date, end: Date) {
  const rows = await db.followerCount.findMany({ where: { studioId, peerId: null, date: { lt: end } }, orderBy: { date: "asc" } });
  const byPlatform = new Map<string, { before?: number; last?: number }>();
  for (const r of rows) {
    const o = byPlatform.get(r.platform) ?? {};
    if (r.date < start) o.before = r.count;
    else { o.before ??= o.last ?? r.count; o.last = r.count; }
    byPlatform.set(r.platform, o);
  }
  return [...byPlatform.values()].reduce((s, o) => s + (o.last != null && o.before != null ? o.last - o.before : 0), 0);
}
