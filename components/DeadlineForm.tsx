import type { Deadline } from "@prisma/client";
import { toDateInput } from "@/lib/format";
import { DEADLINE_CATEGORIES, REPEATS } from "@/lib/deadlines";
import { saveDeadline } from "@/app/(app)/deadlines/actions";
import { Field } from "./ui";

export function DeadlineForm({ deadline, preset, submit }: { deadline?: Deadline; preset?: { title: string; category: string }; submit: string }) {
  return (
    <form action={saveDeadline} className="grid gap-3 sm:grid-cols-2">
      {deadline && <input type="hidden" name="id" value={deadline.id} />}
      <Field label="What's due" className="sm:col-span-2"><input name="title" required defaultValue={deadline?.title ?? preset?.title} placeholder="e.g. Studio insurance renewal" className="input" /></Field>
      <Field label="Due date"><input name="dueDate" type="date" required defaultValue={toDateInput(deadline?.dueDate)} className="input" /></Field>
      <Field label="Repeats">
        <select key={deadline?.repeat} name="repeat" defaultValue={deadline?.repeat ?? "yearly"} className="input">{Object.entries(REPEATS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </Field>
      <Field label="Kind">
        <select key={deadline?.category ?? preset?.category} name="category" defaultValue={deadline?.category ?? preset?.category ?? "Other"} className="input">{DEADLINE_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select>
      </Field>
      <Field label="Remind me this many days before"><input name="remindDays" type="number" min={0} max={90} defaultValue={deadline?.remindDays ?? 7} className="input" /></Field>
      <Field label="Notes" className="sm:col-span-2"><input name="notes" defaultValue={deadline?.notes ?? ""} placeholder="Policy number, where to pay, who to call…" className="input" /></Field>
      <div className="sm:col-span-2"><button className="btn-primary btn-sm">{submit}</button></div>
    </form>
  );
}
