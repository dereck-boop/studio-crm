import { db } from "./db";
import { balance } from "./invoices";
import { format, fullName, parseLocal } from "./format";

export const AGING_BUCKETS = ["Not due yet", "1–30 days late", "31–60 days late", "61–90 days late", "Over 90 days late"] as const;

export function agingBucket(dueDate: Date | null, now = new Date()) {
  if (!dueDate || dueDate >= now) return 0;
  const late = Math.floor((now.getTime() - dueDate.getTime()) / 864e5);
  return late <= 30 ? 1 : late <= 60 ? 2 : late <= 90 ? 3 : 4;
}

/** Open invoices (sent, not fully paid) with how late each one is. */
export async function openInvoices(studioId: string) {
  const list = await db.invoice.findMany({
    where: { studioId, status: { in: ["SENT", "PARTIAL"] } },
    include: { contact: true },
    orderBy: { dueDate: "asc" },
  });
  return list.filter((i) => balance(i) > 0).map((i) => ({ ...i, owed: balance(i), bucket: agingBucket(i.dueDate) }));
}

/** The year's year-start and year-end in studio time. */
export function yearRange(year: number) {
  return { start: parseLocal(`${year}-01-01`)!, end: parseLocal(`${year + 1}-01-01`)! };
}

/** Every payment received in a year, net of refunds, with who paid and what for. */
export async function paymentsInYear(studioId: string, year: number) {
  const { start, end } = yearRange(year);
  const rows = await db.payment.findMany({
    where: { studioId, receivedAt: { gte: start, lt: end } },
    include: { invoice: { include: { contact: true, project: { include: { artist: true } } } } },
    orderBy: { receivedAt: "asc" },
  });
  return rows.map((p) => ({
    ...p,
    net: p.amount - p.refundedAmount,
    month: Number(format(p.receivedAt, "M")) - 1,
    client: p.invoice.contact ? fullName(p.invoice.contact) : "No client",
    artist: p.invoice.project?.artist?.name ?? null,
  }));
}

export const csvCell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  // Text starting with = + - @ would run as a formula in Excel or Sheets (a client could name themselves
  // "=HYPERLINK(…)"). A leading apostrophe shows it as plain text. Plain numbers like -12.50 are left alone.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export const dollars = (c: number | null | undefined) => (c == null ? "" : (c / 100).toFixed(2));
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
