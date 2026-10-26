import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, toDateInput } from "@/lib/format";
import { PLATFORMS } from "@/lib/content";
import { Card, Empty, Field, PageHeader } from "@/components/ui";
import { addFollowerCount, addPeer, deletePeer, savePeerNotes } from "./actions";

const n = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("en-US"));
const change = (now?: number, then?: number) => (now == null || then == null ? null : now - then);
const Change = ({ v }: { v: number | null }) => (v == null ? null : <span className={v < 0 ? "text-red-600" : "text-emerald-700"}>{v >= 0 ? "+" : ""}{v.toLocaleString("en-US")}</span>);

/** The count closest to (at or before) a date, from a list sorted oldest first. */
const at = (rows: { date: Date; count: number }[], d: Date) => [...rows].reverse().find((r) => r.date <= d)?.count;

export const metadata = { title: "Social stats" };

export default async function StatsPage() {
  const user = await requireUser();
  const monthAgo = new Date(Date.now() - 30 * 864e5);
  const [counts, peers, posts] = await Promise.all([
    db.followerCount.findMany({ where: { studioId: user.studioId, peerId: null }, orderBy: { date: "asc" } }),
    db.peerAccount.findMany({ where: { studioId: user.studioId }, include: { counts: { orderBy: { date: "asc" } } }, orderBy: { name: "asc" } }),
    db.contentPost.findMany({
      where: { studioId: user.studioId, status: "POSTED" },
      include: { stats: { orderBy: { capturedAt: "desc" } }, link: { include: { _count: { select: { bookings: true, leads: true } } } } },
      orderBy: { postedAt: "desc" },
      take: 60,
    }),
  ]);
  const own = PLATFORMS.map((p) => ({ platform: p, rows: counts.filter((c) => c.platform === p) })).filter((x) => x.rows.length);

  const postRows = posts.map((p) => {
    const latest = new Map<string, (typeof p.stats)[number]>();
    for (const s of p.stats) if (!latest.has(s.platform)) latest.set(s.platform, s);
    const sum = (k: "views" | "reach" | "likes" | "saves" | "shares" | "comments") => [...latest.values()].reduce((t, s) => t + (s[k] ?? 0), 0);
    return { p, views: sum("views"), reach: sum("reach"), saves: sum("saves"), shares: sum("shares"), likes: sum("likes"), inquiries: (p.link?._count.bookings ?? 0) + (p.link?._count.leads ?? 0), clicks: p.link?.clicks ?? 0 };
  }).sort((a, b) => b.inquiries - a.inquiries || b.views - a.views);

  // Which themes and formats bring inquiries and attention, across everything posted.
  const group = (key: (p: (typeof posts)[number]) => string | null) => {
    const m = new Map<string, { posts: number; views: number; inquiries: number }>();
    for (const r of postRows) {
      const k = key(r.p) ?? "Not set";
      const o = m.get(k) ?? { posts: 0, views: 0, inquiries: 0 };
      o.posts++; o.views += r.views; o.inquiries += r.inquiries;
      m.set(k, o);
    }
    return [...m.entries()].sort((a, b) => b[1].inquiries - a[1].inquiries || b[1].views / b[1].posts - a[1].views / a[1].posts);
  };

  return (
    <>
      <PageHeader title="Social stats" subtitle="Followers, how each post did, what brings inquiries, and the accounts you're learning from." actions={<Link href="/content" className="btn-secondary">Back to content</Link>} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {own.length === 0 && <div className="card p-5 text-sm text-gray-600 sm:col-span-2">No follower numbers yet. Connect Instagram or YouTube in <Link href="/content/settings" className="link">Growth settings</Link> for daily counts, or type them in on the right.</div>}
        {own.map(({ platform, rows }) => {
          const last = rows.at(-1)!;
          return (
            <div key={platform} className="card p-5">
              <div className="text-sm text-gray-500">{platform} followers</div>
              <div className="mt-1 font-display text-3xl">{n(last.count)}</div>
              <div className="mt-1 text-sm"><Change v={change(last.count, at(rows, monthAgo) ?? rows[0]!.count)} /> <span className="text-gray-500">in 30 days · {fmtDate(last.date)}</span></div>
            </div>
          );
        })}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Posts: what's working">
            {postRows.length === 0 ? <Empty>Nothing posted yet.</Empty> : (
              <div className="-mx-5 overflow-x-auto">
                <table className="data-table">
                  <thead><tr><th>Post</th><th className="text-right">Views</th><th className="text-right">Reach</th><th className="text-right">Saves</th><th className="text-right">Shares</th><th className="text-right">Link clicks</th><th className="text-right">Inquiries</th></tr></thead>
                  <tbody>
                    {postRows.map((r) => (
                      <tr key={r.p.id}>
                        <td><Link href={`/content/${r.p.id}`} className="font-medium link">{r.p.title}</Link><div className="text-xs text-gray-500">{fmtDate(r.p.postedAt)} · {[r.p.pillar, r.p.format].filter(Boolean).join(" · ")}</div></td>
                        <td className="text-right tabular-nums">{r.views ? n(r.views) : "—"}</td>
                        <td className="text-right tabular-nums">{r.reach ? n(r.reach) : "—"}</td>
                        <td className="text-right tabular-nums">{r.saves ? n(r.saves) : "—"}</td>
                        <td className="text-right tabular-nums">{r.shares ? n(r.shares) : "—"}</td>
                        <td className="text-right tabular-nums">{r.clicks || "—"}</td>
                        <td className="text-right tabular-nums font-medium">{r.inquiries || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {postRows.length > 0 && (
            <div className="grid gap-6 md:grid-cols-2">
              {([["By theme", group((p) => p.pillar)], ["By format", group((p) => p.format)]] as const).map(([title, rows]) => (
                <Card key={title} title={title}>
                  <table className="data-table"><thead><tr><th /><th className="text-right">Posts</th><th className="text-right">Avg views</th><th className="text-right">Inquiries</th></tr></thead>
                    <tbody>{rows.map(([k, o]) => <tr key={k}><td>{k}</td><td className="text-right">{o.posts}</td><td className="text-right tabular-nums">{o.views ? n(Math.round(o.views / o.posts)) : "—"}</td><td className="text-right">{o.inquiries || "—"}</td></tr>)}</tbody>
                  </table>
                </Card>
              ))}
            </div>
          )}

          <Card title="Accounts you're learning from">
            {peers.length === 0 ? <Empty>Add a few studios, producers or engineers whose content you rate. Track their growth and note what works for them.</Empty> : (
              <ul className="divide-y divide-gray-100">
                {peers.map((p) => {
                  const last = p.counts.at(-1);
                  return (
                    <li key={p.id} className="py-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="min-w-0 flex-1">
                          <a href={p.url ?? "#"} target="_blank" rel="noreferrer" className="font-medium link">{p.name}</a> <span className="text-xs text-gray-500">@{p.handle} · {p.platform}</span>
                        </div>
                        <div className="text-right text-sm">{last ? <>{n(last.count)} <span className="text-xs"><Change v={change(last.count, at(p.counts, monthAgo) ?? p.counts[0]?.count)} /></span><div className="text-xs text-gray-500">{fmtDate(last.date)}</div></> : <span className="text-gray-400">no count</span>}</div>
                        <form action={addFollowerCount} className="flex gap-1"><input type="hidden" name="peerId" value={p.id} /><input aria-label="Followers" name="count" type="number" min={0} placeholder="Followers" className="input w-28 py-1 text-xs" /><button className="btn-secondary btn-sm">Update</button></form>
                      </div>
                      <details className="mt-1 text-sm">
                        <summary className="cursor-pointer text-xs text-gray-500">{p.notes ? p.notes.slice(0, 80) + (p.notes.length > 80 ? "…" : "") : "What works for them"}</summary>
                        <form action={savePeerNotes} className="mt-2 space-y-2"><input type="hidden" name="id" value={p.id} /><textarea aria-label="Formats, hooks, posting times, what gets comments" name="notes" rows={3} defaultValue={p.notes ?? ""} className="input" placeholder="Formats, hooks, posting times, what gets comments" /><button className="btn-secondary btn-sm">Save notes</button></form>
                        <form action={deletePeer} className="mt-1"><input type="hidden" name="id" value={p.id} /><button className="text-xs text-red-600">Remove</button></form>
                      </details>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Type in your followers">
            <form action={addFollowerCount} className="space-y-3">
              <Field label="Platform"><select name="platform" className="input">{PLATFORMS.filter((p) => p !== "Email").map((p) => <option key={p}>{p}</option>)}</select></Field>
              <Field label="Followers"><input name="count" type="number" min={0} required className="input" /></Field>
              <Field label="As of"><input name="date" type="date" defaultValue={toDateInput(new Date())} className="input" /></Field>
              <button className="btn-primary w-full">Save</button>
              <p className="text-xs text-gray-500">For TikTok (and any account that isn&apos;t connected). Once a week is plenty.</p>
            </form>
          </Card>
          <Card title="Add an account to watch">
            <form action={addPeer} className="space-y-3">
              <Field label="Platform"><select name="platform" className="input">{PLATFORMS.filter((p) => !["Email", "Substack"].includes(p)).map((p) => <option key={p}>{p}</option>)}</select></Field>
              <Field label="Handle"><input name="handle" required placeholder="@studioname" className="input" /></Field>
              <Field label="Name"><input name="name" className="input" /></Field>
              <Field label="Followers now"><input name="count" type="number" min={0} className="input" /></Field>
              <Field label="Notes"><textarea name="notes" rows={2} className="input" /></Field>
              <button className="btn-secondary w-full">Add</button>
            </form>
            <p className="mt-3 text-xs text-gray-500">Instagram and TikTok don&apos;t let apps read other accounts&apos; numbers without extra approval, so these are typed in.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
