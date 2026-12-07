/** Everything the studio is asked for (the "Interested in" list on a DM lead). */
export const REQUEST_SERVICES = ["Mastering", "Mixing", "Recording/Tracking", "Consult"] as const;

/**
 * The services a client can pick on the public booking page. No prices; the studio quotes after.
 * Mastering isn't one of them: it has its own booking page (/book/<studio>/mastering).
 */
export const BOOKING_SERVICES = ["Recording/Tracking", "Mixing", "Consult"] as const;

/** The services on the Quiethouse Mastering booking page (/book/<studio>/mastering). */
export const MASTERING_BOOKING_SERVICES = ["Digital Master - Single", "Digital Master - EP", "Digital Master - LP", "Digital + Vinyl", "Digital + CD", "Not Sure"] as const;

/** Which public booking page a request came from. */
export type BookingPageKind = "studio" | "mastering";

export const bookingServices = (kind: BookingPageKind): readonly string[] => (kind === "mastering" ? MASTERING_BOOKING_SERVICES : BOOKING_SERVICES);

/** "Quiethouse Recording" -> "Quiethouse Mastering": the name shown on the mastering booking page. */
export const masteringName = (studioName: string) => `${studioName.replace(/\s+(recording|studios?|records)$/i, "").trim()} Mastering`;

/** A social link as typed by a client: "@handle" becomes an Instagram URL, a bare domain gets https://. */
export function socialUrl(v: string) {
  const s = v.trim();
  if (/^https?:\/\//i.test(s)) return s;
  if (s.startsWith("@")) return `https://instagram.com/${s.slice(1)}`;
  return `https://${s}`;
}
