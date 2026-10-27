"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { req, str } from "@/lib/form";
import { linkMember } from "@/lib/artists";
import { sendTemplate } from "@/lib/email";
import { emailFlash } from "@/lib/flash";
import { bandPageUrl, emailBand, newPageToken } from "@/lib/bandPage";

const fields = (fd: FormData) => ({
  name: req(fd, "name", "Name"),
  kind: str(fd, "kind") ?? "Artist",
  genre: str(fd, "genre"),
  website: str(fd, "website"),
  notes: str(fd, "notes"),
  referrerId: str(fd, "referrerId"),
});

async function createArtist(fd: FormData) {
  const user = await requireUser();
  const a = await db.artist.create({ data: { studioId: user.studioId, ...fields(fd) } });
  const contactId = str(fd, "contactId");
  if (contactId && (await db.contact.findFirst({ where: { id: contactId, studioId: user.studioId } }))) await linkMember(db, a.id, contactId);
  redirect(`/artists/${a.id}`);
}

async function updateArtist(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  await db.artist.updateMany({ where: { id, studioId: user.studioId }, data: fields(fd) });
  revalidatePath(`/artists/${id}`);
}

async function addMember(fd: FormData) {
  const user = await requireUser();
  const artistId = req(fd, "artistId");
  const contactId = req(fd, "contactId", "Contact");
  const [artist, contact] = await Promise.all([
    db.artist.findFirst({ where: { id: artistId, studioId: user.studioId } }),
    db.contact.findFirst({ where: { id: contactId, studioId: user.studioId } }),
  ]);
  if (!artist || !contact) return;
  await db.artistMember.upsert({
    where: { artistId_contactId: { artistId, contactId } },
    create: { artistId, contactId, role: str(fd, "role") },
    update: { role: str(fd, "role") },
  });
  revalidatePath(`/artists/${artistId}`);
}

async function removeMember(fd: FormData) {
  const user = await requireUser();
  const artistId = req(fd, "artistId");
  if (!(await db.artist.findFirst({ where: { id: artistId, studioId: user.studioId } }))) return;
  const contactId = req(fd, "contactId");
  await db.artistMember.deleteMany({ where: { artistId, contactId } });
  await db.artist.updateMany({ where: { id: artistId, leaderId: contactId }, data: { leaderId: null } });
  revalidatePath(`/artists/${artistId}`);
}

async function deleteArtist(fd: FormData) {
  const user = await requireUser();
  await db.artist.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  redirect("/artists");
}

// ─── Private band page ──────────────────────────────────────────────

async function ownArtist(studioId: string, id: string) {
  const a = await db.artist.findFirst({ where: { id, studioId } });
  if (!a) throw new Error("Artist not found");
  return a;
}

/** Gives a member their own band page link (a new one each time, so an old forwarded link stays dead). */
async function turnOnBandPage(fd: FormData) {
  const user = await requireUser();
  const a = await ownArtist(user.studioId, req(fd, "artistId"));
  await db.artistMember.updateMany({ where: { artistId: a.id, contactId: req(fd, "contactId") }, data: { pageToken: newPageToken() } });
  revalidatePath(`/artists/${a.id}`);
}

/** Turns off one member's link right away. */
async function turnOffBandPage(fd: FormData) {
  const user = await requireUser();
  const a = await ownArtist(user.studioId, req(fd, "artistId"));
  await db.artistMember.updateMany({ where: { artistId: a.id, contactId: req(fd, "contactId") }, data: { pageToken: null } });
  revalidatePath(`/artists/${a.id}`);
}

async function emailBandPageLink(fd: FormData) {
  const user = await requireUser();
  const a = await ownArtist(user.studioId, req(fd, "artistId"));
  const m = await db.artistMember.findUnique({ where: { artistId_contactId: { artistId: a.id, contactId: req(fd, "contactId") } }, include: { contact: true } });
  if (!m) throw new Error("Member not found");
  const token = m.pageToken ?? newPageToken();
  if (!m.pageToken) await db.artistMember.update({ where: { artistId_contactId: { artistId: a.id, contactId: m.contactId } }, data: { pageToken: token } });
  const r = await sendTemplate({
    studioId: user.studioId, key: "band_page_link", to: m.contact.email, userId: user.id,
    entity: { type: "artist", id: a.id },
    vars: { client_name: m.contact.firstName, artist: a.name, link: bandPageUrl(token) },
  });
  redirect(`/artists/${a.id}${emailFlash(r, m.contact.email)}#band-page`);
}

/** The band's review.quiet.house link; until it's set the band page shows no "Listen and leave notes" button. */
async function setBandReviewUrl(fd: FormData) {
  const user = await requireUser();
  const a = await ownArtist(user.studioId, req(fd, "artistId"));
  let reviewUrl = str(fd, "reviewUrl");
  if (reviewUrl && !/^https?:\/\//i.test(reviewUrl)) reviewUrl = `https://${reviewUrl}`;
  await db.artist.update({ where: { id: a.id }, data: { reviewUrl } });
  if (reviewUrl && reviewUrl !== a.reviewUrl && fd.get("emailBand") !== null) await emailBand(a.id, "band_page_update", { what: "a link to listen and leave notes" }, user.id);
  revalidatePath(`/artists/${a.id}`);
}

/** The leader is the one member who sees invoices, quotes and deposits on the band page. */
async function setBandLeader(fd: FormData) {
  const user = await requireUser();
  const a = await ownArtist(user.studioId, req(fd, "artistId"));
  const contactId = str(fd, "contactId");
  if (contactId && !(await db.artistMember.findUnique({ where: { artistId_contactId: { artistId: a.id, contactId } } }))) return;
  await db.artist.update({ where: { id: a.id }, data: { leaderId: contactId } });
  revalidatePath(`/artists/${a.id}`);
}

async function addBandResource(fd: FormData) {
  const user = await requireUser();
  const a = await ownArtist(user.studioId, req(fd, "artistId"));
  const title = req(fd, "title", "Title");
  let url = str(fd, "url");
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  const everyone = fd.get("everyone") !== null;
  await db.bandResource.create({ data: { studioId: user.studioId, artistId: everyone ? null : a.id, title, url, body: str(fd, "body") } });
  if (fd.get("email") !== null) {
    const bands = everyone ? await db.artist.findMany({ where: { studioId: user.studioId, members: { some: { pageToken: { not: null } } } }, select: { id: true } }) : [a];
    for (const b of bands) await emailBand(b.id, "band_page_update", { what: title }, user.id);
  }
  revalidatePath(`/artists/${a.id}`);
}

async function deleteBandResource(fd: FormData) {
  const user = await requireUser();
  await db.bandResource.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath(`/artists/${req(fd, "artistId")}`);
}

/** The studio posts on the band page's message wall. */
async function postBandMessage(fd: FormData) {
  const user = await requireUser();
  const a = await ownArtist(user.studioId, req(fd, "artistId"));
  const body = req(fd, "body", "Message").slice(0, 4000);
  await db.bandMessage.create({ data: { studioId: user.studioId, artistId: a.id, userId: user.id, body } });
  if (fd.get("email") !== null) await emailBand(a.id, "band_page_reply", { message: body }, user.id);
  revalidatePath(`/artists/${a.id}`);
}

/** Takes a post off the band's message wall, whoever wrote it. */
async function deleteBandMessage(fd: FormData) {
  const user = await requireUser();
  await db.bandMessage.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath(`/artists/${req(fd, "artistId")}`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const createArtistAction = safe(createArtist);
const updateArtistAction = safe(updateArtist);
const addMemberAction = safe(addMember);
const removeMemberAction = safe(removeMember);
const deleteArtistAction = safe(deleteArtist);
const turnOnBandPageAction = safe(turnOnBandPage);
const turnOffBandPageAction = safe(turnOffBandPage);
const emailBandPageLinkAction = safe(emailBandPageLink);
const setBandReviewUrlAction = safe(setBandReviewUrl);
const setBandLeaderAction = safe(setBandLeader);
const addBandResourceAction = safe(addBandResource);
const deleteBandResourceAction = safe(deleteBandResource);
const postBandMessageAction = safe(postBandMessage);
const deleteBandMessageAction = safe(deleteBandMessage);
export { createArtistAction as createArtist, updateArtistAction as updateArtist, addMemberAction as addMember, removeMemberAction as removeMember, deleteArtistAction as deleteArtist, turnOnBandPageAction as turnOnBandPage, turnOffBandPageAction as turnOffBandPage, emailBandPageLinkAction as emailBandPageLink, setBandReviewUrlAction as setBandReviewUrl, setBandLeaderAction as setBandLeader, addBandResourceAction as addBandResource, deleteBandResourceAction as deleteBandResource, postBandMessageAction as postBandMessage, deleteBandMessageAction as deleteBandMessage };
