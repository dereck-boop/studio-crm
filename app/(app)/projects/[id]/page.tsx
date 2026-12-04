import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { canSeeMoney, requireUser } from "@/lib/auth";
import { CREDIT_ROLES } from "@/lib/credits";
import { PAID_WITH } from "@/lib/expenses";
import { releaseLink } from "@/lib/formsSend";
import { ClientSelect } from "@/components/ClientSelect";
import { fmtDate, fmtDateTime, fullName, money, titleCase, toDateInput } from "@/lib/format";
import { bookingTone, INACTIVE_BOOKING, invoiceTone, PROJECT_STATUSES, projectTone, quoteTone, TRACK_STAGES } from "@/lib/status";
import { invoiceMilestone } from "../../invoices/actions";
import { NotesPanel } from "@/components/NotesPanel";
import { ProjectForm } from "@/components/ProjectForm";
import { TasksPanel } from "@/components/TasksPanel";
import { Badge, Card, EmailFlash, PageHeader } from "@/components/ui";
import { eventColor, eventWhen } from "@/lib/events";
import { projectCreditsText, studioCreditLine } from "@/lib/credits";
import { CopyLink } from "@/components/CopyLink";
import { startPostFrom } from "../../content/actions";
import {
  addHire, addMilestone, addTrack, billHire, deleteHire, markHirePaid, saveRelease, sendRelease, deleteMilestone, deleteProject, deleteTrack, emailArchiveNotice, saveArchive, saveBandLinks, saveStudioCredit, setProjectStatus, setTrackStage, toggleMilestone, updateProject,
} from "../actions";

export default async function ProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ emailed?: string; email_error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const flash = await searchParams;
  const p = await db.project.findFirst({
    where: { id, studioId: user.studioId },
    include: {
      client: true,
      artist: { include: { referrer: true } },
      company: true,
      referrer: true,
      manager: true,
      milestones: { orderBy: [{ sortOrder: "asc" }], include: { invoice: true } },
      tracks: { orderBy: { sortOrder: "asc" }, include: { credits: { orderBy: { sortOrder: "asc" } }, splits: true } },
      bookings: { orderBy: { startsAt: "asc" }, include: { room: true } },
      invoices: { orderBy: { issueDate: "desc" } },
      quotes: { orderBy: { issueDate: "desc" } },
      timeEntries: { select: { startedAt: true, endedAt: true } },
      events: { orderBy: { startsAt: "asc" } },
      expenses: { orderBy: { date: "desc" } },
      sessionHires: { orderBy: { createdAt: "asc" }, include: { contact: true, expense: true } },
      releases: { orderBy: { releaseDate: "desc" }, take: 1 },
    },
  });
  if (!p) notFound();
  const path = `/projects/${id}`;
  const invoiced = p.invoices.filter((i) => i.status !== "VOID").reduce((s, i) => s + i.total, 0);
  const paid = p.invoices.reduce((s, i) => s + i.amountPaid, 0);
  const hours = p.timeEntries.reduce((s, t) => s + ((t.endedAt ?? new Date()).getTime() - t.startedAt.getTime()) / 36e5, 0);
  const spent = p.expenses.reduce((s, e) => s + e.amount, 0);
  const bookedHours = p.bookings.filter((b) => !INACTIVE_BOOKING.includes(b.status)).reduce((s, b) => s + (b.endsAt.getTime() - b.startsAt.getTime()) / 36e5, 0);
  const sentBy = p.referrer ?? p.artist?.referrer;
  const seesMoney = canSeeMoney(user.role);
  const owedOut = p.sessionHires.filter((h) => !h.expenseId).reduce((s, h) => s + h.fee, 0);
  const contacts = seesMoney ? await db.contact.findMany({ where: { studioId: user.studioId }, orderBy: { firstName: "asc" }, select: { id: true, firstName: true, lastName: true } }) : [];
  const plan = p.releases[0];
  return (
    <>
      <PageHeader
        title={p.name}
        subtitle={<>
          {[p.type, p.artist?.name, p.client && fullName(p.client)].filter(Boolean).join(" · ")}
          {sentBy && <> · sent by <Link href={`/producers/${sentBy.id}`} className="link">{fullName(sentBy)}</Link></>}
        </>}
        actions={
          <>
            <form action={startPostFrom}><input type="hidden" name="projectId" value={id} /><button className="btn-secondary">Make a post</button></form>
            <Link href={`/quotes/new?projectId=${id}${p.clientId ? `&contactId=${p.clientId}` : ""}`} className="btn-secondary">New quote</Link>
            <Link href={`/invoices/new?projectId=${id}${p.clientId ? `&contactId=${p.clientId}` : ""}`} className="btn-secondary">New invoice</Link>
            <Link href={`/bookings/new?projectId=${id}${p.clientId ? `&contactId=${p.clientId}` : ""}`} className="btn-primary">Book session</Link>
          </>
        }
      />
      <EmailFlash emailed={flash.emailed} error={flash.email_error} />
      <div className="mb-6 flex flex-wrap gap-1">
        {PROJECT_STATUSES.map((s) => (
          <form key={s} action={setProjectStatus}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value={s} />
            <button className={`rounded-[3px] border px-3 py-1 text-xs ${p.status === s ? "border-brand-600 bg-brand-600 text-white" : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"}`}>{titleCase(s)}</button>
          </form>
        ))}
      </div>
      <div className="mb-6 grid gap-4 sm:grid-cols-5">
        <div className="card p-4"><div className="text-xs text-gray-500">Budget</div><div className="text-lg font-semibold">{p.budget ? money(p.budget) : "—"}</div></div>
        <div className="card p-4"><div className="text-xs text-gray-500">Invoiced / paid</div><div className="text-lg font-semibold">{money(invoiced)} <span className="text-sm font-normal text-gray-500">/ {money(paid)}</span></div></div>
        <div className="card p-4"><div className="text-xs text-gray-500">Profit so far</div><div className={`text-lg font-semibold ${paid - spent < 0 ? "text-red-600" : ""}`}>{money(paid - spent)}</div><div className="text-xs text-gray-500">{spent ? `paid in, less ${money(spent)} spent` : "paid in, nothing spent"}</div>{owedOut > 0 && <div className="text-xs text-amber-700">{money(owedOut)} still to pay players</div>}</div>
        <div className="card p-4"><div className="text-xs text-gray-500">Booked hours</div><div className="text-lg font-semibold">{bookedHours.toFixed(1)}</div></div>
        <div className="card p-4"><div className="text-xs text-gray-500">Tracked hours</div><div className="text-lg font-semibold">{hours.toFixed(1)}</div></div>
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Milestones">
            <ol className="mb-4 space-y-2">
              {p.milestones.length === 0 && <li className="text-sm text-gray-500">Add milestones like “Tracking complete”, “Mix approval”, “Masters delivered”.</li>}
              {p.milestones.map((m) => (
                <li key={m.id} className="group flex items-center gap-3 text-sm">
                  <form action={toggleMilestone}>
                    <input type="hidden" name="id" value={m.id} /><input type="hidden" name="projectId" value={id} />
                    <button className={`flex h-5 w-5 items-center justify-center rounded-full border text-[10px] ${m.completedAt ? "border-brand-600 bg-brand-600 text-white" : "border-gray-400"}`}>{m.completedAt ? "✓" : ""}</button>
                  </form>
                  <span className={`flex-1 ${m.completedAt ? "text-gray-400 line-through" : ""}`}>{m.title}</span>
                  {m.billAmount && (m.invoice ? (
                    <Link href={`/invoices/${m.invoice.id}`}><Badge tone={m.invoice.status === "PAID" ? "green" : "blue"}>{m.invoice.number} · {m.invoice.status.toLowerCase()}</Badge></Link>
                  ) : (
                    <form action={invoiceMilestone}><input type="hidden" name="milestoneId" value={m.id} /><button className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700 hover:bg-brand-100">Invoice {money(m.billAmount)}</button></form>
                  ))}
                  <span className={`text-xs ${!m.completedAt && m.dueDate && m.dueDate < new Date() ? "text-red-600" : "text-gray-500"}`}>{fmtDate(m.dueDate)}</span>
                  <form action={deleteMilestone} className="opacity-0 group-hover:opacity-100">
                    <input type="hidden" name="id" value={m.id} /><input type="hidden" name="projectId" value={id} />
                    <button className="text-xs text-red-500">×</button>
                  </form>
                </li>
              ))}
            </ol>
            <form action={addMilestone} className="grid gap-2 border-t border-gray-100 pt-3 sm:grid-cols-[1fr_auto_8rem_auto]">
              <input type="hidden" name="projectId" value={id} />
              <input aria-label="Milestone" name="title" required placeholder="Milestone" className="input" />
              <input aria-label="Due date" name="dueDate" type="date" className="input" />
              <input aria-label="Bill $ (opt.)" name="billAmount" placeholder="Bill $ (opt.)" className="input" />
              <button className="btn-secondary">Add</button>
            </form>
          </Card>
          <Card title="Songs / tracks">
            <ul className="mb-4 divide-y divide-gray-100">
              {p.tracks.length === 0 && <li className="text-sm text-gray-500">No songs yet.</li>}
              {p.tracks.map((t, i) => (
                <li key={t.id} className="group flex flex-wrap items-center gap-3 py-2 text-sm">
                  <span className="w-6 text-gray-400">{i + 1}</span>
                  <span className="flex-1">
                    <Link href={`/projects/${id}/songs/${t.id}`} className="font-medium link">{t.title}</Link>
                    <span className="ml-2 inline-flex gap-1 align-middle">
                      {t.splits.length > 0 ? (t.splits.every((x) => x.signedAt) ? <Badge tone="green">splits signed</Badge> : <Badge tone="amber">splits {t.splits.filter((x) => x.signedAt).length}/{t.splits.length}</Badge>) : <Badge>no splits</Badge>}
                      {t.credits.length > 0 && <Badge tone="teal">{t.credits.length} credits</Badge>}
                    </span>
                  </span>
                  <div className="flex gap-0.5">
                    {TRACK_STAGES.map((s) => (
                      <form key={s} action={setTrackStage}>
                        <input type="hidden" name="id" value={t.id} /><input type="hidden" name="projectId" value={id} /><input type="hidden" name="stage" value={s} />
                        <button title={s} className={`rounded px-2 py-0.5 text-[11px] ${t.stage === s ? "bg-brand-600 text-white" : TRACK_STAGES.indexOf(s) < TRACK_STAGES.indexOf(t.stage) ? "bg-brand-100 text-brand-700" : "bg-gray-100 text-gray-500"}`}>{s}</button>
                      </form>
                    ))}
                  </div>
                  <form action={deleteTrack} className="opacity-0 group-hover:opacity-100">
                    <input type="hidden" name="id" value={t.id} /><input type="hidden" name="projectId" value={id} />
                    <button className="text-xs text-red-500">×</button>
                  </form>
                </li>
              ))}
            </ul>
            <form action={addTrack} className="flex gap-2 border-t border-gray-100 pt-3">
              <input type="hidden" name="projectId" value={id} />
              <input aria-label="Song title" name="title" required placeholder="Song title" className="input" />
              <button className="btn-secondary">Add</button>
            </form>
          </Card>
          {p.tracks.some((t) => t.credits.length || t.splits.length) && (
            <Card title="Release credits" actions={<div className="flex gap-2"><CopyLink url={projectCreditsText(p, p.tracks, studioCreditLine(p, user.studio))} label="Copy all credits" /><a href={`/projects/${id}/credits.csv`} className="btn-secondary">CSV</a><Link href={`/projects/${id}/label-copy`} className="btn-secondary">Label copy</Link></div>}>
              <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-sm text-gray-700">{projectCreditsText(p, p.tracks, studioCreditLine(p, user.studio))}</pre>
            </Card>
          )}
          {seesMoney && (
            <Card title="Session players">
              <p className="mb-3 text-sm text-gray-600">Musicians and singers you hire for a flat fee. Each gets a short release (work for hire) to sign on their phone. Marking one paid adds it to Expenses as a session player payment, so it counts in profit, Tax Time and their 1099.</p>
              {p.sessionHires.length > 0 && (
                <ul className="mb-4 divide-y divide-gray-100">
                  {p.sessionHires.map((h) => (
                    <li key={h.id} className="space-y-2 py-3 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{h.contactId ? <Link href={`/contacts/${h.contactId}`} className="link">{h.name}</Link> : h.name}</span>
                        <span className="text-gray-500">{h.role}{h.workDate && ` · ${fmtDate(h.workDate)}`}</span>
                        <span className="ml-auto font-medium tabular-nums">{money(h.fee)}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {h.signedAt ? <Badge tone="green">release signed {fmtDate(h.signedAt)}</Badge> : h.sentAt ? <Badge tone="blue">release sent</Badge> : <Badge>release not sent</Badge>}
                        {h.expense ? <Link href={`/expenses/${h.expense.id}`}><Badge tone="green">paid {fmtDate(h.expense.date)}{h.expense.paidWith && ` · ${h.expense.paidWith}`}</Badge></Link> : <Badge tone="amber">not paid</Badge>}
                        {h.invoiceId && <Link href={`/invoices/${h.invoiceId}`}><Badge tone="blue">on client invoice</Badge></Link>}
                        <span className="ml-auto flex flex-wrap items-center gap-2">
                          <a href={releaseLink(h.token)} target="_blank" rel="noreferrer" className="text-xs link">View release</a>
                          {!h.signedAt && <CopyLink url={releaseLink(h.token)} label="Link" />}
                          {!h.signedAt && <form action={sendRelease}><input type="hidden" name="id" value={h.id} /><button className="text-xs link" disabled={!h.contact?.email}>{h.sentAt ? "Email again" : "Email to sign"}</button></form>}
                          {!h.invoiceId && h.fee > 0 && <form action={billHire}><input type="hidden" name="id" value={h.id} /><button className="text-xs link">Bill the client</button></form>}
                          {!h.signedAt && !h.expenseId && <form action={deleteHire}><input type="hidden" name="id" value={h.id} /><button className="text-xs text-red-600">Remove</button></form>}
                        </span>
                      </div>
                      {h.expenseId ? (
                        <form action={markHirePaid}><input type="hidden" name="id" value={h.id} /><input type="hidden" name="undo" value="1" /><button className="text-xs text-gray-500 underline">Undo payment (deletes the expense)</button></form>
                      ) : (
                        <form action={markHirePaid} className="flex flex-wrap items-center gap-2">
                          <input type="hidden" name="id" value={h.id} />
                          <input aria-label="Date paid" name="paidAt" type="date" defaultValue={toDateInput(new Date())} className="input w-auto" />
                          <select aria-label="How you paid" name="paidMethod" className="input w-auto" defaultValue="">
                            <option value="">How you paid…</option>
                            {PAID_WITH.map((m) => <option key={m}>{m}</option>)}
                          </select>
                          <button className="btn-secondary btn-sm">Mark paid</button>
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <details open={p.sessionHires.length === 0} className="rounded-md border border-gray-200 p-3">
                <summary className="cursor-pointer text-sm font-medium">Hire a player</summary>
                <form action={addHire} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="projectId" value={id} />
                  <ClientSelect name="contactId" label="Who" newLabel="+ New person…" options={contacts.map((c) => ({ value: c.id, label: fullName(c) }))} />
                  <label className="block"><span className="label">What they played or sang</span><input name="role" required list="hire-roles" placeholder="Bass, Background vocals…" className="input" /></label>
                  <datalist id="hire-roles">{CREDIT_ROLES.map((r) => <option key={r} value={r} />)}</datalist>
                  <label className="block"><span className="label">Flat fee ($)</span><input name="fee" inputMode="decimal" required className="input" /></label>
                  <label className="block"><span className="label">Session date</span><input name="workDate" type="date" className="input" /></label>
                  <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="credit" defaultChecked={p.tracks.length > 0} /> Credit them on every song ({p.tracks.length})</label>
                  <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="send" defaultChecked /> Email them the release to sign now</label>
                  <div className="sm:col-span-2"><button className="btn-primary">Hire</button></div>
                </form>
              </details>
            </Card>
          )}
          <Card title="Release info" actions={<Link href={`/projects/${id}/label-copy`} className="text-sm link">Label copy</Link>}>
            <p className="mb-3 text-sm text-gray-600">Typed once, used on the label copy, credits and every song&apos;s paperwork.{plan && " Blank UPC and date use the planned release."}</p>
            <form action={saveRelease} className="grid gap-3 sm:grid-cols-2" key={`${p.updatedAt.getTime()}`}>
              <input type="hidden" name="id" value={id} />
              <label className="block"><span className="label">Label (blank = self-released)</span><input name="label" defaultValue={p.label ?? ""} className="input" /></label>
              <label className="block"><span className="label">Release date</span><input name="releaseDate" type="date" defaultValue={toDateInput(p.releaseDate ?? plan?.releaseDate)} className="input" /></label>
              <label className="block"><span className="label">UPC / barcode</span><input name="upc" inputMode="numeric" defaultValue={p.upc ?? plan?.upc ?? ""} placeholder="From your distributor" className="input font-mono" /></label>
              <span className="hidden sm:block" />
              <label className="block"><span className="label">℗ line (who owns the recordings)</span><input name="pLine" defaultValue={p.pLine ?? ""} placeholder={`${new Date().getFullYear()} ${p.artist?.name ?? "Artist name"}`} className="input" /></label>
              <label className="block"><span className="label">© line (artwork and packaging)</span><input name="cLine" defaultValue={p.cLine ?? ""} placeholder={`${new Date().getFullYear()} ${p.artist?.name ?? "Artist name"}`} className="input" /></label>
              <div className="sm:col-span-2"><button className="btn-secondary btn-sm">Save release info</button></div>
            </form>
          </Card>
          <Card title="Sessions">
            {p.bookings.length === 0 ? <p className="text-sm text-gray-500">No sessions booked.</p> : (
              <ul className="divide-y divide-gray-100">
                {p.bookings.map((b) => (
                  <li key={b.id} className="flex justify-between py-2 text-sm">
                    <Link href={`/bookings/${b.id}`} className="link">{fmtDateTime(b.startsAt)} · {b.room.name}</Link>
                    <Badge tone={bookingTone[b.status]}>{b.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Release dates & events" actions={<div className="flex gap-3"><Link href={`/releases?projectId=${id}`} className="text-sm link">Plan a release</Link><Link href={`/events?projectId=${id}&kind=Release`} className="text-sm link">+ Add</Link></div>}>
            {p.events.length === 0 ? <p className="text-sm text-gray-500">No release date or events yet.</p> : (
              <ul className="divide-y divide-gray-100">
                {p.events.map((e) => (
                  <li key={e.id} className="flex items-center gap-2 py-2 text-sm">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: eventColor(e.kind) }} />
                    <Link href={`/events/${e.id}`} className="link">{e.title}</Link>
                    <span className="ml-auto text-gray-500">{e.kind} · {eventWhen(e)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title={`Expenses · ${money(spent)}`} actions={<Link href={`/expenses?projectId=${id}`} className="text-sm link">+ Add</Link>}>
            {p.expenses.length === 0 ? <p className="text-sm text-gray-500">Nothing spent on this project yet. Log session players, outside studio time or gear rental here to see the real profit.</p> : (
              <ul className="divide-y divide-gray-100 text-sm">
                {p.expenses.map((e) => (
                  <li key={e.id} className="flex justify-between py-2"><Link href={`/expenses/${e.id}`} className="link">{fmtDate(e.date)} · {e.vendor}</Link><span className="tabular-nums">{money(e.amount)}</span></li>
                ))}
              </ul>
            )}
          </Card>
          {(p.quotes.length > 0 || p.invoices.length > 0) && (
            <Card title="Quotes & invoices">
              <ul className="divide-y divide-gray-100 text-sm">
                {p.quotes.map((q) => (
                  <li key={q.id} className="flex justify-between py-2"><Link href={`/quotes/${q.id}`} className="link">Quote {q.number}</Link><Badge tone={quoteTone[q.status]}>{titleCase(q.status)}</Badge></li>
                ))}
                {p.invoices.map((i) => (
                  <li key={i.id} className="flex justify-between py-2">
                    <Link href={`/invoices/${i.id}`} className="link">Invoice {i.number} · {money(i.total)}</Link>
                    <Badge tone={invoiceTone[i.status]}>{titleCase(i.status)}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <div id="files" className="scroll-mt-6">
            <Card title="Session files">
              <p className="mb-3 text-sm text-gray-600">Where the raw sessions live, so you can find them in two years when someone asks for stems.{p.keepFilesUntil && <> Kept until <strong>{fmtDate(p.keepFilesUntil)}</strong>{p.keepFilesUntil < new Date() && <span className="text-red-600"> (past)</span>}.</>}</p>
              <form action={saveArchive} className="grid gap-3 sm:grid-cols-3">
                <input type="hidden" name="id" value={id} />
                <label className="block sm:col-span-3"><span className="label">Where they are</span><input name="archiveLocation" defaultValue={p.archiveLocation ?? ""} placeholder="e.g. Archive drive 3 / 2026 / Artist name, or a Dropbox link" className="input" /></label>
                <label className="block"><span className="label">Archived on</span><input name="archivedAt" type="date" defaultValue={toDateInput(p.archivedAt)} className="input" /></label>
                <label className="block"><span className="label">Keep until</span><input name="keepFilesUntil" type="date" defaultValue={toDateInput(p.keepFilesUntil)} className="input" /></label>
                <div className="flex items-end gap-2">
                  <button className="btn-secondary btn-sm">Save</button>
                  {!p.archivedAt && <button name="today" value="1" className="btn-primary btn-sm">Archived today</button>}
                </div>
              </form>
              <p className="mt-2 text-xs text-gray-500">Leave &ldquo;Keep until&rdquo; empty and it&apos;s set {user.studio.fileRetentionMonths} months after archiving (Studio Settings). You get a reminder a month before.</p>
              {p.keepFilesUntil && p.client?.email && (
                <form action={emailArchiveNotice} className="mt-3"><input type="hidden" name="id" value={id} /><button className="text-sm link">Email {p.client.firstName} a heads-up so they can ask for a copy</button></form>
              )}
            </Card>
          </div>
          <NotesPanel parent={{ projectId: id }} path={path} />
        </div>
        <div className="space-y-6">
          <TasksPanel parent={{ projectId: id }} path={path} studioId={user.studioId} />
          <Card title="Your credit">
            <form action={saveStudioCredit} className="space-y-3">
              <input type="hidden" name="id" value={id} />
              <div className="flex flex-wrap gap-4 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" name="didTrack" defaultChecked={p.didTrack} /> Tracked</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="didMix" defaultChecked={p.didMix} /> Mixed</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="didMaster" defaultChecked={p.didMaster} /> Mastered</label>
              </div>
              <label className="block"><span className="label">Credit as</span><input name="creditName" defaultValue={user.studio.creditName ?? user.name} className="input" /></label>
              <button className="btn-secondary btn-sm">Save</button>
              <p className="text-xs text-gray-500">Shows in the credits, release kit and band page as: <strong className="text-gray-700">{studioCreditLine(p, user.studio)}</strong>. &ldquo;Credit as&rdquo; is the same on every project.</p>
            </form>
          </Card>
          <Card title="Band page">
            {p.artist ? (
              <form action={saveBandLinks} className="space-y-3">
                <input type="hidden" name="id" value={id} />
                <label className="block"><span className="label">Listen link (review.quiet.house)</span><input name="reviewUrl" defaultValue={p.reviewUrl ?? ""} placeholder="https://review.quiet.house/…" className="input" /></label>
                <label className="block"><span className="label">Cover art link</span><input name="artworkUrl" defaultValue={p.artworkUrl ?? ""} placeholder="Dropbox / Drive link" className="input" /></label>
                <label className="flex items-center gap-2 text-xs text-gray-600"><input type="checkbox" name="emailBand" defaultChecked /> Email the band when the listen link changes</label>
                <button className="btn-secondary btn-sm">Save</button>
                <p className="text-xs text-gray-500">Shows on <Link href={`/artists/${p.artist.id}#band-page`} className="link">{p.artist.name}</Link>&apos;s private page. Add a link per song on each song&apos;s page.</p>
              </form>
            ) : <p className="text-sm text-gray-500">Pick an artist / group in Details to share this project on their private band page.</p>}
          </Card>
          <Card title="Details">
            <div className="mb-4 flex items-center gap-2 text-sm"><Badge tone={projectTone[p.status]}>{titleCase(p.status)}</Badge> Manager: {p.manager?.name ?? "—"}</div>
            <ProjectForm studioId={user.studioId} project={p} action={updateProject} submit="Save" />
            <form action={deleteProject} className="mt-4 border-t border-gray-100 pt-4">
              <input type="hidden" name="id" value={id} />
              <button className="btn-danger btn-sm">Delete project</button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
