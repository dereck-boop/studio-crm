"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { date, int, req, str } from "@/lib/form";

type Parent = "leadId" | "contactId" | "artistId" | "companyId" | "projectId";
const PARENTS: Parent[] = ["leadId", "contactId", "artistId", "companyId", "projectId"];

function parentFrom(fd: FormData) {
  const out: Partial<Record<Parent, string>> = {};
  for (const p of PARENTS) {
    const v = str(fd, p);
    if (v) out[p] = v;
  }
  return out;
}

export async function addNote(fd: FormData) {
  const user = await requireUser();
  await db.note.create({
    data: {
      studioId: user.studioId,
      userId: user.id,
      kind: str(fd, "kind") ?? "note",
      body: req(fd, "body", "Note"),
      ...parentFrom(fd),
    },
  });
  revalidatePath(req(fd, "path"));
}

export async function deleteNote(fd: FormData) {
  const user = await requireUser();
  await db.note.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath(req(fd, "path"));
}

export async function addTask(fd: FormData) {
  const user = await requireUser();
  const p = parentFrom(fd);
  await db.task.create({
    data: {
      studioId: user.studioId,
      title: req(fd, "title", "Title"),
      dueDate: date(fd, "dueDate"),
      remindAt: date(fd, "remindAt"),
      priority: int(fd, "priority") ?? 2,
      assigneeId: str(fd, "assigneeId") ?? user.id,
      createdById: user.id,
      leadId: p.leadId,
      contactId: p.contactId,
      projectId: p.projectId,
      milestoneId: str(fd, "milestoneId"),
    },
  });
  revalidatePath(str(fd, "path") ?? "/tasks");
}

export async function toggleTask(fd: FormData) {
  const user = await requireUser();
  const task = await db.task.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId } });
  if (!task) return;
  const done = task.status !== "DONE";
  await db.task.update({
    where: { id: task.id },
    data: { status: done ? "DONE" : "TODO", completedAt: done ? new Date() : null },
  });
  revalidatePath(str(fd, "path") ?? "/tasks");
}

export async function deleteTask(fd: FormData) {
  const user = await requireUser();
  await db.task.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath(str(fd, "path") ?? "/tasks");
}
