import "server-only";
import { db } from "./db";
import { appUrl } from "./stripe";
import { seal, unseal } from "./secrets";

/**
 * Connections to the studio's own social accounts:
 * - Instagram (Instagram API with Instagram Login): follower count, per-post reach/likes/saves/shares,
 *   and posting photos and Reels straight from a public media link. Needs INSTAGRAM_APP_ID and
 *   INSTAGRAM_APP_SECRET from a Meta developer app, and a Business or Creator Instagram account.
 * - YouTube (read-only, reuses the Google app from Calendar sync): subscribers and per-video views.
 * - Ayrshare (optional, paid): one key that posts to Instagram, TikTok, YouTube and Facebook.
 * Every call returns a readable error rather than throwing into the page.
 */

// ---- Instagram ---------------------------------------------------------------------------------

const IG_GRAPH = "https://graph.instagram.com/v23.0";
const IG_SCOPES = "instagram_business_basic,instagram_business_content_publish,instagram_business_manage_insights";
export const instagramConfigured = () => Boolean(process.env.INSTAGRAM_APP_ID && process.env.INSTAGRAM_APP_SECRET);
export const instagramRedirect = () => `${appUrl()}/api/instagram/callback`;

export function instagramAuthUrl(state: string) {
  const q = new URLSearchParams({ client_id: process.env.INSTAGRAM_APP_ID!, redirect_uri: instagramRedirect(), response_type: "code", scope: IG_SCOPES, state });
  return `https://www.instagram.com/oauth/authorize?${q}`;
}

type IgError = { error?: { message?: string } };

async function igJson<T>(res: Response): Promise<T> {
  const j = (await res.json().catch(() => ({}))) as T & IgError;
  if (!res.ok || j.error) throw new Error(`Instagram: ${j.error?.message ?? res.status}`);
  return j;
}

/** Code from Instagram's sign-in screen → a 60-day token, saved sealed with the account name. */
export async function connectInstagram(studioId: string, code: string) {
  const short = await igJson<{ access_token: string; user_id: number | string }>(
    await fetch("https://api.instagram.com/oauth/access_token", {
      method: "POST",
      body: new URLSearchParams({ client_id: process.env.INSTAGRAM_APP_ID!, client_secret: process.env.INSTAGRAM_APP_SECRET!, grant_type: "authorization_code", redirect_uri: instagramRedirect(), code: code.replace(/#_$/, "") }),
    }),
  );
  const long = await igJson<{ access_token: string }>(
    await fetch(`https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: "ig_exchange_token", client_secret: process.env.INSTAGRAM_APP_SECRET!, access_token: short.access_token })}`),
  );
  const me = await igJson<{ user_id?: string; id: string; username: string }>(await fetch(`${IG_GRAPH}/me?fields=user_id,username&access_token=${long.access_token}`));
  await db.studio.update({
    where: { id: studioId },
    data: { instagramToken: seal("instagram", long.access_token), instagramUserId: String(me.user_id ?? me.id), instagramUsername: me.username, instagramTokenAt: new Date() },
  });
}

async function igToken(studioId: string) {
  const s = await db.studio.findUnique({ where: { id: studioId }, select: { instagramToken: true, instagramUserId: true, instagramTokenAt: true } });
  if (!s?.instagramToken || !s.instagramUserId) return null;
  let token = unseal("instagram", s.instagramToken);
  // Tokens last 60 days; refreshing one older than a week keeps it alive while the daily job runs.
  if (!s.instagramTokenAt || Date.now() - s.instagramTokenAt.getTime() > 7 * 864e5) {
    try {
      const r = await igJson<{ access_token: string }>(await fetch(`https://graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token&access_token=${token}`));
      token = r.access_token;
      await db.studio.update({ where: { id: studioId }, data: { instagramToken: seal("instagram", token), instagramTokenAt: new Date() } });
    } catch (e) {
      console.error("Instagram token refresh failed", e);
    }
  }
  return { token, userId: s.instagramUserId };
}

const ig = (path: string, token: string, init?: RequestInit) => fetch(`${IG_GRAPH}${path}${path.includes("?") ? "&" : "?"}access_token=${token}`, { ...init, signal: AbortSignal.timeout(15000) });

/** Today's follower count, saved once a day. */
export async function instagramFollowers(studioId: string) {
  const t = await igToken(studioId);
  if (!t) return null;
  const me = await igJson<{ followers_count?: number }>(await ig("/me?fields=followers_count,media_count", t.token));
  return me.followers_count ?? null;
}

/** Reach, likes, comments, saves, shares and views for one post. */
export async function instagramPostStats(studioId: string, mediaId: string) {
  const t = await igToken(studioId);
  if (!t) return null;
  const j = await igJson<{ data: { name: string; values?: { value: number }[]; total_value?: { value: number } }[] }>(await ig(`/${mediaId}/insights?metric=reach,likes,comments,saved,shares,views`, t.token));
  const v = (n: string) => {
    const m = j.data.find((d) => d.name === n);
    return m?.total_value?.value ?? m?.values?.[0]?.value ?? null;
  };
  return { reach: v("reach"), likes: v("likes"), comments: v("comments"), saves: v("saved"), shares: v("shares"), views: v("views") };
}

/** The account's recent posts, to match ones posted in the Instagram app to posts in the planner. */
export async function instagramRecentMedia(studioId: string) {
  const t = await igToken(studioId);
  if (!t) return [];
  const j = await igJson<{ data: { id: string; caption?: string; permalink: string; timestamp: string; media_type: string }[] }>(await ig("/me/media?fields=id,caption,permalink,timestamp,media_type&limit=25", t.token));
  return j.data;
}

const isVideo = (url: string) => /\.(mp4|mov|m4v)(\?|$)/i.test(url);

/**
 * Posts a photo or Reel from a public media link. Instagram downloads the file itself, so the link
 * must open the file directly (for Dropbox, a link ending in ?dl=1 or raw=1). Videos take a while
 * to process: if it isn't ready within ~40 seconds, the container id is returned to finish later.
 */
export async function instagramPublish(studioId: string, mediaUrl: string, caption: string, containerId?: string | null) {
  const t = await igToken(studioId);
  if (!t) throw new Error("Instagram isn't connected (Growth settings).");
  let id = containerId;
  if (!id) {
    const body = new URLSearchParams({ caption, ...(isVideo(mediaUrl) ? { media_type: "REELS", video_url: mediaUrl } : { image_url: mediaUrl }) });
    id = (await igJson<{ id: string }>(await ig(`/${t.userId}/media`, t.token, { method: "POST", body }))).id;
  }
  for (let i = 0; i < 8; i++) {
    const s = await igJson<{ status_code?: string; status?: string }>(await ig(`/${id}?fields=status_code,status`, t.token));
    if (s.status_code === "FINISHED" || !s.status_code) break;
    if (s.status_code === "ERROR" || s.status_code === "EXPIRED") throw new Error(`Instagram couldn't process the media (${s.status ?? s.status_code}). Check the link opens the file directly.`);
    if (i === 7) return { pending: id };
    await new Promise((r) => setTimeout(r, 5000));
  }
  const pub = await igJson<{ id: string }>(await ig(`/${t.userId}/media_publish`, t.token, { method: "POST", body: new URLSearchParams({ creation_id: id }) }));
  const info = await igJson<{ permalink?: string }>(await ig(`/${pub.id}?fields=permalink`, t.token)).catch(() => ({ permalink: undefined }));
  return { mediaId: pub.id, url: info.permalink ?? null };
}

// ---- YouTube (read-only) ------------------------------------------------------------------------

const YT_SCOPE = "https://www.googleapis.com/auth/youtube.readonly";
export const youtubeConfigured = () => Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
export const youtubeRedirect = () => `${appUrl()}/api/youtube/callback`;

export function youtubeAuthUrl(state: string) {
  const q = new URLSearchParams({ client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: youtubeRedirect(), response_type: "code", scope: YT_SCOPE, access_type: "offline", prompt: "consent", state });
  return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
}

export async function connectYouTube(studioId: string, code: string) {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, redirect_uri: youtubeRedirect(), grant_type: "authorization_code" }),
  });
  const j = (await res.json()) as { refresh_token?: string; access_token?: string; error_description?: string };
  if (!res.ok || !j.refresh_token || !j.access_token) throw new Error(j.error_description ?? "Google didn't send a refresh token");
  const ch = await ytCall<{ items?: { id: string; snippet: { title: string } }[] }>(j.access_token, "/channels?part=snippet&mine=true");
  const channel = ch.items?.[0];
  if (!channel) throw new Error("That Google account has no YouTube channel");
  await db.studio.update({ where: { id: studioId }, data: { youtubeRefreshToken: seal("youtube", j.refresh_token), youtubeChannelId: channel.id, youtubeChannelTitle: channel.snippet.title } });
}

async function ytCall<T>(token: string, path: string): Promise<T> {
  const res = await fetch(`https://www.googleapis.com/youtube/v3${path}`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
  const j = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`YouTube: ${j.error?.message ?? res.status}`);
  return j;
}

async function ytToken(studioId: string) {
  const s = await db.studio.findUnique({ where: { id: studioId }, select: { youtubeRefreshToken: true } });
  if (!s?.youtubeRefreshToken || !youtubeConfigured()) return null;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ refresh_token: unseal("youtube", s.youtubeRefreshToken), client_id: process.env.GOOGLE_CLIENT_ID!, client_secret: process.env.GOOGLE_CLIENT_SECRET!, grant_type: "refresh_token" }),
  });
  const j = (await res.json()) as { access_token?: string; error?: string };
  if (j.error === "invalid_grant") {
    await db.studio.update({ where: { id: studioId }, data: { youtubeRefreshToken: null } });
    return null;
  }
  return j.access_token ?? null;
}

export async function youtubeSubscribers(studioId: string) {
  const token = await ytToken(studioId);
  if (!token) return null;
  const j = await ytCall<{ items?: { statistics: { subscriberCount?: string } }[] }>(token, "/channels?part=statistics&mine=true");
  const n = j.items?.[0]?.statistics.subscriberCount;
  return n ? Number(n) : null;
}

export async function youtubeVideoStats(studioId: string, videoId: string) {
  const token = await ytToken(studioId);
  if (!token) return null;
  const j = await ytCall<{ items?: { statistics: { viewCount?: string; likeCount?: string; commentCount?: string } }[] }>(token, `/videos?part=statistics&id=${encodeURIComponent(videoId)}`);
  const st = j.items?.[0]?.statistics;
  if (!st) return null;
  const n = (v?: string) => (v == null ? null : Number(v));
  return { views: n(st.viewCount), likes: n(st.likeCount), comments: n(st.commentCount) };
}

/** The video id from any YouTube link (watch, youtu.be or Shorts). */
export function youtubeId(url: string) {
  const m = url.match(/(?:youtu\.be\/|v=|shorts\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m?.[1] ?? null;
}

/** The media id isn't in an Instagram link, but the shortcode is: used to match against recent media. */
export const instagramShortcode = (url: string) => url.match(/instagram\.com\/(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/)?.[1] ?? null;

// ---- Ayrshare (optional paid scheduler) ---------------------------------------------------------

export const schedulerConfigured = () => Boolean(process.env.AYRSHARE_API_KEY);
const AYRSHARE_PLATFORMS: Record<string, string> = { Instagram: "instagram", TikTok: "tiktok", YouTube: "youtube", Facebook: "facebook" };
export const schedulerPlatforms = Object.keys(AYRSHARE_PLATFORMS);

/** Sends a post to Ayrshare, now or at a scheduled time. Returns its id and any live post links. */
export async function schedulerPost(p: { title: string; caption: string; mediaUrl: string | null; platforms: string[]; at: Date | null }) {
  const platforms = p.platforms.map((x) => AYRSHARE_PLATFORMS[x]).filter(Boolean);
  if (!platforms.length) throw new Error("Pick at least one of Instagram, TikTok, YouTube or Facebook.");
  const res = await fetch("https://api.ayrshare.com/api/post", {
    method: "POST",
    headers: { authorization: `Bearer ${process.env.AYRSHARE_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      post: p.caption,
      platforms,
      ...(p.mediaUrl ? { mediaUrls: [p.mediaUrl] } : {}),
      ...(p.at && p.at.getTime() > Date.now() + 60_000 ? { scheduleDate: p.at.toISOString() } : {}),
      ...(platforms.includes("youtube") ? { youTubeOptions: { title: p.title.slice(0, 100) } } : {}),
    }),
    signal: AbortSignal.timeout(30000),
  });
  const j = (await res.json().catch(() => ({}))) as { status?: string; id?: string; message?: string; errors?: { message?: string }[]; postIds?: { platform: string; postUrl?: string }[] };
  if (!res.ok || j.status === "error") throw new Error(`Ayrshare: ${j.errors?.[0]?.message ?? j.message ?? res.status}`);
  const urls = Object.fromEntries((j.postIds ?? []).filter((x) => x.postUrl).map((x) => [Object.keys(AYRSHARE_PLATFORMS).find((k) => AYRSHARE_PLATFORMS[k] === x.platform) ?? x.platform, x.postUrl!]));
  return { id: j.id ?? null, urls };
}
