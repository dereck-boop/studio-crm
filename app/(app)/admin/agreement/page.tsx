import Link from "next/link";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { fmtDate, fullName } from "@/lib/format";
import { AGREEMENT_VARS, agreementBody, DEFAULT_AGREEMENT } from "@/lib/agreement";
import { Badge, Card, PageHeader } from "@/components/ui";
import { saveAgreementText } from "./actions";

export const metadata = { title: "Recording agreement" };

export default async function AgreementPage() {
  const user = await requireRole("ADMIN");
  const s = user.studio;
  const [preview, recent] = await Promise.all([
    agreementBody(user.studioId, {}),
    db.agreement.findMany({ where: { studioId: user.studioId }, orderBy: { createdAt: "desc" }, take: 30, include: { contact: true } }),
  ]);
  return (
    <>
      <PageHeader title="Recording agreement" subtitle="What clients read and sign online. Send it from any contact or booking, or automatically when a session is confirmed (Studio Settings)." />
      <p className="mb-6 rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">This is a sensible starting point written in plain language, not legal advice. It&apos;s worth having a local entertainment lawyer read it over once; after that it protects you on every project.</p>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Edit the agreement">
          <form action={saveAgreementText} className="space-y-3">
            <textarea aria-label="Agreement text" name="text" rows={28} defaultValue={s.agreementText ?? DEFAULT_AGREEMENT} className="input font-mono text-xs" />
            <p className="text-xs text-gray-500">Fill-ins: {AGREEMENT_VARS.map((v) => <code key={v} className="mr-2">{`{{${v}}}`}</code>)}. {"{{policies}}"} is your Studio policies text.</p>
            <div className="flex gap-2">
              <button className="btn-primary btn-sm">Save</button>
              {s.agreementText && <button name="reset" value="1" formNoValidate className="btn-secondary btn-sm">Go back to the default</button>}
            </div>
          </form>
        </Card>
        <div className="space-y-6">
          <Card title="What a client sees">
            <div className="max-h-[32rem] overflow-y-auto whitespace-pre-wrap text-sm leading-relaxed text-gray-700">{preview}</div>
          </Card>
          <Card title="Sent agreements">
            {recent.length === 0 ? <p className="text-sm text-gray-500">None sent yet. Open a contact or booking and click &ldquo;Send agreement&rdquo;.</p> : (
              <ul className="divide-y divide-gray-100 text-sm">
                {recent.map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-2 py-2">
                    {a.contact ? <Link href={`/contacts/${a.contact.id}`} className="link">{fullName(a.contact)}</Link> : <span>Unknown</span>}
                    <span className="flex items-center gap-2 text-xs text-gray-500">
                      {a.signedAt ? <Badge tone="green">signed {fmtDate(a.signedAt)}</Badge> : a.viewedAt ? <Badge tone="amber">opened, not signed</Badge> : a.sentAt ? <Badge tone="blue">sent {fmtDate(a.sentAt)}</Badge> : <Badge>not emailed</Badge>}
                      <a href={`/sign/${a.token}`} target="_blank" rel="noreferrer" className="link">view</a>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
