import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, fmtDateTime, toLocalInput } from "@/lib/format";
import { FORMATS, PLATFORMS, POST_STATUSES, pillarsOf, type PostStatus } from "@/lib/content";
import { aiConfigured } from "@/lib/ai";
import { shortUrl } from "@/lib/links";
import { instagramConfigured, schedulerConfigured, schedulerPlatforms } from "@/lib/social";
import { CopyLink } from "@/components/CopyLink";
import { Badge, Card, Field, PageHeader, Select } from "@/components/ui";
import { addPostStat, aiDraft, deletePost, makePostLink, publishInstagram, publishScheduler, savePost } from "../actions";

export default async function PostPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const p = await db.contentPost.findFirst({
    where: { id, studioId: user.studioId },
    include: { link: true, project: true, artist: true, track: true, release: true, stats: { orderBy: { capturedAt: "desc" } }, leads: { select: { id: true, title: true, status: true } } },
  });
  if (!p) notFound();
  const [projects, artists, bookingsFromLink] = await Promise.all([
    db.project.findMany({ where: { studioId: user.studioId }, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, name: true } }),
    db.artist.findMany({ where: { studioId: user.studioId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    p.linkId ? db.booking.count({ where: { linkId: p.linkId } }) : 0,
  ]);
  const urls = (p.postUrls as Record<string, string> | null) ?? {};
  const latest = new Map<string, (typeof p.stats)[number]>();
  for (const s of p.stats) if (!latest.has(s.platform)) latest.set(s.platform, s);
  const fullCaption = [p.caption, p.hashtags].filter(Boolean).join("\n\n");
  const status = p.status as PostStatus;
  const pillars = pillarsOf(user.studio);

  return (
    <>
      <PageHeader
        title={p.title}
        subtitle={<><Badge tone={POST_STATUSES[status]?.tone ?? "gray"}>{POST_STATUSES[status]?.label ?? p.status}</Badge> {p.scheduledAt && <span className="ml-2">{status === "POSTED" ? "Posted" : "Planned for"} {fmtDateTime(p.postedAt ?? p.scheduledAt)}</span>}</>}
        actions={<Link href="/content" className="btn-secondary">Back to calendar</Link>}
      />
      {sp.msg && <p className="mb-4 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{sp.msg}</p>}
      {(sp.error || p.publishError) && <p className="mb-4 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-900">{sp.error ?? `Last posting attempt failed: ${p.publishError}`}</p>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Post" actions={aiConfigured() && <form action={aiDraft}><input type="hidden" name="id" value={p.id} /><button className="btn-secondary btn-sm">{p.caption ? "Rewrite with AI" : "Write it with AI"}</button></form>}>
            <form action={savePost} className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="id" value={p.id} />
              <Field label="Title / idea" className="sm:col-span-2"><input name="title" required defaultValue={p.title} className="input" /></Field>
              <Field label="Theme"><Select name="pillar" defaultValue={p.pillar} placeholder="—" options={[...new Set([...pillars, ...(p.pillar ? [p.pillar] : [])])].map((x) => ({ value: x, label: x }))} /></Field>
              <Field label="Format"><Select name="format" defaultValue={p.format} placeholder="—" options={FORMATS.map((x) => ({ value: x, label: x }))} /></Field>
              <Field label="Status"><Select name="status" defaultValue={p.status} options={(Object.keys(POST_STATUSES) as PostStatus[]).map((k) => ({ value: k, label: POST_STATUSES[k].label }))} /></Field>
              <Field label="Post on"><input type="datetime-local" name="scheduledAt" defaultValue={toLocalInput(p.scheduledAt)} className="input" /></Field>
              <div className="sm:col-span-2">
                <span className="label">Platforms</span>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">{PLATFORMS.map((x) => <label key={x} className="flex items-center gap-1"><input type="checkbox" name="platforms" value={x} defaultChecked={(p.platforms ?? []).includes(x)} />{x}</label>)}</div>
              </div>
              <Field label="Hook (first line / first 2 seconds)" className="sm:col-span-2"><input name="hook" defaultValue={p.hook ?? ""} className="input" /></Field>
              <Field label="Caption" className="sm:col-span-2"><textarea name="caption" rows={6} defaultValue={p.caption ?? ""} className="input" /></Field>
              <Field label="Hashtags" className="sm:col-span-2"><input name="hashtags" defaultValue={p.hashtags ?? ""} className="input" /></Field>
              <Field label="Video script / shot list" className="sm:col-span-2"><textarea name="script" rows={5} defaultValue={p.script ?? ""} className="input" /></Field>
              <Field label="Media link (video or photo)" className="sm:col-span-2"><input name="mediaUrl" type="url" defaultValue={p.mediaUrl ?? ""} placeholder="Dropbox or Google Drive link to the file" className="input" /></Field>
              <Field label="Project"><Select name="projectId" defaultValue={p.projectId} placeholder="—" options={projects.map((x) => ({ value: x.id, label: x.name }))} /></Field>
              <Field label="Artist featured"><Select name="artistId" defaultValue={p.artistId} placeholder="—" options={artists.map((x) => ({ value: x.id, label: x.name }))} /></Field>
              <label className="flex items-start gap-2 text-sm sm:col-span-2"><input type="checkbox" name="artistOk" defaultChecked={p.artistOk} className="mt-1" /><span>The artist said yes to being featured and tagged (and to using their audio).</span></label>
              <Field label="Notes" className="sm:col-span-2"><textarea name="notes" rows={3} defaultValue={p.notes ?? ""} className="input" /></Field>
              <div className="sm:col-span-2"><span className="label">Live post links (paste once it&apos;s up; Instagram and YouTube links pull stats in each morning)</span></div>
              {PLATFORMS.filter((x) => (p.platforms ?? []).includes(x) || urls[x]).map((x) => (
                <Field key={x} label={x}><input name={`url_${x}`} type="url" defaultValue={urls[x] ?? ""} className="input" /></Field>
              ))}
              <div className="flex gap-2 sm:col-span-2"><button className="btn-primary">Save</button></div>
            </form>
          </Card>

          <Card title="Results">
            {latest.size === 0 ? <p className="text-sm text-gray-500">No numbers yet. Once it&apos;s posted, paste the live link above (Instagram and YouTube fill in by themselves) or type them in below.</p> : (
              <table className="data-table">
                <thead><tr><th>Platform</th><th className="text-right">Views</th><th className="text-right">Reach</th><th className="text-right">Likes</th><th className="text-right">Comments</th><th className="text-right">Saves</th><th className="text-right">Shares</th><th>As of</th></tr></thead>
                <tbody>{[...latest.values()].map((s) => <tr key={s.id}><td>{s.platform}</td>{[s.views, s.reach, s.likes, s.comments, s.saves, s.shares].map((v, i) => <td key={i} className="text-right tabular-nums">{v ?? "—"}</td>)}<td className="text-xs text-gray-500">{fmtDate(s.capturedAt)}</td></tr>)}</tbody>
              </table>
            )}
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-gray-600">Type in numbers</summary>
              <form action={addPostStat} className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <input type="hidden" name="id" value={p.id} />
                <Field label="Platform"><select name="platform" className="input">{PLATFORMS.map((x) => <option key={x}>{x}</option>)}</select></Field>
                {["views", "reach", "likes", "comments", "saves", "shares"].map((k) => <Field key={k} label={k[0]!.toUpperCase() + k.slice(1)}><input name={k} type="number" min={0} className="input" /></Field>)}
                <div className="col-span-2 self-end sm:col-span-1"><button className="btn-secondary">Add</button></div>
              </form>
            </details>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Tracked link">
            {p.link ? (
              <div className="space-y-3 text-sm">
                <p className="break-all font-medium">{shortUrl(p.link.slug)}</p>
                <p className="text-gray-600">Goes to {p.link.destination}. Put it in the caption, your bio or a story link sticker.</p>
                <CopyLink url={shortUrl(p.link.slug)} label="Copy link" />
                <dl className="grid grid-cols-3 gap-2 text-center">
                  <div><dt className="text-xs text-gray-500">Clicks</dt><dd className="font-display text-xl">{p.link.clicks}</dd></div>
                  <div><dt className="text-xs text-gray-500">Requests</dt><dd className="font-display text-xl">{bookingsFromLink}</dd></div>
                  <div><dt className="text-xs text-gray-500">DM leads</dt><dd className="font-display text-xl">{p.leads.length}</dd></div>
                </dl>
                <Link href="/links" className="link text-xs">All links and what they brought in →</Link>
              </div>
            ) : (
              <form action={makePostLink} className="space-y-2">
                <input type="hidden" name="id" value={p.id} />
                <p className="text-sm text-gray-600">A short link to your booking page that credits any request it brings in to this post.</p>
                <button className="btn-secondary w-full">Make a tracked link</button>
              </form>
            )}
          </Card>

          <Card title="Post it">
            <div className="space-y-3 text-sm">
              {fullCaption ? <CopyLink url={fullCaption} label="Copy caption + hashtags" /> : <p className="text-gray-500">Write a caption first.</p>}
              <p className="text-gray-600">On the day, you get a morning email with this caption, the link and the media, ready to paste.</p>
              {instagramConfigured() && user.studio.instagramUserId && (p.platforms ?? []).includes("Instagram") && (
                <form action={publishInstagram} className="border-t border-gray-100 pt-3">
                  <input type="hidden" name="id" value={p.id} />
                  <button className="btn-primary w-full" disabled={!p.mediaUrl}>Post to Instagram now</button>
                  <p className="mt-1 text-xs text-gray-500">{p.mediaUrl ? "Posts the media link as a photo or Reel with the caption." : "Needs a media link that opens the file directly."}</p>
                </form>
              )}
              {schedulerConfigured() && (
                <form action={publishScheduler} className="border-t border-gray-100 pt-3">
                  <input type="hidden" name="id" value={p.id} />
                  <button className="btn-secondary w-full">{p.scheduledAt && p.scheduledAt > new Date() ? "Schedule" : "Post"} via Ayrshare</button>
                  <p className="mt-1 text-xs text-gray-500">To {(p.platforms ?? []).filter((x) => schedulerPlatforms.includes(x)).join(", ") || "no supported platform"}{p.scheduledAt && p.scheduledAt > new Date() ? ` on ${fmtDateTime(p.scheduledAt)}` : " right now"}.</p>
                </form>
              )}
              {Object.entries(urls).map(([k, v]) => <a key={k} href={v} target="_blank" rel="noreferrer" className="block link">View on {k} ↗</a>)}
            </div>
          </Card>

          {(p.project || p.release || p.track) && (
            <Card title="From your work">
              <ul className="space-y-1 text-sm">
                {p.project && <li>Project: <Link href={`/projects/${p.project.id}`} className="link">{p.project.name}</Link></li>}
                {p.track && <li>Song: {p.track.title}</li>}
                {p.release && <li>Release: <Link href={`/releases/${p.release.id}`} className="link">{p.release.title}</Link> ({fmtDate(p.release.releaseDate)})</li>}
              </ul>
            </Card>
          )}

          <form action={deletePost}><input type="hidden" name="id" value={p.id} /><button className="text-xs text-red-600">Delete this post</button></form>
        </div>
      </div>
    </>
  );
}
