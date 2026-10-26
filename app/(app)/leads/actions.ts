"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { LeadStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { toCents } from "@/lib/format";
import { date, req, str } from "@/lib/form";
import { LEAD_STATUSES } from "@/lib/status";
import { findOrCreateArtist, linkMember } from "@/lib/artists";

function fields(fd: FormData) {
  return {
    title: req(fd, "title", "Title"),
    name: str(fd, "name"),
    email: str(fd, "email")?.toLowerCase() ?? null,
    phone: str(fd, "phone"),
    contactId: str(fd, "contactId"),
    projectType: str(fd, "projectType"),
    serviceType: str(fd, "serviceType"),
    budget: toCents(fd.get("budget")),
    desiredDate: date(fd, "desiredDate"),
    source: str(fd, "source"),
    message: str(fd, "message"),
    ownerId: str(fd, "ownerId"),
  };
}

/** The typed band/artist name → an Artists record (created if new), with the contact linked as a member. */
async function resolveArtist(fd: FormData, studioId: string, contactId: string | null) {
  const name = str(fd, "artistName");
  if (!name) return { artistId: null, artistName: null };
  const artist = await findOrCreateArtist(db, studioId, name);
  if (contactId) await linkMember(db, artist.id, contactId);
  return { artistId: artist.id, artistName: null };
}

async function createLead(fd: FormData) {
  const user = await requireUser();
  const data = fields(fd);
  const lead = await db.lead.create({
    data: { studioId: user.studioId, ...data, ...(await resolveArtist(fd, user.studioId, data.contactId)), ownerId: str(fd, "ownerId") ?? user.id },
  });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "lead", entityId: lead.id, action: "created", summary: `New lead: ${lead.title}` });
  redirect(`/leads/${lead.id}`);
}

async function updateLead(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  const data = fields(fd);
  await db.lead.updateMany({ where: { id, studioId: user.studioId }, data: { ...data, ...(await resolveArtist(fd, user.studioId, data.contactId)) } });
  revalidatePath(`/leads/${id}`);
}

async function setLeadStatus(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  const status = req(fd, "status") as LeadStatus;
  if (!LEAD_STATUSES.includes(status)) throw new Error("Unknown status");
  await db.lead.updateMany({
    where: { id, studioId: user.studioId },
    data: { status, lostReason: status === "LOST" ? str(fd, "lostReason") : null },
  });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "lead", entityId: id, action: "status_changed", summary: `Lead moved to ${status}` });
  revalidatePath(`/leads/${id}`);
  revalidatePath("/leads");
}

/** Win the lead: ensure a contact exists, create the project, link everything. */
async function convertLead(fd: FormData) {
  const user = await requireUser();
  const lead = await db.lead.findFirst({ where: { id: req(fd, "id"), studioId: user.studioId } });
  if (!lead) throw new Error("Lead not found");
  if (lead.projectId) redirect(`/projects/${lead.projectId}`);

  const project = await db.$transaction(async (tx) => {
    let contactId = lead.contactId;
    if (!contactId && (lead.name || lead.email)) {
      const existing = lead.email
        ? await tx.contact.findFirst({ where: { studioId: user.studioId, email: { equals: lead.email, mode: "insensitive" } } })
        : null;
      const [firstName, ...rest] = (lead.name ?? lead.email ?? "Client").split(" ");
      contactId = existing?.id ?? (
        await tx.contact.create({
          data: { studioId: user.studioId, firstName: firstName!, lastName: rest.join(" ") || null, email: lead.email, phone: lead.phone, source: lead.source, firstLinkId: lead.linkId },
        })
      ).id;
    }
    // A band/artist name that came in on a web form becomes a real act, with this person in it.
    let artistId = lead.artistId;
    if (!artistId && lead.artistName) artistId = (await findOrCreateArtist(tx, user.studioId, lead.artistName)).id;
    if (artistId && contactId) await linkMember(tx, artistId, contactId);
    const p = await tx.project.create({
      data: {
        studioId: user.studioId,
        name: str(fd, "projectName") ?? lead.title,
        type: lead.projectType,
        clientId: contactId,
        artistId,
        managerId: lead.ownerId ?? user.id,
        budget: lead.budget,
        startDate: lead.desiredDate,
        description: lead.message,
        status: "PLANNING",
      },
    });
    await tx.lead.update({ where: { id: lead.id }, data: { status: "WON", convertedAt: new Date(), projectId: p.id, contactId, artistId } });
    if (contactId && lead.linkId) await tx.contact.updateMany({ where: { id: contactId, firstLinkId: null }, data: { firstLinkId: lead.linkId } });
    // carry open to-dos over to the new project
    await tx.task.updateMany({ where: { leadId: lead.id, status: { not: "DONE" } }, data: { projectId: p.id } });
    return p;
  });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "lead", entityId: lead.id, action: "converted", summary: `Converted lead to project ${project.name}` });
  redirect(`/projects/${project.id}`);
}

async function deleteLead(fd: FormData) {
  const user = await requireUser();
  await db.lead.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  redirect("/leads");
}

// Thrown errors show as a message on the page instead of a crash screen.
const createLeadAction = safe(createLead);
const updateLeadAction = safe(updateLead);
const setLeadStatusAction = safe(setLeadStatus);
const convertLeadAction = safe(convertLead);
const deleteLeadAction = safe(deleteLead);
export { createLeadAction as createLead, updateLeadAction as updateLead, setLeadStatusAction as setLeadStatus, convertLeadAction as convertLead, deleteLeadAction as deleteLead };
