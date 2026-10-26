import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { QUICK_ADD, REPEATS, type Repeat } from "@/lib/deadlines";
import { DeadlineForm } from "@/components/DeadlineForm";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { addUsualDeadlines, completeDeadline, deleteDeadline } from "./actions";

const daysUntil = (d: Date) => Math.ceil((d.getTime() - Date.now()) / 864e5);

export const metadata = { title: "Business deadlines" };

/** Dates that cost money if missed: taxes, insurance, licenses, renewals, and session files coming due. */
export default async function DeadlinesPage({ searchParams }: { searchParams: Promise<{ preset?: string }> }) {
  const user = await requireUser();
  const { preset: wanted } = await searchParams;
  const preset = QUICK_ADD.find((q) => q.title === wanted);
  const [list, archives] = await Promise.all([
    db.deadline.findMany({ where: { studioId: user.studioId }, orderBy: { dueDate: "asc" } }),
    db.project.findMany({ where: { studioId: user.studioId, keepFilesUntil: { not: null, lt: new Date(Date.now() + 60 * 864e5) } }, orderBy: { keepFilesUntil: "asc" }, select: { id: true, name: true, keepFilesUntil: true, archiveLocation: true } }),
  ]);
  const hasTaxes = list.some((d) => d.title.startsWith("Estimated tax payment"));

  return (
    <>
      <PageHeader title="Business deadlines" subtitle="You get an email (and a bell notification) before each one, and again on the day." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {!hasTaxes && (
            <div className="card flex flex-wrap items-center justify-between gap-3 p-5">
              <p className="text-sm text-gray-700">Add the usual tax dates: the four estimated payments, 1099s on January 31 and your tax return on April 15.</p>
              <form action={addUsualDeadlines}><button className="btn-primary">Add the tax dates</button></form>
            </div>
          )}
          <div className="card">
            {list.length === 0 ? <Empty>Nothing here yet.</Empty> : (
              <ul className="divide-y divide-gray-100">
                {list.map((d) => {
                  const left = daysUntil(d.dueDate);
                  return (
                    <li key={d.id} className="p-4">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-gray-900">{d.title}</div>
                          <div className="text-xs text-gray-500">{d.category} · {REPEATS[d.repeat as Repeat] ?? d.repeat}{d.notes && ` · ${d.notes}`}</div>
                        </div>
                        <div className="text-right text-sm">
                          <div>{fmtDate(d.dueDate)}</div>
                          {left < 0 ? <Badge tone="red">{-left} day{left === -1 ? "" : "s"} late</Badge> : left <= d.remindDays ? <Badge tone="amber">{left === 0 ? "today" : `in ${left} day${left === 1 ? "" : "s"}`}</Badge> : <span className="text-xs text-gray-500">in {left} days</span>}
                        </div>
                        <form action={completeDeadline}><input type="hidden" name="id" value={d.id} /><button className="btn-secondary btn-sm">{d.repeat === "none" ? "Done" : "Done, set next"}</button></form>
                      </div>
                      <details className="mt-2 text-sm">
                        <summary className="cursor-pointer text-xs text-gray-500">Edit</summary>
                        <div className="mt-3"><DeadlineForm deadline={d} submit="Save" /></div>
                        <form action={deleteDeadline} className="mt-2"><input type="hidden" name="id" value={d.id} /><button className="text-xs text-red-600">Delete</button></form>
                      </details>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {archives.length > 0 && (
            <Card title="Session files coming due">
              <ul className="divide-y divide-gray-100 text-sm">
                {archives.map((p) => (
                  <li key={p.id} className="flex justify-between py-2"><Link href={`/projects/${p.id}#files`} className="link">{p.name}</Link><span className="text-gray-500">keep until {fmtDate(p.keepFilesUntil)}{p.archiveLocation && ` · ${p.archiveLocation}`}</span></li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          <Card title="Add a deadline">
            <DeadlineForm key={preset?.title} preset={preset} submit="Add" />
            <div className="mt-4 border-t border-gray-100 pt-3">
              <div className="label">Quick add</div>
              <div className="flex flex-wrap gap-1.5">
                {QUICK_ADD.map((q) => <Link key={q.title} href={`/deadlines?preset=${encodeURIComponent(q.title)}`} className="rounded-full border border-gray-300 px-2.5 py-1 text-xs hover:bg-gray-50">{q.title}</Link>)}
              </div>
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
