"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { req, str } from "@/lib/form";
import { DEFAULT_FIELDS, parseFields, slugify } from "@/lib/leadForms";

async function uniqueSlug(studioId: string, base: string, exceptId?: string) {
  let slug = slugify(base);
  for (let n = 2; await db.leadForm.findFirst({ where: { studioId, slug, ...(exceptId ? { id: { not: exceptId } } : {}) } }); n++) slug = `${slugify(base)}-${n}`;
  return slug;
}

async function createLeadForm() {
  const user = await requireRole("ADMIN");
  const count = await db.leadForm.count({ where: { studioId: user.studioId } });
  const name = count ? `Contact form ${count + 1}` : "Contact form";
  const form = await db.leadForm.create({
    data: { studioId: user.studioId, name, slug: await uniqueSlug(user.studioId, name), fields: DEFAULT_FIELDS, description: "Tell us about your project and we'll get back to you." },
  });
  redirect(`/admin/forms/${form.id}`);
}

async function saveLeadForm(fd: FormData) {
  const user = await requireRole("ADMIN");
  const id = req(fd, "id");
  const fields = parseFields(str(fd, "fields") ?? "[]");
  if (!fields.length) throw new Error("Add at least one question");
  if (!fields.some((f) => f.target === "email" || f.target === "phone")) throw new Error("Add an email or phone question so you can reply");
  await db.leadForm.updateMany({
    where: { id, studioId: user.studioId },
    data: {
      name: req(fd, "name", "Form name"),
      slug: await uniqueSlug(user.studioId, str(fd, "slug") ?? req(fd, "name"), id),
      description: str(fd, "description"),
      successText: str(fd, "successText") ?? "Thanks! We'll be in touch shortly.",
      notifyEmail: str(fd, "notifyEmail"),
      active: fd.get("active") !== null,
      fields,
    },
  });
  revalidatePath("/admin/forms");
  redirect(`/admin/forms/${id}?saved=1`);
}

async function deleteLeadForm(fd: FormData) {
  const user = await requireRole("ADMIN");
  await db.leadForm.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  redirect("/admin/forms");
}

// Thrown errors show as a message on the page instead of a crash screen.
const createLeadFormAction = safe(createLeadForm);
const saveLeadFormAction = safe(saveLeadForm);
const deleteLeadFormAction = safe(deleteLeadForm);
export { createLeadFormAction as createLeadForm, saveLeadFormAction as saveLeadForm, deleteLeadFormAction as deleteLeadForm };
