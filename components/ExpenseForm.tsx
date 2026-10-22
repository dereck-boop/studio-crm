import type { Expense } from "@prisma/client";
import { db } from "@/lib/db";
import { fullName, toDateInput } from "@/lib/format";
import { CONTRACTOR_CATEGORY, EXPENSE_CATEGORIES, PAID_WITH } from "@/lib/expenses";
import { ClientSelect } from "./ClientSelect";
import { ReceiptInput } from "./ReceiptInput";
import { Field, Select } from "./ui";

export async function ExpenseForm({ studioId, expense, action, submit, defaults = {}, back, hasReceipt }: {
  studioId: string;
  expense?: Expense;
  action: (fd: FormData) => Promise<void>;
  submit: string;
  defaults?: { projectId?: string; payeeId?: string; category?: string };
  back?: string;
  hasReceipt?: boolean;
}) {
  const [projects, contacts] = await Promise.all([
    db.project.findMany({ where: { studioId }, orderBy: { updatedAt: "desc" }, select: { id: true, name: true }, take: 200 }),
    db.contact.findMany({ where: { studioId }, orderBy: [{ firstName: "asc" }], select: { id: true, firstName: true, lastName: true } }),
  ]);
  const dollars = (c?: number) => (c != null ? String(c / 100) : "");
  return (
    <form action={action} className="grid gap-3 sm:grid-cols-2">
      {expense && <input type="hidden" name="id" value={expense.id} />}
      {back && <input type="hidden" name="back" value={back} />}
      <Field label="Date"><input name="date" type="date" required defaultValue={toDateInput(expense?.date ?? new Date())} className="input" /></Field>
      <Field label="Amount ($)"><input name="amount" inputMode="decimal" required defaultValue={dollars(expense?.amount)} placeholder="0.00" className="input" /></Field>
      <Field label="Paid to" className="sm:col-span-2"><input name="vendor" required defaultValue={expense?.vendor} placeholder="Sweetwater, landlord, Pro Tools, a session player…" className="input" /></Field>
      <Field label="Category">
        <Select name="category" required defaultValue={expense?.category ?? defaults.category ?? ""} placeholder="Choose…" options={EXPENSE_CATEGORIES.map(([c]) => ({ value: c, label: c }))} />
      </Field>
      <Field label="Paid with">
        <Select name="paidWith" defaultValue={expense?.paidWith} placeholder="—" options={PAID_WITH.map((p) => ({ value: p, label: p }))} />
      </Field>
      <Field label="What for" className="sm:col-span-2"><input name="description" defaultValue={expense?.description ?? ""} placeholder="e.g. Bass on 3 songs, new SM7B, monthly rent" className="input" /></Field>
      <Field label="Project (optional)">
        <Select name="projectId" defaultValue={expense?.projectId ?? defaults.projectId} placeholder="Not for a project" options={projects.map((p) => ({ value: p.id, label: p.name }))} />
      </Field>
      <ClientSelect name="payeeId" label="Person paid (for 1099s)" placeholder="Not a person" defaultValue={expense?.payeeId ?? defaults.payeeId} options={contacts.map((c) => ({ value: c.id, label: fullName(c) }))} />
      <p className="text-xs text-gray-500 sm:col-span-2">Pick the person when you pay a session player or engineer (category &ldquo;{CONTRACTOR_CATEGORY}&rdquo;), so the tax page can tell you who needs a 1099.</p>
      <div className="sm:col-span-2">
        <span className="label">{hasReceipt ? "Replace receipt" : "Receipt photo or PDF"}</span>
        <ReceiptInput />
      </div>
      {!expense?.repeatOfId && (
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="repeatMonthly" defaultChecked={expense?.repeatMonthly} /> Repeats every month (rent, subscriptions). A copy is added on this day each month.</label>
      )}
      <div className="sm:col-span-2"><button className="btn-primary">{submit}</button></div>
    </form>
  );
}
