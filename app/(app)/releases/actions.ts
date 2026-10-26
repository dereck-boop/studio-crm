"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { date, req, str } from "@/lib/form";
import { moveRelease, planRelease, RELEASE_TYPES } from "@/lib/releases";

function fields(fd: FormData) {
  const type = str(fd, "type") ?? "Single";
  return {
    title: req(fd, "title", "Title"),
    type: RELEASE_TYPES.includes(type) ? type : "Single",
    own: fd.get("own") !== null,
    artistId: str(fd, "artistId"),
    projectId: str(fd, "projectId"),
    distributor: str(fd, "distributor"),
    upc: str(fd, "upc"),
    isrc: str(fd, "isrc"),
    presaveUrl: str(fd, "presaveUrl"),
    smartLinkUrl: str(fd, "smartLinkUrl"),
    notes: str(fd, "notes"),
  };
}

async function createRelease(fd: FormData) {
  const user = await requireUser();
  const releaseDate = date(fd, "releaseDate");
  if (!releaseDate) throw new Error("Pick the release date");
  const data = fields(fd);
  const project = data.projectId ? await db.project.findFirst({ where: { id: data.projectId, studioId: user.studioId } }) : null;
  const r = await db.release.create({ data: { ...data, studioId: user.studioId, releaseDate, artistId: data.artistId ?? project?.artistId, contactId: project?.clientId } });
  await planRelease(r.id);
  redirect(`/releases/${r.id}`);
}

async function saveRelease(fd: FormData) {
  const user = await requireUser();
  const r = await db.release.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId } });
  if (!r) return;
  await db.release.update({ where: { id: r.id }, data: fields(fd) });
  const releaseDate = date(fd, "releaseDate");
  if (releaseDate) await moveRelease(r.id, releaseDate);
  revalidatePath(`/releases/${r.id}`);
}

async function toggleStep(fd: FormData) {
  const user = await requireUser();
  const s = await db.releaseStep.findFirst({ where: { id: req(fd, "id"), release: { studioId: user.studioId } } });
  if (!s) return;
  await db.releaseStep.update({ where: { id: s.id }, data: { doneAt: s.doneAt ? null : new Date() } });
  revalidatePath(`/releases/${s.releaseId}`);
}

async function addStep(fd: FormData) {
  const user = await requireUser();
  const r = await db.release.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId }, include: { steps: true } });
  const dueDate = date(fd, "dueDate");
  if (!r || !dueDate) return;
  await db.releaseStep.create({ data: { releaseId: r.id, title: req(fd, "title", "Step"), dueDate, sortOrder: r.steps.length } });
  revalidatePath(`/releases/${r.id}`);
}

async function deleteRelease(fd: FormData) {
  const user = await requireUser();
  const r = await db.release.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId } });
  if (!r) return;
  if (r.eventId) await db.event.deleteMany({ where: { id: r.eventId, studioId: user.studioId } });
  await db.contentPost.deleteMany({ where: { releaseId: r.id, status: "IDEA", caption: null } });
  await db.release.delete({ where: { id: r.id } });
  redirect("/releases");
}

// Thrown errors show as a message on the page instead of a crash screen.
const createReleaseAction = safe(createRelease);
const saveReleaseAction = safe(saveRelease);
const toggleStepAction = safe(toggleStep);
const addStepAction = safe(addStep);
const deleteReleaseAction = safe(deleteRelease);
export { createReleaseAction as createRelease, saveReleaseAction as saveRelease, toggleStepAction as toggleStep, addStepAction as addStep, deleteReleaseAction as deleteRelease };
