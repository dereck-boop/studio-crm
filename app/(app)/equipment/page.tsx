import { requireUser } from "@/lib/auth";
import { ComingSoon } from "@/components/ui";

export default async function Page() {
  await requireUser();
  return (
    <ComingSoon title="Equipment" phase={3}>
      Gear inventory with photos and serials, reserve gear on bookings with conflict warnings, barcode / phone-camera check in and out, damage logs, and billing gear on invoices.
    </ComingSoon>
  );
}
