import { gzipSync } from "zlib";
import { db } from "./db";

/**
 * Full copies of a studio's data. Every table is listed in restore order (a row only points at rows
 * listed before it), with how to find this studio's rows. Passwords, two-step login secrets and the
 * Google sign-in are left out, so a backup file can't be used to sign in.
 */
type Scope = "id" | "studio" | Record<string, unknown>;
const viaProject = (studioId: string) => ({ project: { studioId } });
export const BACKUP_TABLES: [model: string, where: (studioId: string) => Scope][] = [
  ["studio", () => "id"],
  ["user", () => "studio"],
  ["company", () => "studio"],
  ["trackedLink", () => "studio"],
  ["contact", () => "studio"],
  ["artist", () => "studio"],
  ["artistMember", (s) => ({ artist: { studioId: s } })],
  ["leadForm", () => "studio"],
  ["room", () => "studio"],
  ["bookingType", () => "studio"],
  ["bookingSeries", () => "studio"],
  ["service", () => "studio"],
  ["project", () => "studio"],
  ["event", () => "studio"],
  ["quote", () => "studio"],
  ["quoteItem", (s) => ({ quote: { studioId: s } })],
  ["invoice", () => "studio"],
  ["invoiceItem", (s) => ({ invoice: { studioId: s } })],
  ["invoiceView", (s) => ({ invoice: { studioId: s } })],
  ["payment", () => "studio"],
  ["milestone", viaProject],
  ["track", viaProject],
  ["trackCredit", (s) => ({ track: viaProject(s) })],
  ["trackSplit", (s) => ({ track: viaProject(s) })],
  ["release", () => "studio"],
  ["releaseStep", (s) => ({ release: { studioId: s } })],
  ["contentPost", () => "studio"],
  ["postStat", (s) => ({ post: { studioId: s } })],
  ["lead", () => "studio"],
  ["booking", () => "studio"],
  ["bookingTrack", (s) => ({ booking: { studioId: s } })],
  ["task", () => "studio"],
  ["timeTask", () => "studio"],
  ["timeEntry", () => "studio"],
  ["equipment", () => "studio"],
  ["equipmentReservation", (s) => ({ equipment: { studioId: s } })],
  ["equipmentIssue", (s) => ({ equipment: { studioId: s } })],
  ["equipmentCheckout", (s) => ({ equipment: { studioId: s } })],
  ["fileAsset", () => "studio"],
  ["reviewComment", (s) => ({ file: { studioId: s } })],
  ["delivery", () => "studio"],
  ["deliveryItem", (s) => ({ delivery: { studioId: s } })],
  ["deliveryDownload", (s) => ({ delivery: { studioId: s } })],
  ["boardMessage", () => "studio"],
  ["activity", () => "studio"],
  ["note", () => "studio"],
  ["savedReport", () => "studio"],
  ["emailTemplate", () => "studio"],
  ["notification", () => "studio"],
  ["expense", () => "studio"],
  ["expenseReceipt", (s) => ({ expense: { studioId: s } })],
  ["sessionHire", () => "studio"],
  ["deadline", () => "studio"],
  ["agreement", () => "studio"],
  ["credit", () => "studio"],
  ["creditUse", (s) => ({ credit: { studioId: s } })],
  ["peerAccount", () => "studio"],
  ["followerCount", () => "studio"],
  ["linkClick", (s) => ({ link: { studioId: s } })],
  ["portfolioItem", () => "studio"],
  ["testimonial", () => "studio"],
  ["campaign", () => "studio"],
  ["campaignRecipient", (s) => ({ campaign: { studioId: s } })],
  ["incomeSource", () => "studio"],
  ["beat", () => "studio"],
  ["licenseTier", () => "studio"],
  ["beatSale", () => "studio"],
  ["syncPitch", () => "studio"],
  ["incomeEntry", () => "studio"],
  ["masteringOrder", () => "studio"],
];

/** Fields never written to a backup. */
export const SECRET_FIELDS: Record<string, string[]> = {
  user: ["passwordHash", "totpSecret", "recoveryCodes"],
  studio: ["googleRefreshToken", "instagramToken", "youtubeRefreshToken"],
};

type Delegate = { findMany: (args: object) => Promise<Record<string, unknown>[]> };
const delegate = (model: string) => (db as unknown as Record<string, Delegate>)[model]!;

/** Values JSON can't hold as-is: big numbers and file contents. Dates and decimals become strings. */
function encode(v: unknown): unknown {
  if (typeof v === "bigint") return { $bigint: v.toString() };
  if (v instanceof Uint8Array) return { $bytes: Buffer.from(v).toString("base64") };
  return v;
}

export async function exportStudio(studioId: string, opts: { receipts: boolean }) {
  const tables: Record<string, unknown[]> = {};
  for (const [model, where] of BACKUP_TABLES) {
    if (model === "expenseReceipt" && !opts.receipts) continue;
    const scope = where(studioId);
    const rows = await delegate(model).findMany({ where: scope === "id" ? { id: studioId } : scope === "studio" ? { studioId } : scope });
    const hidden = SECRET_FIELDS[model] ?? [];
    tables[model] = rows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !hidden.includes(k)).map(([k, v]) => [k, encode(v)])));
  }
  return { app: "studio-crm", version: 1, exportedAt: new Date().toISOString(), receiptsIncluded: opts.receipts, tables };
}

export const backupFileName = (studioSlug: string, gz: boolean) => `${studioSlug}-backup-${new Date().toISOString().slice(0, 10)}.json${gz ? ".gz" : ""}`;

/** The backup and the same as gzipped JSON (small enough to email). */
export async function buildBackup(studioId: string, opts: { receipts: boolean }) {
  const data = await exportStudio(studioId, opts);
  return { data, gz: gzipSync(Buffer.from(JSON.stringify(data))) };
}

/** How many rows of the main kinds a backup holds, for the email and the settings page. */
export function backupSummary(b: Awaited<ReturnType<typeof exportStudio>>) {
  const n = (k: string) => b.tables[k]?.length ?? 0;
  return `${n("contact")} contacts, ${n("booking")} bookings, ${n("project")} projects, ${n("invoice")} invoices, ${n("payment")} payments, ${n("expense")} expenses`;
}

/**
 * Emails a backup (everything but receipt files) to the studio's owners and stamps lastBackupAt.
 * Never throws.
 */
export async function emailBackup(studioId: string) {
  try {
    const { sendEmail } = await import("./email");
    const [studio, owners] = await Promise.all([
      db.studio.findUniqueOrThrow({ where: { id: studioId } }),
      db.user.findMany({ where: { studioId, role: "OWNER", active: true }, select: { email: true } }),
    ]);
    const to = [...new Set(owners.map((o) => o.email))];
    if (!to.length) return { sent: false, error: "No owner to send it to" };
    const { data, gz } = await buildBackup(studioId, { receipts: false });
    let sent = 0;
    let error: string | undefined;
    for (const address of to) {
      const r = await sendEmail({
        to: address,
        subject: `${studio.name} CRM backup, ${new Date().toISOString().slice(0, 10)}`,
        text: `Your weekly CRM backup is attached (${backupSummary(data)}).\n\nKeep these emails: each one is a full copy of your clients, bookings, projects, invoices, payments and expenses. If the database were ever lost or wiped, this file can be loaded into a fresh one (README, "Restore from a backup").\n\nReceipt photos aren't in the email copy, to keep it small. Studio Settings > Backups has a "Download everything" button that includes them.`,
        attachments: [{ filename: backupFileName(studio.slug, true), content: gz }],
      });
      if (r.sent) sent++;
      else error = r.error;
    }
    if (sent) await db.studio.update({ where: { id: studioId }, data: { lastBackupAt: new Date() } });
    return { sent: sent > 0, error };
  } catch (e) {
    console.error("emailBackup failed", e);
    return { sent: false, error: (e as Error).message };
  }
}
