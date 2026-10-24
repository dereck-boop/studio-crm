import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fmtDate, money } from "@/lib/format";
import { balance, isOverdue } from "@/lib/invoices";
import { TRACK_STAGES } from "@/lib/status";
import { producerWork, recordProducerPageView } from "@/lib/producers";
import { Badge } from "@/components/ui";

export const metadata = { title: "Your producer page", robots: { index: false } };
export const dynamic = "force-dynamic";

const FINISHED = ["DELIVERED", "CLOSED"];
const STATUS: Record<string, string> = { PLANNING: "planning", IN_PROGRESS: "in progress", ON_HOLD: "on hold", REVIEW: "in review", DELIVERED: "delivered", CLOSED: "finished" };

/**
 * A producer or engineer's private page: every band they've sent the studio, where each project is at,
 * the review.quiet.house links and released work. Money only shows invoices made out to them.
 */
export default async function ProducerPublicPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const me = await db.contact.findUnique({ where: { producerPageToken: token }, include: { studio: true } });
  if (!me) notFound();
  const s = me.studio;
  await recordProducerPageView(me.id, me.producerPageOpenedAt);
  const [{ bands, projects }, invoices] = await Promise.all([
    producerWork(s.id, me.id),
    db.invoice.findMany({ where: { studioId: s.id, contactId: me.id, status: { in: ["SENT", "PARTIAL", "PAID"] } }, orderBy: { issueDate: "desc" } }),
  ]);
  const open = invoices.filter((i) => balance(i) > 0 && i.status !== "PAID");
  const owed = open.reduce((n, i) => n + balance(i), 0);
  const inProgress = projects.filter((p) => !FINISHED.includes(p.status));

  return (
    <div className="space-y-6">
      <div className="card p-6 sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.logoUrl && <img src={s.logoUrl} alt="" className="mb-3 max-h-14 max-w-[200px] object-contain" />}
        <div className="font-display text-lg text-black">{s.name}</div>
        <h1 className="mt-1 text-3xl text-black">Hi {me.firstName}</h1>
        <p className="mt-1 text-sm text-gray-500">Everything you&apos;ve sent my way, in one place: each band, where their projects are at, and the links to listen and leave notes. The link is just for you, so please don&apos;t forward it.</p>
        <div className={`mt-5 grid gap-3 ${open.length ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
          <Tile label="Bands" value={bands.filter((b) => b.artist).length} />
          <Tile label="In progress" value={inProgress.length} />
          <Tile label="Projects" value={projects.length} />
          {open.length > 0 && <Tile label="Balance due" value={money(owed)} />}
        </div>
      </div>

      {open.length > 0 && (
        <Section title="To pay">
          {open.map((i) => (
            <Row key={i.id}>
              <span>
                Invoice {i.number} · {money(i.total)}{i.amountPaid > 0 && <span className="text-gray-500"> ({money(i.amountPaid)} paid)</span>}
                <span className="ml-2">{isOverdue(i) ? <Badge tone="red">overdue</Badge> : i.dueDate && <span className="text-xs text-gray-500">due {fmtDate(i.dueDate)}</span>}</span>
              </span>
              <Link href={`/i/${i.publicToken}`} className="btn-primary btn-sm">Pay {money(balance(i))}</Link>
            </Row>
          ))}
        </Section>
      )}

      {bands.length === 0 && <Section title="Your bands"><p className="py-2 text-sm text-gray-500">Nothing here yet. Bands you send my way will show up here.</p></Section>}

      {bands.map((b) => (
        <Section key={b.artist?.id ?? "none"} title={b.artist?.name ?? "Other projects"}
          action={b.artist?.reviewUrl && <a href={b.artist.reviewUrl} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">Listen and leave notes</a>}>
          {b.projects.length === 0 && b.released.length === 0 && <p className="py-2 text-sm text-gray-500">Nothing started yet.</p>}
          {b.projects.map((p) => {
            const done = p.tracks.filter((t) => t.stage === "Done").length;
            const finished = FINISHED.includes(p.status);
            return (
              <div key={p.id} className="py-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-medium text-gray-900">{p.name}{p.type && <span className="font-normal text-gray-500"> · {p.type}</span>}</div>
                  <span className="flex items-center gap-3 text-xs text-gray-500">
                    {finished ? (p.deliveredAt ? `delivered ${fmtDate(p.deliveredAt)}` : "finished") : <>{STATUS[p.status]}{p.dueDate && ` · target ${fmtDate(p.dueDate)}`}</>}
                    {p.reviewUrl && <a href={p.reviewUrl} target="_blank" rel="noreferrer" className="btn-secondary btn-sm">Listen</a>}
                  </span>
                </div>
                {p.tracks.length > 0 && (
                  <>
                    {!finished && <p className="mt-1 text-xs text-gray-500">{done} of {p.tracks.length} {p.tracks.length === 1 ? "song" : "songs"} finished</p>}
                    <ul className="mt-2 space-y-1.5">
                      {p.tracks.map((t) => {
                        const step = Math.max(0, TRACK_STAGES.indexOf(t.stage));
                        return (
                          <li key={t.id} className="text-sm">
                            <div className="flex justify-between gap-2">
                              <span>{t.title}{t.reviewUrl && <a href={t.reviewUrl} target="_blank" rel="noreferrer" className="ml-2 text-xs link">listen</a>}</span>
                              {!finished && <span className="text-xs text-gray-500">{t.stage}</span>}
                            </div>
                            {!finished && (
                              <div className="mt-1 flex gap-1" aria-hidden>
                                {TRACK_STAGES.map((st, n) => <span key={st} className={`h-1.5 flex-1 rounded-full ${n <= step ? "bg-brand-500" : "bg-gray-200"}`} />)}
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            );
          })}
          {b.released.length > 0 && (
            <div className="py-3 text-sm">
              <div className="text-xs text-gray-500">Released</div>
              <ul className="mt-1 space-y-1">
                {b.released.map((r) => (
                  <li key={r.id} className="flex flex-wrap justify-between gap-2">
                    <span>{r.title || r.artist}{r.year && <span className="text-gray-500"> · {r.year}</span>}{r.role && <span className="text-gray-500"> · {r.role.split("·")[0]!.trim()}</span>}</span>
                    {r.listenUrl && <a href={r.listenUrl} target="_blank" rel="noreferrer" className="text-xs link">listen</a>}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Section>
      ))}

      {invoices.some((i) => !open.includes(i)) && (
        <Section title="Paid invoices">
          {invoices.filter((i) => !open.includes(i)).map((i) => (
            <Row key={i.id}>
              <span>Invoice {i.number} · {money(i.total)} <span className="text-xs text-gray-500">{i.paidAt ? `paid ${fmtDate(i.paidAt)}` : ""}</span></span>
              <Link href={`/i/${i.publicToken}`} className="text-sm link">Receipt</Link>
            </Row>
          ))}
        </Section>
      )}

      <p className="text-center text-sm text-gray-500">
        Got another band for me? <Link href={`/book/${s.slug}`} className="link">Send a request</Link>{s.email && <> or write to <a href={`mailto:${s.email}`} className="link">{s.email}</a></>}.
      </p>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: React.ReactNode }) {
  return <div className="rounded-lg bg-gray-50 p-4"><div className="text-xs text-gray-500">{label}</div><div className="font-display text-2xl text-gray-900">{value}</div></div>;
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="card p-5 sm:p-6">
      <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-lg text-black">{title}</h2>{action}</div>
      <div className="divide-y divide-gray-100">{children}</div>
    </section>
  );
}

function Row({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-sm">{children}</div>;
}
