import Link from "next/link";
import { startOfMonth } from "date-fns";
import { requireUser } from "@/lib/auth";
import { format, inTz } from "@/lib/format";
import { GOAL_FIELDS, monthProgress } from "@/lib/goals";
import { GoalBars } from "@/components/GoalBars";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { saveGoals } from "../content/settings/actions";

export const metadata = { title: "Goals" };

/** Monthly targets for money, bookings, clients and growth, with pacing for the month so far. */
export default async function GoalsPage() {
  const { studio } = await requireUser();
  const now = new Date();
  const lastMonth = new Date(startOfMonth(inTz(now)).getTime() - 1);
  const [current, last] = await Promise.all([monthProgress(studio, now), monthProgress(studio, lastMonth)]);
  const lastRows = GOAL_FIELDS.filter((f) => current.goals[f.key]).map((f) => ({ ...f, actual: last.actual[f.key], target: current.goals[f.key]! }));
  return (
    <>
      <PageHeader title="Goals" subtitle="What you're aiming for each month. The same goals show on the dashboard and in the Monday summary email." actions={<Link href="/content/settings" className="btn-secondary">Growth settings</Link>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title={format(inTz(now), "MMMM yyyy")}>
            {current.rows.length === 0 ? <Empty>Set a goal on the right to start tracking it.</Empty> : <GoalBars rows={current.rows} elapsed={current.elapsed} />}
            {current.rows.length > 0 && <p className="mt-4 text-xs text-gray-500">The line on each bar is how far through the month we are. Money in counts payments (less refunds) plus royalties and other income. New followers needs Instagram or YouTube connected, or counts typed in on Social Stats.</p>}
          </Card>
          {lastRows.length > 0 && (
            <Card title={`Last month (${format(inTz(lastMonth), "MMMM")})`}>
              <GoalBars rows={lastRows} elapsed={1} />
            </Card>
          )}
        </div>
        <Card title="Monthly goals">
          <form action={saveGoals} className="space-y-3">
            {GOAL_FIELDS.map((f) => (
              <Field key={f.key} label={"money" in f && f.money ? `${f.label} ($)` : f.label}>
                <input name={f.key} type="number" min={0} step={"money" in f && f.money ? "0.01" : "1"} defaultValue={current.goals[f.key] ? ("money" in f && f.money ? current.goals[f.key]! / 100 : current.goals[f.key]) : ""} className="input" />
              </Field>
            ))}
            <button className="btn-primary w-full">Save goals</button>
            <p className="text-xs text-gray-500">Leave a box empty to not track it.</p>
          </form>
        </Card>
      </div>
    </>
  );
}
