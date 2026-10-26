"use server";
import { safe } from "@/lib/safeAction";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { req } from "@/lib/form";
import { readUnsubscribe } from "@/lib/newsletter";

async function unsubscribe(fd: FormData) {
  const token = req(fd, "token");
  const id = readUnsubscribe(token);
  if (id) await db.contact.updateMany({ where: { id, unsubscribedAt: null }, data: { unsubscribedAt: new Date() } });
  revalidatePath(`/unsubscribe/${token}`);
}

async function resubscribe(fd: FormData) {
  const token = req(fd, "token");
  const id = readUnsubscribe(token);
  if (id) await db.contact.update({ where: { id }, data: { unsubscribedAt: null } });
  revalidatePath(`/unsubscribe/${token}`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const unsubscribeAction = safe(unsubscribe);
const resubscribeAction = safe(resubscribe);
export { unsubscribeAction as unsubscribe, resubscribeAction as resubscribe };
