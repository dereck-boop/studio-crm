"use server";
import { safe } from "@/lib/safeAction";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { req } from "@/lib/form";

async function postMessage(fd: FormData) {
  const user = await requireUser();
  await db.boardMessage.create({ data: { studioId: user.studioId, userId: user.id, body: req(fd, "body", "Message") } });
  revalidatePath("/dashboard");
}

// Thrown errors show as a message on the page instead of a crash screen.
const postMessageAction = safe(postMessage);
export { postMessageAction as postMessage };
