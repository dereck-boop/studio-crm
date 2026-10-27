import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fmtDate, fmtDateTime, fmtTime, fullName, money } from "@/lib/format";
import { balance, isOverdue } from "@/lib/invoices";
import { fromRows, totals } from "@/lib/money";
import { TRACK_STAGES } from "@/lib/status";
import { creditLines, splitTotal, studioCreditLine } from "@/lib/credits";
import { recordBandPageView } from "@/lib/bandPage";
import { Badge } from "@/components/ui";
import { CopyLink } from "@/components/CopyLink";
import { Linkify } from "@/components/Linkify";
import { deleteBandMessage, requestFiles, sendBandMessage } from "./actions";

export const metadata = { title: "Your band page", robots: { index: false } };
export const dynamic = "force-dynamic";

const SESSION_LABEL: Record<string, { label: string; tone: "green" | "amber" | "purple" | "teal" }> = {
  REQUESTED: { label: "Requested", tone: "purple" },
  HOLD: { label: "Penciled in", tone: "amber" },
  CONFIRMED: { label: "Confirmed", tone: "green" },
  COMPLETED: { label: "Done", tone: "teal" },
};
const FINISHED = ["DELIVERED", "CLOSED"];

/**
 * A band member's private page for their artist/band: projects, songs in progress, review links,
 * releases, credits, sessions, resources and messages. Money only shows for the band's leader.
 */
export default async function BandPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ sent?: string; files?: string }> }) {
  const { token } = await params;
  const flash = await searchParams;
  const me = await db.artistMember.findUnique({
    where: { pageToken: token },
    include: { contact: true, artist: { include: { studio: true, leader: true, members: { include: { contact: true } } } } },
  });
  if (!me) notFound();
  const a = me.artist;
  const s = a.studio;
  const isLeader = a.leaderId === me.contactId;
  const now = new Date();
  await recordBandPageView(a.id, me.contactId);

  const projects = await db.project.findMany({
    where: { studioId: s.id, artistId: a.id },
    include: {
      tracks: { orderBy: { sortOrder: "asc" }, include: { credits: { orderBy: { sortOrder: "asc" } }, splits: { orderBy: { createdAt: "asc" } } } },
      milestones: { orderBy: { sortOrder: "asc" } },
    },
    orderBy: { updatedAt: "desc" },
  });
  const projectIds = projects.map((p) => p.id);
  // The band's projects, plus anything made out to the leader that isn't tied to a project.
  const sessionScope = [{ projectId: { in: projectIds } }, ...(a.leaderId ? [{ projectId: null, contactId: a.leaderId }] : [])];
  const [bookings, releases, agreements, invoices, quotes, resources, messages] = await Promise.all([
    db.booking.findMany({
      where: { studioId: s.id, status: { in: ["REQUESTED", "HOLD", "CONFIRMED", "COMPLETED"] }, OR: sessionScope },
      include: { room: true, depositInvoice: true },
      orderBy: { startsAt: "asc" },
    }),
    db.release.findMany({
      where: { studioId: s.id, OR: [{ artistId: a.id }, { projectId: { in: projectIds } }] },
      include: { steps: { orderBy: [{ sortOrder: "asc" }, { dueDate: "asc" }] } },
      orderBy: { releaseDate: "desc" },
    }),
    db.agreement.findMany({
      where: { studioId: s.id, sentAt: { not: null }, OR: [{ contactId: me.contactId }, ...(isLeader ? [{ projectId: { in: projectIds } }] : [])] },
      orderBy: { createdAt: "desc" },
    }),
    isLeader ? db.invoice.findMany({ where: { studioId: s.id, OR: sessionScope, status: { in: ["SENT", "PARTIAL", "PAID"] } }, orderBy: { issueDate: "desc" } }) : [],
    isLeader ? db.quote.findMany({ where: { studioId: s.id, OR: sessionScope, status: { in: ["SENT", "ACCEPTED"] } }, include: { items: true }, orderBy: { issueDate: "desc" } }) : [],
    db.bandResource.findMany({ where: { studioId: s.id, OR: [{ artistId: a.id }, { artistId: null }] }, orderBy: { createdAt: "desc" } }),
    db.bandMessage.findMany({ where: { artistId: a.id }, include: { contact: true, user: true }, orderBy: { createdAt: "desc" }, take: 50 }),
  ]);

  const inProgress = projects.filter((p) => !FINISHED.includes(p.status));
  const finished = projects.filter((p) => FINISHED.includes(p.status));
  const upcoming = bookings.filter((b) => b.endsAt >= now && b.status !== "COMPLETED");
  const intakes = upcoming.filter((b) => b.intakeToken && !b.intakeAnsweredAt && b.status === "CONFIRMED" && (isLeader || b.contactId === me.contactId));
  const toSign = agreements.filter((x) => !x.signedAt && x.contactId === me.contactId);
  const signed = agreements.filter((x) => x.signedAt);
  const myEmail = me.contact.email?.toLowerCase();
  const splitsToSign = projects.flatMap((p) => p.tracks.flatMap((t) => t.splits.filter((x) => !x.signedAt && x.sentAt && myEmail && x.email?.toLowerCase() === myEmail).map((x) => ({ ...x, song: t.title }))));
  const depositInvoices = isLeader ? upcoming.filter((b) => b.depositInvoice && !b.depositPaidAt && b.depositInvoice.status !== "VOID").map((b) => b.depositInvoice!) : [];
  const open = [...invoices.filter((i) => balance(i) > 0 && i.status !== "PAID"), ...depositInvoices.filter((d) => !invoices.some((i) => i.id === d.id))];
  const owed = open.reduce((sum, i) => sum + balance(i), 0);
  const paidInvoices = invoices.filter((i) => !open.some((o) => o.id === i.id));
  const archived = projects.filter((p) => p.archivedAt);
  const kitProjects = projects.filter((p) => p.tracks.length > 0);
  const songsDone = projects.reduce((n, p) => n + p.tracks.filter((t) => t.stage === "Done").length, 0);

  return (
    <div className="space-y-6">
      <div className="card p-6 sm:p-8">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.logoUrl && <img src={s.logoUrl} alt="" className="mb-3 max-h-14 max-w-[200px] object-contain" />}
        <div className="font-display text-lg text-black">{s.name}</div>
        <h1 className="mt-1 text-3xl text-black">{a.name}</h1>
        <p className="mt-1 text-sm text-gray-500">Hi {me.contact.firstName}. This is your private page for {a.name}: what we&apos;ve made together, what&apos;s in progress, and anything I share with the band. The link is just for you, so please don&apos;t forward it.</p>
        <div className={`mt-5 grid gap-3 ${isLeader ? "sm:grid-cols-4" : "sm:grid-cols-3"}`}>
          <Tile label="In progress" value={inProgress.length} />
          <Tile label="Songs finished" value={songsDone} />
          <Tile label="Upcoming sessions" value={upcoming.length} />
          {isLeader && <Tile label="Balance due" value={money(owed)} good={!owed} />}
        </div>
      </div>

      {(toSign.length > 0 || splitsToSign.length > 0 || intakes.length > 0) && (
        <Section title="Waiting on you">
          {toSign.map((x) => <Row key={x.id}><span>Read and sign: {x.title}</span><Link href={`/sign/${x.token}`} className="btn-primary btn-sm">Sign</Link></Row>)}
          {splitsToSign.map((x) => <Row key={x.id}><span>Sign the split sheet for &ldquo;{x.song}&rdquo; ({Number(x.percent)}%)</span><Link href={`/split/${x.token}`} className="btn-primary btn-sm">Review and sign</Link></Row>)}
          {intakes.map((b) => <Row key={b.id}><span>Tell us about your session on {fmtDate(b.startsAt)}</span><Link href={`/prep/${b.intakeToken}`} className="btn-primary btn-sm">Fill in</Link></Row>)}
        </Section>
      )}

      {isLeader && open.length > 0 && (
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

      <Section title="In progress" action={a.reviewUrl && <a href={a.reviewUrl} target="_blank" rel="noreferrer" className="text-sm link">Listen and leave notes →</a>}>
        {inProgress.length === 0 ? <p className="py-2 text-sm text-gray-500">Nothing in progress right now.</p> : (
          <div className="space-y-6 py-2">{inProgress.map((p) => <ProjectBlock key={p.id} p={p} />)}</div>
        )}
      </Section>

      <Section title="Sessions" action={<Link href={`/book/${s.slug}`} className="text-sm link">Request a session →</Link>}>
        {upcoming.length === 0 ? <p className="py-2 text-sm text-gray-500">Nothing booked right now.</p> : upcoming.map((b) => {
          const st = SESSION_LABEL[b.status]!;
          const depositDue = isLeader && b.depositInvoice && !b.depositPaidAt && b.depositInvoice.status !== "VOID";
          return (
            <Row key={b.id}>
              <span>
                <strong>{fmtDate(b.startsAt)}</strong>{b.timeTbd ? " · time to be confirmed" : ` · ${fmtTime(b.startsAt)} to ${fmtTime(b.endsAt)}`} · {b.room.name}
                {b.room.address && <a href={`https://maps.google.com/?q=${encodeURIComponent(b.room.address)}`} target="_blank" rel="noreferrer" className="ml-1 text-xs link">{b.room.address}</a>}
                <span className="ml-2"><Badge tone={st.tone}>{st.label}</Badge></span>
              </span>
              {depositDue && <Link href={`/i/${b.depositInvoice!.publicToken}`} className="btn-primary btn-sm">Pay deposit</Link>}
            </Row>
          );
        })}
      </Section>

      {releases.length > 0 && (
        <Section title="Releases">
          <div className="space-y-5 py-2">
            {releases.map((r) => (
              <div key={r.id}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="font-medium text-gray-900">{r.title} <span className="font-normal text-gray-500">· {r.type}</span></div>
                  <span className="text-xs text-gray-500">{r.releaseDate < now ? "out since" : "out"} {fmtDate(r.releaseDate)}{r.distributor && ` · ${r.distributor}`}</span>
                </div>
                {(r.presaveUrl || r.smartLinkUrl) && (
                  <div className="mt-1 flex flex-wrap gap-3 text-sm">
                    {r.presaveUrl && <a href={r.presaveUrl} target="_blank" rel="noreferrer" className="link">Pre-save link</a>}
                    {r.smartLinkUrl && <a href={r.smartLinkUrl} target="_blank" rel="noreferrer" className="link">Smart link</a>}
                  </div>
                )}
                {r.steps.length > 0 && (
                  <ul className="mt-2 space-y-1 text-sm">
                    {r.steps.map((st) => (
                      <li key={st.id} className={st.doneAt ? "text-gray-400 line-through" : "text-gray-700"}>
                        {st.doneAt ? "✓" : "○"} {st.title}{!st.doneAt && <span className="text-xs text-gray-500"> · by {fmtDate(st.dueDate)}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </Section>
      )}

      <Section title={`From ${s.name}`}>
        {resources.length === 0 ? <p className="py-2 text-sm text-gray-500">Nothing shared yet. Links, guides and notes I share with you will show up here.</p> : resources.map((r) => (
          <div key={r.id} className="py-3 text-sm">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              {r.url ? <a href={r.url} target="_blank" rel="noreferrer" className="font-medium link">{r.title}</a> : <span className="font-medium text-gray-900">{r.title}</span>}
              <span className="text-xs text-gray-500">{fmtDate(r.createdAt)}</span>
            </div>
            {r.body && <p className="mt-1 whitespace-pre-line text-gray-600"><Linkify text={r.body} /></p>}
          </div>
        ))}
      </Section>

      <div id="messages" className="scroll-mt-6">
        <Section title="Message wall">
          <p className="pb-3 text-sm text-gray-500">Notes for {s.name} and the band. Everyone in {a.name} with a page sees what&apos;s posted here, and I get an email for each new post.</p>
          {flash.sent && <p className="mb-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Posted. I&apos;ll get back to you soon.</p>}
          <form action={sendBandMessage} className="space-y-2 py-3">
            <input type="hidden" name="token" value={token} />
            <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
            <textarea aria-label="Write on the wall" name="body" required rows={3} maxLength={4000} placeholder={`Write something for ${s.name} and ${a.name}…`} className="input" />
            <button className="btn-primary btn-sm">Post</button>
          </form>
          {messages.length === 0 ? <p className="py-3 text-sm text-gray-500">Nothing on the wall yet.</p> : (
            <div className="max-h-[32rem] divide-y divide-gray-100 overflow-y-auto">
              {messages.map((m) => {
                const mine = m.contactId === me.contactId;
                return (
                  <div key={m.id} className={`px-3 py-3 text-sm ${m.user ? "bg-gray-50" : ""}`}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div className="text-xs text-gray-500">
                        <strong className="text-gray-800">{m.user ? m.user.name : mine ? "You" : m.contact ? fullName(m.contact) : "Someone"}</strong>
                        {m.user && ` · ${s.name}`} · {fmtDateTime(m.createdAt)}
                      </div>
                      {mine && (
                        <form action={deleteBandMessage}>
                          <input type="hidden" name="token" value={token} /><input type="hidden" name="id" value={m.id} />
                          <button className="text-xs text-gray-400 hover:text-red-600">Delete</button>
                        </form>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-line break-words text-gray-700"><Linkify text={m.body} /></p>
                  </div>
                );
              })}
            </div>
          )}
        </Section>
      </div>

      {finished.length > 0 && (
        <Section title="Projects we've made" action={a.reviewUrl && <a href={a.reviewUrl} target="_blank" rel="noreferrer" className="text-sm link">Listen →</a>}>
          <div className="space-y-6 py-2">{finished.map((p) => <ProjectBlock key={p.id} p={p} finished />)}</div>
        </Section>
      )}

      {kitProjects.length > 0 && (
        <Section title="Credits, splits and release kit">
          <p className="py-2 text-sm text-gray-500">Everything your distributor asks for, ready to copy.</p>
          {kitProjects.map((p) => {
            const release = releases.find((r) => r.projectId === p.id);
            const credit = studioCreditLine(p, s);
            const kit = releaseKit(a.name, p, release, credit);
            return (
              <div key={p.id} className="py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium text-gray-900">{p.name}</div>
                  <CopyLink url={kit} label="Copy release kit" />
                </div>
                <p className="mt-1 text-sm text-gray-700">{credit}</p>
                <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-gray-500">
                  {release?.upc && <span>UPC {release.upc}</span>}
                  {p.artworkUrl && <a href={p.artworkUrl} target="_blank" rel="noreferrer" className="link">Cover art</a>}
                </div>
                <ul className="mt-3 space-y-3">
                  {p.tracks.map((t) => (
                    <li key={t.id} className="text-sm">
                      <div className="font-medium text-gray-800">{t.title}<span className="font-normal text-gray-500">{[t.isrc && ` · ISRC ${t.isrc}`, t.bpm && ` · ${t.bpm} BPM`, t.key && ` · ${t.key}`].filter(Boolean).join("")}</span></div>
                      {t.credits.length > 0 && <div className="mt-0.5 text-gray-600">{creditLines(t.credits).join(" · ")}</div>}
                      {t.splits.length > 0 && (
                        <div className="mt-0.5 text-gray-600">
                          Splits: {t.splits.map((x) => `${x.name} ${Number(x.percent)}%`).join(", ")}{" "}
                          {t.splits.every((x) => x.signedAt) ? <Badge tone="green">all signed</Badge> : <Badge tone="amber">{t.splits.filter((x) => x.signedAt).length} of {t.splits.length} signed</Badge>}
                          {splitTotal(t.splits) !== 100 && <span className="text-xs text-gray-500"> (not final)</span>}
                        </div>
                      )}
                      {t.lyrics && (
                        <details className="mt-1"><summary className="cursor-pointer text-xs link">Lyrics</summary><p className="mt-1 whitespace-pre-line text-gray-600">{t.lyrics}</p></details>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </Section>
      )}

      {signed.length > 0 && (
        <Section title="Signed agreements">
          {signed.map((x) => <Row key={x.id}><span>{x.title} <span className="text-xs text-gray-500">signed by {x.signedName} on {fmtDate(x.signedAt!)}</span></span><Link href={`/sign/${x.token}`} className="text-sm link">View copy</Link></Row>)}
        </Section>
      )}

      {archived.length > 0 && (
        <div id="files" className="scroll-mt-6">
          <Section title="Session files">
            {flash.files && <p className="mb-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Request sent. I&apos;ll be in touch about getting you a copy.</p>}
            {archived.map((p) => (
              <Row key={p.id}>
                <span>{p.name} <span className="text-xs text-gray-500">archived {fmtDate(p.archivedAt!)}{p.keepFilesUntil && ` · kept until ${fmtDate(p.keepFilesUntil)}`}</span></span>
                <form action={requestFiles}><input type="hidden" name="token" value={token} /><input type="hidden" name="projectId" value={p.id} /><button className="btn-secondary btn-sm">Request my files</button></form>
              </Row>
            ))}
          </Section>
        </div>
      )}

      {isLeader && quotes.length > 0 && (
        <Section title="Quotes">
          {quotes.map((q) => (
            <Row key={q.id}>
              <span>Quote {q.number} · {money(totals(fromRows(q.items), Number(q.taxRate), q.discount).total)} <span className="ml-2"><Badge tone={q.status === "ACCEPTED" ? "green" : "amber"}>{q.status === "ACCEPTED" ? "accepted" : "waiting for you"}</Badge></span></span>
              <Link href={`/q/${q.publicToken}`} className="btn-secondary btn-sm">{q.status === "ACCEPTED" ? "View" : "Review"}</Link>
            </Row>
          ))}
        </Section>
      )}

      {isLeader && paidInvoices.length > 0 && (
        <Section title="Paid invoices">
          {paidInvoices.map((i) => (
            <Row key={i.id}>
              <span>Invoice {i.number} · {money(i.total)} <span className="text-xs text-gray-500">{i.paidAt ? `paid ${fmtDate(i.paidAt)}` : ""}</span></span>
              <Link href={`/i/${i.publicToken}`} className="text-sm link">Receipt</Link>
            </Row>
          ))}
        </Section>
      )}

      <p className="text-center text-sm text-gray-500">
        {a.members.length > 1 && <>{a.name}: {a.members.map((m) => m.contact.firstName).join(", ")}. </>}
        {a.leader && (isLeader ? "You handle invoices and payments for the band. " : `${a.leader.firstName} handles invoices and payments for the band. `)}
        Questions? Post on the message wall above{s.email && <> or write to <a href={`mailto:${s.email}`} className="link">{s.email}</a></>}.
      </p>
    </div>
  );
}

type ProjectWithSongs = Awaited<ReturnType<typeof db.project.findMany<{ include: { tracks: { include: { credits: true; splits: true } }; milestones: true } }>>>[number];

function ProjectBlock({ p, finished }: { p: ProjectWithSongs; finished?: boolean }) {
  const done = p.tracks.filter((t) => t.stage === "Done").length;
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="font-medium text-gray-900">{p.name}{p.type && <span className="font-normal text-gray-500"> · {p.type}</span>}</div>
        <span className="flex items-center gap-3 text-xs text-gray-500">
          {finished ? (p.deliveredAt ? `delivered ${fmtDate(p.deliveredAt)}` : "finished") : <>{p.status.replace("_", " ").toLowerCase()}{p.dueDate && ` · target ${fmtDate(p.dueDate)}`}</>}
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
      {!finished && p.milestones.length > 0 && (
        <ul className="mt-3 space-y-1 text-sm">
          {p.milestones.map((m) => (
            <li key={m.id} className={m.completedAt ? "text-gray-400 line-through" : "text-gray-700"}>
              {m.completedAt ? "✓" : "○"} {m.title}{m.dueDate && !m.completedAt && <span className="text-xs text-gray-500"> · {fmtDate(m.dueDate)}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Plain-text release kit for one project: codes, credits, splits and lyrics for the distributor. */
function releaseKit(artist: string, p: ProjectWithSongs, release: { upc: string | null; releaseDate: Date } | undefined, creditLine: string) {
  const head = [`${artist}: ${p.name}${p.type ? ` (${p.type})` : ""}`];
  if (release) head.push(`Release date: ${fmtDate(release.releaseDate)}`);
  if (release?.upc) head.push(`UPC: ${release.upc}`);
  if (p.artworkUrl) head.push(`Cover art: ${p.artworkUrl}`);
  const songs = p.tracks.map((t, n) => {
    const lines = [`${n + 1}. ${t.title}`];
    if (t.isrc) lines.push(`ISRC: ${t.isrc}`);
    if (t.bpm || t.key) lines.push([t.bpm && `${t.bpm} BPM`, t.key].filter(Boolean).join(", "));
    lines.push(...creditLines(t.credits));
    const writers = t.splits.filter((x) => x.role !== "Publisher");
    if (writers.length) lines.push(`Written by: ${writers.map((x) => `${x.name} (${Number(x.percent)}%${x.pro ? `, ${x.pro}` : ""})`).join(", ")}`);
    const pubs = [...new Set(t.splits.map((x) => x.publisher).filter(Boolean))];
    if (pubs.length) lines.push(`Publishing: ${pubs.join(", ")}`);
    if (t.lyrics) lines.push("", "Lyrics:", t.lyrics);
    return lines.join("\n");
  });
  return [head.join("\n"), ...songs, creditLine].join("\n\n");
}

function Tile({ label, value, good }: { label: string; value: React.ReactNode; good?: boolean }) {
  return <div className="rounded-lg bg-gray-50 p-4"><div className="text-xs text-gray-500">{label}</div><div className={`font-display text-2xl ${good ? "text-emerald-700" : "text-gray-900"}`}>{value}</div></div>;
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
