import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { format, money } from "@/lib/format";
import { PublicBookingForm } from "@/components/PublicBookingForm";

export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const studio = await db.studio.findUnique({
    where: { slug },
    include: {
      rooms: { where: { active: true, onlineBooking: true }, orderBy: { sortOrder: "asc" } },
      services: { where: { active: true, bookable: true }, orderBy: { name: "asc" } },
    },
  });
  if (!studio) notFound();
  return (
    <main className="min-h-screen bg-page px-4 py-10">
      <div className="mx-auto max-w-xl">
        <h1 className="text-2xl font-semibold">{studio.name}</h1>
        <p className="mb-6 text-sm text-gray-500">Pick a day for your session. We&apos;ll confirm availability and send the details.</p>
        <div className="card p-6">
          <PublicBookingForm
            slug={slug}
            today={format(new Date(), "yyyy-MM-dd")}
            rooms={studio.rooms.map((r) => ({ value: r.id, label: r.name }))}
            services={studio.services.map((s) => ({ value: s.id, label: s.unit === "hour" ? s.name : `${s.name} · ${money(s.unitPrice)}${s.unit === "flat" ? "" : `/${s.unit}`}` }))}
          />
        </div>
      </div>
    </main>
  );
}
