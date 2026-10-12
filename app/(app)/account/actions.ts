"use server";
import { db } from "@/lib/db";
import { hashPassword, requireUser, verifyPassword } from "@/lib/auth";

export async function changePassword(_: string | null, fd: FormData) {
  const user = await requireUser();
  const current = String(fd.get("current") ?? "");
  const next = String(fd.get("next") ?? "");
  if (!(await verifyPassword(current, user.passwordHash))) return "Current password is incorrect.";
  if (next.length < 10) return "Use a new password of at least 10 characters.";
  if (next !== String(fd.get("confirm") ?? "")) return "New passwords don't match.";
  await db.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(next) } });
  return "Password updated.";
}
