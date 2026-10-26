import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ago, fmtDate } from "@/lib/format";
import { ACTIVITIES, hours, loggedSeconds } from "@/lib/time";
import { Elapsed } from "@/components/Elapsed";
import { Card, Empty, PageHeader } from "@/components/ui";
import { addManualTime, createTimeTask, deleteTimeTask, pauseTimer, setTimeTaskDone, startTimer, updateTimeTask } from "./actions";

export const metadata = { title: "Time tracking" };

export default async function TimePage({ searchParams }: { searchParams: Promise<{ artist?: string }> }) {
  const user = await requireUser();
  const { artist: artistFilter } = await searchParams;
  const [artists, tasks] = await Promise.all([
    db.artist.findMany({ where: { studioId: user.studioId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.timeTask.findMany({
      where: { studioId: user.studioId, ...(artistFilter ? { artistId: artistFilter } : {}) },
      include: { artist: true, entries: { orderBy: { startedAt: "asc" } } },
      orderBy: { updatedAt: "desc" },
    }),
  ]);
  const open = tasks.filter((t) => !t.doneAt);
  const finished = tasks.filter((t) => t.doneAt).slice(0, 30);
  const running = (t: (typeof tasks)[number]) => t.entries.find((e) => !e.endedAt);
  // Running task first, then most recently worked on.
  open.sort((a, b) => Number(!!running(b)) - Number(!!running(a)));
  const closedSeconds = (t: (typeof tasks)[number]) => loggedSeconds(t.entries.filter((e) => e.endedAt));
  const weekAgo = Date.now() - 7 * 86400_000;
  const thisWeek = tasks.flatMap((t) => t.entries).filter((e) => e.startedAt.getTime() > weekAgo);

  return (
    <>
      <PageHeader
        title="Time"
        subtitle={`${hours(loggedSeconds(thisWeek))} logged in the last 7 days`}
        actions={
          <form className="flex gap-2">
            <select aria-label="Artist" name="artist" defaultValue={artistFilter ?? ""} className="input w-auto">
              <option value="">All bands & artists</option>
              {artists.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <button className="btn-secondary">Filter</button>
          </form>
        }
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {open.length === 0 && <div className="card"><Empty>No open tasks. Create one to start a timer.</Empty></div>}
          {open.map((t) => {
            const run = running(t);
            return (
              <div key={t.id} className={`card p-4 ${run ? "ring-2 ring-brand-500" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-gray-900">{t.title}</div>
                    <div className="text-sm text-gray-500">
                      {t.artist ? <Link href={`/artists/${t.artist.id}`} className="link">{t.artist.name}</Link> : "No band / artist"} · {t.activity}{!t.billable && " · not billable"}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`font-display text-3xl tabular-nums ${run ? "text-brand-700" : "text-gray-800"}`}>
                      <Elapsed base={closedSeconds(t)} runningSince={run?.startedAt.toISOString()} />
                    </span>
                    <form action={run ? pauseTimer : startTimer}>
                      <input type="hidden" name="id" value={t.id} />
                      <button className={run ? "btn-secondary" : "btn-primary"}>{run ? "Pause" : closedSeconds(t) > 0 ? "Resume" : "Start"}</button>
                    </form>
                  </div>
                </div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm text-gray-600">Notes, details and time log</summary>
                  <form action={updateTimeTask} className="mt-3 grid gap-2 sm:grid-cols-2">
                    <input type="hidden" name="id" value={t.id} />
                    <input aria-label="What you worked on" name="title" required defaultValue={t.title} className="input sm:col-span-2" />
                    <ArtistSelect artists={artists} defaultValue={t.artistId} />
                    <ActivitySelect defaultValue={t.activity} />
                    <textarea aria-label="Notes: settings, recall, what's left to do" name="notes" rows={4} defaultValue={t.notes ?? ""} placeholder="Notes: settings, recall, what's left to do…" className="input sm:col-span-2" />
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="billable" defaultChecked={t.billable} /> Billable</label>
                    <div className="text-right"><button className="btn-secondary btn-sm">Save</button></div>
                  </form>
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-gray-100 pt-3">
                    <form action={addManualTime} className="flex items-center gap-2">
                      <input type="hidden" name="id" value={t.id} />
                      <input name="duration" required placeholder="1:30 or 90" className="input w-28" aria-label="Time to add" />
                      <button className="btn-secondary btn-sm">Add time</button>
                    </form>
                    <form action={setTimeTaskDone} className="ml-auto">
                      <input type="hidden" name="id" value={t.id} /><input type="hidden" name="done" value="1" />
                      <button className="btn-primary btn-sm">Mark done</button>
                    </form>
                    <form action={deleteTimeTask}>
                      <input type="hidden" name="id" value={t.id} />
                      <button className="text-xs text-red-500">Delete</button>
                    </form>
                  </div>
                  {t.entries.length > 0 && (
                    <ul className="mt-3 space-y-0.5 text-xs text-gray-500">
                      {t.entries.slice(-8).reverse().map((e) => (
                        <li key={e.id}>{fmtDate(e.startedAt)} · {e.endedAt ? hours(loggedSeconds([e])) : "running"}{e.notes && ` · ${e.notes}`}</li>
                      ))}
                    </ul>
                  )}
                </details>
              </div>
            );
          })}

          {finished.length > 0 && (
            <Card title="Done">
              <table className="data-table">
                <thead><tr><th>Task</th><th>Band / artist</th><th>Time</th><th>Finished</th><th /></tr></thead>
                <tbody>
                  {finished.map((t) => (
                    <tr key={t.id}>
                      <td>{t.title}{t.notes && <div className="max-w-xs truncate text-xs text-gray-500">{t.notes}</div>}</td>
                      <td>{t.artist && <Link href={`/artists/${t.artist.id}`} className="link">{t.artist.name}</Link>}</td>
                      <td className="tabular-nums">{hours(loggedSeconds(t.entries))}</td>
                      <td>{ago(t.doneAt!)}</td>
                      <td>
                        <form action={setTimeTaskDone}>
                          <input type="hidden" name="id" value={t.id} /><input type="hidden" name="done" value="0" />
                          <button className="text-xs link">Reopen</button>
                        </form>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Card>
          )}
        </div>

        <Card title="New task">
          <form action={createTimeTask} className="space-y-3">
            <input aria-label="e.g. Mix “Lantern”" name="title" required placeholder="e.g. Mix “Lantern”" className="input" />
            <ArtistSelect artists={artists} defaultValue={artistFilter} />
            <ActivitySelect defaultValue="Mixing" />
            <textarea aria-label="Notes" name="notes" rows={3} placeholder="Notes" className="input" />
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="billable" defaultChecked /> Billable</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="startNow" defaultChecked /> Start the timer now</label>
            <button className="btn-primary">Create task</button>
          </form>
          {artists.length === 0 && <p className="mt-3 text-xs text-gray-500">Add bands and artists under <Link href="/artists" className="link">Artists / Groups</Link> to assign tasks to them.</p>}
        </Card>
      </div>
    </>
  );
}

function ArtistSelect({ artists, defaultValue }: { artists: { id: string; name: string }[]; defaultValue?: string | null }) {
  return (
    <select name="artistId" defaultValue={defaultValue ?? ""} className="input" aria-label="Band or artist">
      <option value="">Band / artist…</option>
      {artists.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
  );
}

function ActivitySelect({ defaultValue }: { defaultValue: string }) {
  return (
    <select name="activity" defaultValue={defaultValue} className="input" aria-label="Activity">
      {ACTIVITIES.map((a) => <option key={a}>{a}</option>)}
    </select>
  );
}
