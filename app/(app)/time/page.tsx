import { requireUser } from "@/lib/auth";
import { ComingSoon } from "@/components/ui";

export default async function Page() {
  await requireUser();
  return (
    <ComingSoon title="Time Tracking" phase={3}>
      Start/stop timers per project or session, log hours by activity, and pull billable time onto invoices.
    </ComingSoon>
  );
}
