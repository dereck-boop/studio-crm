import { addMonths } from "date-fns";
import { db } from "./db";

export const INCOME_KINDS = ["PRO (performance)", "SoundExchange", "Mechanical (The MLC)", "Distributor", "Producer points", "Sync fee", "Beat lease", "YouTube / Content ID", "Other"];

/** Sources whose next payout is overdue: nothing received within the usual gap plus a month's grace. */
export async function lateSources(studioId: string) {
  const sources = await db.incomeSource.findMany({ where: { studioId, expectEveryMonths: { gt: 0 } }, include: { entries: { orderBy: { date: "desc" }, take: 1 } } });
  const now = new Date();
  return sources
    .map((s) => {
      const last = s.entries[0]?.date ?? s.createdAt;
      const due = addMonths(last, s.expectEveryMonths! + 1);
      return { id: s.id, name: s.name, kind: s.kind, last: s.entries[0]?.date ?? null, due };
    })
    .filter((s) => s.due < now);
}

/** Royalty and other non-invoice income received in a year, with the month index (studio time) for profit charts. */
export async function otherIncomeInYear(studioId: string, start: Date, end: Date, monthOf: (d: Date) => number) {
  const rows = await db.incomeEntry.findMany({ where: { studioId, date: { gte: start, lt: end } }, include: { source: { select: { name: true } } }, orderBy: { date: "desc" } });
  return rows.map((r) => ({ ...r, month: monthOf(r.date) }));
}
