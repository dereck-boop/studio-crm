import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fullName } from "@/lib/format";
import { NotesPanel } from "@/components/NotesPanel";
import { Card, Field, PageHeader } from "@/components/ui";
import { addCompanyPerson, deleteCompany, updateCompany } from "../actions";

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const c = await db.company.findFirst({
    where: { id, studioId: user.studioId },
    include: { contacts: { orderBy: { createdAt: "asc" } }, projects: true },
  });
  if (!c) notFound();
  return (
    <>
      <PageHeader title={c.name} subtitle={[c.type, c.website, c.email].filter(Boolean).join(" · ")} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="People">
            {c.contacts.length === 0 ? <p className="mb-3 text-sm text-gray-500">No one here yet.</p> : (
              <table className="data-table mb-4">
                <thead><tr><th>Name</th><th>Title</th><th>Email</th><th>Phone</th></tr></thead>
                <tbody>
                  {c.contacts.map((p) => (
                    <tr key={p.id}>
                      <td><Link href={`/contacts/${p.id}`} className="link">{fullName(p)}</Link></td>
                      <td>{p.title}</td>
                      <td>{p.email && <a href={`mailto:${p.email}`} className="link">{p.email}</a>}</td>
                      <td>{p.phone}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <form action={addCompanyPerson} className="grid gap-2 sm:grid-cols-6">
              <input type="hidden" name="id" value={id} />
              <input aria-label="First name" name="firstName" required placeholder="First name" className="input sm:col-span-2" />
              <input aria-label="Last name" name="lastName" placeholder="Last name" className="input sm:col-span-2" />
              <input aria-label="Title" name="title" placeholder="Title" className="input sm:col-span-2" />
              <input aria-label="Email" name="personEmail" type="email" placeholder="Email" className="input sm:col-span-3" />
              <input aria-label="Phone" name="personPhone" placeholder="Phone" className="input sm:col-span-2" />
              <button className="btn-secondary sm:col-span-1">Add</button>
            </form>
          </Card>
          <Card title="Projects">
            {c.projects.length === 0 ? <p className="text-sm text-gray-500">No projects.</p> :
              c.projects.map((p) => <Link key={p.id} href={`/projects/${p.id}`} className="block py-1 text-sm link">{p.name}</Link>)}
          </Card>
          <NotesPanel parent={{ companyId: id }} path={`/companies/${id}`} />
        </div>
        <Card title="Details">
          <form action={updateCompany} className="space-y-3">
            <input type="hidden" name="id" value={id} />
            <Field label="Name"><input name="name" required defaultValue={c.name} className="input" /></Field>
            <Field label="Type"><input name="type" defaultValue={c.type ?? ""} className="input" /></Field>
            <Field label="Website"><input name="website" defaultValue={c.website ?? ""} className="input" /></Field>
            <Field label="Email"><input name="email" defaultValue={c.email ?? ""} className="input" /></Field>
            <Field label="Phone"><input name="phone" defaultValue={c.phone ?? ""} className="input" /></Field>
            <Field label="Address"><input name="address" defaultValue={c.address ?? ""} className="input" /></Field>
            <Field label="Notes"><textarea name="notes" rows={3} defaultValue={c.notes ?? ""} className="input" /></Field>
            <button className="btn-primary">Save</button>
          </form>
          <form action={deleteCompany} className="mt-4 border-t border-gray-100 pt-4">
            <input type="hidden" name="id" value={id} />
            <button className="btn-danger btn-sm">Delete company</button>
          </form>
        </Card>
      </div>
    </>
  );
}
