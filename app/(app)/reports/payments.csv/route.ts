import { requireRolePage } from "@/lib/auth";
import { fmtDate, format, titleCase } from "@/lib/format";
import { dollars, paymentsInYear, toCsv } from "@/lib/reports";

/** Every payment in a year, for taxes / the accountant. */
export async function GET(req: Request) {
  const user = await requireRolePage("ADMIN");
  const year = Number(new URL(req.url).searchParams.get("year")) || Number(format(new Date(), "yyyy"));
  const payments = await paymentsInYear(user.studioId, year);
  const csv = toCsv([
    ["Date", "Invoice", "Client", "Band / artist", "Project", "Method", "Reference", "Amount", "Refunded", "Net"],
    ...payments.map((p) => [fmtDate(p.receivedAt), p.invoice.number, p.client, p.artist, p.invoice.project?.name, p.method === "STRIPE" ? "Card (Stripe)" : titleCase(p.method), p.reference, dollars(p.amount), dollars(p.refundedAmount), dollars(p.net)]),
    [],
    ["Total", "", "", "", "", "", "", dollars(payments.reduce((s, p) => s + p.amount, 0)), dollars(payments.reduce((s, p) => s + p.refundedAmount, 0)), dollars(payments.reduce((s, p) => s + p.net, 0))],
  ]);
  return new Response(csv, { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="payments-${year}.csv"` } });
}
