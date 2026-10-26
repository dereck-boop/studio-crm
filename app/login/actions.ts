"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { createSession, destroySession, endTwoStep, pendingTwoStep, startTwoStep, verifyPassword } from "@/lib/auth";
import { checkCode, openSecret, useRecoveryCode } from "@/lib/totp";

async function login(_: string | null, fd: FormData) {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  const user = await db.user.findUnique({ where: { email } });
  if (!user || !user.active || !(await verifyPassword(password, user.passwordHash))) {
    return "Email or password is incorrect.";
  }
  if (user.totpEnabledAt && user.totpSecret) {
    await startTwoStep(user.id);
    redirect("/login/verify");
  }
  await createSession({ userId: user.id, studioId: user.studioId, role: user.role });
  redirect("/dashboard");
}

/** Second step: the 6-digit code from the authenticator app, or one of the backup codes. */
async function verifyTwoStep(_: string | null, fd: FormData) {
  const pending = await pendingTwoStep();
  if (!pending) redirect("/login");
  const user = await db.user.findUnique({ where: { id: pending.userId } });
  if (!user || !user.active || !user.totpSecret) redirect("/login");
  const code = String(fd.get("code") ?? "").trim();
  let ok = checkCode(openSecret(user.totpSecret), code);
  if (!ok && code.replace(/[\s-]/g, "").length === 8) {
    const left = await useRecoveryCode(user.recoveryCodes, code);
    if (left) {
      await db.user.update({ where: { id: user.id }, data: { recoveryCodes: left } });
      ok = true;
    }
  }
  if (!ok) {
    if (pending.tries >= 4) {
      await endTwoStep();
      redirect("/login");
    }
    await startTwoStep(user.id, pending.tries + 1);
    return "That code didn't work. Check your app and try the newest code.";
  }
  await endTwoStep();
  await createSession({ userId: user.id, studioId: user.studioId, role: user.role });
  redirect("/dashboard");
}

async function logout() {
  await destroySession();
  redirect("/login");
}

// Thrown errors show as a message on the page instead of a crash screen.
const loginAction = safe(login);
const verifyTwoStepAction = safe(verifyTwoStep);
const logoutAction = safe(logout);
export { loginAction as login, verifyTwoStepAction as verifyTwoStep, logoutAction as logout };
