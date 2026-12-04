import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { format } from "@/lib/format";
import { MasteringRequestForm } from "@/components/MasteringRequestForm";
import { readRates } from "@/lib/masteringRates";
import { turnstileSiteKey } from "@/lib/turnstile";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const studio = await db.studio.findUnique({ where: { slug }, select: { name: true } });
  if (!studio) return {};
  const title = `Mastering · ${studio.name}`;
  const description = `Tell ${studio.name} about your release and get a mastering quote. Pay and send your mixes from one link.`;
  return { title: { absolute: title }, description, openGraph: { title, description, images: ["/quiethouse-logo.png"] } };
}

// The same logo file as the booking page, shown exactly as supplied.
const LOGO = "/quiethouse-logo.png";

export default async function MasteringRequestPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ embed?: string; ref?: string; r?: string }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const embedded = Boolean(sp.embed);
  const studio = await db.studio.findUnique({ where: { slug } });
  if (!studio) notFound();
  const rates = readRates(studio.masteringRates);
  const steps = [
    ["Tell us about the release", "Songs, formats and what you're going for. No files yet."],
    ["Accept your quote", "It arrives by email. Accepting it sends your invoice."],
    ["Pay and send your mixes", "One link for payment, files, track order and notes."],
    ["Listen and approve", `Masters come back in ${rates.turnaround.replace(/ after .*/, "")} on a private page where you can leave notes at any point in a song.`],
  ];
  const form = (
    <MasteringRequestForm
      slug={slug}
      today={format(new Date(), "yyyy-MM-dd")}
      embedded={embedded}
      attribution={{ ref: sp.ref?.slice(0, 60), referral: sp.r?.slice(0, 20) }}
      turnstileSiteKey={turnstileSiteKey()}
      rushNote={rates.rushPercent > 0 ? `adds ${rates.rushPercent}%` : null}
    />
  );
  // Inside an iframe on the studio's own website: just the form, on a transparent background.
  if (embedded) return <main className="p-1"><style>{"body{background:transparent}"}</style>{form}</main>;
  return (
    <main className="min-h-screen bg-black px-4 py-8 sm:py-16">
      <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[2fr_3fr] lg:gap-10">
        <aside className="relative flex flex-col gap-8 px-3 py-4 text-white sm:px-6 lg:px-0 lg:py-8">
          <div className="relative">
            <img src={LOGO} alt={studio.name} className="mb-5 h-auto w-[200px] max-w-full" />
            <p className="text-xs uppercase tracking-[0.16em] text-accent">Mastering</p>
            <h1 className="mt-2 text-4xl leading-tight sm:text-5xl">{studio.name}</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-gray-300">Tell us about your release and we&apos;ll send a quote. Everything after that happens from one link.</p>
          </div>
          <ol className="relative hidden space-y-5 sm:block">
            {steps.map(([title, body], i) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-accent text-xs text-accent">{i + 1}</span>
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="mt-0.5 text-sm text-gray-400">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          {studio.email && (
            <div className="relative mt-auto hidden space-y-1 border-t border-white/10 pt-6 text-sm text-gray-400 lg:block">
              <a href={`mailto:${studio.email}`} className="hover:text-white">{studio.email}</a>
            </div>
          )}
        </aside>
        <section className="rounded-md bg-white px-7 py-9 sm:px-10 lg:py-12">{form}</section>
      </div>
    </main>
  );
}
