"use server";
import { safe } from "@/lib/safeAction";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { req } from "@/lib/form";
import { fillStripeFees } from "@/lib/stripeFees";

/** Record (or clear) that a person the studio pays has handed over their W-9. */
async function setW9(fd: FormData) {
  const user = await requireRole("ADMIN");
  await db.contact.updateMany({ where: { id: req(fd, "id"), studioId: user.studioId }, data: { w9ReceivedAt: fd.get("clear") ? null : new Date() } });
  revalidatePath("/reports/tax");
}

/** Look up Stripe's fee on older card payments that don't have it yet. */
async function fetchCardFees() {
  const user = await requireRole("ADMIN");
  await fillStripeFees(user.studioId, 300);
  revalidatePath("/reports/tax");
}

// Thrown errors show as a message on the page instead of a crash screen.
const setW9Action = safe(setW9);
const fetchCardFeesAction = safe(fetchCardFees);
export { setW9Action as setW9, fetchCardFeesAction as fetchCardFees };
