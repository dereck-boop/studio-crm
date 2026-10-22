import { randomBytes } from "crypto";
import { db } from "./db";
import { fmtDate, money } from "./format";
import { render } from "./renderTemplate";
import { createInvoice } from "./invoices";
import { notifyStudio, sendTemplate } from "./email";
import { appUrl } from "./stripe";
import { logActivity } from "./activity";

/** Starter license tiers. The wording is a plain-English starting point: have a lawyer read it before selling. */
export const DEFAULT_TIERS: { name: string; price: number; files: string[]; exclusive: boolean; terms: string }[] = [
  {
    name: "Basic lease (MP3)", price: 3000, files: ["mp3"], exclusive: false,
    terms: "{{studio_name}} grants {{buyer}} (performing as {{artist}}) a non-exclusive license to use the instrumental \"{{beat}}\" in one new song, from {{date}}.\n\nAllowed: up to 50,000 streams across all platforms, one music video, and live performances. Not allowed: selling or giving away the instrumental itself, registering it with Content ID, or using it in TV, film, ads or games.\n\nCredit: \"Prod. by {{studio_name}}\" wherever credits are shown. {{studio_name}} keeps the copyright in the instrumental and may license it to others. The producer keeps 50% of the writer's share of the composition.",
  },
  {
    name: "Premium lease (WAV)", price: 7500, files: ["mp3", "wav"], exclusive: false,
    terms: "{{studio_name}} grants {{buyer}} (performing as {{artist}}) a non-exclusive license to use the instrumental \"{{beat}}\" in one new song, from {{date}}.\n\nAllowed: up to 500,000 streams across all platforms, two music videos, live performances and radio. Not allowed: selling or giving away the instrumental itself, registering it with Content ID, or using it in TV, film, ads or games.\n\nCredit: \"Prod. by {{studio_name}}\" wherever credits are shown. {{studio_name}} keeps the copyright in the instrumental and may license it to others. The producer keeps 50% of the writer's share of the composition.",
  },
  {
    name: "Exclusive (WAV + stems)", price: 50000, files: ["mp3", "wav", "stems"], exclusive: true,
    terms: "{{studio_name}} grants {{buyer}} (performing as {{artist}}) the exclusive right to use the instrumental \"{{beat}}\" from {{date}}. It is taken off sale and won't be licensed again; earlier non-exclusive licenses stay valid.\n\nAllowed: unlimited streams, sales, videos, performances and Content ID registration for the song made with it.\n\nCredit: \"Prod. by {{studio_name}}\" wherever credits are shown. The producer keeps 50% of the writer's share of the composition and the producer's share of performance royalties.",
  },
];

export const FILE_LABELS: Record<string, string> = { mp3: "MP3", wav: "WAV", stems: "Stems" };

export function licenseText(terms: string, v: { beat: string; buyer: string; artist: string | null; studio: string; date: Date }) {
  return render(terms, { beat: v.beat, buyer: v.buyer, artist: v.artist || v.buyer, studio_name: v.studio, date: fmtDate(v.date) });
}

/** Adds the starter tiers the first time the beat store is opened. */
export async function ensureTiers(studioId: string) {
  if (await db.licenseTier.count({ where: { studioId } })) return;
  await db.licenseTier.createMany({ data: DEFAULT_TIERS.map((t, i) => ({ ...t, studioId, sortOrder: i })) });
}

/**
 * A buyer picks a license on the public store: the contact, an invoice and the sale are created,
 * and they're sent to the invoice to pay by card. The files go out when it's paid.
 */
export async function startPurchase(studioId: string, beatId: string, tierId: string, buyer: { name: string; email: string; artist: string | null }) {
  const [beat, tier, studio] = await Promise.all([
    db.beat.findFirst({ where: { id: beatId, studioId, published: true, exclusiveAt: null } }),
    db.licenseTier.findFirst({ where: { id: tierId, studioId, active: true } }),
    db.studio.findUniqueOrThrow({ where: { id: studioId } }),
  ]);
  if (!beat) throw new Error("That beat isn't available any more.");
  if (!tier) throw new Error("Please choose a license.");
  const [firstName, ...rest] = buyer.name.trim().split(/\s+/);
  const contact =
    (await db.contact.findFirst({ where: { studioId, email: { equals: buyer.email, mode: "insensitive" } } })) ??
    (await db.contact.create({ data: { studioId, firstName: firstName || buyer.name, lastName: rest.join(" ") || null, email: buyer.email, source: "Beat store", role: "Artist" } }));
  const text = licenseText(tier.terms, { beat: beat.title, buyer: buyer.name, artist: buyer.artist, studio: studio.name, date: new Date() });
  const inv = await createInvoice(
    studioId,
    { contactId: contact.id, dueDate: new Date(), terms: "The files and your signed license are emailed as soon as this is paid." },
    [{ description: `${tier.name}: "${beat.title}"`, quantity: 1, unitPrice: tier.price, taxable: false }],
  );
  await db.invoice.update({ where: { id: inv.id }, data: { status: "SENT", sentAt: new Date() } });
  const sale = await db.beatSale.create({
    data: { studioId, beatId, tierId, contactId: contact.id, invoiceId: inv.id, buyerName: buyer.name, buyerEmail: buyer.email, artistName: buyer.artist, licenseText: text, token: randomBytes(18).toString("base64url") },
  });
  await logActivity({ studioId, entityType: "invoice", entityId: inv.id, action: "created", summary: `Beat store: ${buyer.name} chose ${tier.name} for "${beat.title}"` });
  return { sale, invoice: inv };
}

/** When a beat sale's invoice is paid: email the license and download links, and take an exclusive off sale. */
export async function deliverBeatSale(invoiceId: string) {
  try {
    const sale = await db.beatSale.findUnique({ where: { invoiceId }, include: { beat: true, tier: true, invoice: true } });
    if (!sale || sale.deliveredAt || sale.invoice.status !== "PAID") return;
    const claimed = await db.beatSale.updateMany({ where: { id: sale.id, deliveredAt: null }, data: { deliveredAt: new Date() } });
    if (!claimed.count) return;
    if (sale.tier.exclusive) await db.beat.update({ where: { id: sale.beatId }, data: { exclusiveAt: new Date(), published: false } });
    const link = `${appUrl()}/license/${sale.token}`;
    await sendTemplate({
      studioId: sale.studioId,
      key: "beat_delivery",
      to: sale.buyerEmail,
      entity: { type: "invoice", id: invoiceId },
      vars: { client_name: sale.buyerName.split(" ")[0], beat: sale.beat.title, license: sale.tier.name, link },
    });
    await notifyStudio(sale.studioId, `Beat sold: "${sale.beat.title}" (${sale.tier.name})`, `${sale.buyerName} (${sale.buyerEmail}) paid ${money(sale.invoice.total)} for ${sale.tier.name} on "${sale.beat.title}". The license and files were emailed.${sale.tier.exclusive ? "\n\nIt was an exclusive, so the beat is now off the store." : ""}\n\n${appUrl()}/beats`);
  } catch (e) {
    console.error("deliverBeatSale failed", e);
  }
}

/** The download links a sale includes, by its tier's files. */
export function saleFiles(beat: { mp3Url: string | null; wavUrl: string | null; stemsUrl: string | null }, files: string[]) {
  const urls: Record<string, string | null> = { mp3: beat.mp3Url, wav: beat.wavUrl, stems: beat.stemsUrl };
  return files.map((f) => ({ label: FILE_LABELS[f] ?? f, url: urls[f] ?? null }));
}

export const SYNC_STATUSES = ["Pitched", "Shortlisted", "Placed", "Passed"];
