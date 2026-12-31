"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { resolveClient } from "@/lib/contacts";
import { date, int, req, str } from "@/lib/form";
import { toCents } from "@/lib/format";
import { countFilesDeep, dropboxConfigured, sharedLink } from "@/lib/dropbox";
import { sendTemplate } from "@/lib/email";
import { emailFlash } from "@/lib/flash";
import { draftQuoteForOrder, invoiceOrder, JOB_FOLDERS, newOrderToken, setUpOrder } from "@/lib/mastering";
import { DEFAULT_RATES, MASTERING_FORMATS, RELEASE_TYPES, deliveryNotes, readRates, type MasteringRates } from "@/lib/masteringRates";

/** Saves the prices and wording behind drafted mastering quotes. */
async function saveMasteringRates(fd: FormData) {
  const user = await requireRole("ADMIN");
  const price = (key: keyof MasteringRates) => toCents(fd.get(key)) ?? 0;
  const rates: MasteringRates = {
    perSong: price("perSong"),
    single: price("single"),
    albumPrice: price("albumPrice"),
    albumMinSongs: Math.max(2, int(fd, "albumMinSongs") ?? DEFAULT_RATES.albumMinSongs),
    alternate: price("alternate"),
    vinyl: price("vinyl"),
    cd: price("cd"),
    cassette: price("cassette"),
    rushPercent: Math.min(300, Math.max(0, int(fd, "rushPercent") ?? 0)),
    turnaround: str(fd, "turnaround") ?? DEFAULT_RATES.turnaround,
    quoteNotes: str(fd, "quoteNotes") ?? "",
    creditLine: str(fd, "creditLine") ?? "",
  };
  if (rates.perSong <= 0) throw new Error("Set a price per song");
  await db.studio.update({ where: { id: user.studioId }, data: { masteringRates: rates } });
  revalidatePath("/mastering");
  redirect("/mastering?saved=rates");
}

/**
 * A mastering order made by the studio, for work that arrives by email. "Send a quote first" drafts
 * the quote; otherwise the invoice is made right away (ready to email with the upload link).
 */
async function createMasteringOrder(fd: FormData) {
  const user = await requireRole("ADMIN");
  const contactId = await resolveClient(fd, user.studioId, "contactId");
  if (!contactId) throw new Error("Choose who the order is for");
  const songCount = int(fd, "songCount") ?? 0;
  if (songCount < 1 || songCount > 60) throw new Error("Enter how many songs (1 to 60)");
  const formats = fd.getAll("formats").map(String).filter((f) => (MASTERING_FORMATS as readonly string[]).includes(f));
  const releaseType = str(fd, "releaseType");
  const order = await db.masteringOrder.create({
    data: {
      studioId: user.studioId,
      token: newOrderToken(),
      contactId,
      artist: req(fd, "artist", "Artist"),
      title: req(fd, "title", "Release title"),
      releaseType: releaseType && (RELEASE_TYPES as readonly string[]).includes(releaseType) ? releaseType : null,
      songCount,
      altCount: Math.max(0, int(fd, "altCount") ?? 0),
      formats: formats.length ? formats : [MASTERING_FORMATS[0]],
      rush: fd.get("rush") !== null,
      deadline: date(fd, "deadline"),
      notes: str(fd, "notes"),
      trusted: fd.get("trusted") !== null,
    },
  });
  if (fd.get("quoteFirst") !== null) {
    const quote = await draftQuoteForOrder(order.id);
    await logActivity({ studioId: user.studioId, userId: user.id, entityType: "quote", entityId: quote.id, action: "created", summary: `Created quote ${quote.number} for mastering order ${order.artist} – ${order.title}` });
    redirect(`/quotes/${quote.id}`);
  }
  const invoice = await invoiceOrder(order.id);
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "invoice", entityId: invoice.id, action: "created", summary: `Created invoice ${invoice.number} for mastering order ${order.artist} – ${order.title}` });
  redirect(`/invoices/${invoice.id}`);
}

async function ownOrder(studioId: string, fd: FormData) {
  const o = await db.masteringOrder.findFirst({ where: { id: req(fd, "id"), studioId } });
  if (!o) throw new Error("Order not found");
  return o;
}

/** Tries the project and Dropbox setup again (after connecting Dropbox, or a failed first try). */
async function retryOrderSetup(fd: FormData) {
  const user = await requireRole("ADMIN");
  const o = await ownOrder(user.studioId, fd);
  const after = await setUpOrder(o.id);
  if (!after?.dropboxRequestUrl) throw new Error("The Dropbox folder still couldn't be made. Check the Dropbox settings in Vercel, then try again.");
  revalidatePath("/mastering");
}

/** Trusted clients' jobs are announced as ready when their files arrive, without waiting for payment. */
async function setOrderTrusted(fd: FormData) {
  const user = await requireRole("ADMIN");
  const o = await ownOrder(user.studioId, fd);
  await db.masteringOrder.update({ where: { id: o.id }, data: { trusted: fd.get("trusted") === "1" } });
  revalidatePath("/mastering");
}

/** Removes an order (not its quote, invoice, project or Dropbox folder). The client's order page stops working. */
async function deleteMasteringOrder(fd: FormData) {
  const user = await requireRole("ADMIN");
  const o = await ownOrder(user.studioId, fd);
  await db.masteringOrder.delete({ where: { id: o.id } });
  revalidatePath("/mastering");
}

const httpLink = (v: string | null) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v);

/** Saves the review-site link on the order (and its project) and emails it to the client. */
async function sendReview(fd: FormData) {
  const user = await requireRole("ADMIN");
  const o = await ownOrder(user.studioId, fd);
  const reviewUrl = httpLink(str(fd, "reviewUrl"));
  if (!reviewUrl) throw new Error("Paste the review link first");
  const contact = o.contactId ? await db.contact.findUnique({ where: { id: o.contactId } }) : null;
  // A fresh round of masters needs a fresh sign-off.
  await db.masteringOrder.update({ where: { id: o.id }, data: { reviewUrl, approvedAt: null, approvedBy: null } });
  if (o.projectId) await db.project.updateMany({ where: { id: o.projectId, studioId: user.studioId }, data: { reviewUrl, status: "REVIEW" } });
  if (fd.get("email") === null) {
    revalidatePath("/mastering");
    return;
  }
  const result = await sendTemplate({
    studioId: user.studioId,
    key: "mastering_review_ready",
    to: contact?.email,
    userId: user.id,
    entity: o.projectId ? { type: "project", id: o.projectId } : undefined,
    vars: { client_name: contact?.firstName, project: `${o.artist} – ${o.title}`, link: reviewUrl, note: str(fd, "note") },
  });
  if (result.sent) await db.masteringOrder.update({ where: { id: o.id }, data: { reviewSentAt: new Date() } });
  revalidatePath("/mastering");
  redirect(`/mastering${emailFlash(result, contact?.email)}`);
}

/**
 * Sends the client their finished masters and closes the job: the link is the one pasted here, or a
 * Dropbox link to the job's "03 Masters" folder. The project becomes Delivered, so the wrap-up
 * email (release date, review) follows the next morning.
 */
async function deliverOrder(fd: FormData) {
  const user = await requireRole("ADMIN");
  const o = await ownOrder(user.studioId, fd);
  const studio = await db.studio.findUniqueOrThrow({ where: { id: user.studioId } });
  const contact = o.contactId ? await db.contact.findUnique({ where: { id: o.contactId } }) : null;
  if (!contact?.email) throw new Error("The client has no email address. Add one to the contact first.");
  let link = httpLink(str(fd, "deliveryUrl"));
  if (!link) {
    if (!dropboxConfigured() || !o.dropboxPath) throw new Error("Paste a link to the finished masters.");
    const folder = `${o.dropboxPath}/${JOB_FOLDERS[2]}`;
    if ((await countFilesDeep(folder)) === 0) throw new Error(`There are no files in ${folder} yet. Render the masters there, or paste a link instead.`);
    link = await sharedLink(folder);
  }
  const rates = readRates(studio.masteringRates);
  const result = await sendTemplate({
    studioId: user.studioId,
    key: "mastering_delivery",
    to: contact.email,
    userId: user.id,
    entity: o.projectId ? { type: "project", id: o.projectId } : undefined,
    vars: { client_name: contact.firstName, project: `${o.artist} – ${o.title}`, link, format_notes: deliveryNotes(o.formats, o.altCount), credit_line: rates.creditLine ? `For your credits: ${rates.creditLine}` : "", note: str(fd, "note") },
  });
  if (!result.sent) throw new Error(`The delivery email wasn't sent (${result.error}). Nothing was marked delivered.`);
  const at = new Date();
  await db.masteringOrder.update({ where: { id: o.id }, data: { deliveryUrl: link, deliveredAt: at } });
  if (o.projectId) await db.project.updateMany({ where: { id: o.projectId, studioId: user.studioId }, data: { status: "DELIVERED", deliveredAt: at } });
  revalidatePath("/mastering");
  redirect(`/mastering${emailFlash(result, contact.email)}`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const sendReviewAction = safe(sendReview);
const deliverOrderAction = safe(deliverOrder);
const saveMasteringRatesAction = safe(saveMasteringRates);
const createMasteringOrderAction = safe(createMasteringOrder);
const retryOrderSetupAction = safe(retryOrderSetup);
const setOrderTrustedAction = safe(setOrderTrusted);
const deleteMasteringOrderAction = safe(deleteMasteringOrder);
export { saveMasteringRatesAction as saveMasteringRates, createMasteringOrderAction as createMasteringOrder, retryOrderSetupAction as retryOrderSetup, setOrderTrustedAction as setOrderTrusted, deleteMasteringOrderAction as deleteMasteringOrder, sendReviewAction as sendReview, deliverOrderAction as deliverOrder };
