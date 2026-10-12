import { requireUser } from "@/lib/auth";
import { ComingSoon } from "@/components/ui";

export default async function Page() {
  await requireUser();
  return (
    <ComingSoon title="Web Forms" phase={2}>
      Build custom lead forms, embed them on your website with one line of code, and have every submission land in Leads.
    </ComingSoon>
  );
}
