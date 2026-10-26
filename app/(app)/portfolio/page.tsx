import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";
import { appUrl } from "@/lib/stripe";
import { CopyLink } from "@/components/CopyLink";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { planPortfolioImport, SONG_TO_ADD } from "@/lib/portfolioImport";
import { BANDCAMP_CREDITS_CSV } from "@/lib/portfolioBandcamp";
import { addFromTrack, addTestimonial, deletePortfolioItem, importPortfolioCsv, savePortfolioItem, setTestimonial } from "./actions";

type Item = Awaited<ReturnType<typeof db.portfolioItem.findMany>>[number];

function ItemForm({ item }: { item?: Item }) {
  return (
    <form action={savePortfolioItem} className="grid gap-3 sm:grid-cols-2">
      {item && <input type="hidden" name="id" value={item.id} />}
      <Field label="Song or record"><input name="title" required defaultValue={item?.title} className="input" /></Field>
      <Field label="Artist"><input name="artist" required defaultValue={item?.artist} className="input" /></Field>
      <Field label="What you did"><input name="role" defaultValue={item?.role ?? ""} placeholder="Recorded, mixed and mastered" className="input" /></Field>
      <Field label="Year"><input name="year" type="number" defaultValue={item?.year ?? ""} className="input" /></Field>
      <Field label="Cover art link"><input name="coverUrl" defaultValue={item?.coverUrl ?? ""} placeholder="https://…jpg" className="input" /></Field>
      <Field label="Listen link"><input name="listenUrl" defaultValue={item?.listenUrl ?? ""} placeholder="Spotify, Apple Music, YouTube or Bandcamp" className="input" /></Field>
      <Field label="Quote from the artist (optional)"><input name="quote" defaultValue={item?.quote ?? ""} className="input" /></Field>
      <Field label="Quote by"><input name="quoteBy" defaultValue={item?.quoteBy ?? ""} className="input" /></Field>
      <Field label="Order (lower first)"><input name="sortOrder" type="number" defaultValue={item?.sortOrder ?? 0} className="input" /></Field>
      <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" name="published" defaultChecked={item?.published ?? true} /> Show on the Work page</label>
      <div className="sm:col-span-2"><button className="btn-primary">{item ? "Save" : "Add"}</button></div>
    </form>
  );
}

export const metadata = { title: "Portfolio" };

/** The public Work page's credits, and the kind words clients leave after a project. */
export default async function PortfolioPage({ searchParams }: { searchParams: Promise<{ imported?: string; hidden?: string; skipped?: string }> }) {
  const { studio } = await requireUser();
  const flash = await searchParams;
  const [items, testimonials, tracks] = await Promise.all([
    db.portfolioItem.findMany({ where: { studioId: studio.id }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] }),
    db.testimonial.findMany({ where: { studioId: studio.id }, include: { project: { select: { name: true } } }, orderBy: { createdAt: "desc" } }),
    db.track.findMany({ where: { project: { studioId: studio.id, status: { in: ["DELIVERED", "CLOSED"] } }, portfolio: { none: {} } }, include: { project: { include: { artist: true } } }, orderBy: { updatedAt: "desc" }, take: 15 }),
  ]);
  const workUrl = `${appUrl()}/work/${studio.slug}`;
  const embed = `<iframe src="${workUrl}?embed=1" data-studio-form style="width:100%;border:0;min-height:600px" title="Work"></iframe>\n<script src="${appUrl()}/embed.js" async></script>`;
  const waiting = testimonials.filter((t) => !t.approved);
  const bandcamp = planPortfolioImport(BANDCAMP_CREDITS_CSV, items).create;

  return (
    <>
      <PageHeader title="Portfolio & testimonials" subtitle="Your public Work page: the records you made and what artists say about working with you." />
      {flash.imported && (
        <p className="mb-4 rounded bg-gray-50 px-4 py-3 text-sm">
          {flash.imported === "none" ? "Choose a CSV file first." : <>Added {flash.imported} credits to the Work page{Number(flash.hidden) > 0 && <>, plus {flash.hidden} hidden ones that still need a song</>}.{Number(flash.skipped) > 0 && <> Skipped {flash.skipped} already here.</>}</>}
        </p>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title={`Credits (${items.length})`}>
            {items.length === 0 ? <Empty>Add your best credits, or pick finished songs on the right.</Empty> : (
              <ul className="divide-y divide-gray-100">
                {items.map((i) => (
                  <li key={i.id} className="py-3">
                    <div className="flex items-center gap-3">
                      {i.coverUrl ? <img src={i.coverUrl} alt="" className="h-12 w-12 rounded object-cover" /> : <div className="h-12 w-12 rounded bg-gray-100" />}
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{i.title} <span className="font-normal text-gray-500">· {i.artist}</span></div>
                        <div className="text-xs text-gray-500">{[i.role, i.year].filter(Boolean).join(" · ")}{i.title === SONG_TO_ADD && " · open Edit to add the song"}</div>
                      </div>
                      {!i.published && <Badge>hidden</Badge>}
                    </div>
                    <details className="mt-2"><summary className="cursor-pointer text-xs text-gray-500">Edit</summary><div className="mt-3"><ItemForm item={i} /></div><form action={deletePortfolioItem} className="mt-2"><input type="hidden" name="id" value={i.id} /><button className="text-xs text-red-600">Delete</button></form></details>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Add a credit"><ItemForm /></Card>
          <Card title="Testimonials">
            {waiting.length > 0 && <p className="mb-3 text-sm text-gray-600">{waiting.length} new, waiting for you to choose whether to show {waiting.length === 1 ? "it" : "them"}.</p>}
            {testimonials.length === 0 ? <Empty>When a project is marked Delivered, the wrap-up email asks the client for a few words. They show up here.</Empty> : (
              <ul className="divide-y divide-gray-100">
                {testimonials.map((t) => (
                  <li key={t.id} className="py-3 text-sm">
                    <p className="italic">&ldquo;{t.body}&rdquo;</p>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-gray-500">
                      <span>{t.name}{t.project && ` · ${t.project.name}`} · {fmtDate(t.createdAt)}</span>
                      {!t.canShare && <Badge tone="amber">private: not for sharing</Badge>}
                      {t.approved ? <Badge tone="green">shown</Badge> : <Badge>not shown</Badge>}
                      <form action={setTestimonial} className="ml-auto flex gap-1">
                        <input type="hidden" name="id" value={t.id} />
                        {t.canShare && <button name="what" value={t.approved ? "hide" : "show"} className="btn-secondary btn-sm">{t.approved ? "Hide" : "Show on site"}</button>}
                        <button name="what" value="delete" className="btn-sm text-red-600">Delete</button>
                      </form>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <details className="mt-4 text-sm"><summary className="cursor-pointer text-gray-600">Add one you got elsewhere (text, email, a review)</summary>
              <form action={addTestimonial} className="mt-3 space-y-2"><input aria-label="Name" name="name" required placeholder="Name" className="input" /><textarea aria-label="What they said" name="body" required rows={3} placeholder="What they said" className="input" /><button className="btn-secondary btn-sm">Add</button></form>
            </details>
          </Card>
        </div>
        <div className="space-y-6">
          <Card title="Work page">
            <p className="break-all text-sm font-medium">{workUrl}</p>
            <div className="mt-3 flex flex-wrap gap-2"><CopyLink url={workUrl} label="Copy link" /><a href={workUrl} target="_blank" rel="noreferrer" className="btn-secondary">Open</a><CopyLink url={embed} label="Copy embed code" /></div>
            <p className="mt-3 text-xs text-gray-500">Paste the embed code into a Code block on your Squarespace site, like the booking form.</p>
          </Card>
          <Card title="Import credits">
            {bandcamp.length > 0 && (
              <form action={importPortfolioCsv} className="mb-4">
                <input type="hidden" name="bundled" value="1" />
                <button className="btn-primary w-full">Import my Bandcamp list ({bandcamp.length})</button>
                <p className="mt-2 text-xs text-gray-500">{bandcamp.filter((b) => b.published).length} with a song show on the Work page right away. {bandcamp.filter((b) => !b.published).length} with only an artist come in hidden, to fill in later.</p>
              </form>
            )}
            <form action={importPortfolioCsv} className="space-y-2">
              <input type="file" name="file" accept=".csv,text/csv" className="block w-full text-sm" />
              <button className="btn-secondary btn-sm">Import CSV</button>
              <p className="text-xs text-gray-500">Columns: What You Did, Artist, Song or Record, Year, Listen Link. Credits already here are skipped.</p>
            </form>
          </Card>
          <Card title="Finished songs not on it yet">
            {tracks.length === 0 ? <p className="text-sm text-gray-500">Songs from Delivered projects show up here.</p> : (
              <ul className="space-y-2 text-sm">
                {tracks.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0"><span className="font-medium">{t.title}</span> <span className="text-gray-500">· {t.project.artist?.name ?? t.project.name}</span></span>
                    <form action={addFromTrack}><input type="hidden" name="trackId" value={t.id} /><button className="btn-secondary btn-sm">Add</button></form>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-gray-500">Added hidden, so you can add cover art and a listen link before it shows.</p>
          </Card>
        </div>
      </div>
    </>
  );
}
