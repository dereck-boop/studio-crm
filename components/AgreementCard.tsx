import { db } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import { CopyLink } from "./CopyLink";
import { appUrl } from "@/lib/stripe";
import { sendAgreementNow } from "@/app/(app)/admin/agreement/actions";
import { Badge, Card } from "./ui";

/** Agreement status for a client, with a Send button. Used on contact and booking pages. */
export async function AgreementCard({ contactId, bookingId, projectId, back, hasEmail }: { contactId: string | null; bookingId?: string; projectId?: string | null; back: string; hasEmail: boolean }) {
  if (!contactId) return null;
  const list = await db.agreement.findMany({ where: { contactId }, orderBy: { createdAt: "desc" }, take: 3 });
  const latest = list[0];
  return (
    <Card title="Agreement">
      {latest ? (
        <div className="mb-3 space-y-1 text-sm">
          <div className="flex items-center gap-2">
            {latest.signedAt ? <Badge tone="green">Signed {fmtDate(latest.signedAt)}</Badge> : latest.viewedAt ? <Badge tone="amber">Opened, not signed</Badge> : latest.sentAt ? <Badge tone="blue">Sent {fmtDate(latest.sentAt)}</Badge> : <Badge>Not emailed</Badge>}
            <a href={`/sign/${latest.token}`} target="_blank" rel="noreferrer" className="text-xs link">View</a>
          </div>
          {latest.signedName && <p className="text-xs text-gray-500">Signed as {latest.signedName}</p>}
          {!latest.signedAt && <CopyLink url={`${appUrl()}/sign/${latest.token}`} label="Copy signing link" />}
        </div>
      ) : <p className="mb-3 text-sm text-gray-500">No agreement sent yet.</p>}
      <form action={sendAgreementNow}>
        <input type="hidden" name="contactId" value={contactId} />
        {bookingId && <input type="hidden" name="bookingId" value={bookingId} />}
        {projectId && <input type="hidden" name="projectId" value={projectId} />}
        <input type="hidden" name="back" value={back} />
        <button className="btn-secondary btn-sm" disabled={!hasEmail}>{latest ? "Send a new agreement" : "Send agreement"}</button>
        {!hasEmail && <p className="mt-1 text-xs text-gray-500">Add the client&apos;s email first.</p>}
      </form>
    </Card>
  );
}
