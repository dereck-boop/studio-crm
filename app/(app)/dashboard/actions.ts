"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { req } from "@/lib/form";

export async function postMessage(fd: FormData) {
  const user = await requireUser();
  await db.boardMessage.create({ data: { studioId: user.studioId, userId: user.id, body: req(fd, "body", "Message") } });
  revalidatePath("/dashboard");
}
