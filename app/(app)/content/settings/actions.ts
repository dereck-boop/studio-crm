"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { int, str } from "@/lib/form";
import { toCents } from "@/lib/format";
import { PLATFORMS } from "@/lib/content";
import { GOAL_FIELDS } from "@/lib/goals";

export async function saveGrowthSettings(fd: FormData) {
  const user = await requireRole("ADMIN");
  const pillars = (str(fd, "contentPillars") ?? "").split("\n").map((s) => s.trim()).filter(Boolean).slice(0, 8);
  const targets = Object.fromEntries(PLATFORMS.map((p) => [p, Math.min(Math.max(int(fd, `target_${p}`) ?? 0, 0), 50)]).filter(([, n]) => (n as number) > 0));
  await db.studio.update({
    where: { id: user.studioId },
    data: {
      brandVoice: str(fd, "brandVoice"),
      contentPillars: pillars,
      contentTargets: targets,
      referralReward: Math.max(0, toCents(fd.get("referralReward")) ?? 0),
      weeklySummary: fd.get("weeklySummary") !== null,
      bioIntro: str(fd, "bioIntro"),
      portfolioIntro: str(fd, "portfolioIntro"),
      beatStoreIntro: str(fd, "beatStoreIntro"),
    },
  });
  revalidatePath("/content/settings");
  revalidatePath("/content");
}

export async function saveGoals(fd: FormData) {
  const user = await requireRole("ADMIN");
  const goals = Object.fromEntries(GOAL_FIELDS.map((f) => [f.key, "money" in f && f.money ? toCents(fd.get(f.key)) ?? 0 : int(fd, f.key) ?? 0]).filter(([, v]) => (v as number) > 0));
  await db.studio.update({ where: { id: user.studioId }, data: { goals } });
  revalidatePath("/goals");
  revalidatePath("/dashboard");
}

export async function disconnectInstagram() {
  const user = await requireRole("OWNER");
  await db.studio.update({ where: { id: user.studioId }, data: { instagramToken: null, instagramUserId: null, instagramUsername: null, instagramTokenAt: null } });
  revalidatePath("/content/settings");
}

export async function disconnectYouTube() {
  const user = await requireRole("OWNER");
  await db.studio.update({ where: { id: user.studioId }, data: { youtubeRefreshToken: null, youtubeChannelId: null, youtubeChannelTitle: null } });
  revalidatePath("/content/settings");
}
