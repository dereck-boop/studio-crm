import "server-only";
import { randomBytes } from "crypto";
import type { MasteringOrder } from "@prisma/client";
import { db } from "./db";
import { findOrCreateArtist } from "./artists";
import { notifyStudio } from "./email";
import { format, fullName } from "./format";
import { balance, createInvoice } from "./invoices";
import { nextNumber } from "./numbering";
import { createFileRequest, dropboxConfigured, dropboxRoot, ensureFolder, listFiles, type DropboxFile } from "./dropbox";
import { folderName, masteringItems, masteringQuoteNotes, parseTracks, readRates } from "./masteringRates";
import { appUrl } from "./stripe";

export const newOrderToken = () => randomBytes(18).toString("base64url");
export const orderUrl = (token: string) => `${appUrl()}/m/${token}`;

/** The folders made for every mastering job. Clients upload into the first; delivery links point at the third. */
export const JOB_FOLDERS = ["01 Source Mixes", "02 Session", "03 Masters", "04 Docs"] as const;

/** Where a job lives in Dropbox: <root>/<Artist>/<2026-12 Release Title> */
export const jobPath = (o: { artist: string; title: string; createdAt: Date }) => `${dropboxRoot()}/${folderName(o.artist)}/${format(o.createdAt, "yyyy-MM")} ${folderName(o.title)}`;

/** Where a job stands, for the studio's list and the client's page. */
export function orderStage(o: Pick<MasteringOrder, "quoteId" | "invoiceId" | "submittedAt">, paid: boolean) {
  if (!o.invoiceId) return o.quoteId ? "Quote" : "Request";
  if (o.submittedAt && paid) return "Ready to master";
  if (o.submittedAt) return "Files in, awaiting payment";
  if (paid) return "Paid, awaiting files";
  return "Awaiting payment and files";
}

/**
 * Makes the project and (when Dropbox is connected) the job folders and upload link. Safe to run
 * again: each piece is only made once. Never throws, so a Dropbox hiccup can't block an invoice.
 */
export async function setUpOrder(orderId: string) {
  let o = await db.masteringOrder.findUnique({ where: { id: orderId } });
  if (!o) return null;
  try {
    if (!o.projectId) {
      const artist = await findOrCreateArtist(db, o.studioId, o.artist);
      const project = await db.project.create({
        data: { studioId: o.studioId, name: o.title, type: o.releaseType ?? "Master only", status: "PLANNING", clientId: o.contactId, artistId: artist.id, didMaster: true, dueDate: o.deadline, description: o.notes },
      });
      o = await db.masteringOrder.update({ where: { id: o.id }, data: { projectId: project.id } });
      if (o.invoiceId) await db.invoice.updateMany({ where: { id: o.invoiceId, projectId: null }, data: { projectId: project.id } });
      if (o.quoteId) await db.quote.updateMany({ where: { id: o.quoteId, projectId: null }, data: { projectId: project.id } });
      if (o.leadId) await db.lead.updateMany({ where: { id: o.leadId, projectId: null }, data: { projectId: project.id, status: "WON", convertedAt: new Date(), contactId: o.contactId } });
    }
  } catch (e) {
    console.error("Mastering order: project setup failed", e);
  }
  if (dropboxConfigured() && !o.dropboxRequestUrl) {
    try {
      const path = o.dropboxPath ?? jobPath(o);
      for (const f of JOB_FOLDERS) await ensureFolder(`${path}/${f}`);
      const request = await createFileRequest(`${o.artist} – ${o.title}: mixes for mastering`, `${path}/${JOB_FOLDERS[0]}`);
      o = await db.masteringOrder.update({ where: { id: o.id }, data: { dropboxPath: path, dropboxRequestId: request.id, dropboxRequestUrl: request.url } });
      if (o.projectId) await db.project.updateMany({ where: { id: o.projectId, archiveLocation: null }, data: { archiveLocation: `Dropbox: ${path}` } });
    } catch (e) {
      console.error("Mastering order: Dropbox setup failed", e);
      await notifyStudio(o.studioId, `Dropbox folder not made for ${o.artist} – ${o.title}`, `The mastering order was saved, but its Dropbox folder and upload link couldn't be made (${(e as Error).message}).\n\nThe client's page will ask for their own link to the files instead. Open the Mastering page and click "Set up folder" to try again:\n${appUrl()}/mastering`);
    }
  }
  return o;
}

/** An invoice was made from a quote: if the quote belongs to a mastering order, tie the invoice in and set the job up. */
export async function orderInvoiced(quoteId: string, invoiceId: string) {
  const o = await db.masteringOrder.findUnique({ where: { quoteId } });
  if (!o || o.invoiceId) return;
  await db.masteringOrder.update({ where: { id: o.id }, data: { invoiceId } });
  await setUpOrder(o.id);
}

/** The mixes uploaded so far (Dropbox only; empty when the client is sending their own link). */
export async function uploadedFiles(o: Pick<MasteringOrder, "dropboxPath">): Promise<DropboxFile[]> {
  if (!dropboxConfigured() || !o.dropboxPath) return [];
  return listFiles(`${o.dropboxPath}/${JOB_FOLDERS[0]}`);
}

/** Whether the order's invoice is paid in full. Orders without an invoice count as unpaid. */
export async function orderPaid(o: Pick<MasteringOrder, "invoiceId">) {
  if (!o.invoiceId) return false;
  const inv = await db.invoice.findUnique({ where: { id: o.invoiceId } });
  return Boolean(inv && inv.status !== "VOID" && inv.total > 0 && balance(inv) === 0);
}

/**
 * Tells the studio a job can start: files are in and it's paid (or the client is trusted to pay
 * later). Runs after a payment and after the client confirms their files; only ever sends once.
 */
export async function notifyIfReady(orderId: string) {
  const o = await db.masteringOrder.findUnique({ where: { id: orderId }, include: { contact: true } });
  if (!o || !o.submittedAt || o.readyNotifiedAt) return;
  const paid = await orderPaid(o);
  if (!paid && !o.trusted) return;
  const claimed = await db.masteringOrder.updateMany({ where: { id: o.id, readyNotifiedAt: null }, data: { readyNotifiedAt: new Date() } });
  if (!claimed.count) return;
  if (o.projectId) await db.project.updateMany({ where: { id: o.projectId, status: "PLANNING" }, data: { status: "IN_PROGRESS", startDate: new Date() } });
  const admins = await db.user.findMany({ where: { studioId: o.studioId, active: true, role: { in: ["OWNER", "ADMIN"] } } });
  await db.notification.createMany({ data: admins.map((u) => ({ studioId: o.studioId, userId: u.id, title: `Ready to master: ${o.artist} – ${o.title}`, href: "/mastering" })) });
  await notifyStudio(
    o.studioId,
    `Ready to master: ${o.artist} – ${o.title}${o.rush ? " (RUSH)" : ""}`,
    `${o.contact ? fullName(o.contact) : o.artist} has sent everything for ${o.title}${paid ? " and the invoice is paid" : " (not paid yet; marked as a trusted client)"}.\n\n${jobSummary(o)}`,
  );
}

/** Everything the studio needs to open a job: where the files are, track order, formats, references and notes. */
export function jobSummary(o: Pick<MasteringOrder, "rush" | "dropboxPath" | "filesLink" | "tracks" | "formats" | "altCount" | "references" | "uploadNotes">) {
  const tracks = parseTracks(o.tracks);
  const focus = tracks.find((t) => t.focus);
  return [
    o.rush ? "RUSH: 24-hour turnaround." : "",
    o.filesLink ? `FILES (their link): ${o.filesLink}` : "",
    o.dropboxPath ? `FILES (Dropbox): ${o.dropboxPath}/${JOB_FOLDERS[0]}` : "",
    tracks.length ? `Track order:\n${tracks.map((t, i) => `${i + 1}. ${t.title}${t.focus ? "  (focus track)" : ""}`).join("\n")}` : "",
    focus ? `Start with: ${focus.title}` : "",
    `Formats: ${o.formats.join(", ") || "Streaming / digital"}${o.altCount ? `, plus ${o.altCount} alternate version${o.altCount === 1 ? "" : "s"}` : ""}`,
    o.references ? `References:\n${o.references}` : "",
    o.uploadNotes ? `Notes:\n${o.uploadNotes}` : "",
    `${appUrl()}/mastering`,
  ].filter(Boolean).join("\n\n");
}

/** After any payment: if it paid off a mastering order's invoice, the job may now be ready. */
export async function masteringAfterPayment(invoiceId: string) {
  const o = await db.masteringOrder.findUnique({ where: { invoiceId }, select: { id: true } });
  if (o) await notifyIfReady(o.id);
}

/** Makes the draft quote for an order from the studio's mastering rates. The studio reviews it, then sends it. */
export async function draftQuoteForOrder(orderId: string) {
  const o = await db.masteringOrder.findUniqueOrThrow({ where: { id: orderId }, include: { studio: true } });
  const rates = readRates(o.studio.masteringRates);
  const items = masteringItems(o, rates);
  const quote = await db.$transaction(async (tx) =>
    tx.quote.create({
      data: {
        studioId: o.studioId,
        number: await nextNumber(tx, o.studioId, "quote"),
        contactId: o.contactId,
        projectId: o.projectId,
        validUntil: new Date(Date.now() + 30 * 864e5),
        notes: masteringQuoteNotes(o, rates),
        terms: o.studio.quoteTerms,
        taxRate: o.studio.defaultTaxRate,
        items: { create: items.map((it, i) => ({ ...it, sortOrder: i })) },
      },
    }),
  );
  await db.masteringOrder.update({ where: { id: o.id }, data: { quoteId: quote.id } });
  return quote;
}

/** Skips the quote (repeat clients): makes the invoice straight from the rates and sets the job up. */
export async function invoiceOrder(orderId: string) {
  const o = await db.masteringOrder.findUniqueOrThrow({ where: { id: orderId }, include: { studio: true } });
  if (o.invoiceId) return db.invoice.findUniqueOrThrow({ where: { id: o.invoiceId } });
  const rates = readRates(o.studio.masteringRates);
  const invoice = await createInvoice(
    o.studioId,
    { contactId: o.contactId, projectId: o.projectId, notes: masteringQuoteNotes(o, rates), terms: o.studio.invoiceTerms, taxRate: Number(o.studio.defaultTaxRate), dueDate: new Date(Date.now() + 14 * 864e5), depositPercent: null },
    masteringItems(o, rates),
  );
  await db.masteringOrder.update({ where: { id: o.id }, data: { invoiceId: invoice.id } });
  await setUpOrder(o.id);
  return invoice;
}
