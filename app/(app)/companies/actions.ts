"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { req, str } from "@/lib/form";

const fields = (fd: FormData) => ({
  name: req(fd, "name", "Name"),
  type: str(fd, "type"),
  website: str(fd, "website"),
  email: str(fd, "email"),
  phone: str(fd, "phone"),
  address: str(fd, "address"),
  notes: str(fd, "notes"),
});

/** The person at the company, from the "contact" fields of a form (none if no first name). */
async function addPerson(fd: FormData, studioId: string, companyId: string) {
  const firstName = str(fd, "firstName");
  if (!firstName) return;
  await db.contact.create({
    data: { studioId, companyId, firstName, lastName: str(fd, "lastName"), title: str(fd, "title"), email: str(fd, "personEmail")?.toLowerCase() ?? null, phone: str(fd, "personPhone") },
  });
}

async function createCompany(fd: FormData) {
  const user = await requireUser();
  const c = await db.company.create({ data: { studioId: user.studioId, ...fields(fd) } });
  await addPerson(fd, user.studioId, c.id);
  redirect(`/companies/${c.id}`);
}

async function addCompanyPerson(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  if (!(await db.company.findFirst({ where: { id, studioId: user.studioId } }))) return;
  await addPerson(fd, user.studioId, id);
  revalidatePath(`/companies/${id}`);
}

async function updateCompany(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  await db.company.updateMany({ where: { id, studioId: user.studioId }, data: fields(fd) });
  revalidatePath(`/companies/${id}`);
}

async function deleteCompany(fd: FormData) {
  const user = await requireUser();
  await db.company.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  redirect("/companies");
}

// Thrown errors show as a message on the page instead of a crash screen.
const createCompanyAction = safe(createCompany);
const addCompanyPersonAction = safe(addCompanyPerson);
const updateCompanyAction = safe(updateCompany);
const deleteCompanyAction = safe(deleteCompany);
export { createCompanyAction as createCompany, addCompanyPersonAction as addCompanyPerson, updateCompanyAction as updateCompany, deleteCompanyAction as deleteCompany };
