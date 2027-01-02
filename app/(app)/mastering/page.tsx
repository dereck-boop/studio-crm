import Link from "next/link";
import { db } from "@/lib/db";
import { requireRolePage } from "@/lib/auth";
import { ago, fullName, money } from "@/lib/format";
import { balance } from "@/lib/invoices";
import { dropboxConfigured, dropboxRoot } from "@/lib/dropbox";
import { JOB_FOLDERS, orderStage, orderUrl } from "@/lib/mastering";
import { MASTERING_FORMATS, RELEASE_TYPES, parseTracks, readRates } from "@/lib/masteringRates";
import { appUrl } from "@/lib/stripe";
import { Badge, Card, EmailFlash, Empty, Field, PageHeader, type Tone } from "@/components/ui";
import { ClientSelect } from "@/components/ClientSelect";
import { CopyLink } from "@/components/CopyLink";
import { createMasteringOrder, deleteMasteringOrder, deliverOrder, retryOrderSetup, saveMasteringRates, sendReview, setOrderTrusted } from "./actions";

export const metadata = { title: "Mastering" };

const TONE: Record<string, Tone> = { "Ready to master": "green", "Approved: deliver": "green", "In review": "amber", "Files in, awaiting payment": "amber", "Paid, awaiting files": "amber" };
const dollars = (cents: number) => (cents / 100).toString();

export default async function MasteringPage({ searchParams }: { searchParams: Promise<{ saved?: string; emailed?: string; email_error?: string; order?: string }> }) {
  const user = await requireRolePage("ADMIN");
  const { saved, emailed, email_error, order: focus } = await searchParams;
  const studioId = user.studioId;
  const [orders, contacts, studio] = await Promise.all([
    db.masteringOrder.findMany({ where: { studioId }, include: { contact: true }, orderBy: { createdAt: "desc" }, take: 100 }),
    db.contact.findMany({ where: { studioId }, orderBy: { firstName: "asc" } }),
    db.studio.findUniqueOrThrow({ where: { id: studioId } }),
  ]);
  const ids = <K extends "invoiceId" | "quoteId" | "projectId">(k: K) => orders.map((o) => o[k]).filter((v): v is string => Boolean(v));
  const [invoices, quotes, projects] = await Promise.all([
    db.invoice.findMany({ where: { id: { in: ids("invoiceId") } } }),
    db.quote.findMany({ where: { id: { in: ids("quoteId") } }, select: { id: true, number: true, status: true } }),
    db.project.findMany({ where: { id: { in: ids("projectId") } }, select: { id: true, status: true } }),
  ]);
  const rates = readRates(studio.masteringRates);
  const requestUrl = `${appUrl()}/master/${studio.slug}`;
  const dropbox = dropboxConfigured();

  return (
    <>
      <PageHeader title="Mastering" subtitle="Every mastering job from request to files received. Clients ask for a quote on the request page, then pay and send their mixes from one link." />
      <EmailFlash emailed={emailed} error={email_error} />
      {saved === "rates" && <p className="mb-4 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">Rates saved. New quotes use them from now on.</p>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Request page" actions={<CopyLink url={requestUrl} label="Copy link" />}>
            <p className="text-sm text-gray-600">Put this on your website as the Mastering link. Each request drafts a quote for you to check and send.</p>
            <p className="mt-2 break-all font-mono text-[13px]"><a href={requestUrl} target="_blank" rel="noopener noreferrer" className="link">{requestUrl}</a></p>
            <p className="mt-2 text-xs text-gray-500">To embed it in a page instead, use an iframe pointing at <span className="font-mono">{requestUrl}?embed=1</span></p>
          </Card>

          <div className="card overflow-x-auto">
            {orders.length === 0 ? <Empty>No mastering orders yet. They appear here when someone sends the request page, or when you add one on the right.</Empty> : (
              <table className="data-table">
                <thead><tr><th>Job</th><th>Client</th><th>Where it stands</th><th>Money</th><th>Files</th><th></th></tr></thead>
                <tbody>
                  {orders.map((o) => {
                    const inv = invoices.find((i) => i.id === o.invoiceId && i.status !== "VOID");
                    const quote = quotes.find((q) => q.id === o.quoteId);
                    const project = projects.find((p) => p.id === o.projectId);
                    const paid = Boolean(inv && inv.total > 0 && balance(inv) === 0);
                    const finished = Boolean(o.deliveredAt) || (project && ["DELIVERED", "CLOSED"].includes(project.status));
                    const stage = finished ? "Delivered" : o.approvedAt ? "Approved: deliver" : o.reviewUrl ? "In review" : o.submittedAt && o.trusted && !paid ? "Ready to master" : orderStage(o, paid);
                    const tracks = parseTracks(o.tracks);
                    return (
                      <tr key={o.id} id={`order-${o.id}`} className={focus === o.id ? "bg-amber-50" : undefined}>
                        <td>
                          {project ? <Link href={`/projects/${project.id}`} className="font-medium link">{o.artist} – {o.title}</Link> : <span className="font-medium">{o.artist} – {o.title}</span>}
                          <div className="text-xs text-gray-500">{o.songCount} song{o.songCount === 1 ? "" : "s"}{o.altCount ? ` + ${o.altCount} alt` : ""} · {o.formats.join(", ")}{o.rush && <strong className="text-red-600"> · RUSH</strong>}</div>
                          <div className="text-xs text-gray-400">{ago(o.createdAt)}</div>
                        </td>
                        <td>{o.contact ? <Link href={`/contacts/${o.contact.id}`} className="link">{fullName(o.contact)}</Link> : "—"}{o.trusted && <div className="text-xs text-gray-500">trusted</div>}</td>
                        <td>
                          <Badge tone={finished ? "gray" : TONE[stage] ?? "gray"}>{stage}</Badge>
                          {o.approvedAt && !finished && <div className="mt-1 text-xs text-gray-500">{o.approvedBy ?? "Client"} approved {ago(o.approvedAt)}{!paid && inv ? " · invoice still unpaid" : ""}</div>}
                          {o.deliveredAt && <div className="mt-1 text-xs text-gray-500">sent {ago(o.deliveredAt)}{o.deliveryUrl && <> · <a href={o.deliveryUrl} target="_blank" rel="noopener noreferrer" className="link">files</a></>}</div>}
                          {o.invoiceId && !finished && (
                            <details className="mt-2 text-xs" open={Boolean(o.approvedAt) || focus === o.id}>
                              <summary className="cursor-pointer text-gray-600 hover:text-black">{o.approvedAt ? "Deliver" : o.reviewUrl ? "Review link and delivery" : "Send for review"}</summary>
                              <form action={sendReview} className="mt-2 w-64 space-y-1.5">
                                <input type="hidden" name="id" value={o.id} />
                                <input name="reviewUrl" defaultValue={o.reviewUrl ?? ""} placeholder="https://review.quiet.house/s/…" aria-label="Review link" className="input" />
                                <input name="note" placeholder="A line to add to the email (optional)" aria-label="Note for the review email" className="input" />
                                <label className="flex items-center gap-1.5 text-gray-600"><input type="checkbox" name="email" defaultChecked={!o.reviewSentAt || (focus === o.id && !o.approvedAt)} /> Email the review link to the client</label>
                                {focus === o.id && o.reviewUrl && !o.approvedAt && <p className="text-amber-800">New masters from WaveLab are on the review site. <a href={o.reviewUrl} target="_blank" rel="noopener noreferrer" className="link">Listen there first</a>, then send.</p>}
                                <button className="btn-secondary btn-sm">{focus === o.id && o.reviewUrl && !o.approvedAt ? "Email the review link" : o.reviewUrl ? "Update review link" : "Send for review"}</button>
                                {o.reviewSentAt && <span className="ml-2 text-gray-500">emailed {ago(o.reviewSentAt)}</span>}
                              </form>
                              <form action={deliverOrder} className="mt-3 w-64 space-y-1.5 border-t border-gray-100 pt-3">
                                <input type="hidden" name="id" value={o.id} />
                                <input name="deliveryUrl" placeholder={dropbox && o.dropboxPath ? `Blank = Dropbox “${JOB_FOLDERS[2]}” link` : "Link to the finished masters"} aria-label="Delivery link" className="input" />
                                <input name="note" placeholder="A line to add to the email (optional)" aria-label="Note for the delivery email" className="input" />
                                <button className="btn-primary btn-sm">Deliver final masters</button>
                                {!o.approvedAt && <p className="text-gray-500">Not approved on the review site yet.</p>}
                                {!paid && inv && <p className="text-amber-700">The invoice isn&apos;t paid yet.</p>}
                              </form>
                            </details>
                          )}
                        </td>
                        <td className="text-sm">
                          {inv ? <Link href={`/invoices/${inv.id}`} className="link">{inv.number}</Link> : quote ? <Link href={`/quotes/${quote.id}`} className="link">{quote.number} ({quote.status.toLowerCase()})</Link> : "—"}
                          {inv && <div className="text-xs text-gray-500">{paid ? "paid" : `${money(balance(inv), studio.currency)} due`}</div>}
                        </td>
                        <td className="text-sm">
                          {o.submittedAt ? <span>{o.fileCount ? `${o.fileCount} in` : "link sent"}{tracks.length > 0 && <span className="text-gray-500"> · {tracks.length} titles</span>}</span> : <span className="text-gray-400">{o.detailsAt ? "titles in, no files" : "not yet"}</span>}
                          {o.dropboxPath && <div className="max-w-[220px] break-words text-xs text-gray-500">{o.dropboxPath}/{JOB_FOLDERS[0]}</div>}
                          {o.filesLink && <div className="mt-1"><a href={o.filesLink} target="_blank" rel="noopener noreferrer" className="btn-secondary btn-sm">Open their files</a><div className="mt-1 max-w-[220px] break-all text-xs text-gray-500">{o.filesLink}</div></div>}
                        </td>
                        <td className="space-y-1 text-right text-xs">
                          {o.invoiceId && <div><a href={orderUrl(o.token)} target="_blank" rel="noopener noreferrer" className="link">Client page</a></div>}
                          {o.invoiceId && !finished && dropbox && !o.dropboxRequestUrl && <form action={retryOrderSetup}><input type="hidden" name="id" value={o.id} /><button className="link">Set up folder</button></form>}
                          <form action={setOrderTrusted}><input type="hidden" name="id" value={o.id} /><input type="hidden" name="trusted" value={o.trusted ? "0" : "1"} /><button className="link">{o.trusted ? "Wait for payment" : "Mark trusted"}</button></form>
                          <form action={deleteMasteringOrder}><input type="hidden" name="id" value={o.id} /><button className="text-red-600 underline decoration-red-300 underline-offset-2">Remove</button></form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          <Card title="Rates and wording for drafted quotes">
            <form action={saveMasteringRates} className="grid gap-3 sm:grid-cols-3">
              <Field label="Per song ($)"><input name="perSong" inputMode="decimal" required defaultValue={dollars(rates.perSong)} className="input" /></Field>
              <Field label="Single ($, 0 = per-song price)"><input name="single" inputMode="decimal" defaultValue={dollars(rates.single)} className="input" /></Field>
              <Field label="Album flat price ($, 0 = per song)"><input name="albumPrice" inputMode="decimal" defaultValue={dollars(rates.albumPrice)} className="input" /></Field>
              <Field label="Album price starts at (songs)"><input name="albumMinSongs" type="number" min={2} defaultValue={rates.albumMinSongs} className="input" /></Field>
              <Field label="Each alternate version ($, 0 = included)"><input name="alternate" inputMode="decimal" defaultValue={dollars(rates.alternate)} className="input" /></Field>
              <Field label="Vinyl pre-master ($)"><input name="vinyl" inputMode="decimal" defaultValue={dollars(rates.vinyl)} className="input" /></Field>
              <Field label="CD master / DDP ($)"><input name="cd" inputMode="decimal" defaultValue={dollars(rates.cd)} className="input" /></Field>
              <Field label="Cassette master ($)"><input name="cassette" inputMode="decimal" defaultValue={dollars(rates.cassette)} className="input" /></Field>
              <Field label="Rush, 24 hours (% added, 0 = free)"><input name="rushPercent" type="number" min={0} max={300} defaultValue={rates.rushPercent} className="input" /></Field>
              <Field label="Turnaround (shown to clients)" className="sm:col-span-3"><input name="turnaround" defaultValue={rates.turnaround} className="input" /></Field>
              <Field label="Standing notes on every mastering quote (revisions, replaced mixes)" className="sm:col-span-3"><textarea name="quoteNotes" rows={3} defaultValue={rates.quoteNotes} className="input" /></Field>
              <Field label="Your credit, in the delivery email (blank = left out)" className="sm:col-span-3"><input name="creditLine" defaultValue={rates.creditLine} className="input" /></Field>
              <div className="sm:col-span-3"><button className="btn-primary">Save rates</button></div>
            </form>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="New order (work that came by email)">
            <form action={createMasteringOrder} className="space-y-3">
              <ClientSelect name="contactId" options={contacts.map((c) => ({ value: c.id, label: fullName(c) }))} label="Who pays (client or producer)" />
              <Field label="Artist / band"><input name="artist" required className="input" /></Field>
              <Field label="Release title"><input name="title" required className="input" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Type"><select name="releaseType" defaultValue="" className="input"><option value="">—</option>{RELEASE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></Field>
                <Field label="Songs"><input name="songCount" type="number" min={1} max={60} required defaultValue={1} className="input" /></Field>
                <Field label="Alternate versions"><input name="altCount" type="number" min={0} defaultValue={0} className="input" /></Field>
                <Field label="Needed by"><input name="deadline" type="date" className="input" /></Field>
              </div>
              <div className="space-y-1 text-sm">
                {MASTERING_FORMATS.map((f, i) => <label key={f} className="flex items-center gap-2"><input type="checkbox" name="formats" value={f} defaultChecked={i === 0} /> {f}</label>)}
              </div>
              <Field label="Notes"><textarea name="notes" rows={2} className="input" /></Field>
              <div className="space-y-1 text-sm">
                <label className="flex items-center gap-2"><input type="checkbox" name="rush" /> Rush (24 hours)</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="trusted" defaultChecked /> Trusted: start when files arrive, before payment</label>
                <label className="flex items-center gap-2"><input type="checkbox" name="quoteFirst" /> Send a quote first</label>
              </div>
              <button className="btn-primary">Create order</button>
              <p className="text-xs text-gray-500">Makes the invoice from your rates and opens it. Edit it if you need to, then &ldquo;Email to client&rdquo; sends the invoice with their upload link.</p>
            </form>
          </Card>

          <Card title="Dropbox">
            {dropbox ? (
              <p className="text-sm text-gray-600">Connected. Each job gets a folder in <span className="font-mono text-[13px]">{dropboxRoot()}/Artist/YYYY-MM Title</span> with {JOB_FOLDERS.map((f) => `“${f}”`).join(", ")}, and clients upload straight into the first.</p>
            ) : (
              <p className="text-sm text-gray-600">Not connected yet, so order pages ask clients for their own link to the files. To have mixes land in your Dropbox automatically, add the three Dropbox settings in Vercel (README: &ldquo;Mastering orders&rdquo;).</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
