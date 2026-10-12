import { requireUser } from "@/lib/auth";
import { ComingSoon } from "@/components/ui";

export default async function Page() {
  await requireUser();
  return (
    <ComingSoon title="Quotes" phase={2}>
      Build quotes from your price list, send a client link they can accept, and convert accepted quotes to invoices in one click. The data model is already in place.
    </ComingSoon>
  );
}
