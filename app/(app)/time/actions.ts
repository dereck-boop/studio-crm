"use server";
import { safe } from "@/lib/safeAction";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { req, str } from "@/lib/form";

const done = () => {
  revalidatePath("/time");
  revalidatePath("/artists", "layout");
};

async function ownTask(id: string, studioId: string) {
  const t = await db.timeTask.findFirst({ where: { id, studioId } });
  if (!t) throw new Error("Task not found");
  return t;
}

/** Stops every timer this person has running (only one runs at a time). */
async function pauseAll(userId: string, studioId: string) {
  await db.timeEntry.updateMany({ where: { userId, studioId, endedAt: null, timeTaskId: { not: null } }, data: { endedAt: new Date() } });
}

async function createTimeTask(fd: FormData) {
  const user = await requireUser();
  const artistId = str(fd, "artistId");
  if (artistId && !(await db.artist.findFirst({ where: { id: artistId, studioId: user.studioId } }))) throw new Error("Artist not found");
  const task = await db.timeTask.create({
    data: {
      studioId: user.studioId,
      title: req(fd, "title", "Task"),
      artistId,
      activity: str(fd, "activity") ?? "Mixing",
      billable: fd.get("billable") !== null,
      notes: str(fd, "notes"),
      createdById: user.id,
    },
  });
  if (fd.get("startNow") !== null) {
    await pauseAll(user.id, user.studioId);
    await db.timeEntry.create({ data: { studioId: user.studioId, userId: user.id, timeTaskId: task.id, activity: task.activity, billable: task.billable, startedAt: new Date() } });
  }
  done();
}

async function startTimer(fd: FormData) {
  const user = await requireUser();
  const task = await ownTask(req(fd, "id"), user.studioId);
  await pauseAll(user.id, user.studioId);
  await db.timeEntry.create({ data: { studioId: user.studioId, userId: user.id, timeTaskId: task.id, activity: task.activity, billable: task.billable, startedAt: new Date() } });
  if (task.doneAt) await db.timeTask.update({ where: { id: task.id }, data: { doneAt: null } });
  done();
}

async function pauseTimer(fd: FormData) {
  const user = await requireUser();
  const task = await ownTask(req(fd, "id"), user.studioId);
  await db.timeEntry.updateMany({ where: { timeTaskId: task.id, endedAt: null }, data: { endedAt: new Date() } });
  done();
}

/** Logs time worked without the timer, e.g. "1:30" or "90" (minutes). */
async function addManualTime(fd: FormData) {
  const user = await requireUser();
  const task = await ownTask(req(fd, "id"), user.studioId);
  const raw = req(fd, "duration", "Time");
  const m = raw.match(/^(\d+):(\d{1,2})$/);
  const minutes = m ? Number(m[1]) * 60 + Number(m[2]) : Math.round(Number(raw.replace(/[^0-9.]/g, "")));
  if (!minutes || minutes <= 0) throw new Error("Enter time as minutes (90) or hours:minutes (1:30)");
  const endedAt = new Date();
  await db.timeEntry.create({
    data: { studioId: user.studioId, userId: user.id, timeTaskId: task.id, activity: task.activity, billable: task.billable, startedAt: new Date(endedAt.getTime() - minutes * 60_000), endedAt, notes: "Added manually" },
  });
  done();
}

async function updateTimeTask(fd: FormData) {
  const user = await requireUser();
  const task = await ownTask(req(fd, "id"), user.studioId);
  const artistId = str(fd, "artistId");
  if (artistId && !(await db.artist.findFirst({ where: { id: artistId, studioId: user.studioId } }))) throw new Error("Artist not found");
  await db.timeTask.update({
    where: { id: task.id },
    data: { title: req(fd, "title", "Task"), artistId, activity: str(fd, "activity") ?? task.activity, notes: str(fd, "notes"), billable: fd.get("billable") !== null },
  });
  done();
}

async function setTimeTaskDone(fd: FormData) {
  const user = await requireUser();
  const task = await ownTask(req(fd, "id"), user.studioId);
  const finish = fd.get("done") === "1";
  if (finish) await db.timeEntry.updateMany({ where: { timeTaskId: task.id, endedAt: null }, data: { endedAt: new Date() } });
  await db.timeTask.update({ where: { id: task.id }, data: { doneAt: finish ? new Date() : null } });
  done();
}

async function deleteTimeTask(fd: FormData) {
  const user = await requireUser();
  const task = await ownTask(req(fd, "id"), user.studioId);
  await db.timeTask.delete({ where: { id: task.id } });
  done();
}

// Thrown errors show as a message on the page instead of a crash screen.
const createTimeTaskAction = safe(createTimeTask);
const startTimerAction = safe(startTimer);
const pauseTimerAction = safe(pauseTimer);
const addManualTimeAction = safe(addManualTime);
const updateTimeTaskAction = safe(updateTimeTask);
const setTimeTaskDoneAction = safe(setTimeTaskDone);
const deleteTimeTaskAction = safe(deleteTimeTask);
export { createTimeTaskAction as createTimeTask, startTimerAction as startTimer, pauseTimerAction as pauseTimer, addManualTimeAction as addManualTime, updateTimeTaskAction as updateTimeTask, setTimeTaskDoneAction as setTimeTaskDone, deleteTimeTaskAction as deleteTimeTask };
