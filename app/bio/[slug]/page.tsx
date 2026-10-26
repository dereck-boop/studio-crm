import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";

// Same logo file as the booking page, shown as supplied.
const LOGO = "/quiethouse-logo.png";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const studio = await db.studio.findUnique({ where: { slug: (await params).slug }, select: { name: true, bioIntro: true } });
  return { title: { absolute: studio?.name ?? "Links" }, description: studio?.bioIntro ?? undefined };
}

/** Link-in-bio page: the studio's buttons (each a tracked link), a few recent records and a client quote. */
export default async function BioPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const studio = await db.studio.findUnique({
    where: { slug },
    include: {
      trackedLinks: { where: { inBio: true, archived: false }, orderBy: { bioOrder: "asc" } },
      portfolio: { where: { published: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }], take: 4 },
      testimonials: { where: { approved: true, canShare: true }, orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!studio) notFound();
  const quote = studio.testimonials[0];
  return (
    <main className="min-h-screen bg-black px-4 py-10 text-white">
      <div className="mx-auto flex max-w-md flex-col items-center gap-6">
        <img src={LOGO} alt={studio.name} className="h-auto w-[200px] max-w-full" />
        {studio.bioIntro && <p className="text-center text-[15px] text-gray-300">{studio.bioIntro}</p>}
        <ul className="w-full space-y-3">
          {studio.trackedLinks.map((l) => (
            <li key={l.id}><a href={`/go/${l.slug}`} className="block rounded border-2 border-white px-4 py-3.5 text-center font-display text-lg uppercase tracking-wide hover:bg-white hover:text-black">{l.label}</a></li>
          ))}
          {studio.trackedLinks.length === 0 && <li><a href={`/book/${studio.slug}`} className="block rounded border-2 border-white px-4 py-3.5 text-center font-display text-lg uppercase tracking-wide hover:bg-white hover:text-black">Book a session</a></li>}
        </ul>
        {studio.portfolio.length > 0 && (
          <section className="w-full">
            <h2 className="mb-3 text-center text-xs uppercase tracking-[0.16em] text-accent">Recent work</h2>
            <div className="grid grid-cols-2 gap-3">
              {studio.portfolio.map((p) => {
                const body = (
                  <>
                    {p.coverUrl ? <img src={p.coverUrl} alt="" className="aspect-square w-full rounded object-cover" /> : <div className="flex aspect-square w-full items-center justify-center rounded bg-white/10 font-display text-2xl">{p.title.slice(0, 1)}</div>}
                    <div className="mt-1.5 truncate text-sm">{p.title}</div>
                    <div className="truncate text-xs text-gray-400">{p.artist}</div>
                  </>
                );
                return <div key={p.id}>{p.listenUrl ? <a href={p.listenUrl} target="_blank" rel="noreferrer">{body}</a> : body}</div>;
              })}
            </div>
            <a href={`/work/${studio.slug}`} className="mt-3 block text-center text-sm text-gray-300 underline underline-offset-2">All work</a>
          </section>
        )}
        {quote && (
          <figure className="w-full border-t border-white/10 pt-6 text-center">
            <blockquote className="text-[15px] italic text-gray-200">&ldquo;{quote.body}&rdquo;</blockquote>
            <figcaption className="mt-2 text-xs text-gray-400">{quote.name}</figcaption>
          </figure>
        )}
      </div>
    </main>
  );
}
