import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { Card, Empty, PageHeader } from "@/components/ui";
import { createCompany } from "./actions";

export default async function CompaniesPage() {
  const user = await requireUser();
  const companies = await db.company.findMany({
    where: { studioId: user.studioId },
    orderBy: { name: "asc" },
    include: { _count: { select: { contacts: true, projects: true } } },
  });
  return (
    <>
      <PageHeader title="Companies" subtitle="Labels, publishers, agencies and brands" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card overflow-x-auto lg:col-span-2">
          {companies.length === 0 ? <Empty>No companies yet.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Name</th><th>Type</th><th>Contacts</th><th>Projects</th></tr></thead>
              <tbody>
                {companies.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/companies/${c.id}`} className="font-medium link">{c.name}</Link></td>
                    <td>{c.type}</td><td>{c._count.contacts}</td><td>{c._count.projects}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <Card title="Add company">
          <form action={createCompany} className="space-y-3">
            <input name="name" required placeholder="Name" className="input" />
            <input name="type" placeholder="Label, publisher, agency…" className="input" />
            <input name="website" placeholder="Website" className="input" />
            <input name="email" type="email" placeholder="Email" className="input" />
            <button className="btn-primary">Add</button>
          </form>
        </Card>
      </div>
    </>
  );
}
