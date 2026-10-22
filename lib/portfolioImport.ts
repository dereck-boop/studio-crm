import { parseCsvObjects } from "./csv";

export type PortfolioRow = { title: string; artist: string; role: string | null; year: number | null; listenUrl: string | null; published: boolean; sortOrder: number };

// Header spellings accepted for each field, compared lowercase with spaces/underscores removed.
const COLS = {
  title: ["songorrecord", "song", "record", "title", "release", "album"],
  artist: ["artist", "band", "artistname"],
  role: ["whatyoudid", "role", "credit", "credits"],
  year: ["year"],
  listenUrl: ["listenlink", "link", "url", "listenurl", "bandcamp"],
};

function pick(row: Record<string, string>, names: string[]) {
  for (const [k, v] of Object.entries(row)) if (names.includes(k.toLowerCase().replace(/[\s_]/g, ""))) return v.trim();
  return "";
}

/** Placeholder title for a row that names an artist but no song yet; imported hidden. */
export const SONG_TO_ADD = "(song to add)";

/**
 * Maps a credits CSV to portfolio items. Rows with a song are shown on the Work page; rows with
 * only an artist come in hidden so the song can be filled in later. Skips credits already there
 * (same artist and song) and repeats in the file.
 */
export function planPortfolioImport(csv: string, existing: { artist: string; title: string }[], startOrder = 0) {
  const key = (a: string, t: string) => `${a.toLowerCase()}|${t.toLowerCase()}`;
  const seen = new Set(existing.map((e) => key(e.artist, e.title)));
  const create: PortfolioRow[] = [];
  let skipped = 0;
  for (const row of parseCsvObjects(csv)) {
    const artist = pick(row, COLS.artist);
    if (!artist) { skipped++; continue; }
    const song = pick(row, COLS.title);
    const title = song || SONG_TO_ADD;
    if (seen.has(key(artist, title))) { skipped++; continue; }
    seen.add(key(artist, title));
    const rawYear = pick(row, COLS.year);
    const year = Number(rawYear.match(/\d{4}/)?.[0]) || null;
    // "2024 (demo)": the note after the year goes with the role.
    const note = rawYear.replace(/\d{4}/, "").trim();
    let role: string | null = pick(row, COLS.role);
    if (/^no .*found$/i.test(role)) role = "";
    role = [role, note].filter(Boolean).join(" ") || null;
    const link = pick(row, COLS.listenUrl);
    create.push({
      title, artist, role, year,
      listenUrl: link ? (/^https?:\/\//i.test(link) ? link : `https://${link}`) : null,
      published: Boolean(song),
      sortOrder: startOrder + create.length,
    });
  }
  return { create, skipped };
}
