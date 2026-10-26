import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fullName } from "@/lib/format";
import { Card, Empty, PageHeader } from "@/components/ui";
import { createCompany } from "./actions";

export const metadata = { title: "Companies" };

export default async function CompaniesPage() {
  const user = await requireUser();
  const companies = await db.company.findMany({
    where: { studioId: user.studioId },
    orderBy: { name: "asc" },
    include: { contacts: { orderBy: { createdAt: "asc" } } },
  });
  return (
    <>
      <PageHeader title="Companies" subtitle="Labels, publishers, agencies and brands" />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card overflow-x-auto lg:col-span-2">
          {companies.length === 0 ? <Empty>No companies yet.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Company</th><th>Contact</th><th>Title</th><th>Email</th><th>Website</th></tr></thead>
              <tbody>
                {companies.map((c) => {
                  const p = c.contacts[0];
                  return (
                    <tr key={c.id}>
                      <td><Link href={`/companies/${c.id}`} className="font-medium link">{c.name}</Link>{c.type && <div className="text-xs text-gray-500">{c.type}</div>}</td>
                      <td>{p ? <Link href={`/contacts/${p.id}`} className="link">{fullName(p)}</Link> : ""}{c.contacts.length > 1 && <span className="text-xs text-gray-500"> +{c.contacts.length - 1}</span>}</td>
                      <td>{p?.title}</td>
                      <td>{p?.email ?? c.email}</td>
                      <td>{c.website && <a href={c.website.startsWith("http") ? c.website : `https://${c.website}`} target="_blank" rel="noreferrer" className="link">{c.website.replace(/^https?:\/\//, "")}</a>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        <Card title="Add company">
          <form action={createCompany} className="space-y-3">
            <input aria-label="Company name" name="name" required placeholder="Company name" className="input" />
            <input aria-label="Label, publisher, agency" name="type" placeholder="Label, publisher, agency…" className="input" />
            <div className="grid grid-cols-2 gap-2">
              <input aria-label="Contact first name" name="firstName" placeholder="Contact first name" className="input" />
              <input aria-label="Last name" name="lastName" placeholder="Last name" className="input" />
            </div>
            <input aria-label="Contact's title" name="title" placeholder="Contact's title" className="input" />
            <input aria-label="Contact's email" name="personEmail" type="email" placeholder="Contact's email" className="input" />
            <input aria-label="Website" name="website" placeholder="Website" className="input" />
            <textarea aria-label="Notes" name="notes" rows={3} placeholder="Notes" className="input" />
            <button className="btn-primary">Add</button>
          </form>
        </Card>
      </div>
    </>
  );
}
