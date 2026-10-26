import { requireUser } from "@/lib/auth";
import { LeadForm } from "@/components/LeadForm";
import { Card, PageHeader } from "@/components/ui";
import { createLead } from "../actions";

export const metadata = { title: "New lead" };

export default async function NewLeadPage() {
  const user = await requireUser();
  return (
    <>
      <PageHeader title="New lead" />
      <Card><LeadForm studioId={user.studioId} action={createLead} submit="Create lead" /></Card>
    </>
  );
}
