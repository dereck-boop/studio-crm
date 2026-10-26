import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { appUrl } from "@/lib/stripe";
import { CopyLink } from "@/components/CopyLink";
import { Badge, Card, Empty, PageHeader } from "@/components/ui";
import { createLeadForm } from "./actions";

export const metadata = { title: "Web forms" };

export default async function FormsPage() {
  const user = await requireRole("ADMIN");
  const forms = await db.leadForm.findMany({ where: { studioId: user.studioId }, orderBy: { createdAt: "asc" }, include: { _count: { select: { leads: true } } } });
  const newButton = <form action={createLeadForm}><button className="btn-primary">New form</button></form>;
  return (
    <>
      <PageHeader title="Web forms" subtitle="Put a form on your website. Every submission lands in Leads and emails you." actions={newButton} />
      {forms.length === 0 ? (
        <Card><Empty action={newButton}>No forms yet. Start with a ready-made contact form and adjust the questions.</Empty></Card>
      ) : (
        <Card>
          <table className="data-table">
            <thead><tr><th>Form</th><th>Submissions</th><th>Status</th><th /></tr></thead>
            <tbody>
              {forms.map((f) => (
                <tr key={f.id}>
                  <td><Link href={`/admin/forms/${f.id}`} className="link font-medium">{f.name}</Link></td>
                  <td><Link href={`/leads?view=list&form=${f.id}`} className="link">{f._count.leads}</Link></td>
                  <td>{f.active ? <Badge tone="green">Live</Badge> : <Badge>Off</Badge>}</td>
                  <td className="text-right"><CopyLink url={`${appUrl()}/f/${user.studio.slug}/${f.slug}`} label="Copy link" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </>
  );
}
