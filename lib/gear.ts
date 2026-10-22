export const GEAR_CATEGORIES = ["Microphone", "Preamp", "Compressor", "EQ", "Outboard", "Interface / Converter", "Console", "Monitor", "Headphones", "Instrument", "Amp", "Pedal", "Keyboard / Synth", "Drum", "Computer", "Software", "Cable", "Stand", "Other"];

/** Where to look up what a piece of gear sells for right now (sold listings are the best guide to value). */
export function priceLinks(g: { name: string; make?: string | null; model?: string | null }) {
  const q = encodeURIComponent([g.make, g.model].filter(Boolean).join(" ") || g.name);
  return [
    { label: "Reverb (sold)", href: `https://reverb.com/marketplace?query=${q}&show_only_sold=true` },
    { label: "eBay (sold)", href: `https://www.ebay.com/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1` },
    { label: "Google Shopping (new)", href: `https://www.google.com/search?tbm=shop&q=${q}` },
  ];
}

/** Valued more than a year ago (or never): due for a fresh check before renewing insurance. */
export const valueStale = (valuedAt: Date | null) => !valuedAt || Date.now() - valuedAt.getTime() > 365 * 86400_000;

/** The code printed on an item's label: its barcode, else its asset tag, else one made from its id. */
export const labelCode = (g: { id: string; barcode: string | null; assetTag?: string | null }) => g.barcode ?? g.assetTag ?? `G-${g.id.slice(-8).toUpperCase()}`;

/** Finds an item from whatever a scanner or phone camera read: a label link, a barcode, an asset tag or a serial number. */
export async function findByCode(studioId: string, raw: string) {
  const { db } = await import("./db");
  let code = raw.trim();
  const m = code.match(/[?&]code=([^&#]+)/);
  if (m) code = decodeURIComponent(m[1]!);
  if (!code) return null;
  const made = code.toUpperCase().match(/^G-([A-Z0-9]{8})$/);
  return db.equipment.findFirst({
    where: {
      studioId,
      OR: [
        { barcode: code },
        { assetTag: { equals: code, mode: "insensitive" } },
        { serialNumber: { equals: code, mode: "insensitive" } },
        ...(made ? [{ id: { endsWith: made[1]!.toLowerCase() } }] : []),
      ],
    },
  });
}

/** Days a piece of gear is out for a booking, for the rental line (any part of a day counts). */
export const rentalDays = (b: { startsAt: Date; endsAt: Date }) => Math.max(1, Math.ceil((b.endsAt.getTime() - b.startsAt.getTime()) / 864e5));

/** Gear already reserved on another active session that overlaps this one. */
export async function gearClash(studioId: string, equipmentId: string, booking: { id: string; startsAt: Date; endsAt: Date }) {
  const { db } = await import("./db");
  const { INACTIVE_BOOKING } = await import("./status");
  return db.equipmentReservation.findFirst({
    where: { equipmentId, bookingId: { not: booking.id }, booking: { studioId, status: { notIn: INACTIVE_BOOKING }, startsAt: { lt: booking.endsAt }, endsAt: { gt: booking.startsAt } } },
    include: { booking: true },
  });
}
