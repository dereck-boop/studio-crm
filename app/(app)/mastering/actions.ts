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
import { draftQuoteForOrder, invoiceOrder, newOrderToken, setUpOrder } from "@/lib/mastering";
import { DEFAULT_RATES, MASTERING_FORMATS, RELEASE_TYPES, type MasteringRates } from "@/lib/masteringRates";

/** Saves the prices and wording behind drafted mastering quotes. */
async function saveMasteringRates(fd: FormData) {
  const user = await requireRole("ADMIN");
  const price = (key: keyof MasteringRates) => toCents(fd.get(key)) ?? 0;
  const rates: MasteringRates = {
    perSong: price("perSong"),
    albumPrice: price("albumPrice"),
    albumMinSongs: Math.max(2, int(fd, "albumMinSongs") ?? DEFAULT_RATES.albumMinSongs),
    alternate: price("alternate"),
    vinyl: price("vinyl"),
    cd: price("cd"),
    cassette: price("cassette"),
    rushPercent: Math.min(300, Math.max(0, int(fd, "rushPercent") ?? 0)),
    turnaround: str(fd, "turnaround") ?? DEFAULT_RATES.turnaround,
    quoteNotes: str(fd, "quoteNotes") ?? "",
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

// Thrown errors show as a message on the page instead of a crash screen.
const saveMasteringRatesAction = safe(saveMasteringRates);
const createMasteringOrderAction = safe(createMasteringOrder);
const retryOrderSetupAction = safe(retryOrderSetup);
const setOrderTrustedAction = safe(setOrderTrusted);
const deleteMasteringOrderAction = safe(deleteMasteringOrder);
export { saveMasteringRatesAction as saveMasteringRates, createMasteringOrderAction as createMasteringOrder, retryOrderSetupAction as retryOrderSetup, setOrderTrustedAction as setOrderTrusted, deleteMasteringOrderAction as deleteMasteringOrder };
