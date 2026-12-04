"use server";
import { redirect } from "next/navigation";
import { safe } from "@/lib/safeAction";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { notifyStudio, sendTemplate } from "@/lib/email";
import { req, str } from "@/lib/form";
import { notifyAdmins } from "@/lib/bandPage";
import { jobSummary, notifyIfReady, orderPaid, orderUrl, uploadedFiles } from "@/lib/mastering";
import { parseTracks, readRates } from "@/lib/masteringRates";

const link = (v: string | null) => (v && !/^https?:\/\//i.test(v) ? `https://${v}` : v);

async function loadOrder(fd: FormData) {
  const o = await db.masteringOrder.findUnique({ where: { token: req(fd, "token") }, include: { studio: true, contact: true } });
  if (!o) throw new Error("This order page is no longer available. Please contact the studio.");
  return o;
}

/** Saves the track list, references, notes and (optionally) the client's own link to their files. */
async function saveOrderDetails(fd: FormData) {
  const o = await loadOrder(fd);
  const tracks = parseTracks(str(fd, "tracks"));
  if (!tracks.length) throw new Error("Please add at least one song title.");
  const filesLink = link(str(fd, "filesLink")?.slice(0, 600) ?? null);
  await db.masteringOrder.update({
    where: { id: o.id },
    data: { tracks, references: str(fd, "references")?.slice(0, 4000) ?? null, uploadNotes: str(fd, "uploadNotes")?.slice(0, 4000) ?? null, filesLink, detailsAt: new Date() },
  });
  // The project's song list follows the order page: titles in album order, ready for label copy and credits.
  if (o.projectId) {
    const existing = await db.track.findMany({ where: { projectId: o.projectId }, orderBy: { sortOrder: "asc" } });
    for (const [i, t] of tracks.entries()) {
      const row = existing[i];
      if (row) await db.track.update({ where: { id: row.id }, data: { title: t.title, sortOrder: i } });
      else await db.track.create({ data: { projectId: o.projectId, title: t.title, sortOrder: i, stage: "Mastering" } });
    }
  }
  // Changes after everything was confirmed matter to a job that may already be open.
  if (o.submittedAt) {
    await notifyAdmins(o.studioId, `Order details changed: ${o.artist} – ${o.title}`, "/mastering");
    if (o.projectId) await logActivity({ studioId: o.studioId, entityType: "project", entityId: o.projectId, action: "updated", summary: "Client changed the track list or notes on their mastering order page" });
  }
  redirect(`/m/${o.token}?saved=1#files`);
}

const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(2)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);

/** "I've sent everything": checks there's something to master, emails the client a receipt and tells the studio. */
async function confirmFiles(fd: FormData) {
  const o = await loadOrder(fd);
  if (!o.detailsAt) throw new Error("Please save your track list first, so I know the song titles and order.");
  const files = await uploadedFiles(o).catch(() => []);
  if (!files.length && !o.filesLink) throw new Error(o.dropboxRequestUrl ? "No files have arrived yet. Upload your mixes (or add a link to them under the track list), then confirm." : "Please add a link to your files under the track list, then confirm.");
  const first = !o.submittedAt;
  await db.masteringOrder.update({ where: { id: o.id }, data: { submittedAt: new Date(), fileCount: files.length || null } });
  const paid = await orderPaid(o);
  const rates = readRates(o.studio.masteringRates);
  const turnaround = o.rush ? "24 hours" : rates.turnaround.replace(/ after .*/, "");
  if (o.projectId) await logActivity({ studioId: o.studioId, entityType: "project", entityId: o.projectId, action: "updated", summary: `Client confirmed their mastering files (${files.length ? `${files.length} uploaded` : "sent as a link"})` });
  await sendTemplate({
    studioId: o.studioId,
    key: "mastering_files_received",
    to: o.contact?.email,
    entity: o.projectId ? { type: "project", id: o.projectId } : undefined,
    vars: {
      client_name: o.contact?.firstName,
      project: `${o.artist} – ${o.title}`,
      file_list: files.length ? files.map((f) => `${f.name} (${size(f.size)})`).join("\n") : `Your link: ${o.filesLink}`,
      next_step: paid || o.trusted ? `You're in the queue. Masters will be ready to hear in ${turnaround}.` : "As soon as the invoice is paid you're in the queue, and the turnaround clock starts.",
      upload_link: orderUrl(o.token),
    },
  });
  await notifyIfReady(o.id);
  // Not paid and not trusted: no "ready" email goes out yet, so say the files are in and where they are.
  // A repeat confirmation (a swapped mix) always gets its own email with the current link and track list.
  const fresh = await db.masteringOrder.findUniqueOrThrow({ where: { id: o.id } });
  const waiting = !paid && !o.trusted;
  if (waiting || !first) {
    if (first) await notifyAdmins(o.studioId, `Files in, not paid yet: ${o.artist} – ${o.title}`, "/mastering");
    await notifyStudio(
      o.studioId,
      `${first ? "Files in" : "Files updated"}: ${o.artist} – ${o.title}${waiting ? " (not paid yet)" : ""}`,
      `${o.contact?.firstName ?? o.artist} ${first ? "confirmed their files" : "confirmed a change to their files"} for ${o.title}.${waiting ? " The invoice isn't paid yet; you'll get a \"Ready to master\" email when it is." : ""}\n\n${jobSummary(fresh)}`,
    );
  }
  redirect(`/m/${o.token}?sent=1`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const saveOrderDetailsAction = safe(saveOrderDetails);
const confirmFilesAction = safe(confirmFiles);
export { saveOrderDetailsAction as saveOrderDetails, confirmFilesAction as confirmFiles };
