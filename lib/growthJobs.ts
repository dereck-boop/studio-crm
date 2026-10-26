import { addDays } from "date-fns";
import { db } from "./db";
import { notifyStudio } from "./email";
import { fmtDate, inTz, money } from "./format";
import { appUrl } from "./stripe";
import { instagramFollowers, instagramPostStats, instagramPublish, youtubeSubscribers, youtubeVideoStats } from "./social";
import { lateSources } from "./royalties";
import { monthProgress } from "./goals";
import { byPlatform, conversionReport } from "./links";

/**
 * The growth part of the daily job: social stats, today's posts, release steps and the Monday
 * summary. Like adminJobs, each step is independent and never throws.
 */
export async function growthJobs(today: Date) {
  const out: Record<string, number> = {};
  const step = async (name: string, fn: () => Promise<number>) => {
    try { out[name] = await fn(); } catch (e) { console.error(`daily job ${name} failed`, e); out[name] = -1; }
  };
  await step("followerCountsSaved", () => saveFollowerCounts(today));
  await step("postStatsUpdated", () => updatePostStats());
  await step("instagramPostsFinished", () => finishInstagramPosts());
  await step("contentDigests", () => contentDigest(today));
  await step("weeklySummaries", () => weeklySummaries(today));
  return out;
}

async function saveFollowerCounts(today: Date) {
  const studios = await db.studio.findMany({ where: { OR: [{ instagramToken: { not: null } }, { youtubeRefreshToken: { not: null } }] }, select: { id: true, instagramToken: true, youtubeRefreshToken: true } });
  let n = 0;
  for (const s of studios) {
    const counts: [string, number | null][] = [];
    if (s.instagramToken) counts.push(["Instagram", await instagramFollowers(s.id).catch(() => null)]);
    if (s.youtubeRefreshToken) counts.push(["YouTube", await youtubeSubscribers(s.id).catch(() => null)]);
    for (const [platform, count] of counts) {
      if (count == null) continue;
      if (await db.followerCount.findFirst({ where: { studioId: s.id, peerId: null, platform, date: { gte: today } } })) continue;
      await db.followerCount.create({ data: { studioId: s.id, platform, date: new Date(), count, source: "api" } });
      n++;
    }
  }
  return n;
}

/** Stats for posts made in the last 30 days that are linked to an Instagram post or YouTube video. */
async function updatePostStats() {
  const posts = await db.contentPost.findMany({
    where: { status: "POSTED", postedAt: { gte: addDays(new Date(), -30) }, OR: [{ igMediaId: { not: null } }, { ytVideoId: { not: null } }] },
    select: { id: true, studioId: true, igMediaId: true, ytVideoId: true },
  });
  let n = 0;
  for (const p of posts) {
    if (p.igMediaId) {
      const s = await instagramPostStats(p.studioId, p.igMediaId).catch(() => null);
      if (s) { await db.postStat.create({ data: { postId: p.id, platform: "Instagram", source: "instagram", ...s } }); n++; }
    }
    if (p.ytVideoId) {
      const s = await youtubeVideoStats(p.studioId, p.ytVideoId).catch(() => null);
      if (s) { await db.postStat.create({ data: { postId: p.id, platform: "YouTube", source: "youtube", ...s } }); n++; }
    }
    await db.contentPost.update({ where: { id: p.id }, data: { statsUpdatedAt: new Date() } });
  }
  return n;
}

/** Reels that Instagram was still processing when "Post to Instagram" was clicked. */
async function finishInstagramPosts() {
  const posts = await db.contentPost.findMany({ where: { schedulerId: { startsWith: "ig:" }, igMediaId: null } });
  let n = 0;
  for (const p of posts) {
    try {
      const r = await instagramPublish(p.studioId, p.mediaUrl ?? "", "", p.schedulerId!.slice(3));
      if ("mediaId" in r) {
        const urls = { ...((p.postUrls as Record<string, string>) ?? {}), ...(r.url ? { Instagram: r.url } : {}) };
        await db.contentPost.update({ where: { id: p.id }, data: { igMediaId: r.mediaId, schedulerId: null, publishError: null, status: "POSTED", postedAt: new Date(), postUrls: urls } });
        n++;
      }
    } catch (e) {
      await db.contentPost.update({ where: { id: p.id }, data: { schedulerId: null, publishError: (e as Error).message } });
    }
  }
  return n;
}

/**
 * Each morning, one email to the studio: posts planned for today (with the caption ready to copy),
 * release steps due, and sync pitches to follow up. Nothing is sent on a day with nothing on it.
 */
async function contentDigest(today: Date) {
  const tomorrow = addDays(today, 1);
  const studios = await db.studio.findMany({ select: { id: true } });
  let n = 0;
  for (const { id } of studios) {
    const [posts, steps, pitches] = await Promise.all([
      db.contentPost.findMany({ where: { studioId: id, status: { in: ["IDEA", "DRAFTING", "READY", "SCHEDULED"] }, remindedAt: null, scheduledAt: { gte: today, lt: tomorrow } }, include: { link: true }, orderBy: { scheduledAt: "asc" } }),
      db.releaseStep.findMany({ where: { doneAt: null, dueDate: { lt: tomorrow }, release: { studioId: id, releaseDate: { gte: addDays(today, -60) } } }, include: { release: true }, orderBy: { dueDate: "asc" } }),
      db.syncPitch.findMany({ where: { studioId: id, status: { in: ["Pitched", "Shortlisted"] }, followUpAt: { gte: today, lt: tomorrow } } }),
    ]);
    if (!posts.length && !steps.filter((s) => s.dueDate >= today).length && !pitches.length) continue;
    const parts: string[] = [];
    if (posts.length) {
      parts.push(`POSTS FOR TODAY\n\n${posts.map((p) => [
        `• ${p.title} (${(p.platforms ?? []).join(", ") || "no platform"})${p.status !== "READY" && p.status !== "SCHEDULED" ? ` [still ${p.status.toLowerCase()}]` : ""}`,
        p.hook && `Hook: ${p.hook}`,
        p.caption && `Caption:\n${p.caption}${p.hashtags ? `\n\n${p.hashtags}` : ""}`,
        p.link && `Link: ${appUrl()}/go/${p.link.slug}`,
        p.mediaUrl && `Media: ${p.mediaUrl}`,
        `Open: ${appUrl()}/content/${p.id}`,
      ].filter(Boolean).join("\n")).join("\n\n")}`);
    }
    if (steps.length) parts.push(`RELEASE STEPS DUE\n\n${steps.map((s) => `• ${s.release.title}: ${s.title} (${s.dueDate < today ? `was due ${fmtDate(s.dueDate)}` : "today"})\n  ${appUrl()}/releases/${s.releaseId}`).join("\n")}`);
    if (pitches.length) parts.push(`SYNC PITCHES TO FOLLOW UP\n\n${pitches.map((p) => `• ${p.target}${p.outlet ? ` (${p.outlet})` : ""}: ${p.songTitle ?? "pitch"}`).join("\n")}\n${appUrl()}/sync`);
    const r = await notifyStudio(id, posts.length ? `Today: ${posts.length} post${posts.length > 1 ? "s" : ""} to go out` : "Today's release and pitch to-dos", parts.join("\n\n\n"));
    // Marked even if email isn't set up, so the same post isn't in tomorrow's email too.
    if (posts.length) await db.contentPost.updateMany({ where: { id: { in: posts.map((p) => p.id) } }, data: { remindedAt: new Date() } });
    if (r.sent) n++;
  }
  return n;
}

/** Mondays: last week's money, bookings, content and what converted, plus goals for the month so far. */
async function weeklySummaries(today: Date) {
  if (inTz(today).getDay() !== 1) return 0;
  const studios = await db.studio.findMany({ where: { weeklySummary: true } });
  const weekAgo = addDays(today, -7);
  let n = 0;
  for (const s of studios) {
    if (s.lastWeeklySummaryAt && Date.now() - s.lastWeeklySummaryAt.getTime() < 5 * 864e5) continue;
    const [paid, other, booked, upcoming, posted, requests, leads, late, links, goals] = await Promise.all([
      db.payment.aggregate({ where: { studioId: s.id, receivedAt: { gte: weekAgo, lt: today } }, _sum: { amount: true, refundedAmount: true } }),
      db.incomeEntry.aggregate({ where: { studioId: s.id, date: { gte: weekAgo, lt: today } }, _sum: { amount: true } }),
      db.booking.count({ where: { studioId: s.id, status: { in: ["CONFIRMED", "COMPLETED"] }, startsAt: { gte: weekAgo, lt: today } } }),
      db.booking.count({ where: { studioId: s.id, status: { in: ["CONFIRMED", "HOLD"] }, startsAt: { gte: today, lt: addDays(today, 14) } } }),
      db.contentPost.count({ where: { studioId: s.id, status: "POSTED", postedAt: { gte: weekAgo, lt: today } } }),
      db.booking.count({ where: { studioId: s.id, status: "REQUESTED", createdAt: { gte: weekAgo, lt: today } } }),
      db.lead.count({ where: { studioId: s.id, createdAt: { gte: weekAgo, lt: today } } }),
      lateSources(s.id),
      conversionReport(s.id),
      monthProgress(s),
    ]);
    const top = byPlatform(links).filter((p) => p.requests || p.leads).slice(0, 3);
    const lines = [
      `Last week at ${s.name}:`,
      `• Money in: ${money((paid._sum.amount ?? 0) - (paid._sum.refundedAmount ?? 0) + (other._sum.amount ?? 0))}`,
      `• Sessions: ${booked} (and ${upcoming} booked or on hold in the next two weeks)`,
      `• New booking requests: ${requests}, new leads: ${leads}`,
      `• Posts out: ${posted}`,
      top.length ? `\nWhere requests came from (all time): ${top.map((p) => `${p.platform} ${p.requests + p.leads}`).join(", ")}` : "",
      goals.rows.length ? `\nThis month so far:\n${goals.rows.map((g) => `• ${g.label}: ${"money" in g && g.money ? money(g.actual) : g.actual} of ${"money" in g && g.money ? money(g.target) : g.target}`).join("\n")}` : "",
      late.length ? `\nPayouts that look late:\n${late.map((l) => `• ${l.name} (last ${l.last ? fmtDate(l.last) : "never"})`).join("\n")}` : "",
      `\n${appUrl()}/goals`,
    ].filter(Boolean);
    const r = await notifyStudio(s.id, `Your week: ${money((paid._sum.amount ?? 0) - (paid._sum.refundedAmount ?? 0) + (other._sum.amount ?? 0))} in, ${requests + leads} new inquiries`, lines.join("\n"));
    await db.studio.update({ where: { id: s.id }, data: { lastWeeklySummaryAt: new Date() } });
    if (r.sent) n++;
  }
  return n;
}
