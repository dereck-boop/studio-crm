import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ago, fmtDate, fmtDateTime, fullName } from "@/lib/format";
import { bandPageUrl } from "@/lib/bandPage";
import { CopyLink } from "@/components/CopyLink";
import { Linkify } from "@/components/Linkify";
import { hours, loggedSeconds } from "@/lib/time";
import { projectTone } from "@/lib/status";
import { NotesPanel } from "@/components/NotesPanel";
import { Badge, Card, EmailFlash, Field, PageHeader } from "@/components/ui";
import { ClientSelect } from "@/components/ClientSelect";
import {
  addBandResource, addMember, deleteArtist, deleteBandMessage, deleteBandResource, emailBandPageLink, postBandMessage, removeMember, setBandLeader, setBandReviewUrl, turnOffBandPage, turnOnBandPage, updateArtist,
} from "../actions";
import { invoiceTime } from "../../invoices/actions";

export default async function ArtistPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ emailed?: string; email_error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const flash = await searchParams;
  const a = await db.artist.findFirst({
    where: { id, studioId: user.studioId },
    include: { members: { include: { contact: true } }, projects: { orderBy: { createdAt: "desc" } }, timeTasks: { include: { entries: true }, orderBy: { updatedAt: "desc" } } },
  });
  if (!a) notFound();
  const [contacts, hourly, views, resources, messages] = await Promise.all([
    db.contact.findMany({ where: { studioId: user.studioId }, orderBy: { firstName: "asc" } }),
    db.service.findFirst({ where: { studioId: user.studioId, active: true, unit: "hour" }, orderBy: { createdAt: "asc" } }),
    db.bandPageView.groupBy({ by: ["contactId"], where: { artistId: id }, _max: { viewedAt: true }, _count: true }),
    db.bandResource.findMany({ where: { studioId: user.studioId, OR: [{ artistId: id }, { artistId: null }] }, orderBy: { createdAt: "desc" } }),
    db.bandMessage.findMany({ where: { artistId: id }, include: { contact: true, user: true }, orderBy: { createdAt: "desc" }, take: 30 }),
  ]);
  const viewsBy = new Map(views.map((v) => [v.contactId, v]));
  const unbilled = a.timeTasks.filter((t) => t.billable).flatMap((t) => t.entries.filter((e) => e.billable && e.endedAt && !e.invoiceItemId));
  const unbilledSecs = loggedSeconds(unbilled);
  const defaultRate = hourly?.unitPrice ?? null; // the first hourly price-list item
  const memberIds = new Set(a.members.map((m) => m.contactId));
  const clientOptions = [...contacts].sort((x, y) => Number(memberIds.has(y.id)) - Number(memberIds.has(x.id))).map((c) => ({ value: c.id, label: fullName(c) }));
  return (
    <>
      <PageHeader title={a.name} subtitle={[a.kind, a.genre].filter(Boolean).join(" · ")}
        actions={<Link href={`/projects/new?artistId=${id}`} className="btn-primary">New project</Link>} />
      <EmailFlash emailed={flash.emailed} error={flash.email_error} />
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
              <select aria-label="Member to add" name="contactId" required className="input w-auto">
                <option value="">Choose contact…</option>
                {contacts.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}
              </select>
              <input aria-label="Role (vocals, guitar…)" name="role" placeholder="Role (vocals, guitar…)" className="input w-48" />
              <button className="btn-secondary">Add member</button>
            </form>
          </Card>
          <div id="band-page" className="scroll-mt-6">
            <Card title="Private band page">
              <p className="mb-3 text-sm text-gray-600">Each member gets their own link to the band&apos;s page: projects, songs in progress, review links, releases, credits, sessions, what you share and messages. Turn off one person&apos;s link any time without affecting the others. Only the leader sees invoices, quotes and deposits: sent ones (not drafts) on this band&apos;s projects, plus any made out to the leader that aren&apos;t on a project.</p>
              {a.members.length === 0 ? <p className="text-sm text-gray-500">Add members above first.</p> : (
                <ul className="divide-y divide-gray-100">
                  {a.members.map((m) => {
                    const v = viewsBy.get(m.contactId);
                    const hidden = <><input type="hidden" name="artistId" value={id} /><input type="hidden" name="contactId" value={m.contactId} /></>;
                    return (
                      <li key={m.contactId} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                        <span>
                          <span className="font-medium">{fullName(m.contact)}</span>
                          {a.leaderId === m.contactId && <span className="ml-2"><Badge tone="green">leader · money</Badge></span>}
                          <span className="block text-xs text-gray-500">
                            {m.pageToken ? (v?._max.viewedAt ? `Last opened ${ago(v._max.viewedAt)} · ${v._count} ${v._count === 1 ? "visit" : "visits"}` : "Link on, not opened yet") : "No access"}
                          </span>
                        </span>
                        <span className="flex flex-wrap items-center gap-2">
                          {m.pageToken ? (
                            <>
                              <CopyLink url={bandPageUrl(m.pageToken)} label="Copy link" />
                              <a href={`/band/${m.pageToken}`} target="_blank" rel="noreferrer" className="text-xs link">Preview</a>
                              {m.contact.email && <form action={emailBandPageLink}>{hidden}<button className="text-xs link">Email link</button></form>}
                              <form action={turnOffBandPage}>{hidden}<button className="text-xs text-red-500">Turn off</button></form>
                            </>
                          ) : (
                            <form action={turnOnBandPage}>{hidden}<button className="btn-secondary btn-sm">Turn on link</button></form>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              <form action={setBandReviewUrl} className="mt-3 space-y-2 border-t border-gray-100 pt-3">
                <input type="hidden" name="artistId" value={id} />
                <div className="flex flex-wrap items-end gap-2">
                  <Field label="Review link (review.quiet.house)" className="min-w-64 flex-1"><input name="reviewUrl" defaultValue={a.reviewUrl ?? ""} placeholder="https://review.quiet.house/…" className="input" /></Field>
                  <button className="btn-secondary">Save</button>
                </div>
                <label className="flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" name="emailBand" defaultChecked /> Email the band when this link changes</label>
                <p className="text-xs text-gray-500">The band page&apos;s &ldquo;Listen and leave notes&rdquo; button only shows once this is filled in.</p>
              </form>
              {a.members.length > 0 && (
                <form action={setBandLeader} className="mt-3 flex flex-wrap items-end gap-2 border-t border-gray-100 pt-3">
                  <input type="hidden" name="artistId" value={id} />
                  <Field label="Leader (handles money)">
                    <select key={a.leaderId ?? ""} name="contactId" defaultValue={a.leaderId ?? ""} className="input w-auto">
                      <option value="">Nobody yet (money hidden from everyone)</option>
                      {a.members.map((m) => <option key={m.contactId} value={m.contactId}>{fullName(m.contact)}</option>)}
                    </select>
                  </Field>
                  <button className="btn-secondary">Save</button>
                </form>
              )}
            </Card>
          </div>
          <Card title="Shared with the band">
            <ul className="mb-4 divide-y divide-gray-100">
              {resources.length === 0 && <li className="text-sm text-gray-500">Nothing shared yet. Add links, guides or notes (prep checklists, reference tracks, lyric sheets, a Dropbox folder).</li>}
              {resources.map((r) => (
                <li key={r.id} className="group flex items-start justify-between gap-3 py-2 text-sm">
                  <span>
                    {r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="font-medium link">{r.title}</a> : <span className="font-medium">{r.title}</span>}
                    {!r.artistId && <span className="ml-2"><Badge tone="blue">every band</Badge></span>}
                    <span className="ml-2 text-xs text-gray-500">{fmtDate(r.createdAt)}</span>
                    {r.body && <span className="mt-0.5 block whitespace-pre-line text-gray-600"><Linkify text={r.body} /></span>}
                  </span>
                  <form action={deleteBandResource} className="opacity-0 group-hover:opacity-100">
                    <input type="hidden" name="id" value={r.id} /><input type="hidden" name="artistId" value={id} />
                    <button className="text-xs text-red-500">Remove</button>
                  </form>
                </li>
              ))}
            </ul>
            <form action={addBandResource} className="grid gap-3 border-t border-gray-100 pt-3 sm:grid-cols-2">
              <input type="hidden" name="artistId" value={id} />
              <Field label="Title"><input name="title" required placeholder="Session prep checklist" className="input" /></Field>
              <Field label="Link (optional)"><input name="url" placeholder="https://" className="input" /></Field>
              <Field label="Note (optional)" className="sm:col-span-2"><textarea name="body" rows={2} className="input" /></Field>
              <div className="flex flex-wrap items-center gap-4 text-sm sm:col-span-2">
                <label className="flex items-center gap-2"><input type="checkbox" name="everyone" /> Show to every band</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="email" defaultChecked /> Email the band</label>
                <button className="btn-secondary">Share</button>
              </div>
            </form>
          </Card>
          <div id="messages" className="scroll-mt-6">
            <Card title="Message wall">
              <form action={postBandMessage} className="mb-3 space-y-2">
                <input type="hidden" name="artistId" value={id} />
                <textarea aria-label={`Post on ${a.name}'s wall. Every member with a link sees it on their page.`} name="body" required rows={2} maxLength={4000} placeholder={`Post on ${a.name}'s wall. Every member with a link sees it on their page.`} className="input" />
                <div className="flex items-center gap-4 text-sm">
                  <label className="flex items-center gap-2"><input type="checkbox" name="email" defaultChecked /> Email the band</label>
                  <button className="btn-secondary btn-sm">Post</button>
                </div>
              </form>
              {messages.length === 0 ? <p className="text-sm text-gray-500">Nothing on the wall yet. Members can post from their band page, and you get an email for each new post.</p> : (
                <ul className="divide-y divide-gray-100">
                  {messages.map((m) => (
                    <li key={m.id} className="group py-2 text-sm">
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-xs text-gray-500"><strong className="text-gray-800">{m.user ? m.user.name : m.contact ? fullName(m.contact) : "Someone"}</strong> · {fmtDateTime(m.createdAt)}</div>
                        <form action={deleteBandMessage} className="sm:opacity-0 sm:group-hover:opacity-100">
                          <input type="hidden" name="id" value={m.id} /><input type="hidden" name="artistId" value={id} />
                          <button className="text-xs text-red-500">Delete</button>
                        </form>
                      </div>
                      <p className="mt-0.5 whitespace-pre-line break-words text-gray-700"><Linkify text={m.body} /></p>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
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
            <Field label="Sent by (producer / engineer)">
              <select key={a.referrerId ?? ""} name="referrerId" defaultValue={a.referrerId ?? ""} className="input">
                <option value="">Nobody (came to you directly)</option>
                {contacts.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}
              </select>
            </Field>
            {a.referrerId && <Link href={`/producers/${a.referrerId}`} className="block text-xs link">Open their producer page →</Link>}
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
