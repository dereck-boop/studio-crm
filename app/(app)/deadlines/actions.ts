"use server";
import { safe } from "@/lib/safeAction";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { date, int, req, str } from "@/lib/form";
import { DEADLINE_CATEGORIES, nextDue, REPEATS, usualDeadlines } from "@/lib/deadlines";

function fields(fd: FormData) {
  const dueDate = date(fd, "dueDate");
  if (!dueDate) throw new Error("Pick the date it's due");
  const repeat = str(fd, "repeat") ?? "yearly";
  const category = str(fd, "category") ?? "Other";
  return {
    title: req(fd, "title", "What's due"),
    category: DEADLINE_CATEGORIES.includes(category) ? category : "Other",
    dueDate,
    repeat: repeat in REPEATS ? repeat : "yearly",
    remindDays: Math.min(Math.max(int(fd, "remindDays") ?? 7, 0), 90),
    notes: str(fd, "notes"),
  };
}

async function saveDeadline(fd: FormData) {
  const user = await requireUser();
  const id = str(fd, "id");
  const data = fields(fd);
  if (id) await db.deadline.updateMany({ where: { id, studioId: user.studioId }, data: { ...data, lastRemindedAt: null } });
  else await db.deadline.create({ data: { studioId: user.studioId, ...data } });
  revalidatePath("/deadlines");
}

/** Done: a repeating deadline moves to its next date; a one-off is removed. */
async function completeDeadline(fd: FormData) {
  const user = await requireUser();
  const d = await db.deadline.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId } });
  if (!d) return;
  if (d.repeat === "none") await db.deadline.delete({ where: { id: d.id } });
  else await db.deadline.update({ where: { id: d.id }, data: { dueDate: nextDue(d.dueDate, d.repeat), lastRemindedAt: null } });
  revalidatePath("/deadlines");
  revalidatePath("/dashboard");
}

async function deleteDeadline(fd: FormData) {
  const user = await requireUser();
  await db.deadline.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath("/deadlines");
}

/** Adds the usual tax dates that aren't on the list yet. */
async function addUsualDeadlines() {
  const user = await requireUser();
  const have = new Set((await db.deadline.findMany({ where: { studioId: user.studioId }, select: { title: true } })).map((d) => d.title));
  const add = usualDeadlines().filter((d) => !have.has(d.title));
  if (add.length) await db.deadline.createMany({ data: add.map((d) => ({ ...d, studioId: user.studioId, repeat: "yearly", remindDays: 7 })) });
  revalidatePath("/deadlines");
}

// Thrown errors show as a message on the page instead of a crash screen.
const saveDeadlineAction = safe(saveDeadline);
const completeDeadlineAction = safe(completeDeadline);
const deleteDeadlineAction = safe(deleteDeadline);
const addUsualDeadlinesAction = safe(addUsualDeadlines);
export { saveDeadlineAction as saveDeadline, completeDeadlineAction as completeDeadline, deleteDeadlineAction as deleteDeadline, addUsualDeadlinesAction as addUsualDeadlines };
