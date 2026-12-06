import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { format } from "@/lib/format";
import { PublicBookingForm } from "@/components/PublicBookingForm";
import { bookingServices, masteringName, type BookingPageKind } from "@/lib/requestServices";
import { unavailableDays } from "@/lib/availability";
import { turnstileSiteKey } from "@/lib/turnstile";

// Dereck's logo file, shown exactly as supplied (not the Settings logo, and no background removal).
const BOOKING_LOGO = "/quiethouse-logo.png";

const STEPS: Record<BookingPageKind, string[][]> = {
  studio: [
    ["Tell us about your project", "Pick the service you need and a day that works."],
    ["We check the calendar", "We'll confirm the day and set the session times with you."],
    ["You get the details", "Everything you need lands in your inbox."],
  ],
  mastering: [
    ["Tell us about your project", "Pick the service you need and a day that works."],
    ["We check the calendar", "We'll confirm the day and the details with you."],
    ["You get the details", "Everything you need lands in your inbox."],
  ],
};

/** Title and description for a public booking page, from the studio's name. */
export async function bookingPageMetadata(slug: string, kind: BookingPageKind) {
  const studio = await db.studio.findUnique({ where: { slug }, select: { name: true } });
  if (!studio) return {};
  const name = kind === "mastering" ? masteringName(studio.name) : studio.name;
  const title = kind === "mastering" ? `Book mastering · ${name}` : `Book a session · ${name}`;
  const description = kind === "mastering"
    ? `Pick a day and tell ${name} about your release. We'll confirm the day and the details with you.`
    : `Pick a day and tell ${name} about your project. We'll confirm the day and set the session times with you.`;
  return { title: { absolute: title }, description, openGraph: { title, description, images: [BOOKING_LOGO] } };
}

/**
 * The public booking page: the studio one at /book/<slug>, and the Quiethouse Mastering one at
 * /book/<slug>/mastering. Same layout, form, days and checks; only the name and services differ.
 */
export async function PublicBookingPage({ slug, kind, search }: { slug: string; kind: BookingPageKind; search: { embed?: string; ref?: string; r?: string } }) {
  const embedded = Boolean(search.embed);
  const studio = await db.studio.findUnique({
    where: { slug },
    include: { rooms: { where: { active: true, onlineBooking: true }, orderBy: { sortOrder: "asc" } } },
  });
  if (!studio) notFound();
  const mastering = kind === "mastering";
  const name = mastering ? masteringName(studio.name) : studio.name;
  const unavailable = studio.rooms.length ? await unavailableDays(studio.id, studio.rooms.map((r) => r.id)) : undefined;
  const form = !studio.rooms.length ? (
    <div className="py-10 text-center">
      <p className="font-display text-2xl">Online booking is paused</p>
      <p className="mt-2 text-sm text-gray-500">{studio.email ? <>Please email <a href={`mailto:${studio.email}`} className="link">{studio.email}</a> to ask about {mastering ? "mastering" : "a session"}.</> : `Please contact the studio to ask about ${mastering ? "mastering" : "a session"}.`}</p>
    </div>
  ) : (
    <PublicBookingForm
      slug={slug}
      kind={kind}
      today={format(new Date(), "yyyy-MM-dd")}
      rooms={studio.rooms.map((r) => ({ value: r.id, label: r.name }))}
      services={[...bookingServices(kind)]}
      embedded={embedded}
      attribution={{ ref: search.ref?.slice(0, 60), referral: search.r?.slice(0, 20) }}
      unavailable={unavailable}
      turnstileSiteKey={turnstileSiteKey()}
    />
  );
  // Inside an iframe on the studio's own website: just the form, on a transparent background.
  if (embedded) return <main className="p-1"><style>{"body{background:transparent}"}</style>{form}</main>;
  return (
    <main className="min-h-screen bg-black px-4 py-8 sm:py-16">
      <div className="mx-auto grid max-w-5xl gap-6 lg:grid-cols-[2fr_3fr] lg:gap-10">
        <aside className="relative flex flex-col gap-8 px-3 py-4 text-white sm:px-6 lg:px-0 lg:py-8">
          <div className="relative">
            <img src={BOOKING_LOGO} alt={name} className="mb-5 h-auto w-[200px] max-w-full" />
            <p className="text-xs uppercase tracking-[0.16em] text-accent">{mastering ? "Book mastering" : "Book a session"}</p>
            <h1 className="mt-2 text-4xl leading-tight sm:text-5xl">{name}</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-gray-300">Pick a day and tell us what you&apos;re working on. We&apos;ll confirm availability and send the details.</p>
            {mastering ? (
              <p className="mt-3 text-sm text-gray-400">Booking a recording or mixing session? <a href={`/book/${slug}`} className="text-white underline decoration-white/40 underline-offset-2 hover:decoration-white">Book the studio</a> instead.</p>
            ) : (
              <p className="mt-3 text-sm text-gray-400">Need mastering? <a href={`/book/${slug}/mastering`} className="text-white underline decoration-white/40 underline-offset-2 hover:decoration-white">Book mastering</a> instead.</p>
            )}
          </div>
          <ol className="relative hidden space-y-5 sm:block">
            {STEPS[kind].map(([title, body], i) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-accent text-xs text-accent">{i + 1}</span>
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
        <section className="rounded-md bg-white px-7 py-9 sm:px-10 lg:py-12">
          {form}
        </section>
      </div>
    </main>
  );
}
