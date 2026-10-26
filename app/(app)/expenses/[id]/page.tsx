import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireRolePage } from "@/lib/auth";
import { fmtDate, money } from "@/lib/format";
import { scheduleC } from "@/lib/expenses";
import { ExpenseForm } from "@/components/ExpenseForm";
import { Card, PageHeader } from "@/components/ui";
import { deleteExpense, removeReceipt, updateExpense } from "../actions";

export default async function ExpensePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRolePage("ADMIN");
  const { id } = await params;
  const e = await db.expense.findFirst({ where: { id, studioId: user.studioId }, include: { receipt: { select: { name: true, mimeType: true } } } });
  if (!e) notFound();
  const original = e.repeatOfId ? await db.expense.findUnique({ where: { id: e.repeatOfId }, select: { id: true, date: true } }) : null;
  return (
    <>
      <PageHeader title={`${money(e.amount)} · ${e.vendor}`} subtitle={`${fmtDate(e.date)} · ${e.category} (tax form: ${scheduleC(e.category)})`} actions={<Link href="/expenses" className="btn-secondary">All expenses</Link>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card title="Details">
            {original && <p className="mb-4 rounded-md bg-gray-50 p-3 text-sm">Monthly copy of <Link href={`/expenses/${original.id}`} className="link">the {fmtDate(original.date)} expense</Link>. Change or stop the repeat there.</p>}
            {e.repeatMonthly && <p className="mb-4 rounded-md bg-gray-50 p-3 text-sm">This repeats every month: a copy is added on the same day each month. Untick &ldquo;Repeats every month&rdquo; to stop it.</p>}
            <ExpenseForm studioId={user.studioId} expense={e} action={updateExpense} submit="Save" hasReceipt={!!e.receipt} />
            <form action={deleteExpense} className="mt-4 border-t border-gray-100 pt-4">
              <input type="hidden" name="id" value={id} />
              <button className="btn-danger btn-sm">Delete expense</button>
            </form>
          </Card>
        </div>
        <Card title="Receipt">
          {e.receipt ? (
            <div className="space-y-3">
              {e.receipt.mimeType.startsWith("image/") ? (
                // eslint-disable-next-line @next/next/no-img-element
                <a href={`/expenses/${id}/receipt`} target="_blank" rel="noreferrer"><img src={`/expenses/${id}/receipt`} alt="Receipt" className="w-full rounded border border-gray-200" /></a>
              ) : (
                <a href={`/expenses/${id}/receipt`} target="_blank" rel="noreferrer" className="btn-secondary">Open {e.receipt.name}</a>
              )}
              <form action={removeReceipt}><input type="hidden" name="id" value={id} /><button className="text-xs link">Remove receipt</button></form>
            </div>
          ) : <p className="text-sm text-gray-500">No receipt yet. Add a photo or PDF in the form so you have it if you&apos;re ever asked.</p>}
        </Card>
      </div>
    </>
  );
}
