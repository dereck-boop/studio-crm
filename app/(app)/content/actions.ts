"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole, requireUser } from "@/lib/auth";
import { date, int, req, str } from "@/lib/form";
import { fmtDate, fullName, parseLocal } from "@/lib/format";
import { PLATFORMS, POST_STATUSES, pillarsOf, STARTER_IDEAS, type PostStatus } from "@/lib/content";
import { draftPost, suggestIdeas } from "@/lib/ai";
import { byPlatform, conversionReport, ensurePostLink, shortUrl } from "@/lib/links";
import { instagramPublish, instagramRecentMedia, instagramShortcode, schedulerConfigured, schedulerPost, youtubeId } from "@/lib/social";
import { appUrl } from "@/lib/stripe";

const back = (path: string, kind: "msg" | "error", text: string) => redirect(`${path}${path.includes("?") ? "&" : "?"}${kind}=${encodeURIComponent(text)}`);
const bookingUrl = (slug: string) => `${appUrl()}/book/${slug}`;

async function own(studioId: string, id: string) {
  const p = await db.contentPost.findFirst({ where: { id, studioId } });
  if (!p) throw new Error("Post not found");
  return p;
}

const platformsFrom = (fd: FormData) => fd.getAll("platforms").map(String).filter((p) => (PLATFORMS as readonly string[]).includes(p));

/** Quick add from the idea bank (title, theme, format). */
async function addIdea(fd: FormData) {
  const user = await requireUser();
  const scheduledAt = date(fd, "scheduledAt");
  await db.contentPost.create({
    data: {
      studioId: user.studioId,
      title: req(fd, "title", "Idea"),
      pillar: str(fd, "pillar"),
      format: str(fd, "format"),
      platforms: platformsFrom(fd).length ? platformsFrom(fd) : ["Instagram"],
      notes: str(fd, "notes"),
      scheduledAt,
      status: scheduledAt ? "DRAFTING" : "IDEA",
    },
  });
  revalidatePath("/content");
}

async function addStarterIdeas() {
  const user = await requireUser();
  await db.contentPost.createMany({ data: STARTER_IDEAS.map((i) => ({ ...i, studioId: user.studioId, platforms: ["Instagram", "TikTok"], status: "IDEA" })) });
  revalidatePath("/content");
}

/** A post started from real work: a project, song, release or booking, so the AI has facts to use. */
async function startPostFrom(fd: FormData) {
  const user = await requireUser();
  const projectId = str(fd, "projectId");
  const trackId = str(fd, "trackId");
  const project = projectId ? await db.project.findFirst({ where: { id: projectId, studioId: user.studioId }, include: { artist: true, client: true } }) : null;
  const track = trackId ? await db.track.findFirst({ where: { id: trackId, project: { studioId: user.studioId } }, include: { project: { include: { artist: true, client: true } } } }) : null;
  const p = project ?? track?.project ?? null;
  const who = p?.artist?.name ?? (p?.client ? fullName(p.client) : null);
  const post = await db.contentPost.create({
    data: {
      studioId: user.studioId,
      title: str(fd, "title") ?? (track ? `"${track.title}"${who ? ` by ${who}` : ""}: before / after` : `${p?.name ?? "New post"}${who ? ` with ${who}` : ""}`),
      pillar: str(fd, "pillar") ?? "Client wins",
      format: "Reel",
      platforms: ["Instagram", "TikTok"],
      status: "IDEA",
      projectId: p?.id,
      trackId: track?.id,
      artistId: p?.artistId,
      contactId: p?.clientId,
    },
  });
  redirect(`/content/${post.id}`);
}

async function savePost(fd: FormData) {
  const user = await requireUser();
  const p = await own(user.studioId, req(fd, "id"));
  const status = (str(fd, "status") ?? p.status) as PostStatus;
  const urls: Record<string, string> = {};
  for (const pl of PLATFORMS) {
    const v = str(fd, `url_${pl}`);
    if (v) urls[pl] = v;
  }
  // Linking a live post: the YouTube id comes from the link; the Instagram id is looked up from recent media.
  let igMediaId = p.igMediaId;
  const code = urls.Instagram ? instagramShortcode(urls.Instagram) : null;
  if (code && !igMediaId) igMediaId = (await instagramRecentMedia(user.studioId).catch(() => [])).find((m) => m.permalink.includes(code))?.id ?? null;
  const ytVideoId = urls.YouTube ? youtubeId(urls.YouTube) : null;
  const posted = status === "POSTED";
  await db.contentPost.update({
    where: { id: p.id },
    data: {
      title: req(fd, "title", "Title"),
      pillar: str(fd, "pillar"),
      format: str(fd, "format"),
      platforms: platformsFrom(fd),
      status: status in POST_STATUSES ? status : p.status,
      scheduledAt: date(fd, "scheduledAt"),
      postedAt: posted ? p.postedAt ?? date(fd, "scheduledAt") ?? new Date() : null,
      hook: str(fd, "hook"),
      caption: str(fd, "caption"),
      hashtags: str(fd, "hashtags"),
      script: str(fd, "script"),
      notes: str(fd, "notes"),
      mediaUrl: str(fd, "mediaUrl"),
      artistOk: fd.get("artistOk") !== null,
      projectId: str(fd, "projectId"),
      artistId: str(fd, "artistId"),
      postUrls: Object.keys(urls).length ? urls : undefined,
      igMediaId,
      ytVideoId: ytVideoId ?? p.ytVideoId,
      remindedAt: p.scheduledAt?.getTime() === date(fd, "scheduledAt")?.getTime() ? p.remindedAt : null,
    },
  });
  revalidatePath(`/content/${p.id}`);
  revalidatePath("/content");
}

async function setPostStatus(fd: FormData) {
  const user = await requireUser();
  const p = await own(user.studioId, req(fd, "id"));
  const status = req(fd, "status") as PostStatus;
  if (!(status in POST_STATUSES)) return;
  await db.contentPost.update({ where: { id: p.id }, data: { status, postedAt: status === "POSTED" ? p.postedAt ?? new Date() : null } });
  revalidatePath("/content");
}

/** Drag-free scheduling from the board: pick a day. */
async function schedulePost(fd: FormData) {
  const user = await requireUser();
  const p = await own(user.studioId, req(fd, "id"));
  const day = str(fd, "day");
  await db.contentPost.update({ where: { id: p.id }, data: { scheduledAt: day ? parseLocal(`${day}T12:00`) : null, remindedAt: null, status: p.status === "IDEA" && day ? "DRAFTING" : p.status } });
  revalidatePath("/content");
}

async function deletePost(fd: FormData) {
  const user = await requireUser();
  const p = await own(user.studioId, req(fd, "id"));
  await db.contentPost.delete({ where: { id: p.id } });
  redirect("/content");
}

/** Facts from the studio's records the AI can use: the project, songs, artist and credits. */
async function postContext(postId: string) {
  const p = await db.contentPost.findUniqueOrThrow({
    where: { id: postId },
    include: { project: { include: { tracks: { include: { credits: true } } } }, artist: true, track: { include: { credits: true } }, release: true },
  });
  const lines: string[] = [];
  if (p.artist) lines.push(`Artist: ${p.artist.name}${p.artist.genre ? ` (${p.artist.genre})` : ""}${p.artistOk ? " — agreed to be featured and tagged" : " — not confirmed they want to be named; keep it general"}`);
  if (p.project) lines.push(`Project: ${p.project.name}${p.project.type ? ` (${p.project.type})` : ""}`);
  const tracks = p.track ? [p.track] : p.project?.tracks ?? [];
  for (const t of tracks.slice(0, 6)) lines.push(`Song: "${t.title}"${t.bpm ? `, ${t.bpm} BPM` : ""}${t.key ? `, ${t.key}` : ""}; stage ${t.stage}${t.credits.length ? `; credits: ${t.credits.map((c) => `${c.role} ${c.name}`).join(", ")}` : ""}`);
  if (p.release) lines.push(`Release: ${p.release.title} (${p.release.type}) out ${fmtDate(p.release.releaseDate)}${p.release.presaveUrl ? `, pre-save ${p.release.presaveUrl}` : ""}`);
  return lines.join("\n");
}

async function aiDraft(fd: FormData) {
  const user = await requireUser();
  const p = await own(user.studioId, req(fd, "id"));
  const path = `/content/${p.id}`;
  let draft;
  try {
    const link = await ensurePostLink(p, user.studio.slug);
    draft = await draftPost(user.studio, shortUrl(link.slug), { ...p, platforms: p.platforms ?? [], context: await postContext(p.id) });
  } catch (e) {
    back(path, "error", (e as Error).message);
  }
  const [hook, ...alts] = draft!.hooks;
  await db.contentPost.update({
    where: { id: p.id },
    data: {
      hook: hook ?? p.hook,
      caption: draft!.caption,
      hashtags: draft!.hashtags,
      script: draft!.script,
      notes: [p.notes, alts.length ? `Other hooks:\n${alts.map((h) => `• ${h}`).join("\n")}` : ""].filter(Boolean).join("\n\n") || null,
      status: p.status === "IDEA" ? "DRAFTING" : p.status,
    },
  });
  back(path, "msg", "Draft written. Edit anything before it goes out.");
}

async function aiIdeas() {
  const user = await requireUser();
  let ideas;
  try {
    const projects = await db.project.findMany({
      where: { studioId: user.studioId, updatedAt: { gte: new Date(Date.now() - 120 * 864e5) } },
      include: { artist: true, tracks: { select: { title: true, stage: true } } },
      orderBy: { updatedAt: "desc" },
      take: 10,
    });
    const work = projects.map((p) => `• ${p.name}${p.type ? ` (${p.type})` : ""}${p.artist ? ` for ${p.artist.name}${p.artist.genre ? `, ${p.artist.genre}` : ""}` : ""}: ${p.tracks.map((t) => `"${t.title}" (${t.stage})`).join(", ")}`).join("\n");
    const conv = byPlatform(await conversionReport(user.studioId)).filter((r) => r.requests || r.leads).map((r) => `• ${r.platform}: ${r.clicks} clicks, ${r.requests + r.leads} inquiries`).join("\n");
    ideas = await suggestIdeas(user.studio, bookingUrl(user.studio.slug), pillarsOf(user.studio), work, conv);
  } catch (e) {
    back("/content?view=ideas", "error", (e as Error).message);
  }
  await db.contentPost.createMany({ data: ideas!.map((i) => ({ studioId: user.studioId, title: i.title, pillar: i.pillar, format: i.format, notes: i.why, platforms: ["Instagram", "TikTok"], status: "IDEA" })) });
  back("/content?view=ideas", "msg", `${ideas!.length} new ideas added to the bank.`);
}

async function makePostLink(fd: FormData) {
  const user = await requireUser();
  const p = await own(user.studioId, req(fd, "id"));
  await ensurePostLink(p, user.studio.slug);
  revalidatePath(`/content/${p.id}`);
}

/** Post now to Instagram through the studio's own connection (photo or Reel from a public link). */
async function publishInstagram(fd: FormData) {
  const user = await requireRole("ADMIN");
  const p = await own(user.studioId, req(fd, "id"));
  const path = `/content/${p.id}`;
  if (!p.mediaUrl) back(path, "error", "Add a public link to the video or photo first.");
  const caption = [p.caption, p.hashtags].filter(Boolean).join("\n\n");
  try {
    const r = await instagramPublish(user.studioId, p.mediaUrl!, caption);
    if ("pending" in r) {
      await db.contentPost.update({ where: { id: p.id }, data: { schedulerId: `ig:${r.pending}`, status: "SCHEDULED", publishError: null } });
      back(path, "msg", "Instagram is still processing the video. It will post automatically within a day, or click Post again in a few minutes.");
    }
    const urls = { ...((p.postUrls as Record<string, string>) ?? {}), ...(r.url ? { Instagram: r.url } : {}) };
    await db.contentPost.update({ where: { id: p.id }, data: { igMediaId: r.mediaId, status: "POSTED", postedAt: new Date(), postUrls: urls, publishError: null, schedulerId: null } });
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    await db.contentPost.update({ where: { id: p.id }, data: { publishError: (e as Error).message } });
    back(path, "error", (e as Error).message);
  }
  back(path, "msg", "Posted to Instagram.");
}

/** Post (or schedule) to every chosen platform through Ayrshare. */
async function publishScheduler(fd: FormData) {
  const user = await requireRole("ADMIN");
  const p = await own(user.studioId, req(fd, "id"));
  const path = `/content/${p.id}`;
  if (!schedulerConfigured()) back(path, "error", "Add AYRSHARE_API_KEY in Vercel to post through Ayrshare.");
  try {
    const r = await schedulerPost({ title: p.title, caption: [p.caption, p.hashtags].filter(Boolean).join("\n\n"), mediaUrl: p.mediaUrl, platforms: p.platforms ?? [], at: p.scheduledAt });
    const future = p.scheduledAt && p.scheduledAt.getTime() > Date.now() + 60_000;
    await db.contentPost.update({
      where: { id: p.id },
      data: { schedulerId: r.id, status: future ? "SCHEDULED" : "POSTED", postedAt: future ? null : new Date(), postUrls: { ...((p.postUrls as Record<string, string>) ?? {}), ...r.urls }, publishError: null },
    });
    back(path, "msg", future ? `Scheduled for ${fmtDate(p.scheduledAt)}.` : "Posted.");
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    await db.contentPost.update({ where: { id: p.id }, data: { publishError: (e as Error).message } });
    back(path, "error", (e as Error).message);
  }
}

async function addPostStat(fd: FormData) {
  const user = await requireUser();
  const p = await own(user.studioId, req(fd, "id"));
  await db.postStat.create({
    data: { postId: p.id, platform: req(fd, "platform", "Platform"), views: int(fd, "views"), reach: int(fd, "reach"), likes: int(fd, "likes"), comments: int(fd, "comments"), saves: int(fd, "saves"), shares: int(fd, "shares") },
  });
  revalidatePath(`/content/${p.id}`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const addIdeaAction = safe(addIdea);
const addStarterIdeasAction = safe(addStarterIdeas);
const startPostFromAction = safe(startPostFrom);
const savePostAction = safe(savePost);
const setPostStatusAction = safe(setPostStatus);
const schedulePostAction = safe(schedulePost);
const deletePostAction = safe(deletePost);
const aiDraftAction = safe(aiDraft);
const aiIdeasAction = safe(aiIdeas);
const makePostLinkAction = safe(makePostLink);
const publishInstagramAction = safe(publishInstagram);
const publishSchedulerAction = safe(publishScheduler);
const addPostStatAction = safe(addPostStat);
export { addIdeaAction as addIdea, addStarterIdeasAction as addStarterIdeas, startPostFromAction as startPostFrom, savePostAction as savePost, setPostStatusAction as setPostStatus, schedulePostAction as schedulePost, deletePostAction as deletePost, aiDraftAction as aiDraft, aiIdeasAction as aiIdeas, makePostLinkAction as makePostLink, publishInstagramAction as publishInstagram, publishSchedulerAction as publishScheduler, addPostStatAction as addPostStat };
