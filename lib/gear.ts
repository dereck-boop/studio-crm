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
