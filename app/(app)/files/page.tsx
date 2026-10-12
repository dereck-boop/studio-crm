import { requireUser } from "@/lib/auth";
import { ComingSoon } from "@/components/ui";

export default async function Page() {
  await requireUser();
  return (
    <ComingSoon title="Files & Review" phase={2}>
      Upload mixes and masters to S3-compatible storage, share protected review links where clients leave timestamped comments on a waveform, manage versions, and send large final deliveries.
    </ComingSoon>
  );
}
