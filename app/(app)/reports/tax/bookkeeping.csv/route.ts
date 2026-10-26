import { requireRolePage } from "@/lib/auth";
import { format } from "@/lib/format";
import { toCsv } from "@/lib/reports";
import { taxYear } from "@/lib/tax";

const amount = (cents: number) => (cents / 100).toFixed(2);
const day = (d: Date) => format(d, "MM/dd/yyyy");

/**
 * Every dollar in and out as one list of transactions (money in positive, out negative), in the
 * Date / Description / Amount layout QuickBooks, Wave and Xero all import.
 */
export async function GET(req: Request) {
  const user = await requireRolePage("ADMIN");
  const year = Number(new URL(req.url).searchParams.get("year")) || Number(format(new Date(), "yyyy"));
  const t = await taxYear(user.studioId, year);
  const rows: { date: Date; desc: string; amount: number; category: string }[] = [
    ...t.payments.map((p) => ({ date: p.receivedAt, desc: `Payment: invoice ${p.invoice.number}, ${p.client}`, amount: p.amount, category: "Sales" })),
    ...t.payments.filter((p) => p.refundedAmount).map((p) => ({ date: p.receivedAt, desc: `Refund: invoice ${p.invoice.number}, ${p.client}`, amount: -p.refundedAmount, category: "Refunds" })),
    ...t.expenses.map((e) => ({ date: e.date, desc: [e.vendor, e.description].filter(Boolean).join(": "), amount: -e.amount, category: e.category })),
    ...t.otherIncome.map((r) => ({ date: r.date, desc: [r.kind, r.source?.name, r.songTitle, r.period].filter(Boolean).join(": "), amount: r.amount, category: "Royalties and licensing" })),
    ...t.fees.map((f) => ({ date: f.date, desc: `Stripe fee: invoice ${f.invoice}`, amount: -f.amount, category: "Card and payment fees" })),
  ];
  rows.sort((a, b) => a.date.getTime() - b.date.getTime());
  const csv = toCsv([["Date", "Description", "Amount", "Category"], ...rows.map((r) => [day(r.date), r.desc, amount(r.amount), r.category])]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="bookkeeping-${year}.csv"` } });
}
