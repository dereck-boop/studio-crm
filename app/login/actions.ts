"use server";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, destroySession, verifyPassword } from "@/lib/auth";

export async function login(_: string | null, fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.active || !(await verifyPassword(password, user.passwordHash))) {
    return "Email or password is incorrect.";
  }
  await createSession({ userId: user.id, studioId: user.studioId, role: user.role });
  redirect("/dashboard");
}

export async function logout() {
  await destroySession();
  redirect("/login");
}
