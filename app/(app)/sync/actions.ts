"use server";
import { safe } from "@/lib/safeAction";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { date, req, str } from "@/lib/form";
import { toCents } from "@/lib/format";
import { SYNC_STATUSES } from "@/lib/sync";

async function savePitch(fd: FormData) {
  const user = await requireUser();
  const id = str(fd, "id");
  const status = str(fd, "status");
  const data = {
    songTitle: req(fd, "songTitle", "Song title"), target: req(fd, "target", "Who you pitched"), outlet: str(fd, "outlet"),
    contactId: str(fd, "contactId"), pitchedAt: date(fd, "pitchedAt") ?? new Date(), status: status && SYNC_STATUSES.includes(status) ? status : "Pitched",
    fee: toCents(fd.get("fee")), followUpAt: date(fd, "followUpAt"), notes: str(fd, "notes"),
  };
  if (id) await db.syncPitch.updateMany({ where: { id, studioId: user.studioId }, data });
  else await db.syncPitch.create({ data: { ...data, studioId: user.studioId } });
  revalidatePath("/sync");
}

async function deletePitch(fd: FormData) {
  const user = await requireUser();
  await db.syncPitch.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath("/sync");
}

/** A placement's fee goes into Royalties & income once, so it counts in profit and Tax Time. */
async function recordPlacementFee(fd: FormData) {
  const user = await requireUser();
  const p = await db.syncPitch.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId }, include: { beat: true, income: true } });
  if (!p || p.income || !p.fee) return;
  await db.incomeEntry.create({
    data: { studioId: user.studioId, kind: "Sync fee", date: date(fd, "date") ?? new Date(), amount: p.fee, songTitle: p.songTitle ?? p.beat?.title, beatId: p.beatId, syncPitchId: p.id, notes: [p.target, p.outlet].filter(Boolean).join(" · ") },
  });
  revalidatePath("/sync");
  revalidatePath("/royalties");
}

// Thrown errors show as a message on the page instead of a crash screen.
const savePitchAction = safe(savePitch);
const deletePitchAction = safe(deletePitch);
const recordPlacementFeeAction = safe(recordPlacementFee);
export { savePitchAction as savePitch, deletePitchAction as deletePitch, recordPlacementFeeAction as recordPlacementFee };
