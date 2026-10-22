import { db } from "./db";
import { fullName } from "./format";
import { fromRows, totals } from "./money";
import { CONTRACTOR_CATEGORY, profitByMonth, REPORTED_BY_PROCESSOR, scheduleC } from "./expenses";

/** Everything the accountant asks for at tax time, for one year. */
export async function taxYear(studioId: string, year: number) {
  const studio = await db.studio.findUniqueOrThrow({ where: { id: studioId } });
  const p = await profitByMonth(studioId, year);

  // Sales tax inside the money received: each payment carries its invoice's share of tax.
  const invoiceIds = [...new Set(p.payments.map((x) => x.invoiceId))];
  const invoices = await db.invoice.findMany({ where: { id: { in: invoiceIds } }, include: { items: true } });
  const taxShare = new Map(invoices.map((i) => {
    const t = totals(fromRows(i.items), Number(i.taxRate), i.discount);
    return [i.id, t.total ? t.tax / t.total : 0];
  }));
  const salesTax = Math.round(p.payments.reduce((s, x) => s + x.net * (taxShare.get(x.invoiceId) ?? 0), 0));

  const gross = p.payments.reduce((s, x) => s + x.amount, 0);
  const refunds = p.payments.reduce((s, x) => s + x.refundedAmount, 0);
  const cardFees = p.fees.reduce((s, f) => s + f.amount, 0);

  const byCategory = new Map<string, number>();
  for (const e of p.expenses) byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.amount);
  if (cardFees) byCategory.set("Card and payment fees", (byCategory.get("Card and payment fees") ?? 0) + cardFees);
  const categories = [...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([category, amount]) => ({ category, line: scheduleC(category), amount }));

  // People paid: 1099-NEC is for money paid directly (bank, cash, check, Zelle); card and app payments are reported by the processor.
  const people = new Map<string, { id: string; name: string; email: string | null; w9ReceivedAt: Date | null; total: number; direct: number }>();
  for (const e of p.expenses) {
    if (!e.payeeId) continue;
    const c = await contactCache(e.payeeId);
    const row = people.get(e.payeeId) ?? { id: e.payeeId, name: c ? fullName(c) : "Unknown", email: c?.email ?? null, w9ReceivedAt: c?.w9ReceivedAt ?? null, total: 0, direct: 0 };
    row.total += e.amount;
    if (!REPORTED_BY_PROCESSOR.includes(e.paidWith ?? "")) row.direct += e.amount;
    people.set(e.payeeId, row);
  }
  const payees = [...people.values()].sort((a, b) => b.direct - a.direct).map((r) => ({ ...r, needs1099: r.direct >= studio.contractorThreshold }));
  const unnamedContractorPayments = p.expenses.filter((e) => e.category === CONTRACTOR_CATEGORY && !e.payeeId).length;

  return {
    studio, ...p, gross, refunds, salesTax, cardFees, categories, payees, unnamedContractorPayments,
    setAside: Math.max(0, Math.round(((p.profit - salesTax) * studio.taxSetAsidePercent) / 100)),
  };
}

const contactCache = (id: string) => db.contact.findUnique({ where: { id }, select: { firstName: true, lastName: true, email: true, w9ReceivedAt: true } });
