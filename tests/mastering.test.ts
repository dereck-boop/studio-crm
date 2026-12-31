import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_RATES, deliveryNotes, folderName, masteringItems, masteringQuoteNotes, mixFileName, parseTracks, readRates } from "../lib/masteringRates";
import { totals } from "../lib/money";
import { defaultDepositPercent } from "../lib/invoices";

const sum = (items: ReturnType<typeof masteringItems>) => totals(items, 0).total;

test("a single is priced per song", () => {
  const items = masteringItems({ title: "Night Drive", songCount: 1, altCount: 0, formats: ["Streaming / digital"], rush: false }, DEFAULT_RATES);
  assert.equal(items.length, 1);
  assert.equal(sum(items), 13500);
});

test("a single price applies to one-song jobs only", () => {
  const rates = readRates({ perSong: 12500, single: 13500 });
  assert.equal(sum(masteringItems({ title: "Night Drive", songCount: 1, altCount: 0, formats: [], rush: false }, rates)), 13500);
  assert.equal(sum(masteringItems({ title: "EP", songCount: 4, altCount: 0, formats: [], rush: false }, rates)), 50000);
});

test("vinyl, paid alternates and rush add lines; rush is a percent of everything else", () => {
  const rates = readRates({ perSong: 10000, alternate: 2500, vinyl: 10000, rushPercent: 50 });
  const items = masteringItems({ title: "LP", songCount: 10, altCount: 2, formats: ["Streaming / digital", "Vinyl"], rush: true }, rates);
  // 10 x 100 + 2 x 25 + 100 vinyl = 1150, plus 50% rush = 575
  assert.equal(sum(items), 172500);
  assert.equal(items.at(-1)!.unitPrice, 57500);
});

test("the album flat price replaces per-song pricing from the set number of songs", () => {
  const rates = readRates({ perSong: 13500, albumPrice: 120000, albumMinSongs: 10 });
  assert.equal(sum(masteringItems({ title: "LP", songCount: 9, altCount: 0, formats: [], rush: false }, rates)), 9 * 13500);
  assert.equal(sum(masteringItems({ title: "LP", songCount: 12, altCount: 0, formats: [], rush: false }, rates)), 120000);
});

test("mastering lines never pick up the studio's deposit rule", () => {
  const items = masteringItems({ title: "LP", songCount: 12, altCount: 3, formats: ["CD", "Vinyl", "Cassette"], rush: true }, readRates({ alternate: 1000, cd: 5000, cassette: 5000 }));
  assert.equal(defaultDepositPercent({ depositPercent: 50, depositMinimum: 0 }, sum(items), items.map((i) => i.description)), null);
});

test("free extras are named in the quote notes instead of showing as $0 lines", () => {
  const req = { title: "EP", songCount: 4, altCount: 4, formats: ["Streaming / digital", "CD"], rush: false };
  assert.equal(masteringItems(req, DEFAULT_RATES).length, 1);
  const notes = masteringQuoteNotes(req, DEFAULT_RATES);
  assert.match(notes, /4 alternate versions/);
  assert.match(notes, /CD master/);
  assert.match(notes, /3 to 5 business days/);
});

test("saved rates fall back to defaults for anything missing or broken", () => {
  assert.deepEqual(readRates(null), DEFAULT_RATES);
  const r = readRates({ perSong: "lots", rushPercent: 9999, turnaround: "  " });
  assert.equal(r.perSong, DEFAULT_RATES.perSong);
  assert.equal(r.rushPercent, 300);
  assert.equal(r.turnaround, DEFAULT_RATES.turnaround);
  assert.equal(readRates({ quoteNotes: "" }).quoteNotes, "");
});

test("track lists keep their order, drop blanks and allow one focus track", () => {
  const t = parseTracks(JSON.stringify([{ title: " One ", focus: true }, { title: "" }, { title: "Two", focus: true }]));
  assert.deepEqual(t, [{ title: "One", focus: true }, { title: "Two", focus: false }]);
  assert.deepEqual(parseTracks("not json"), []);
  assert.deepEqual(parseTracks({ nope: 1 }), []);
});

test("folder and file names are safe for Dropbox and Finder", () => {
  assert.equal(folderName("AC/DC: Live?"), "AC DC Live");
  assert.equal(folderName("..."), "Untitled");
  assert.equal(mixFileName(3, "The Band", "Song / Title"), "03_The Band_Song Title_MIX.wav");
});

test("delivery notes list only what the client ordered", () => {
  assert.equal(deliveryNotes(["Streaming / digital"], 0).split("\n").length, 1);
  const all = deliveryNotes(["Streaming / digital", "CD", "Vinyl", "Cassette"], 2);
  assert.equal(all.split("\n").length, 5);
  assert.match(all, /DDP/);
  assert.match(all, /cutting engineer/);
});
