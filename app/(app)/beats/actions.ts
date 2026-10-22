"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireRole, requireUser } from "@/lib/auth";
import { date, int, req, str } from "@/lib/form";
import { toCents } from "@/lib/format";
import { SYNC_STATUSES } from "@/lib/beats";

function beatFields(fd: FormData) {
  return {
    title: req(fd, "title", "Title"), bpm: int(fd, "bpm"), key: str(fd, "key"), genre: str(fd, "genre"),
    moods: (str(fd, "moods") ?? "").split(",").map((m) => m.trim()).filter(Boolean),
    previewUrl: str(fd, "previewUrl"), artworkUrl: str(fd, "artworkUrl"), mp3Url: str(fd, "mp3Url"), wavUrl: str(fd, "wavUrl"), stemsUrl: str(fd, "stemsUrl"),
    published: fd.get("published") === "on", syncReady: fd.get("syncReady") === "on", notes: str(fd, "notes"),
  };
}

export async function saveBeat(fd: FormData) {
  const user = await requireUser();
  const id = str(fd, "id");
  const data = beatFields(fd);
  if (id) {
    // A beat sold exclusively stays off the store.
    const beat = await db.beat.findFirst({ where: { id, studioId: user.studioId } });
    if (!beat) throw new Error("Beat not found");
    await db.beat.update({ where: { id }, data: { ...data, published: beat.exclusiveAt ? false : data.published } });
    revalidatePath(`/beats/${id}`);
  } else {
    const beat = await db.beat.create({ data: { ...data, studioId: user.studioId } });
    redirect(`/beats/${beat.id}`);
  }
  revalidatePath("/beats");
}

export async function deleteBeat(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  if (await db.beatSale.count({ where: { beatId: id, studioId: user.studioId } })) throw new Error("This beat has sales; unpublish it instead so the licenses stay on record.");
  await db.beat.deleteMany({ where: { id, studioId: user.studioId } });
  redirect("/beats");
}

export async function saveTier(fd: FormData) {
  const user = await requireRole("ADMIN");
  const id = str(fd, "id");
  const data = {
    name: req(fd, "name", "Name"), price: toCents(fd.get("price")) ?? 0, terms: req(fd, "terms", "License terms"),
    files: ["mp3", "wav", "stems"].filter((f) => fd.get(`file_${f}`) === "on"),
    exclusive: fd.get("exclusive") === "on", active: fd.get("active") === "on", sortOrder: int(fd, "sortOrder") ?? 0,
  };
  if (id) await db.licenseTier.updateMany({ where: { id, studioId: user.studioId }, data });
  else await db.licenseTier.create({ data: { ...data, studioId: user.studioId } });
  revalidatePath("/beats");
}

export async function savePitch(fd: FormData) {
  const user = await requireUser();
  const id = str(fd, "id");
  const status = str(fd, "status");
  const data = {
    beatId: str(fd, "beatId"), songTitle: str(fd, "songTitle"), target: req(fd, "target", "Who you pitched"), outlet: str(fd, "outlet"),
    contactId: str(fd, "contactId"), pitchedAt: date(fd, "pitchedAt") ?? new Date(), status: status && SYNC_STATUSES.includes(status) ? status : "Pitched",
    fee: toCents(fd.get("fee")), followUpAt: date(fd, "followUpAt"), notes: str(fd, "notes"),
  };
  if (!data.beatId && !data.songTitle) throw new Error("Pick a beat or type the song title");
  if (id) await db.syncPitch.updateMany({ where: { id, studioId: user.studioId }, data });
  else await db.syncPitch.create({ data: { ...data, studioId: user.studioId } });
  revalidatePath("/beats");
}

export async function deletePitch(fd: FormData) {
  const user = await requireUser();
  await db.syncPitch.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath("/beats");
}

/** A placement's fee goes into Royalties & income once, so it counts in profit and Tax Time. */
export async function recordPlacementFee(fd: FormData) {
  const user = await requireUser();
  const p = await db.syncPitch.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId }, include: { beat: true, income: true } });
  if (!p || p.income || !p.fee) return;
  await db.incomeEntry.create({
    data: { studioId: user.studioId, kind: "Sync fee", date: date(fd, "date") ?? new Date(), amount: p.fee, songTitle: p.beat?.title ?? p.songTitle, beatId: p.beatId, syncPitchId: p.id, notes: [p.target, p.outlet].filter(Boolean).join(" · ") },
  });
  revalidatePath("/beats");
  revalidatePath("/royalties");
}
