import { db } from "./db";
import { format, parseLocal } from "./format";
import { yearRange } from "./reports";

/**
 * Spending categories, worded for a studio but lined up with the IRS Schedule C lines an
 * accountant files them under (the second value), so the tax pack sorts itself.
 */
export const EXPENSE_CATEGORIES: [label: string, scheduleC: string][] = [
  ["Gear and equipment", "Depreciation / Section 179 (equipment)"],
  ["Software and plugins", "Other expenses: software"],
  ["Studio rent", "Rent: other business property"],
  ["Outside studio rental", "Rent: other business property"],
  ["Session players and engineers", "Contract labor"],
  ["Repairs and maintenance", "Repairs and maintenance"],
  ["Supplies (strings, cables, drives)", "Supplies"],
  ["Advertising and marketing", "Advertising"],
  ["Utilities, phone and internet", "Utilities"],
  ["Insurance", "Insurance (other than health)"],
  ["Accountant, lawyer and fees", "Legal and professional services"],
  ["Card and payment fees", "Commissions and fees"],
  ["Travel", "Travel"],
  ["Meals", "Meals (usually 50% deductible)"],
  ["Education", "Other expenses: education"],
  ["Other", "Other expenses"],
];
export const CONTRACTOR_CATEGORY = "Session players and engineers";
export const CARD_FEES = "Card and payment fees";
export const scheduleC = (category: string) => EXPENSE_CATEGORIES.find(([c]) => c === category)?.[1] ?? "Other expenses";

export const PAID_WITH = ["Card", "Bank transfer", "Cash", "Check", "Venmo", "Zelle", "PayPal", "Cash App", "Other"];
/** Payments made this way are reported by the card company or app (1099-K), not on a 1099-NEC you file. */
export const REPORTED_BY_PROCESSOR = ["Card", "PayPal", "Venmo", "Cash App"];

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export async function expensesInYear(studioId: string, year: number) {
  const { start, end } = yearRange(year);
  const rows = await db.expense.findMany({
    where: { studioId, date: { gte: start, lt: end } },
    include: { project: { select: { id: true, name: true } }, payee: { select: { id: true, firstName: true, lastName: true } }, receipt: { select: { name: true } } },
    orderBy: { date: "desc" },
  });
  return rows.map((e) => ({ ...e, month: Number(format(e.date, "M")) - 1 }));
}

/** Stripe's processing fees on the year's card payments (recorded automatically on each payment). */
export async function cardFeesInYear(studioId: string, year: number) {
  const { start, end } = yearRange(year);
  const rows = await db.payment.findMany({ where: { studioId, receivedAt: { gte: start, lt: end }, feeAmount: { gt: 0 } }, select: { feeAmount: true, receivedAt: true, invoice: { select: { number: true } } } });
  return rows.map((p) => ({ amount: p.feeAmount!, date: p.receivedAt, invoice: p.invoice.number, month: Number(format(p.receivedAt, "M")) - 1 }));
}

/** Income, spending (with card fees) and profit for each month of a year. */
export async function profitByMonth(studioId: string, year: number) {
  const { paymentsInYear } = await import("./reports");
  const { otherIncomeInYear } = await import("./royalties");
  const { start, end } = yearRange(year);
  const [payments, expenses, fees, otherIncome] = await Promise.all([
    paymentsInYear(studioId, year), expensesInYear(studioId, year), cardFeesInYear(studioId, year),
    otherIncomeInYear(studioId, start, end, (d) => Number(format(d, "M")) - 1),
  ]);
  const months = MONTHS.map((label) => ({ label, income: 0, spent: 0 }));
  payments.forEach((p) => (months[p.month]!.income += p.net));
  // Royalties, points, sync fees and beat leases paid outside invoices count as income too.
  otherIncome.forEach((r) => (months[r.month]!.income += r.amount));
  expenses.forEach((e) => (months[e.month]!.spent += e.amount));
  fees.forEach((f) => (months[f.month]!.spent += f.amount));
  const income = months.reduce((s, m) => s + m.income, 0);
  const spent = months.reduce((s, m) => s + m.spent, 0);
  return { months, income, spent, profit: income - spent, payments, expenses, fees, otherIncome, otherIncomeTotal: otherIncome.reduce((t, r) => t + r.amount, 0) };
}

const monthIndex = (d: Date) => {
  const [y, m] = format(d, "yyyy-M").split("-").map(Number) as [number, number];
  return y * 12 + m;
};

/** The same day of the month `n` months later (clamped to the month's last day), in studio time. */
export function addMonthsLocal(d: Date, n: number) {
  const [y, m, day] = format(d, "yyyy-M-d").split("-").map(Number) as [number, number, number];
  const total = y * 12 + (m - 1) + n;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const last = new Date(Date.UTC(ny, nm, 0)).getUTCDate();
  return parseLocal(`${ny}-${String(nm).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`)!;
}

/**
 * Monthly expenses (rent, subscriptions): adds this month's copy of each one once its day comes
 * round, catching up on any missed months. Returns how many copies were made.
 */
export async function copyMonthlyExpenses(now = new Date()) {
  const originals = await db.expense.findMany({ where: { repeatMonthly: true, repeatOfId: null } });
  let made = 0;
  for (const o of originals) {
    const latest = await db.expense.findFirst({ where: { OR: [{ id: o.id }, { repeatOfId: o.id }] }, orderBy: { date: "desc" } });
    // Count from the original so a 31st doesn't drift to the 28th after February.
    let k = monthIndex(latest!.date) - monthIndex(o.date) + 1;
    let next = addMonthsLocal(o.date, k);
    for (let i = 0; i < 12 && next <= now; i++) {
      await db.expense.create({
        data: { studioId: o.studioId, date: next, vendor: o.vendor, category: o.category, amount: o.amount, paidWith: o.paidWith, description: o.description, projectId: null, payeeId: o.payeeId, repeatOfId: o.id },
      });
      made++;
      next = addMonthsLocal(o.date, ++k);
    }
  }
  return made;
}
