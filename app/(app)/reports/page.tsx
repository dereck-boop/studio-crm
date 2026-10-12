import { requireUser } from "@/lib/auth";
import { ComingSoon } from "@/components/ui";

export default async function Page() {
  await requireUser();
  return (
    <ComingSoon title="Reports" phase={3}>
      Lead performance and referral sources, revenue by project and month, outstanding balances, room utilization, engineer hours, plus a custom report builder with saved reports.
    </ComingSoon>
  );
}
