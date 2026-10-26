"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { req, str } from "@/lib/form";
import { sendTemplate } from "@/lib/email";
import { emailFlash } from "@/lib/flash";
import { newPageToken } from "@/lib/bandPage";
import { assignFromCredits, producerPageUrl } from "@/lib/producers";

async function ownContact(studioId: string, id: string) {
  const c = await db.contact.findFirst({ where: { id, studioId } });
  if (!c) throw new Error("Contact not found");
  return c;
}

/** Marks a band as sent by this producer ("Sent by" on the band). */
async function assignBand(fd: FormData) {
  const user = await requireUser();
  const c = await ownContact(user.studioId, req(fd, "contactId", "Producer"));
  const artistId = str(fd, "artistId");
  if (artistId) await db.artist.updateMany({ where: { id: artistId, studioId: user.studioId }, data: { referrerId: c.id } });
  redirect(`/producers/${c.id}`);
}

/** Takes a band off this producer's page (and any of its projects that were set to them one by one). */
async function unassignBand(fd: FormData) {
  const user = await requireUser();
  const c = await ownContact(user.studioId, req(fd, "contactId"));
  const artistId = str(fd, "artistId");
  if (artistId) {
    await db.artist.updateMany({ where: { id: artistId, studioId: user.studioId, referrerId: c.id }, data: { referrerId: null } });
    await db.project.updateMany({ where: { artistId, studioId: user.studioId, referrerId: c.id }, data: { referrerId: null } });
  } else {
    await db.project.updateMany({ where: { artistId: null, studioId: user.studioId, referrerId: c.id }, data: { referrerId: null } });
  }
  revalidatePath(`/producers/${c.id}`);
}

/** "Assign these bands": every band the portfolio credits to e.g. "Blackheart Sound" gets this producer. */
async function assignCredits(fd: FormData) {
  const user = await requireUser();
  const c = await ownContact(user.studioId, req(fd, "contactId", "Producer"));
  const r = await assignFromCredits(user.studioId, c.id, req(fd, "source"));
  redirect(`/producers/${c.id}?assigned=${r.assigned}&added=${r.added}&skipped=${r.skipped}`);
}

/** Gives the producer a private page link (a new one each time, so an old forwarded link stays dead). */
async function turnOnProducerPage(fd: FormData) {
  const user = await requireUser();
  const c = await ownContact(user.studioId, req(fd, "contactId"));
  await db.contact.update({ where: { id: c.id }, data: { producerPageToken: newPageToken() } });
  revalidatePath(`/producers/${c.id}`);
}

async function turnOffProducerPage(fd: FormData) {
  const user = await requireUser();
  const c = await ownContact(user.studioId, req(fd, "contactId"));
  await db.contact.update({ where: { id: c.id }, data: { producerPageToken: null } });
  revalidatePath(`/producers/${c.id}`);
}

async function emailProducerPage(fd: FormData) {
  const user = await requireUser();
  const c = await ownContact(user.studioId, req(fd, "contactId"));
  const token = c.producerPageToken ?? newPageToken();
  if (!c.producerPageToken) await db.contact.update({ where: { id: c.id }, data: { producerPageToken: token } });
  const r = await sendTemplate({
    studioId: user.studioId, key: "producer_page_link", to: c.email, userId: user.id,
    entity: { type: "contact", id: c.id },
    vars: { client_name: c.firstName, link: producerPageUrl(token) },
  });
  redirect(`/producers/${c.id}${emailFlash(r, c.email)}#producer-page`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const assignBandAction = safe(assignBand);
const unassignBandAction = safe(unassignBand);
const assignCreditsAction = safe(assignCredits);
const turnOnProducerPageAction = safe(turnOnProducerPage);
const turnOffProducerPageAction = safe(turnOffProducerPage);
const emailProducerPageAction = safe(emailProducerPage);
export { assignBandAction as assignBand, unassignBandAction as unassignBand, assignCreditsAction as assignCredits, turnOnProducerPageAction as turnOnProducerPage, turnOffProducerPageAction as turnOffProducerPage, emailProducerPageAction as emailProducerPage };
