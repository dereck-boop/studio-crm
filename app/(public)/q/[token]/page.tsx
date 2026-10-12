import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fmtDate, titleCase } from "@/lib/format";
import { fromRows } from "@/lib/money";
import { DocumentView } from "@/components/DocumentView";
import { respondToQuote } from "../../actions";

export const metadata = { robots: { index: false } };

export default async function PublicQuote({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const q = await db.quote.findUnique({ where: { publicToken: token }, include: { studio: true, contact: true, items: { orderBy: { sortOrder: "asc" } } } });
  if (!q) notFound();
  const open = ["SENT", "DRAFT"].includes(q.status) && !(q.validUntil && q.validUntil < new Date());
  return (
    <>
      <div className="card p-6 sm:p-10">
        <DocumentView kind="Quote" studio={q.studio} number={q.number} contact={q.contact} issueDate={q.issueDate} secondDate={q.validUntil}
          items={fromRows(q.items)} taxRate={Number(q.taxRate)} discount={q.discount} notes={q.notes} terms={q.terms} />
      </div>
      <div className="mt-6 text-center">
        {open ? (
          <form action={respondToQuote} className="flex justify-center gap-3">
            <input type="hidden" name="token" value={token} />
            <button name="decision" value="decline" className="btn-secondary">Decline</button>
            <button name="decision" value="accept" className="btn-primary px-6">Accept quote</button>
          </form>
        ) : q.status === "ACCEPTED" ? (
          <p className="text-emerald-700">Accepted{q.acceptedAt && ` on ${fmtDate(q.acceptedAt)}`}. Thank you! {q.studio.name} will be in touch.</p>
        ) : (
          <p className="text-gray-500">This quote is {q.status === "SENT" || q.status === "DRAFT" ? "expired" : titleCase(q.status).toLowerCase()}. Contact {q.studio.email ?? q.studio.name} with any questions.</p>
        )}
      </div>
    </>
  );
}
