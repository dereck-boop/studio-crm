import { db } from "./db";
import { balance } from "./invoices";
import { format, parseLocal } from "./format";
import { sessionLine } from "./bookingPrice";
import { addMonthsLocal } from "./expenses";

const monthStart = (d: Date) => parseLocal(`${format(d, "yyyy-MM")}-01`)!;

/**
 * A rough look at the next few months: money expected in (open invoices by due date, booked
 * sessions not billed yet), the usual monthly spending (average of the last 3 full months),
 * and what's left after the tax set-aside. A guide for planning, not a promise.
 */
export async function moneyOutlook(studioId: string, count = 3, now = new Date()) {
  const first = monthStart(now);
  const starts = Array.from({ length: count + 1 }, (_, i) => (i === 0 ? first : addMonthsLocal(first, i)));
  const end = starts[count]!;
  const past = addMonthsLocal(first, -3);
  const [studio, invoices, bookings, spent, fees] = await Promise.all([
    db.studio.findUniqueOrThrow({ where: { id: studioId }, select: { taxSetAsidePercent: true } }),
    db.invoice.findMany({ where: { studioId, status: { in: ["SENT", "PARTIAL"] }, OR: [{ dueDate: null }, { dueDate: { lt: end } }] }, select: { id: true, number: true, total: true, amountPaid: true, dueDate: true } }),
    db.booking.findMany({
      where: { studioId, status: { in: ["HOLD", "CONFIRMED"] }, invoiceId: null, startsAt: { gte: now, lt: end } },
      include: { room: true, service: true, depositInvoice: { select: { total: true } }, creditUses: { include: { credit: true } } },
    }),
    db.expense.aggregate({ where: { studioId, date: { gte: past, lt: first } }, _sum: { amount: true } }),
    db.payment.aggregate({ where: { studioId, receivedAt: { gte: past, lt: first } }, _sum: { feeAmount: true } }),
  ]);
  const usualSpend = Math.round(((spent._sum.amount ?? 0) + (fees._sum.feeAmount ?? 0)) / 3);
  const months = starts.slice(0, count).map((start, i) => ({ start, label: format(start, "MMMM"), invoiced: 0, sessions: 0, sessionCount: 0, spend: usualSpend }));
  // Late or undated invoices are counted as coming in this month.
  const slot = (d: Date | null) => (d && d >= first ? months.findLastIndex((m) => d >= m.start) : 0);

  for (const inv of invoices) {
    const owed = balance(inv);
    if (owed > 0) months[slot(inv.dueDate)]!.invoiced += owed;
  }
  for (const b of bookings) {
    const { total } = sessionLine(b);
    const prepaid = b.creditUses.filter((u) => u.credit.kind === "PACKAGE").reduce((s, u) => s + u.amount * (u.credit.dayValue ?? total), 0);
    // A deposit invoice is already counted above (or was paid), so only the rest is still to come.
    const expected = Math.max(0, total - (b.depositInvoice?.total ?? 0) - prepaid);
    const m = months[slot(b.startsAt)]!;
    m.sessions += expected;
    m.sessionCount++;
  }
  const rows = months.map((m) => {
    const income = m.invoiced + m.sessions;
    const profit = income - m.spend;
    const taxes = Math.max(0, Math.round((profit * studio.taxSetAsidePercent) / 100));
    return { ...m, income, profit, taxes, left: profit - taxes };
  });
  const unpriced = bookings.filter((b) => sessionLine(b).total === 0).length;
  return { months: rows, usualSpend, taxPercent: studio.taxSetAsidePercent, unpriced };
}
