import "server-only";

/**
 * Dropbox for mastering jobs: a folder per job and a file request the client uploads into, so mixes
 * land in the studio's Dropbox without the client needing an account. Set DROPBOX_APP_KEY,
 * DROPBOX_APP_SECRET and DROPBOX_REFRESH_TOKEN (README: "Mastering orders"); without them the
 * order page asks the client for their own link instead.
 */
export const dropboxConfigured = () => Boolean(process.env.DROPBOX_APP_KEY && process.env.DROPBOX_APP_SECRET && process.env.DROPBOX_REFRESH_TOKEN);

/** The Dropbox folder that holds one folder per artist. */
export const dropboxRoot = () => `/${(process.env.DROPBOX_ROOT || "CLIENTS").replace(/^\/+|\/+$/g, "")}`;

let cached: { token: string; expires: number } | null = null;

async function accessToken() {
  if (cached && cached.expires > Date.now() + 60_000) return cached.token;
  const res = await fetch("https://api.dropboxapi.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: process.env.DROPBOX_REFRESH_TOKEN!,
      client_id: process.env.DROPBOX_APP_KEY!,
      client_secret: process.env.DROPBOX_APP_SECRET!,
    }),
  });
  if (!res.ok) throw new Error(`Dropbox sign-in failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  const j = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: j.access_token, expires: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

class DropboxError extends Error {
  constructor(public status: number, public summary: string) {
    super(`Dropbox ${status}: ${summary}`);
  }
}

async function rpc<T>(endpoint: string, body: object): Promise<T> {
  const res = await fetch(`https://api.dropboxapi.com/2/${endpoint}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    let summary = text.slice(0, 300);
    try { summary = (JSON.parse(text) as { error_summary?: string }).error_summary ?? summary; } catch { /* not JSON */ }
    throw new DropboxError(res.status, summary);
  }
  return JSON.parse(text) as T;
}

/** Makes a folder (and its parents). A folder that's already there is fine. */
export async function ensureFolder(path: string) {
  try {
    await rpc("files/create_folder_v2", { path, autorename: false });
  } catch (e) {
    if (e instanceof DropboxError && e.status === 409 && e.summary.includes("conflict")) return;
    throw e;
  }
}

/** An upload link anyone can use; files land in `destination`. */
export async function createFileRequest(title: string, destination: string) {
  const r = await rpc<{ id: string; url: string }>("file_requests/create", { title: title.slice(0, 140), destination, open: true });
  return { id: r.id, url: r.url };
}

export type DropboxFile = { name: string; size: number };

/** The files in a folder (not its subfolders), by name. Empty when the folder isn't there. */
export async function listFiles(path: string): Promise<DropboxFile[]> {
  type Page = { entries: { ".tag": string; name: string; size?: number }[]; cursor: string; has_more: boolean };
  const files: DropboxFile[] = [];
  try {
    let page = await rpc<Page>("files/list_folder", { path, limit: 500 });
    for (;;) {
      for (const e of page.entries) if (e[".tag"] === "file") files.push({ name: e.name, size: e.size ?? 0 });
      if (!page.has_more || files.length >= 2000) break;
      page = await rpc<Page>("files/list_folder/continue", { cursor: page.cursor });
    }
  } catch (e) {
    if (e instanceof DropboxError && e.status === 409) return [];
    throw e;
  }
  return files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** How many files a folder holds, subfolders included (stops counting at 2,000). */
export async function countFilesDeep(path: string) {
  type Page = { entries: { ".tag": string }[]; cursor: string; has_more: boolean };
  let n = 0;
  try {
    let page = await rpc<Page>("files/list_folder", { path, recursive: true, limit: 1000 });
    for (;;) {
      n += page.entries.filter((e) => e[".tag"] === "file").length;
      if (!page.has_more || n >= 2000) break;
      page = await rpc<Page>("files/list_folder/continue", { cursor: page.cursor });
    }
  } catch (e) {
    if (e instanceof DropboxError && e.status === 409) return 0;
    throw e;
  }
  return n;
}

/** A view-and-download link to a folder, reusing the one it already has. */
export async function sharedLink(path: string) {
  try {
    const r = await rpc<{ url: string }>("sharing/create_shared_link_with_settings", { path });
    return r.url;
  } catch (e) {
    if (!(e instanceof DropboxError && e.status === 409 && e.summary.includes("shared_link_already_exists"))) throw e;
    const r = await rpc<{ links: { url: string }[] }>("sharing/list_shared_links", { path, direct_only: true });
    if (!r.links[0]) throw e;
    return r.links[0].url;
  }
}
