"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { req } from "@/lib/form";
import { fillStripeFees } from "@/lib/stripeFees";

/** Record (or clear) that a person the studio pays has handed over their W-9. */
export async function setW9(fd: FormData) {
  const user = await requireUser();
  await db.contact.updateMany({ where: { id: req(fd, "id"), studioId: user.studioId }, data: { w9ReceivedAt: fd.get("clear") ? null : new Date() } });
  revalidatePath("/reports/tax");
}

/** Look up Stripe's fee on older card payments that don't have it yet. */
export async function fetchCardFees() {
  const user = await requireUser();
  await fillStripeFees(user.studioId, 300);
  revalidatePath("/reports/tax");
}
