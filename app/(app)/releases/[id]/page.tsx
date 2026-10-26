import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, money, toDateInput } from "@/lib/format";
import { RELEASE_TYPES } from "@/lib/releases";
import { POST_STATUSES, type PostStatus } from "@/lib/content";
import { Badge, Card, Field, PageHeader, Select } from "@/components/ui";
import { addStep, deleteRelease, saveRelease, toggleStep } from "../actions";

export default async function ReleasePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const r = await db.release.findFirst({
    where: { id, studioId: user.studioId },
    include: { artist: true, project: true, steps: { orderBy: [{ dueDate: "asc" }, { sortOrder: "asc" }] }, posts: { orderBy: { scheduledAt: "asc" } }, income: { orderBy: { date: "desc" } } },
  });
  if (!r) notFound();
  const [artists, projects] = await Promise.all([
    db.artist.findMany({ where: { studioId: user.studioId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.project.findMany({ where: { studioId: user.studioId }, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, name: true } }),
  ]);
  const now = new Date();
  const days = Math.ceil((r.releaseDate.getTime() - now.getTime()) / 864e5);
  return (
    <>
      <PageHeader
        title={r.title}
        subtitle={<>{r.type} · {r.own ? "My release" : r.artist?.name ?? "—"} · out {fmtDate(r.releaseDate)} {days > 0 ? <Badge tone="blue">in {days} days</Badge> : days === 0 ? <Badge tone="green">today</Badge> : <Badge>released</Badge>}</>}
        actions={<Link href="/releases" className="btn-secondary">All releases</Link>}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title={`Checklist (${r.steps.filter((s) => s.doneAt).length}/${r.steps.length})`}>
            <ul className="divide-y divide-gray-100">
              {r.steps.map((s) => {
                const late = !s.doneAt && s.dueDate < now;
                return (
                  <li key={s.id} className="flex items-center gap-3 py-2.5">
                    <form action={toggleStep}><input type="hidden" name="id" value={s.id} /><button aria-label={s.doneAt ? "Mark not done" : "Mark done"} className={`flex h-5 w-5 items-center justify-center rounded border ${s.doneAt ? "border-black bg-black text-white" : "border-gray-400"}`}>{s.doneAt ? "✓" : ""}</button></form>
                    <span className={`flex-1 text-sm ${s.doneAt ? "text-gray-400 line-through" : ""}`}>{s.title}</span>
                    <span className={`text-xs ${late ? "font-medium text-red-600" : "text-gray-500"}`}>{fmtDate(s.dueDate)}</span>
                  </li>
                );
              })}
            </ul>
            <form action={addStep} className="mt-3 flex flex-wrap gap-2">
              <input type="hidden" name="id" value={r.id} />
              <input aria-label="Add a step" name="title" required placeholder="Add a step" className="input flex-1" />
              <input aria-label="Due date" name="dueDate" type="date" required className="input w-auto" />
              <button className="btn-secondary">Add</button>
            </form>
            <p className="mt-3 text-xs text-gray-500">Steps due show up in your morning email. Moving the release date moves every step not done yet.</p>
          </Card>
          <Card title="Release posts" actions={<Link href="/content" className="text-xs link">Content calendar</Link>}>
            <ul className="divide-y divide-gray-100 text-sm">
              {r.posts.map((p) => <li key={p.id} className="flex justify-between gap-2 py-2"><Link href={`/content/${p.id}`} className="link">{p.title}</Link><span className="text-xs text-gray-500">{fmtDate(p.scheduledAt)} · {POST_STATUSES[p.status as PostStatus]?.label}</span></li>)}
              {r.posts.length === 0 && <li className="py-2 text-gray-500">None.</li>}
            </ul>
          </Card>
          {r.income.length > 0 && (
            <Card title="Earned so far">
              <ul className="text-sm">{r.income.map((i) => <li key={i.id} className="flex justify-between py-1"><span>{i.kind}{i.period && ` · ${i.period}`}</span><span>{money(i.amount)}</span></li>)}</ul>
              <p className="mt-2 text-right font-medium">{money(r.income.reduce((s, i) => s + i.amount, 0))}</p>
            </Card>
          )}
        </div>
        <Card title="Details">
          <form action={saveRelease} className="space-y-3">
            <input type="hidden" name="id" value={r.id} />
            <Field label="Title"><input name="title" required defaultValue={r.title} className="input" /></Field>
            <Field label="Type"><Select name="type" defaultValue={r.type} options={RELEASE_TYPES.map((t) => ({ value: t, label: t }))} /></Field>
            <Field label="Release date"><input name="releaseDate" type="date" required defaultValue={toDateInput(r.releaseDate)} className="input" /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="own" defaultChecked={r.own} /> My own release</label>
            <Field label="Artist"><Select name="artistId" defaultValue={r.artistId} placeholder="—" options={artists.map((a) => ({ value: a.id, label: a.name }))} /></Field>
            <Field label="Project"><Select name="projectId" defaultValue={r.projectId} placeholder="—" options={projects.map((p) => ({ value: p.id, label: p.name }))} /></Field>
            <Field label="Distributor"><input name="distributor" defaultValue={r.distributor ?? ""} className="input" /></Field>
            <div className="grid grid-cols-2 gap-2"><Field label="UPC"><input name="upc" defaultValue={r.upc ?? ""} className="input" /></Field><Field label="ISRC"><input name="isrc" defaultValue={r.isrc ?? ""} className="input" /></Field></div>
            <Field label="Pre-save link"><input name="presaveUrl" type="url" defaultValue={r.presaveUrl ?? ""} className="input" /></Field>
            <Field label="Smart link (after release)"><input name="smartLinkUrl" type="url" defaultValue={r.smartLinkUrl ?? ""} className="input" /></Field>
            <Field label="Notes"><textarea name="notes" rows={3} defaultValue={r.notes ?? ""} className="input" /></Field>
            <button className="btn-primary w-full">Save</button>
          </form>
          {r.project && <p className="mt-3 text-sm">Project: <Link href={`/projects/${r.project.id}`} className="link">{r.project.name}</Link></p>}
          <form action={deleteRelease} className="mt-4"><input type="hidden" name="id" value={r.id} /><button className="text-xs text-red-600">Delete release</button></form>
        </Card>
      </div>
    </>
  );
}
