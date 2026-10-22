import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { SignJWT, jwtVerify } from "jose";
import bcrypt from "bcryptjs";
import type { Role } from "@prisma/client";
import { db } from "./db";

const COOKIE = "studio_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secret() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set to at least 32 characters");
  return new TextEncoder().encode(s);
}

export type Session = { userId: string; studioId: string; role: Role };

export async function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

export async function verifyPassword(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}

export async function createSession(s: Session) {
  const token = await new SignJWT(s)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secret());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function destroySession() {
  (await cookies()).delete(COOKIE);
}

export async function getSession(): Promise<Session | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    return payload as unknown as Session;
  } catch {
    return null;
  }
}

/** Current signed-in user, or redirect to /login. Use in every app page and action. */
export async function requireUser() {
  const session = await getSession();
  if (!session) redirect("/login");
  const user = await db.user.findUnique({
    where: { id: session.userId },
    include: { studio: true },
  });
  if (!user || !user.active) redirect("/login");
  return user;
}

const RANK: Record<Role, number> = { OWNER: 4, ADMIN: 3, ENGINEER: 2, ASSISTANT: 1 };

export async function requireRole(min: Role) {
  const user = await requireUser();
  if (RANK[user.role] < RANK[min]) throw new Error("You don't have permission to do that.");
  return user;
}

// Two-step login: after the password, a short-lived "half signed in" cookie, signed with a
// different key so it can never pass as a real session.
const PENDING = "studio_2fa";
const pendingKey = () => new Uint8Array([...secret(), ...new TextEncoder().encode(":two-step")]);

export async function startTwoStep(userId: string, tries = 0) {
  const token = await new SignJWT({ userId, tries }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("10m").sign(pendingKey());
  (await cookies()).set(PENDING, token, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/login", maxAge: 600 });
}

export async function pendingTwoStep(): Promise<{ userId: string; tries: number } | null> {
  const token = (await cookies()).get(PENDING)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, pendingKey());
    return { userId: String(payload.userId), tries: Number(payload.tries) || 0 };
  } catch {
    return null;
  }
}

export async function endTwoStep() {
  (await cookies()).delete({ name: PENDING, path: "/login" });
}
