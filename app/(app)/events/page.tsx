import { requireUser } from "@/lib/auth";
import { ComingSoon } from "@/components/ui";

export default async function Page() {
  await requireUser();
  return (
    <ComingSoon title="Events" phase={3}>
      Studio events, showcases, release dates and holidays alongside your bookings.
    </ComingSoon>
  );
}
