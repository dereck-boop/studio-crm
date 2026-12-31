import type { LineItem } from "./money";

/** The formats a client can ask for on the mastering request form. Streaming is the base master. */
export const MASTERING_FORMATS = ["Streaming / digital", "CD", "Vinyl", "Cassette"] as const;
export type MasteringFormat = (typeof MASTERING_FORMATS)[number];
export const RELEASE_TYPES = ["Single", "EP", "Album"] as const;

/** Prices (cents) and wording behind the drafted quote. Saved on the studio; edited on the Mastering page. */
export type MasteringRates = {
  perSong: number;
  /** Price for a one-song job (0 = same as perSong). */
  single: number;
  /** Flat price for a release with at least albumMinSongs songs (0 = always charge per song). */
  albumPrice: number;
  albumMinSongs: number;
  /** Each instrumental, a cappella or clean edit (0 = included). */
  alternate: number;
  vinyl: number;
  cd: number;
  cassette: number;
  /** Added on top of the job for a 24-hour turnaround, as a percent of everything else. */
  rushPercent: number;
  /** Shown on the request page and in the quote. */
  turnaround: string;
  /** Goes in the quote's notes: what's included, revisions, replaced mixes. */
  quoteNotes: string;
  /** How the studio wants to be credited; goes in the delivery email (empty = left out). */
  creditLine: string;
};

export const DEFAULT_RATES: MasteringRates = {
  perSong: 13500,
  single: 0,
  albumPrice: 0,
  albumMinSongs: 8,
  alternate: 0,
  vinyl: 10000,
  cd: 0,
  cassette: 0,
  rushPercent: 50,
  turnaround: "3 to 5 business days after your files and payment are in",
  quoteNotes:
    "Includes up to 2 rounds of revisions on the masters. New or replacement mixes sent after mastering has started are billed as new songs. Alternate versions (instrumental, a cappella, clean) need to arrive with the main mixes.",
  creditLine: "Mastered by Dereck Blackburn",
};

const cents = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.round(v) : fallback);

/** The studio's saved rates with defaults filled in for anything missing or unreadable. */
export function readRates(raw: unknown): MasteringRates {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_RATES;
  return {
    perSong: cents(r.perSong, d.perSong),
    single: cents(r.single, d.single),
    albumPrice: cents(r.albumPrice, d.albumPrice),
    albumMinSongs: Math.max(2, cents(r.albumMinSongs, d.albumMinSongs)),
    alternate: cents(r.alternate, d.alternate),
    vinyl: cents(r.vinyl, d.vinyl),
    cd: cents(r.cd, d.cd),
    cassette: cents(r.cassette, d.cassette),
    rushPercent: Math.min(300, cents(r.rushPercent, d.rushPercent)),
    turnaround: typeof r.turnaround === "string" && r.turnaround.trim() ? r.turnaround.trim() : d.turnaround,
    quoteNotes: typeof r.quoteNotes === "string" ? r.quoteNotes.trim() : d.quoteNotes,
    creditLine: typeof r.creditLine === "string" ? r.creditLine.trim() : d.creditLine,
  };
}

export type MasteringRequest = { title: string; songCount: number; altCount: number; formats: string[]; rush: boolean };

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The line items for a mastering job. Every description says "master" somewhere, which is what keeps
 * the studio's deposit rule off these invoices (mastering is always paid in full).
 */
export function masteringItems(req: MasteringRequest, rates: MasteringRates): LineItem[] {
  const items: LineItem[] = [];
  const line = (description: string, quantity: number, unitPrice: number) => items.push({ description, quantity, unitPrice, taxable: true });
  const album = rates.albumPrice > 0 && req.songCount >= rates.albumMinSongs;
  if (album) line(`Mastering: ${req.title} (${plural(req.songCount, "song")})`, 1, rates.albumPrice);
  else line(`Mastering: ${req.title}`, req.songCount, req.songCount === 1 && rates.single > 0 ? rates.single : rates.perSong);
  if (req.altCount > 0 && rates.alternate > 0) line("Alternate version masters (instrumental, a cappella, clean)", req.altCount, rates.alternate);
  if (req.formats.includes("CD") && rates.cd > 0) line("CD master (DDP image and cue sheet)", 1, rates.cd);
  if (req.formats.includes("Vinyl") && rates.vinyl > 0) line("Vinyl pre-master (side files and cue sheet)", 1, rates.vinyl);
  if (req.formats.includes("Cassette") && rates.cassette > 0) line("Cassette master (side files and cue sheet)", 1, rates.cassette);
  if (req.rush && rates.rushPercent > 0) {
    const subtotal = items.reduce((s, i) => s + Math.round(i.quantity * i.unitPrice), 0);
    line("Rush mastering (24-hour turnaround)", 1, Math.round((subtotal * rates.rushPercent) / 100));
  }
  return items;
}

/** What the quote's notes say: the request in a sentence, the turnaround, then the studio's standing terms. */
export function masteringQuoteNotes(req: MasteringRequest, rates: MasteringRates) {
  const formats = req.formats.length ? req.formats.join(", ") : MASTERING_FORMATS[0];
  const included: string[] = [];
  if (req.altCount > 0 && rates.alternate === 0) included.push(plural(req.altCount, "alternate version"));
  if (req.formats.includes("CD") && rates.cd === 0) included.push("CD master (DDP)");
  if (req.formats.includes("Cassette") && rates.cassette === 0) included.push("cassette master");
  if (req.formats.includes("Vinyl") && rates.vinyl === 0) included.push("vinyl pre-master");
  return [
    `Mastering for ${plural(req.songCount, "song")}. Formats: ${formats}.${included.length ? ` Included at no extra charge: ${included.join(", ")}.` : ""}`,
    `Turnaround: ${req.rush ? "24 hours after your files and payment are in (rush)" : rates.turnaround}.`,
    rates.quoteNotes,
  ].filter(Boolean).join("\n\n");
}

export type OrderTrack = { title: string; focus: boolean };

/** Cleans the track list sent from the order page: trimmed titles in order, at most one focus track. */
export function parseTracks(raw: unknown): OrderTrack[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    try { list = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(list)) return [];
  let focused = false;
  return list
    .map((t: unknown) => {
      const o = (t && typeof t === "object" ? t : {}) as { title?: unknown; focus?: unknown };
      return { title: String(o.title ?? "").trim().slice(0, 200), focus: Boolean(o.focus) };
    })
    .filter((t) => t.title)
    .slice(0, 60)
    .map((t) => {
      const focus = t.focus && !focused;
      if (focus) focused = true;
      return { title: t.title, focus };
    });
}

/** A name that's safe as a Dropbox folder: no slashes or other characters Dropbox and Finder refuse. */
export const folderName = (s: string) => s.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").replace(/^[. ]+|[. ]+$/g, "").slice(0, 80) || "Untitled";

/** How mixes should be named, e.g. 01_Band Name_Song Title_MIX.wav */
export const mixFileName = (n: number, artist: string, title: string) => `${String(n).padStart(2, "0")}_${folderName(artist)}_${folderName(title)}_MIX.wav`;

/** What's in the delivery folder, one line per format the client ordered. */
export function deliveryNotes(formats: string[], altCount: number) {
  const lines = ["Digital masters: full-resolution WAV files, ready to upload to your distributor."];
  if (altCount > 0) lines.push("Alternate versions: mastered to match the main versions, in their own folder.");
  if (formats.includes("CD")) lines.push("CD: a DDP image and cue sheet, ready to send straight to the plant.");
  if (formats.includes("Vinyl")) lines.push("Vinyl: one file per side with a cue sheet for the cutting engineer.");
  if (formats.includes("Cassette")) lines.push("Cassette: one file per side with a cue sheet.");
  return lines.map((l) => `- ${l}`).join("\n");
}
