import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fullName } from "@/lib/format";
import { hours, loggedSeconds } from "@/lib/time";
import { projectTone } from "@/lib/status";
import { NotesPanel } from "@/components/NotesPanel";
import { Badge, Card, Field, PageHeader } from "@/components/ui";
import { ClientSelect } from "@/components/ClientSelect";
import { addMember, deleteArtist, removeMember, updateArtist } from "../actions";
import { invoiceTime } from "../../invoices/actions";

export default async function ArtistPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const a = await db.artist.findFirst({
    where: { id, studioId: user.studioId },
    include: { members: { include: { contact: true } }, projects: { orderBy: { createdAt: "desc" } }, timeTasks: { include: { entries: true }, orderBy: { updatedAt: "desc" } } },
  });
  if (!a) notFound();
  const [contacts, hourly] = await Promise.all([
    db.contact.findMany({ where: { studioId: user.studioId }, orderBy: { firstName: "asc" } }),
    db.service.findFirst({ where: { studioId: user.studioId, active: true, unit: "hour" }, orderBy: { createdAt: "asc" } }),
  ]);
  const unbilled = a.timeTasks.filter((t) => t.billable).flatMap((t) => t.entries.filter((e) => e.billable && e.endedAt && !e.invoiceItemId));
  const unbilledSecs = loggedSeconds(unbilled);
  const defaultRate = hourly?.unitPrice ?? null; // the first hourly price-list item
  const memberIds = new Set(a.members.map((m) => m.contactId));
  const clientOptions = [...contacts].sort((x, y) => Number(memberIds.has(y.id)) - Number(memberIds.has(x.id))).map((c) => ({ value: c.id, label: fullName(c) }));
  return (
    <>
      <PageHeader title={a.name} subtitle={[a.kind, a.genre].filter(Boolean).join(" · ")}
        actions={<Link href={`/projects/new?artistId=${id}`} className="btn-primary">New project</Link>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Members">
            <ul className="mb-4 divide-y divide-gray-100">
              {a.members.length === 0 && <li className="text-sm text-gray-500">No members linked.</li>}
              {a.members.map((m) => (
                <li key={m.contactId} className="flex items-center justify-between py-2 text-sm">
                  <span><Link href={`/contacts/${m.contactId}`} className="link">{fullName(m.contact)}</Link>{m.role && <span className="text-gray-500"> · {m.role}</span>}</span>
                  <form action={removeMember}>
                    <input type="hidden" name="artistId" value={id} /><input type="hidden" name="contactId" value={m.contactId} />
                    <button className="text-xs text-red-500">Remove</button>
                  </form>
                </li>
              ))}
            </ul>
            <form action={addMember} className="flex flex-wrap gap-2">
              <input type="hidden" name="artistId" value={id} />
              <select name="contactId" required className="input w-auto">
                <option value="">Choose contact…</option>
                {contacts.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}
              </select>
              <input name="role" placeholder="Role (vocals, guitar…)" className="input w-48" />
              <button className="btn-secondary">Add member</button>
            </form>
          </Card>
          <Card title="Projects">
            {a.projects.length === 0 ? <p className="text-sm text-gray-500">No projects yet.</p> :
              a.projects.map((p) => (
                <div key={p.id} className="flex justify-between py-1.5 text-sm">
                  <Link href={`/projects/${p.id}`} className="link">{p.name}</Link>
                  <Badge tone={projectTone[p.status]}>{p.status.replace("_", " ")}</Badge>
                </div>
              ))}
          </Card>
          <Card title="Time" actions={<Link href={`/time?artist=${id}`} className="text-sm link">Track time →</Link>}>
            {a.timeTasks.length === 0 ? <p className="text-sm text-gray-500">No time logged yet.</p> : (
              <>
                <p className="mb-2 text-sm text-gray-700">{hours(loggedSeconds(a.timeTasks.flatMap((t) => t.entries)))} total</p>
                {a.timeTasks.slice(0, 10).map((t) => (
                  <div key={t.id} className="flex justify-between py-1 text-sm">
                    <span>{t.title} <span className="text-gray-500">· {t.activity}{t.doneAt ? " · done" : ""}</span></span>
                    <span className="tabular-nums">{hours(loggedSeconds(t.entries))}</span>
                  </div>
                ))}
                {unbilledSecs > 0 ? (
                  <form action={invoiceTime} className="mt-4 space-y-3 border-t border-gray-100 pt-4">
                    <input type="hidden" name="artistId" value={id} />
                    <p className="text-sm font-medium text-gray-800">{hours(unbilledSecs)} of billable time not invoiced yet</p>
                    <div className="grid gap-3 sm:grid-cols-3">
                      <Field label="Rate per hour ($)"><input name="rate" required inputMode="decimal" defaultValue={defaultRate != null ? String(defaultRate / 100) : ""} className="input" /></Field>
                      <ClientSelect name="contactId" label="Bill to" options={clientOptions} defaultValue={a.members[0]?.contactId} />
                      <Field label="Project">
                        <select name="projectId" defaultValue={a.projects[0]?.id ?? ""} className="input">
                          <option value="">—</option>
                          {a.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </Field>
                    </div>
                    <button className="btn-primary btn-sm">Invoice unbilled time</button>
                    <p className="text-xs text-gray-500">One line per task with its hours. The time is marked billed so it can&apos;t go on another invoice.</p>
                  </form>
                ) : unbilled.length === 0 && a.timeTasks.some((t) => t.entries.some((e) => e.invoiceItemId)) && (
                  <p className="mt-3 text-xs text-gray-500">All billable time has been invoiced.</p>
                )}
              </>
            )}
          </Card>
          <NotesPanel parent={{ artistId: id }} path={`/artists/${id}`} />
        </div>
        <Card title="Details">
          <form action={updateArtist} className="space-y-3">
            <input type="hidden" name="id" value={id} />
            <Field label="Name"><input name="name" required defaultValue={a.name} className="input" /></Field>
            <Field label="Kind"><input name="kind" defaultValue={a.kind} className="input" /></Field>
            <Field label="Genre"><input name="genre" defaultValue={a.genre ?? ""} className="input" /></Field>
            <Field label="Website"><input name="website" defaultValue={a.website ?? ""} className="input" /></Field>
            <Field label="Notes"><textarea name="notes" rows={3} defaultValue={a.notes ?? ""} className="input" /></Field>
            <button className="btn-primary">Save</button>
          </form>
          <form action={deleteArtist} className="mt-4 border-t border-gray-100 pt-4">
            <input type="hidden" name="id" value={id} />
            <button className="btn-danger btn-sm">Delete</button>
          </form>
        </Card>
      </div>
    </>
  );
}
