import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fullName } from "@/lib/format";
import { NotesPanel } from "@/components/NotesPanel";
import { Card, Field, PageHeader } from "@/components/ui";
import { deleteCompany, updateCompany } from "../actions";

export default async function CompanyPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const c = await db.company.findFirst({
    where: { id, studioId: user.studioId },
    include: { contacts: true, projects: true },
  });
  if (!c) notFound();
  return (
    <>
      <PageHeader title={c.name} subtitle={[c.type, c.website, c.email].filter(Boolean).join(" · ")} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="People">
            {c.contacts.length === 0 ? <p className="text-sm text-gray-500">Assign contacts to this company from their record.</p> :
              c.contacts.map((p) => <Link key={p.id} href={`/contacts/${p.id}`} className="block py-1 text-sm link">{fullName(p)}{p.role && ` · ${p.role}`}</Link>)}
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
