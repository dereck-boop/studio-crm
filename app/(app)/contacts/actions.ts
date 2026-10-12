"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { req, str } from "@/lib/form";
import { fullName } from "@/lib/format";
import { findOrCreateArtist, linkMember } from "@/lib/artists";
import { mergeContacts } from "@/lib/mergeContacts";

function fields(fd: FormData) {
  return {
    firstName: req(fd, "firstName", "First name"),
    lastName: str(fd, "lastName"),
    email: str(fd, "email")?.toLowerCase() ?? null,
    phone: str(fd, "phone"),
    role: str(fd, "role"),
    title: str(fd, "title"),
    companyId: str(fd, "companyId"),
    notes: str(fd, "notes"),
    tags: (str(fd, "tags") ?? "").split(",").map((t) => t.trim()).filter(Boolean),
  };
}

export async function createContact(fd: FormData) {
  const user = await requireUser();
  const c = await db.contact.create({ data: { studioId: user.studioId, ...fields(fd) } });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "contact", entityId: c.id, action: "created", summary: `Added contact ${c.firstName}` });
  redirect(`/contacts/${c.id}`);
}

export async function updateContact(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  await db.contact.updateMany({ where: { id, studioId: user.studioId }, data: fields(fd) });
  revalidatePath(`/contacts/${id}`);
}

export async function deleteContact(fd: FormData) {
  const user = await requireUser();
  await db.contact.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  redirect("/contacts");
}

/** Adds this person to a band/artist, typed by name (created in Artists if new). */
export async function addContactToArtist(fd: FormData) {
  const user = await requireUser();
  const contact = await db.contact.findFirst({ where: { id: req(fd, "contactId"), studioId: user.studioId } });
  if (!contact) return;
  const name = str(fd, "artistName") ?? fullName(contact);
  const artist = await findOrCreateArtist(db, user.studioId, name, str(fd, "kind") ?? "Artist");
  await linkMember(db, artist.id, contact.id, str(fd, "role"));
  revalidatePath(`/contacts/${contact.id}`);
}

export async function removeContactFromArtist(fd: FormData) {
  const user = await requireUser();
  const contactId = req(fd, "contactId");
  if (!(await db.contact.findFirst({ where: { id: contactId, studioId: user.studioId } }))) return;
  await db.artistMember.deleteMany({ where: { contactId, artistId: req(fd, "artistId") } });
  revalidatePath(`/contacts/${contactId}`);
}

export async function mergeContact(fd: FormData) {
  const user = await requireUser();
  const keepId = req(fd, "keepId");
  const { keep, dupName } = await mergeContacts(user.studioId, keepId, req(fd, "dupId", "Contact to merge"));
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "contact", entityId: keepId, action: "merged", summary: `Merged ${dupName} into ${fullName(keep)}` });
  redirect(`/contacts/${keepId}?merged=${encodeURIComponent(dupName)}`);
}
