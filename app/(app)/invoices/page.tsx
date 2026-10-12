import { requireUser } from "@/lib/auth";
import { ComingSoon } from "@/components/ui";

export default async function Page() {
  await requireUser();
  return (
    <ComingSoon title="Invoices" phase={2}>
      Custom invoices, milestone billing, billable time and gear on invoices, partial payments, Stripe pay links, and overdue tracking. The data model is already in place.
    </ComingSoon>
  );
}
