import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { EmbedHeight } from "@/components/EmbedHeight";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const studio = await db.studio.findUnique({ where: { slug: (await params).slug }, select: { name: true, portfolioIntro: true } });
  return { title: { absolute: studio ? `Work · ${studio.name}` : "Work" }, description: studio?.portfolioIntro ?? undefined };
}

/** Public credits and testimonials. With ?embed=1 it's just the grid, for the studio's own website. */
export default async function WorkPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { slug } = await params;
  const embedded = Boolean((await searchParams).embed);
  const studio = await db.studio.findUnique({
    where: { slug },
    include: {
      portfolio: { where: { published: true }, orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }] },
      testimonials: { where: { approved: true, canShare: true }, orderBy: { createdAt: "desc" }, take: 6 },
    },
  });
  if (!studio) notFound();
  const grid = (
    <div className={embedded ? "" : "text-white"}>
      <div className="grid grid-cols-2 gap-5 sm:grid-cols-3 lg:grid-cols-4">
        {studio.portfolio.map((p) => {
          const body = (
            <>
              {p.coverUrl ? <img src={p.coverUrl} alt="" className="aspect-square w-full rounded object-cover" /> : <div className={`flex aspect-square w-full items-center justify-center rounded font-display text-3xl ${embedded ? "bg-gray-100" : "bg-white/10"}`}>{p.title.slice(0, 1)}</div>}
              <div className="mt-2 font-medium leading-snug">{p.title}</div>
              <div className={`text-sm ${embedded ? "text-gray-600" : "text-gray-300"}`}>{p.artist}</div>
              <div className={`text-xs ${embedded ? "text-gray-500" : "text-gray-400"}`}>{[p.role, p.year].filter(Boolean).join(" · ")}</div>
              {p.quote && <p className={`mt-1 text-xs italic ${embedded ? "text-gray-600" : "text-gray-300"}`}>&ldquo;{p.quote}&rdquo;{p.quoteBy && ` — ${p.quoteBy}`}</p>}
            </>
          );
          return <div key={p.id}>{p.listenUrl ? <a href={p.listenUrl} target="_blank" rel="noreferrer" className="block hover:opacity-80">{body}</a> : body}</div>;
        })}
      </div>
      {studio.testimonials.length > 0 && (
        <div className="mt-12 grid gap-6 sm:grid-cols-2">
          {studio.testimonials.map((t) => (
            <figure key={t.id} className={`rounded border p-5 ${embedded ? "border-gray-200" : "border-white/15"}`}>
              <blockquote className="text-[15px] italic">&ldquo;{t.body}&rdquo;</blockquote>
              <figcaption className={`mt-2 text-xs ${embedded ? "text-gray-500" : "text-gray-400"}`}>{t.name}</figcaption>
            </figure>
          ))}
        </div>
      )}
    </div>
  );
  if (embedded) return <main className="p-1"><style>{"body{background:transparent}"}</style><EmbedHeight>{grid}</EmbedHeight></main>;
  return (
    <main className="min-h-screen bg-black px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-5xl">
        <header className="mb-10 flex flex-wrap items-end justify-between gap-4 text-white">
          <div>
            <img src="/quiethouse-logo.png" alt={studio.name} className="mb-4 h-auto w-[160px]" />
            <h1 className="text-4xl sm:text-5xl">Work</h1>
            {studio.portfolioIntro && <p className="mt-2 text-gray-300">{studio.portfolioIntro}</p>}
          </div>
          <a href={`/book/${studio.slug}`} className="rounded border-2 border-white px-5 py-2.5 font-display uppercase tracking-wide hover:bg-white hover:text-black">Book a session</a>
        </header>
        {studio.portfolio.length ? grid : <p className="text-gray-400">Coming soon.</p>}
      </div>
    </main>
  );
}
