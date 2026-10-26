import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { money } from "@/lib/format";
import { appUrl } from "@/lib/stripe";
import { PLATFORMS } from "@/lib/content";
import { byPlatform, conversionReport, shortUrl } from "@/lib/links";
import { CopyLink } from "@/components/CopyLink";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { addBioDefaults, createLink, updateLink } from "./actions";

const SOURCES = [...PLATFORMS.filter((p) => p !== "Substack"), "Substack", "Website", "Flyer / QR", "Other"];

export const metadata = { title: "Links" };

/** Short links that count clicks and credit the requests, clients and money they bring in. */
export default async function LinksPage({ searchParams }: { searchParams: Promise<{ archived?: string }> }) {
  const { studio } = await requireUser();
  const showArchived = Boolean((await searchParams).archived);
  const all = await conversionReport(studio.id);
  const rows = all.filter((r) => r.archived === showArchived);
  const platforms = byPlatform(all);
  const bio = all.filter((r) => r.inBio && !r.archived);
  const bioUrl = `${appUrl()}/bio/${studio.slug}`;
  const destLabel = (d: string) => (d === `/book/${studio.slug}` ? "Booking page" : d === `/work/${studio.slug}` ? "Work page" : d);

  return (
    <>
      <PageHeader title="Links & bio" subtitle="Every post and profile gets its own short link, so you can see which ones turn into booking requests and paid work." actions={<Link href="/content" className="btn-secondary">Content</Link>} />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {platforms.length === 0 && <div className="card p-5 text-sm text-gray-600 sm:col-span-2">No clicks yet. Put your link-in-bio page in your Instagram and TikTok bios, and a tracked link on each post.</div>}
        {platforms.slice(0, 4).map((p) => (
          <div key={p.platform} className="card p-5">
            <div className="text-sm text-gray-500">{p.platform}</div>
            <div className="mt-1 font-display text-3xl">{money(p.paid)}</div>
            <div className="mt-1 text-xs text-gray-500">{p.clicks} clicks · {p.requests} requests · {p.leads} leads · {p.clients} clients</div>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="What each link brought in" actions={<Link href={showArchived ? "/links" : "/links?archived=1"} className="text-xs link">{showArchived ? "Show active" : "Show archived"}</Link>}>
            {rows.length === 0 ? <Empty>No links yet.</Empty> : (
              <div className="-mx-5 overflow-x-auto">
                <table className="data-table">
                  <thead><tr><th>Link</th><th className="text-right">Clicks</th><th className="text-right">Requests</th><th className="text-right">Leads</th><th className="text-right">Clients</th><th className="text-right">Paid</th></tr></thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td>
                          <div className="font-medium">{r.label} {r.inBio && <Badge>bio</Badge>}</div>
                          <div className="text-xs text-gray-500">{r.platform ?? "—"} · /go/{r.slug} → {destLabel(r.destination)}{r.post && <> · <Link href={`/content/${r.post.id}`} className="link">post</Link></>}</div>
                          <details className="mt-1">
                            <summary className="cursor-pointer text-xs text-gray-500">Edit / copy</summary>
                            <div className="mt-2"><CopyLink url={shortUrl(r.slug)} label="Copy link" /></div>
                            <form action={updateLink} className="mt-2 grid gap-2 sm:grid-cols-2">
                              <input type="hidden" name="id" value={r.id} />
                              <input aria-label="Label" name="label" defaultValue={r.label} className="input" />
                              <input aria-label="Destination" name="destination" defaultValue={r.destination} className="input" />
                              <select aria-label="Platform" key={r.platform ?? ""} name="platform" defaultValue={r.platform ?? ""} className="input"><option value="">—</option>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select>
                              <div className="flex items-center gap-3 text-xs"><label className="flex items-center gap-1"><input type="checkbox" name="inBio" defaultChecked={r.inBio} /> In bio</label><label className="flex items-center gap-1">Order <input name="bioOrder" type="number" defaultValue={r.bioOrder} className="input w-16 py-1" /></label><label className="flex items-center gap-1"><input type="checkbox" name="archived" defaultChecked={r.archived} /> Archive</label></div>
                              <button className="btn-secondary btn-sm w-fit">Save</button>
                            </form>
                          </details>
                        </td>
                        <td className="text-right tabular-nums">{r.clicks}</td>
                        <td className="text-right tabular-nums">{r.requests || "—"}</td>
                        <td className="text-right tabular-nums">{r.leads || "—"}</td>
                        <td className="text-right tabular-nums">{r.clients || "—"}</td>
                        <td className="text-right tabular-nums font-medium">{r.paid ? money(r.paid) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-4 text-xs text-gray-500">A request counts when someone clicks a link and then sends a booking request or web form within 30 days (also through the form embedded on your website). A client counts under the first link that brought them in; &ldquo;Paid&rdquo; is everything they&apos;ve paid since.</p>
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Link in bio">
            <p className="break-all text-sm font-medium">{bioUrl}</p>
            <div className="mt-3 flex flex-wrap gap-2"><CopyLink url={bioUrl} label="Copy" /><a href={bioUrl} target="_blank" rel="noreferrer" className="btn-secondary">Open</a></div>
            <p className="mt-3 text-sm text-gray-600">Put this in your Instagram, TikTok and YouTube bios. Buttons: {bio.length ? bio.map((b) => b.label).join(", ") : "none yet"}.</p>
            {bio.length < 2 && <form action={addBioDefaults} className="mt-3"><button className="btn-secondary btn-sm">Add &ldquo;Book a session&rdquo; and &ldquo;Hear my work&rdquo;</button></form>}
          </Card>
          <Card title="New link">
            <form action={createLink} className="space-y-3">
              <Field label="Name"><input name="label" required placeholder="Instagram story: open dates" className="input" /></Field>
              <Field label="Goes to">
                <select name="preset" className="input" defaultValue="book">
                  <option value="book">Booking page</option>
                  <option value="work">Work page</option>
                  <option value="">Another address (below)</option>
                </select>
              </Field>
              <Field label="Other address"><input name="destination" placeholder="https://… (Spotify, Substack, YouTube)" className="input" /></Field>
              <Field label="Shared on"><select name="platform" className="input"><option value="">—</option>{SOURCES.map((s) => <option key={s}>{s}</option>)}</select></Field>
              <Field label="Short name (optional)"><input name="slug" placeholder="ig-story" className="input" /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="inBio" /> Show as a button on the link-in-bio page</label>
              <button className="btn-primary w-full">Create link</button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
