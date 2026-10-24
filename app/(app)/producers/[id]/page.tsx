import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ago, fmtDate, fullName, money } from "@/lib/format";
import { balance } from "@/lib/invoices";
import { projectTone } from "@/lib/status";
import { producerPageUrl, producerWork } from "@/lib/producers";
import { CopyLink } from "@/components/CopyLink";
import { Badge, Card, EmailFlash, Field, PageHeader } from "@/components/ui";
import { assignBand, emailProducerPage, turnOffProducerPage, turnOnProducerPage, unassignBand } from "../actions";

export default async function ProducerPage({ params, searchParams }: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ emailed?: string; email_error?: string; assigned?: string; added?: string; skipped?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const flash = await searchParams;
  const c = await db.contact.findFirst({ where: { id, studioId: user.studioId }, include: { company: true } });
  if (!c) notFound();
  const [{ bands, projects }, artists, invoices] = await Promise.all([
    producerWork(user.studioId, id),
    db.artist.findMany({ where: { studioId: user.studioId, OR: [{ referrerId: null }, { referrerId: { not: id } }] }, include: { referrer: true }, orderBy: { name: "asc" } }),
    db.invoice.findMany({ where: { studioId: user.studioId, contactId: id, status: { in: ["SENT", "PARTIAL", "PAID"] } }, orderBy: { issueDate: "desc" } }),
  ]);
  const open = projects.filter((p) => !["DELIVERED", "CLOSED"].includes(p.status));
  const billed = invoices.reduce((n, i) => n + i.total, 0);
  const owed = invoices.reduce((n, i) => n + balance(i), 0);
  const hidden = <input type="hidden" name="contactId" value={id} />;

  return (
    <>
      <PageHeader
        title={fullName(c)}
        subtitle={<>{[c.company?.name, c.networkRole ?? c.role].filter(Boolean).join(" · ") || "Producer / engineer"} · <Link href={`/contacts/${id}`} className="link">contact details</Link></>}
        actions={<Link href="/producers" className="btn-secondary">All producers</Link>}
      />
      <EmailFlash emailed={flash.emailed} error={flash.email_error} />
      {flash.assigned && (
        <p className="mb-4 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">
          {flash.assigned} {flash.assigned === "1" ? "band" : "bands"} assigned to {c.firstName}{Number(flash.added) > 0 && ` (${flash.added} new in Artists)`}.
          {Number(flash.skipped) > 0 && ` ${flash.skipped} left alone because someone else already sent them.`}
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="grid gap-3 sm:grid-cols-3">
            <Tile label="Bands sent" value={bands.filter((b) => b.artist).length} />
            <Tile label="Projects in progress" value={open.length} />
            <Tile label="Projects total" value={projects.length} />
          </div>
          <Card title="Bands they've sent">
            {bands.length === 0 ? <p className="text-sm text-gray-500">No bands yet. Add one on the right, or set &ldquo;Sent by&rdquo; on a band&apos;s page.</p> : (
              <ul className="divide-y divide-gray-100">
                {bands.map((b) => (
                  <li key={b.artist?.id ?? "none"} className="py-4 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-gray-900">
                        {b.artist ? <Link href={`/artists/${b.artist.id}`} className="link">{b.artist.name}</Link> : "Projects with no band"}
                        {b.artist && b.artist.referrerId !== id && <span className="ml-2"><Badge tone="blue">some projects only</Badge></span>}
                      </span>
                      <span className="flex flex-wrap items-center gap-3">
                        {b.artist?.reviewUrl ? <a href={b.artist.reviewUrl} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">Review site</a>
                          : b.artist && <Link href={`/artists/${b.artist.id}#band-page`} className="text-xs text-gray-500 link">add review link</Link>}
                        <form action={unassignBand}>{hidden}<input type="hidden" name="artistId" value={b.artist?.id ?? ""} /><button className="text-xs text-red-500">Remove</button></form>
                      </span>
                    </div>
                    {b.projects.length > 0 && (
                      <ul className="mt-2 space-y-1">
                        {b.projects.map((p) => (
                          <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                            <span><Link href={`/projects/${p.id}`} className="link">{p.name}</Link>{p.type && <span className="text-gray-500"> · {p.type}</span>}{p.tracks.length > 0 && <span className="text-xs text-gray-500"> · {p.tracks.filter((t) => t.stage === "Done").length}/{p.tracks.length} songs done</span>}</span>
                            <span className="flex items-center gap-2">
                              {p.reviewUrl && <a href={p.reviewUrl} target="_blank" rel="noreferrer" className="text-xs link">review link</a>}
                              <Badge tone={projectTone[p.status]}>{p.status.replace("_", " ")}</Badge>
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {b.released.length > 0 && (
                      <div className="mt-2 text-xs text-gray-500">
                        Released: {b.released.map((r, n) => (
                          <span key={r.id}>{n > 0 && ", "}{r.listenUrl ? <a href={r.listenUrl} target="_blank" rel="noreferrer" className="link">{r.title || r.artist}</a> : r.title || r.artist}{r.year && ` (${r.year})`}</span>
                        ))}
                      </div>
                    )}
                    {b.projects.length === 0 && b.released.length === 0 && <p className="mt-1 text-xs text-gray-500">No projects yet.</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Billed to them">
            {invoices.length === 0 ? <p className="text-sm text-gray-500">No invoices made out to {c.firstName}. Invoices made out to a band stay on that band&apos;s pages.</p> : (
              <>
                <p className="mb-2 text-sm text-gray-700">{money(billed)} billed · {money(billed - owed)} paid{owed > 0 && <> · <strong>{money(owed)} owed</strong></>}</p>
                <ul className="divide-y divide-gray-100">
                  {invoices.map((i) => (
                    <li key={i.id} className="flex justify-between py-2 text-sm">
                      <Link href={`/invoices/${i.id}`} className="link">{i.number} · {fmtDate(i.issueDate)}</Link>
                      <span>{money(i.total)} · {i.status.toLowerCase()}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <div id="producer-page" className="scroll-mt-6">
            <Card title="Private producer page">
              <p className="mb-3 text-sm text-gray-600">One link for {c.firstName}: every band they&apos;ve sent, where each project is at, the review.quiet.house links and what&apos;s been released. Money only shows invoices made out to {c.firstName}, never the bands&apos;.</p>
              {c.producerPageToken ? (
                <>
                  <p className="mb-3 text-xs text-gray-500">{c.producerPageOpenedAt ? `Last opened ${ago(c.producerPageOpenedAt)} · ${c.producerPageVisits} ${c.producerPageVisits === 1 ? "visit" : "visits"}` : "Link on, not opened yet"}</p>
                  <div className="flex flex-wrap items-center gap-2">
                    <CopyLink url={producerPageUrl(c.producerPageToken)} label="Copy link" />
                    <a href={`/producer/${c.producerPageToken}`} target="_blank" rel="noreferrer" className="text-sm link">Preview</a>
                    {c.email && <form action={emailProducerPage}>{hidden}<button className="text-sm link">Email link</button></form>}
                    <form action={turnOffProducerPage}>{hidden}<button className="text-sm text-red-500">Turn off</button></form>
                  </div>
                </>
              ) : (
                <form action={turnOnProducerPage}>{hidden}<button className="btn-secondary">Turn on link</button></form>
              )}
            </Card>
          </div>
          <Card title="Add a band">
            <form action={assignBand} className="space-y-3">
              {hidden}
              <Field label="Band / artist">
                <select name="artistId" required defaultValue="" className="input">
                  <option value="">Choose…</option>
                  {artists.map((a) => <option key={a.id} value={a.id}>{a.name}{a.referrer ? ` (now: ${fullName(a.referrer)})` : ""}</option>)}
                </select>
              </Field>
              <button className="btn-primary">Add</button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}

function Tile({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="card p-4"><div className="text-xs text-gray-500">{label}</div><div className="font-display text-2xl text-gray-900">{value}</div></div>;
}
