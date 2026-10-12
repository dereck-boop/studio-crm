"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { req, str } from "@/lib/form";

function fields(fd: FormData) {
  return {
    firstName: req(fd, "firstName", "First name"),
    lastName: str(fd, "lastName"),
    email: str(fd, "email")?.toLowerCase() ?? null,
    phone: str(fd, "phone"),
    role: str(fd, "role"),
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
