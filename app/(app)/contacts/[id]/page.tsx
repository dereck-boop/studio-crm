import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { canSeeMoney, requireUser } from "@/lib/auth";
import { PROS } from "@/lib/credits";
import { inTz } from "@/lib/format";
import { fmtDate, fmtDateTime, fullName, money } from "@/lib/format";
import { bookingTone, projectTone } from "@/lib/status";
import { ContactForm } from "@/components/ContactForm";
import { NotesPanel } from "@/components/NotesPanel";
import { TasksPanel } from "@/components/TasksPanel";
import { Badge, Card, EmailFlash, PageHeader } from "@/components/ui";
import { referralUrl } from "@/lib/referrals";
import { nameDistance } from "@/lib/mergeContacts";
import { clientPageUrl } from "@/lib/clientPage";
import { CopyLink } from "@/components/CopyLink";
import { AgreementCard } from "@/components/AgreementCard";
import { clientHistory, historyLine } from "@/lib/cancellations";
import { addContactToArtist, deleteContact, emailClientPage, mergeContact, removeContactFromArtist, resetClientPage, savePayee, updateContact } from "../actions";

export default async function ContactPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ merged?: string; emailed?: string; email_error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const { merged, emailed, email_error } = await searchParams;
  const contact = await db.contact.findFirst({
    where: { id, studioId: user.studioId },
    include: {
      company: true,
      artists: { include: { artist: true } },
      projects: { orderBy: { createdAt: "desc" } },
      bookings: { orderBy: { startsAt: "desc" }, take: 10, include: { room: true } },
      invoices: { orderBy: { issueDate: "desc" }, take: 10 },
      referredBy: { select: { id: true, firstName: true, lastName: true } },
      referrals: { select: { id: true, firstName: true, lastName: true, referralRewardAt: true } },
      firstLink: { select: { label: true, platform: true } },
      _count: { select: { sentArtists: true, sentProjects: true } },
      sessionHires: { orderBy: { createdAt: "desc" }, include: { project: { select: { id: true, name: true } }, expense: { select: { date: true } } } },
    },
  });
  if (!contact) notFound();
  const referral = await referralUrl(id);
  const path = `/contacts/${id}`;
  const seesMoney = canSeeMoney(user.role);
  const year = inTz(new Date()).getFullYear();
  const paidThisYear = seesMoney
    ? (await db.expense.aggregate({ where: { studioId: user.studioId, payeeId: id, date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } }, _sum: { amount: true } }))._sum.amount ?? 0
    : 0;
  const clientPage = await clientPageUrl(id);
  const history = await clientHistory(id, user.studio.lateCancelHours);
  const [others, artists] = await Promise.all([
    db.contact.findMany({ where: { studioId: user.studioId, id: { not: id } }, select: { id: true, firstName: true, lastName: true, email: true } }),
    db.artist.findMany({ where: { studioId: user.studioId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);
  // Likely duplicates first: same email, or a name a typo or two away.
  const name = fullName(contact);
  const ranked = others
    .map((o) => ({ ...o, d: contact.email && o.email?.toLowerCase() === contact.email.toLowerCase() ? -1 : nameDistance(name, fullName(o)) }))
    .sort((a, b) => a.d - b.d || fullName(a).localeCompare(fullName(b)));
  const soloLinked = contact.artists.some((a) => a.artist.name.toLowerCase() === name.toLowerCase());
  return (
    <>
      <PageHeader
        title={fullName(contact)}
        subtitle={[contact.role, [contact.title, contact.company?.name].filter(Boolean).join(" at "), contact.email, contact.phone].filter(Boolean).join(" · ")}
        actions={
          <>
            <Link href={`/projects/new?clientId=${id}`} className="btn-secondary">New project</Link>
            <Link href={`/bookings/new?contactId=${id}`} className="btn-primary">Book session</Link>
          </>
        }
      />
      <EmailFlash emailed={emailed} error={email_error} />
      {merged && <div className="mb-6 rounded-md border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">Merged {merged} into this contact. Their bookings, invoices, projects and notes are all here now.</div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {(contact._count.sentArtists > 0 || contact._count.sentProjects > 0 || contact.producerPageToken) && (
            <Card title="Producer / engineer">
              <p className="mb-3 text-sm text-gray-600">{contact.firstName} has sent you {contact._count.sentArtists} {contact._count.sentArtists === 1 ? "band" : "bands"}. Their page groups every band, project and review link in one place.</p>
              <Link href={`/producers/${id}`} className="btn-secondary">Open producer page</Link>
            </Card>
          )}
          <Card title="Client page">
            <p className="mb-3 text-sm text-gray-600">A private page for {contact.firstName}: upcoming sessions, quotes, invoices with what&apos;s been paid, and project progress. Linked from every invoice and quote they get.</p>
            <div className="flex flex-wrap gap-2">
              <CopyLink url={clientPage} label="Copy client page link" />
              <a href={clientPage} target="_blank" rel="noreferrer" className="btn-secondary">Open it</a>
              <form action={emailClientPage}><input type="hidden" name="id" value={id} /><button className="btn-secondary" disabled={!contact.email}>Email it to {contact.firstName}</button></form>
              <form action={resetClientPage}><input type="hidden" name="id" value={id} /><button className="text-xs link">Make a new link (old one stops working)</button></form>
            </div>
          </Card>
          <Card title="Project history">
            {contact.projects.length === 0 ? <p className="text-sm text-gray-500">No projects yet.</p> : (
              <ul className="divide-y divide-gray-100">
                {contact.projects.map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/projects/${p.id}`} className="link">{p.name}</Link>
                    <Badge tone={projectTone[p.status]}>{p.status.replace("_", " ")}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Recent bookings">
            {history?.any && <p className={`mb-3 rounded-md p-2 text-xs ${history.noShows || history.lateCancels ? "bg-amber-50 text-amber-900" : "bg-gray-50 text-gray-600"}`}>{historyLine(history)}.</p>}
            {contact.bookings.length === 0 ? <p className="text-sm text-gray-500">No bookings yet.</p> : (
              <ul className="divide-y divide-gray-100">
                {contact.bookings.map((b) => (
                  <li key={b.id} className="flex items-center justify-between py-2 text-sm">
                    <Link href={`/bookings/${b.id}`} className="link">{fmtDateTime(b.startsAt)} · {b.room.name}</Link>
                    <Badge tone={bookingTone[b.status]}>{b.status}</Badge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {contact.invoices.length > 0 && (
            <Card title="Invoices">
              <ul className="divide-y divide-gray-100">
                {contact.invoices.map((i) => (
                  <li key={i.id} className="flex justify-between py-2 text-sm">
                    <Link href={`/invoices/${i.id}`} className="link">{i.number} · {fmtDate(i.issueDate)}</Link>
                    <span>{money(i.total)} · {i.status}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {seesMoney && contact.sessionHires.length > 0 && (
            <Card title="Session work" actions={<span className="text-sm text-gray-600">Paid in {year}: <strong>{money(paidThisYear)}</strong></span>}>
              {paidThisYear >= user.studio.contractorThreshold && <p className="mb-3 rounded-md bg-amber-50 p-2 text-sm text-amber-900">You&apos;ve paid {contact.firstName} {money(user.studio.contractorThreshold)} or more this year, so they&apos;ll likely need a 1099-NEC from you by January 31. {contact.w9ReceivedAt ? "You have their W-9." : "Get a W-9 from them now."} See <Link href="/reports/tax" className="underline">Tax Time</Link>.</p>}
              <ul className="divide-y divide-gray-100">
                {contact.sessionHires.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <Link href={`/projects/${h.project.id}`} className="link">{h.project.name}</Link>
                    <span className="text-gray-500">{h.role}</span>
                    <span className="ml-auto flex items-center gap-2">
                      <Badge tone={h.signedAt ? "green" : "gray"}>{h.signedAt ? "release signed" : "release not signed"}</Badge>
                      <Badge tone={h.expense ? "green" : "amber"}>{h.expense ? `paid ${fmtDate(h.expense.date)}` : "not paid"}</Badge>
                      <span className="tabular-nums">{money(h.fee)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <NotesPanel parent={{ contactId: id }} path={path} />
        </div>
        <div className="space-y-6">
          <TasksPanel parent={{ contactId: id }} path={path} studioId={user.studioId} />
          <Card title="Referrals">
            <p className="text-sm text-gray-600">{contact.firstName}&apos;s personal link. Anyone who books through it is credited to them{user.studio.referralReward ? <>, and {contact.firstName} gets a {money(user.studio.referralReward)} gift card when that client pays</> : ""}.</p>
            <p className="mt-2 break-all text-sm font-medium">{referral}</p>
            <div className="mt-2"><CopyLink url={referral} label="Copy referral link" /></div>
            {contact.referredBy && <p className="mt-3 text-sm">Referred by <Link href={`/contacts/${contact.referredBy.id}`} className="link">{fullName(contact.referredBy)}</Link>{contact.referralRewardAt && " (thank-you sent)"}</p>}
            {contact.firstLink && <p className="mt-1 text-sm text-gray-600">First came in through: {contact.firstLink.platform ?? "link"}, {contact.firstLink.label}</p>}
            {contact.referrals.length > 0 && <p className="mt-3 text-sm">Has referred: {contact.referrals.map((r, i) => <span key={r.id}>{i > 0 && ", "}<Link href={`/contacts/${r.id}`} className="link">{fullName(r)}</Link></span>)}</p>}
            {!user.studio.referralReward && <p className="mt-3 text-xs text-gray-500">Set a thank-you amount in <Link href="/content/settings" className="link">Growth settings</Link> to reward referrals automatically.</p>}
          </Card>
          <AgreementCard contactId={id} back={path} hasEmail={!!contact.email} />
          <Card title="Bands & artists">
            <ul className="mb-3 divide-y divide-gray-100">
              {contact.artists.length === 0 && <li className="pb-2 text-sm text-gray-500">Not linked to any band or artist yet.</li>}
              {contact.artists.map((a) => (
                <li key={a.artistId} className="flex items-center justify-between py-1.5 text-sm">
                  <span><Link href={`/artists/${a.artistId}`} className="link">{a.artist.name}</Link>{a.role && <span className="text-gray-500"> · {a.role}</span>}</span>
                  <form action={removeContactFromArtist}>
                    <input type="hidden" name="contactId" value={id} /><input type="hidden" name="artistId" value={a.artistId} />
                    <button className="text-xs text-red-500">Remove</button>
                  </form>
                </li>
              ))}
            </ul>
            <form action={addContactToArtist} className="space-y-2">
              <input type="hidden" name="contactId" value={id} />
              <input aria-label="Band or artist name" name="artistName" required list="contact-artists" placeholder="Band or artist name" className="input" />
              <datalist id="contact-artists">{artists.map((a) => <option key={a.id} value={a.name} />)}</datalist>
              <div className="flex gap-2">
                <input aria-label="Role (vocals, guitar…)" name="role" placeholder="Role (vocals, guitar…)" className="input" />
                <button className="btn-secondary shrink-0">Add</button>
              </div>
            </form>
            {!soloLinked && (
              <form action={addContactToArtist} className="mt-2">
                <input type="hidden" name="contactId" value={id} />
                <button className="text-xs link">+ Add {name} as a solo artist</button>
              </form>
            )}
          </Card>
          {seesMoney && (
            <Card title="Payee details">
              <p className="mb-3 text-xs text-gray-500">Typed once here and filled into split sheets, session releases and label copy. Writers and players can also add these when they sign.</p>
              <form action={savePayee} className="space-y-3" key={`${contact.updatedAt.getTime()}`}>
                <input type="hidden" name="id" value={id} />
                <label className="block"><span className="label">Legal name (if different)</span><input name="legalName" defaultValue={contact.legalName ?? ""} className="input" /></label>
                <label className="block"><span className="label">Mailing address</span><input name="address" defaultValue={contact.address ?? ""} className="input" /></label>
                <div className="grid grid-cols-2 gap-3">
                  <label className="block"><span className="label">PRO</span><input name="pro" list="payee-pros" defaultValue={contact.pro ?? ""} placeholder="BMI, ASCAP…" className="input" /></label>
                  <label className="block"><span className="label">IPI number</span><input name="ipi" defaultValue={contact.ipi ?? ""} className="input font-mono" /></label>
                </div>
                <datalist id="payee-pros">{PROS.map((p) => <option key={p} value={p} />)}</datalist>
                <label className="block"><span className="label">Publisher</span><input name="publisher" defaultValue={contact.publisher ?? ""} className="input" /></label>
                <button className="btn-secondary btn-sm">Save payee details</button>
              </form>
            </Card>
          )}
          <Card title="Details">
            <ContactForm studioId={user.studioId} contact={contact} action={updateContact} submit="Save" />
            <form action={deleteContact} className="mt-4 border-t border-gray-100 pt-4">
              <input type="hidden" name="id" value={id} />
              <button className="btn-danger btn-sm">Delete contact</button>
            </form>
          </Card>
          {ranked.length > 0 && (
            <Card title="Merge a duplicate">
              <p className="mb-3 text-sm text-gray-600">Spelled someone twice? Pick the duplicate. Everything attached to it moves onto {name}, any blank details here are filled in from it, and the duplicate is deleted.</p>
              <form action={mergeContact} className="space-y-2">
                <input type="hidden" name="keepId" value={id} />
                <select aria-label="Duplicate contact to merge" name="dupId" required className="input" defaultValue="">
                  <option value="" disabled>Choose the duplicate…</option>
                  {ranked.map((o) => <option key={o.id} value={o.id}>{fullName(o)}{o.email ? ` · ${o.email}` : ""}{o.d <= 3 ? " (similar)" : ""}</option>)}
                </select>
                <label className="flex items-start gap-2 text-xs text-gray-600"><input type="checkbox" required className="mt-0.5" /> I understand the duplicate will be deleted after its records move here.</label>
                <button className="btn-secondary btn-sm">Merge into {name}</button>
              </form>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
