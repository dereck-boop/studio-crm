import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { RELEASE_TYPES } from "@/lib/releases";
import { Badge, Card, Empty, Field, PageHeader, Select } from "@/components/ui";
import { createRelease } from "./actions";

export const metadata = { title: "Releases" };

export default async function ReleasesPage({ searchParams }: { searchParams: Promise<{ projectId?: string }> }) {
  const user = await requireUser();
  const { projectId } = await searchParams;
  const [releases, artists, projects] = await Promise.all([
    db.release.findMany({ where: { studioId: user.studioId }, include: { artist: true, steps: true }, orderBy: { releaseDate: "desc" } }),
    db.artist.findMany({ where: { studioId: user.studioId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    db.project.findMany({ where: { studioId: user.studioId }, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, name: true } }),
  ]);
  const now = new Date();
  return (
    <>
      <PageHeader title="Releases" subtitle="Your own releases and the artists you produce: a dated checklist (distributor, Spotify pitch, pre-save), the calendar event, and release-week posts." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          {releases.length === 0 ? <Empty>No releases yet.</Empty> : (
            <ul className="divide-y divide-gray-100">
              {releases.map((r) => {
                const done = r.steps.filter((s) => s.doneAt).length;
                const late = r.steps.filter((s) => !s.doneAt && s.dueDate < now).length;
                return (
                  <li key={r.id} className="flex flex-wrap items-center gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <Link href={`/releases/${r.id}`} className="font-medium link">{r.title}</Link>
                      <div className="text-xs text-gray-500">{r.type} · {r.own ? "My release" : r.artist?.name ?? "—"}</div>
                    </div>
                    <div className="text-right text-sm">
                      <div>{fmtDate(r.releaseDate)}</div>
                      <div className="text-xs">{done}/{r.steps.length} done {late > 0 && <Badge tone="red">{late} late</Badge>}</div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <Card title="Plan a release">
          <form action={createRelease} className="space-y-3">
            <Field label="Title"><input name="title" required className="input" /></Field>
            <Field label="Type"><Select name="type" defaultValue="Single" options={RELEASE_TYPES.map((t) => ({ value: t, label: t }))} /></Field>
            <Field label="Release date"><input name="releaseDate" type="date" required className="input" /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="own" /> It&apos;s my own release</label>
            <Field label="Artist"><Select name="artistId" placeholder="—" options={artists.map((a) => ({ value: a.id, label: a.name }))} /></Field>
            <Field label="Project"><Select name="projectId" defaultValue={projectId} placeholder="—" options={projects.map((p) => ({ value: p.id, label: p.name }))} /></Field>
            <Field label="Distributor"><input name="distributor" placeholder="DistroKid, CD Baby, TuneCore…" className="input" /></Field>
            <button className="btn-primary w-full">Create with checklist</button>
            <p className="text-xs text-gray-500">Adds 12 dated steps (6 weeks out to a month after), a Release event on the calendar, and 4 release-week post ideas.</p>
          </form>
        </Card>
      </div>
    </>
  );
}
