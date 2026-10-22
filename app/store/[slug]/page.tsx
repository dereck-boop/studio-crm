import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { FILE_LABELS } from "@/lib/beats";
import { buyBeat } from "./actions";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const studio = await db.studio.findUnique({ where: { slug: (await params).slug }, select: { name: true } });
  return { title: studio ? `Beats · ${studio.name}` : "Beats" };
}

/** Public beat store: play the tagged previews, pick a license, pay by card. */
export default async function StorePage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ error?: string }> }) {
  const { slug } = await params;
  const { error } = await searchParams;
  const studio = await db.studio.findUnique({
    where: { slug },
    include: {
      beats: { where: { published: true, exclusiveAt: null }, orderBy: { createdAt: "desc" } },
      licenseTiers: { where: { active: true }, orderBy: { sortOrder: "asc" } },
    },
  });
  if (!studio) notFound();
  const tiers = studio.licenseTiers;
  const from = tiers.length ? Math.min(...tiers.map((t) => t.price)) : 0;
  return (
    <main className="min-h-screen bg-black px-4 py-10 text-white">
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-col items-center gap-4 text-center">
          <img src="/quiethouse-logo.png" alt={studio.name} className="h-auto w-[200px] max-w-full" />
          <h1 className="text-4xl uppercase tracking-wide">Beats</h1>
          {studio.beatStoreIntro && <p className="max-w-lg text-[15px] text-gray-300">{studio.beatStoreIntro}</p>}
        </div>
        {error && <p className="mt-6 rounded bg-red-900/40 px-4 py-3 text-sm text-red-100">{error}</p>}
        {studio.beats.length === 0 ? <p className="mt-10 text-center text-gray-400">New beats coming soon.</p> : (
          <ul className="mt-10 space-y-4">
            {studio.beats.map((b) => (
              <li key={b.id} id={`buy-${b.id}`} className="rounded border border-white/15 p-4">
                <div className="flex items-center gap-4">
                  {b.artworkUrl ? <img src={b.artworkUrl} alt="" className="h-16 w-16 rounded object-cover" /> : <div className="flex h-16 w-16 items-center justify-center rounded bg-white/10 font-display text-2xl">{b.title.slice(0, 1)}</div>}
                  <div className="min-w-0 flex-1">
                    <div className="font-display text-xl uppercase tracking-wide">{b.title}</div>
                    <div className="text-xs text-gray-400">{[b.bpm && `${b.bpm} BPM`, b.key, b.genre, ...b.moods].filter(Boolean).join(" · ")}</div>
                  </div>
                  {tiers.length > 0 && <div className="text-right text-sm text-gray-300">from {money(from)}</div>}
                </div>
                {b.previewUrl && <audio controls preload="none" src={b.previewUrl} className="mt-3 w-full" />}
                {tiers.length > 0 && (
                  <details className="mt-3">
                    <summary className="cursor-pointer rounded border-2 border-white px-4 py-2 text-center font-display uppercase tracking-wide hover:bg-white hover:text-black">License this beat</summary>
                    <form action={buyBeat} className="mt-4 space-y-3">
                      <input type="hidden" name="slug" value={studio.slug} />
                      <input type="hidden" name="beatId" value={b.id} />
                      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
                      <fieldset className="space-y-2">
                        {tiers.map((t, i) => (
                          <label key={t.id} className="flex cursor-pointer items-start gap-3 rounded border border-white/15 p-3 hover:border-white/40">
                            <input type="radio" name="tierId" value={t.id} defaultChecked={i === 0} required className="mt-1" />
                            <span className="flex-1"><span className="font-medium">{t.name}</span><span className="block text-xs text-gray-400">{t.files.map((f) => FILE_LABELS[f] ?? f).join(" + ")}{t.exclusive && " · taken off the store after purchase"}</span></span>
                            <span className="font-medium">{money(t.price)}</span>
                          </label>
                        ))}
                      </fieldset>
                      <div className="grid gap-2 sm:grid-cols-3">
                        <input name="name" required placeholder="Your name" className="rounded border border-white/20 bg-white/5 px-3 py-2 text-white placeholder:text-gray-500" />
                        <input name="email" type="email" required placeholder="Email" className="rounded border border-white/20 bg-white/5 px-3 py-2 text-white placeholder:text-gray-500" />
                        <input name="artist" placeholder="Artist name (optional)" className="rounded border border-white/20 bg-white/5 px-3 py-2 text-white placeholder:text-gray-500" />
                      </div>
                      <button className="w-full rounded bg-white px-4 py-3 font-display uppercase tracking-wide text-black hover:bg-gray-200">Continue to payment</button>
                      <p className="text-center text-xs text-gray-400">You&apos;ll get the files and your license by email as soon as it&apos;s paid.</p>
                    </form>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="mt-10 text-center text-sm text-gray-400"><a href={`/book/${studio.slug}`} className="underline underline-offset-2">Want a custom beat or a session? Get in touch.</a></p>
      </div>
    </main>
  );
}
