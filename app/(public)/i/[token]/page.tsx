import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fmtDate, money } from "@/lib/format";
import { balance } from "@/lib/invoices";
import { fromRows } from "@/lib/money";
import { stripe } from "@/lib/stripe";
import { DocumentView } from "@/components/DocumentView";
import { payInvoice } from "../../actions";

export const metadata = { robots: { index: false } };

export default async function PublicInvoice({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ paid?: string }> }) {
  const { token } = await params;
  const { paid } = await searchParams;
  const inv = await db.invoice.findUnique({ where: { publicToken: token }, include: { studio: true, contact: true, items: { orderBy: { sortOrder: "asc" } } } });
  if (!inv || inv.status === "VOID") notFound();
  const due = balance(inv);
  return (
    <>
      {paid && due > 0 && <p className="mb-4 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Thanks! Your payment is processing. This page will show it as paid in a moment.</p>}
      <div className="card p-6 sm:p-10">
        <DocumentView kind="Invoice" studio={inv.studio} number={inv.number} contact={inv.contact} issueDate={inv.issueDate} secondDate={inv.dueDate}
          items={fromRows(inv.items)} taxRate={Number(inv.taxRate)} discount={inv.discount} notes={inv.notes} terms={inv.terms} amountPaid={inv.amountPaid} />
      </div>
      <div className="mt-6 text-center">
        {due === 0 ? (
          <p className="text-emerald-700">Paid in full{inv.paidAt && ` on ${fmtDate(inv.paidAt)}`}. Thank you!</p>
        ) : stripe() ? (
          <form action={payInvoice}>
            <input type="hidden" name="token" value={token} />
            <button className="btn-primary px-8 py-3 text-base">Pay {money(due)} by card</button>
            <p className="mt-2 text-xs text-gray-500">Secure payment by Stripe</p>
          </form>
        ) : (
          <p className="text-gray-600">Balance due: <strong>{money(due)}</strong>. Contact {inv.studio.email ?? inv.studio.name} for payment options.</p>
        )}
      </div>
    </>
  );
}
