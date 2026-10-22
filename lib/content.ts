import { addDays, startOfWeek } from "date-fns";
import { db } from "./db";
import { inTz } from "./format";

export const PLATFORMS = ["Instagram", "TikTok", "YouTube", "Facebook", "Substack", "Email"] as const;
export const FORMATS = ["Reel", "Carousel", "Photo", "Story", "TikTok", "Short", "Video", "Substack post", "Newsletter"];
export const POST_STATUSES = {
  IDEA: { label: "Idea", tone: "gray" },
  DRAFTING: { label: "Drafting", tone: "blue" },
  READY: { label: "Ready", tone: "purple" },
  SCHEDULED: { label: "Scheduled", tone: "amber" },
  POSTED: { label: "Posted", tone: "green" },
} as const;
export type PostStatus = keyof typeof POST_STATUSES;

/** Starter themes, shown until the studio sets its own in Growth settings. */
export const DEFAULT_PILLARS = ["Before / after", "Behind the session", "Client wins", "Tips and how-to", "Gear and the room"];

/** Ideas to get the bank going: each one works for any studio and turns into a short video easily. */
export const STARTER_IDEAS: { title: string; pillar: string; format: string }[] = [
  { title: "Raw vocal vs. finished mix, 10 seconds each", pillar: "Before / after", format: "Reel" },
  { title: "What a day in the studio actually looks like (time-lapse)", pillar: "Behind the session", format: "Reel" },
  { title: "3 things to bring to your first session", pillar: "Tips and how-to", format: "Carousel" },
  { title: "The mic I use on almost every vocal, and why", pillar: "Gear and the room", format: "Short" },
  { title: "Client release day: the song and what we did on it", pillar: "Client wins", format: "Reel" },
  { title: "One mixing trick that fixes muddy low end", pillar: "Tips and how-to", format: "TikTok" },
  { title: "How to get a demo ready for mixing (checklist)", pillar: "Tips and how-to", format: "Carousel" },
  { title: "Room tour in 30 seconds", pillar: "Gear and the room", format: "Reel" },
];

export const pillarsOf = (s: { contentPillars: string[] | null }) => (s.contentPillars?.length ? s.contentPillars : DEFAULT_PILLARS);

/** Posts per week the studio is aiming for, by platform. */
export function targetsOf(s: { contentTargets: unknown }): Record<string, number> {
  const t = s.contentTargets;
  if (!t || typeof t !== "object") return {};
  return Object.fromEntries(Object.entries(t as Record<string, unknown>).map(([k, v]) => [k, Number(v) || 0]).filter(([, v]) => (v as number) > 0));
}

/** Monday-start week in studio time. */
export const weekStart = (d: Date) => startOfWeek(inTz(d), { weekStartsOn: 1 });

/** This week's posts against the weekly targets: per platform, how many are posted or planned. */
export async function weekProgress(studio: { id: string; contentTargets: unknown }) {
  const start = weekStart(new Date());
  const end = addDays(start, 7);
  const posts = await db.contentPost.findMany({
    where: { studioId: studio.id, OR: [{ postedAt: { gte: start, lt: end } }, { status: { not: "POSTED" }, scheduledAt: { gte: start, lt: end } }] },
    select: { platforms: true, status: true },
  });
  const targets = targetsOf(studio);
  return Object.entries(targets).map(([platform, target]) => {
    const mine = posts.filter((p) => (p.platforms ?? []).includes(platform));
    return { platform, target, posted: mine.filter((p) => p.status === "POSTED").length, planned: mine.filter((p) => p.status !== "POSTED").length };
  });
}
