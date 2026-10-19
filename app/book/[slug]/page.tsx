import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { format } from "@/lib/format";
import { PublicBookingForm } from "@/components/PublicBookingForm";
import { REQUEST_SERVICES } from "@/lib/requestServices";

// Dereck's logo file, shown exactly as supplied (not the Settings logo, and no background removal).
const BOOKING_LOGO = "/quiethouse-logo.png";

const STEPS = [
  ["Tell us about your project", "Pick the service you need and a day that works."],
  ["We check the calendar", "We'll confirm the day and set the session times with you."],
  ["You get the details", "Everything you need lands in your inbox."],
];

export default async function BookPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ embed?: string }> }) {
  const { slug } = await params;
  const embedded = Boolean((await searchParams).embed);
  const studio = await db.studio.findUnique({
    where: { slug },
    include: { rooms: { where: { active: true, onlineBooking: true }, orderBy: { sortOrder: "asc" } } },
  });
  if (!studio) notFound();
  const form = (
    <PublicBookingForm
      slug={slug}
      today={format(new Date(), "yyyy-MM-dd")}
      rooms={studio.rooms.map((r) => ({ value: r.id, label: r.name }))}
      services={[...REQUEST_SERVICES]}
      embedded={embedded}
    />
  );
  // Inside an iframe on the studio's own website: just the form, on a transparent background.
  if (embedded) return <main className="p-1"><style>{"body{background:transparent}"}</style>{form}</main>;
  return (
    <main className="min-h-screen bg-[radial-gradient(ellipse_at_top,_#e4efec,_#f3f4f6_60%)] px-4 py-8 sm:py-16">
      <div className="mx-auto grid max-w-5xl overflow-hidden rounded-2xl bg-white shadow-xl shadow-gray-900/5 ring-1 ring-gray-900/5 lg:grid-cols-[2fr_3fr]">
        <aside className="relative flex flex-col gap-8 overflow-hidden bg-side px-7 py-9 text-white sm:px-10 lg:py-12">
          <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-brand-500/20 blur-3xl" />
          <div className="relative">
            <img src={BOOKING_LOGO} alt={studio.name} className="mb-5 h-auto w-[200px] max-w-full" />
            <p className="text-xs font-medium uppercase tracking-[0.2em] text-brand-100/70">Book a session</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">{studio.name}</h1>
            <p className="mt-3 text-sm leading-relaxed text-gray-300">Pick a day and tell us what you&apos;re working on. We&apos;ll confirm availability and send the details.</p>
          </div>
          <ol className="relative hidden space-y-5 sm:block">
            {STEPS.map(([title, body], i) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-xs font-medium text-brand-100">{i + 1}</span>
                <div>
                  <p className="text-sm font-medium">{title}</p>
                  <p className="mt-0.5 text-sm text-gray-400">{body}</p>
                </div>
              </li>
            ))}
          </ol>
          {(studio.address || studio.email) && (
            <div className="relative mt-auto hidden space-y-1 border-t border-white/10 pt-6 text-sm text-gray-400 lg:block">
              {studio.address && <p className="whitespace-pre-line">{studio.address}</p>}
              {studio.email && <a href={`mailto:${studio.email}`} className="hover:text-white">{studio.email}</a>}
            </div>
          )}
        </aside>
        <section className="px-7 py-9 sm:px-10 lg:py-12">
          {form}
        </section>
      </div>
    </main>
  );
}
