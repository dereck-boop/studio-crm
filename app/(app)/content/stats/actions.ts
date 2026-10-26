"use server";
import { safe } from "@/lib/safeAction";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { date, int, req, str } from "@/lib/form";

async function addFollowerCount(fd: FormData) {
  const user = await requireUser();
  const peerId = str(fd, "peerId");
  if (peerId && !(await db.peerAccount.findFirst({ where: { id: peerId, studioId: user.studioId } }))) return;
  const count = int(fd, "count");
  if (count == null || count < 0) throw new Error("Enter the follower count");
  const peer = peerId ? await db.peerAccount.findUnique({ where: { id: peerId } }) : null;
  await db.followerCount.create({ data: { studioId: user.studioId, peerId, platform: peer?.platform ?? req(fd, "platform", "Platform"), date: date(fd, "date") ?? new Date(), count } });
  revalidatePath("/content/stats");
}

async function addPeer(fd: FormData) {
  const user = await requireUser();
  const handle = req(fd, "handle", "Handle").replace(/^@/, "");
  const platform = req(fd, "platform", "Platform");
  const url = str(fd, "url") ?? (platform === "Instagram" ? `https://instagram.com/${handle}` : platform === "TikTok" ? `https://tiktok.com/@${handle}` : null);
  const peer = await db.peerAccount.create({ data: { studioId: user.studioId, name: str(fd, "name") ?? handle, handle, platform, url, notes: str(fd, "notes") } });
  const count = int(fd, "count");
  if (count != null) await db.followerCount.create({ data: { studioId: user.studioId, peerId: peer.id, platform, date: new Date(), count } });
  revalidatePath("/content/stats");
}

async function savePeerNotes(fd: FormData) {
  const user = await requireUser();
  await db.peerAccount.updateMany({ where: { id: req(fd, "id"), studioId: user.studioId }, data: { notes: str(fd, "notes") } });
  revalidatePath("/content/stats");
}

async function deletePeer(fd: FormData) {
  const user = await requireUser();
  await db.peerAccount.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath("/content/stats");
}

// Thrown errors show as a message on the page instead of a crash screen.
const addFollowerCountAction = safe(addFollowerCount);
const addPeerAction = safe(addPeer);
const savePeerNotesAction = safe(savePeerNotes);
const deletePeerAction = safe(deletePeer);
export { addFollowerCountAction as addFollowerCount, addPeerAction as addPeer, savePeerNotesAction as savePeerNotes, deletePeerAction as deletePeer };
