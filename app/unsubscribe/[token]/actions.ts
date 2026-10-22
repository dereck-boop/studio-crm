"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { req } from "@/lib/form";
import { readUnsubscribe } from "@/lib/newsletter";

export async function unsubscribe(fd: FormData) {
  const token = req(fd, "token");
  const id = readUnsubscribe(token);
  if (id) await db.contact.updateMany({ where: { id, unsubscribedAt: null }, data: { unsubscribedAt: new Date() } });
  revalidatePath(`/unsubscribe/${token}`);
}

export async function resubscribe(fd: FormData) {
  const token = req(fd, "token");
  const id = readUnsubscribe(token);
  if (id) await db.contact.update({ where: { id }, data: { unsubscribedAt: null } });
  revalidatePath(`/unsubscribe/${token}`);
}
