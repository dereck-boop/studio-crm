import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ago, fullName } from "@/lib/format";
import { creditSources, sentProjectsWhere } from "@/lib/producers";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { assignBand, assignCredits } from "./actions";

const FINISHED = ["DELIVERED", "CLOSED"] as const;

export const metadata = { title: "Producers and engineers" };

export default async function ProducersPage() {
  const user = await requireUser();
  const studioId = user.studioId;
  const [producers, contacts, artists, sources] = await Promise.all([
    db.contact.findMany({
      where: { studioId, OR: [{ sentArtists: { some: {} } }, { sentProjects: { some: {} } }, { producerPageToken: { not: null } }] },
      include: { company: true, _count: { select: { sentArtists: true } } },
      orderBy: { firstName: "asc" },
    }),
    db.contact.findMany({ where: { studioId }, include: { company: true }, orderBy: { firstName: "asc" } }),
    db.artist.findMany({ where: { studioId }, include: { referrer: true }, orderBy: { name: "asc" } }),
    creditSources(studioId),
  ]);
  const counts = await Promise.all(producers.map(async (p) => ({
    total: await db.project.count({ where: sentProjectsWhere(studioId, p.id) }),
    open: await db.project.count({ where: { AND: [sentProjectsWhere(studioId, p.id), { status: { notIn: [...FINISHED] } }] } }),
  })));
  // The contact a credit like "Blackheart Sound" most likely means: their company, or their own name.
  const guess = (source: string) => contacts.find((c) => c.company?.name.toLowerCase() === source.toLowerCase() || fullName(c).toLowerCase() === source.toLowerCase())?.id ?? "";
  const label = (c: (typeof contacts)[number]) => `${fullName(c)}${c.company ? ` (${c.company.name})` : ""}`;

  return (
    <>
      <PageHeader title="Producers / Engineers" subtitle="The people who send you work. Each one gets a page with every band they've sent, where each project is at and the review.quiet.house links, plus a private page you can share with them." />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="card overflow-x-auto">
            {producers.length === 0 ? <Empty>Nobody yet. Pick a producer and a band they sent you on the right, or assign bands straight from your portfolio credits below.</Empty> : (
              <table className="data-table">
                <thead><tr><th>Producer / engineer</th><th>Bands</th><th>Projects</th><th>Private page</th></tr></thead>
                <tbody>
                  {producers.map((p, i) => (
                    <tr key={p.id}>
                      <td><Link href={`/producers/${p.id}`} className="font-medium link">{fullName(p)}</Link>{p.company && <span className="text-gray-500"> · {p.company.name}</span>}</td>
                      <td>{p._count.sentArtists}</td>
                      <td>{counts[i]!.total}{counts[i]!.open > 0 && <span className="text-gray-500"> ({counts[i]!.open} in progress)</span>}</td>
                      <td className="text-sm">{p.producerPageToken ? (p.producerPageOpenedAt ? <span className="text-gray-600">opened {ago(p.producerPageOpenedAt)}</span> : <Badge tone="amber">on, not opened</Badge>) : <span className="text-gray-400">off</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {sources.length > 0 && (
            <Card title="From your portfolio credits">
              <p className="mb-3 text-sm text-gray-600">Your credits already say who sent each record (&ldquo;Mastered · Blackheart Sound&rdquo;). Pick the person behind each name and every band under it gets them as &ldquo;Sent by&rdquo;. Bands not in Artists yet are added. A band someone else already sent you stays with them.</p>
              <ul className="divide-y divide-gray-100">
                {sources.map((s) => (
                  <li key={s.name} className="py-3 text-sm">
                    <div className="font-medium text-gray-900">{s.name} <span className="font-normal text-gray-500">· {s.acts.length} {s.acts.length === 1 ? "band" : "bands"}</span></div>
                    <div className="mt-0.5 text-xs text-gray-500">{s.acts.join(", ")}</div>
                    <form action={assignCredits} className="mt-2 flex flex-wrap items-center gap-2">
                      <input type="hidden" name="source" value={s.name} />
                      <select aria-label="Contact" key={guess(s.name)} name="contactId" required defaultValue={guess(s.name)} className="input w-auto">
                        <option value="">Who is this?</option>
                        {contacts.map((c) => <option key={c.id} value={c.id}>{label(c)}</option>)}
                      </select>
                      <button className="btn-secondary btn-sm">Assign these bands</button>
                    </form>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-xs text-gray-500">Not in Contacts yet? <Link href="/contacts/new" className="link">Add them</Link> (with their studio as the company) and come back.</p>
            </Card>
          )}
        </div>
        <Card title="Add a band to a producer">
          <form action={assignBand} className="space-y-3">
            <Field label="Producer / engineer">
              <select name="contactId" required defaultValue="" className="input">
                <option value="">Choose contact…</option>
                {contacts.map((c) => <option key={c.id} value={c.id}>{label(c)}</option>)}
              </select>
            </Field>
            <Field label="Band / artist they sent">
              <select name="artistId" defaultValue="" className="input">
                <option value="">None yet (just open their page)</option>
                {artists.map((a) => <option key={a.id} value={a.id}>{a.name}{a.referrer ? ` (now: ${fullName(a.referrer)})` : ""}</option>)}
              </select>
            </Field>
            <button className="btn-primary">Save</button>
            <p className="text-xs text-gray-500">You can also set &ldquo;Sent by&rdquo; on any band&apos;s page, or on a single project when it came through someone else.</p>
          </form>
        </Card>
      </div>
    </>
  );
}
