import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDateTime } from "@/lib/format";
import { AUDIENCES, recipients, type Audience } from "@/lib/newsletter";
import { Badge, Card, Field, PageHeader, Select } from "@/components/ui";
import { deleteCampaign, saveCampaign, sendCampaignNow, testCampaign } from "../actions";

export default async function CampaignPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ msg?: string; error?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const sp = await searchParams;
  const c = await db.campaign.findFirst({ where: { id, studioId: user.studioId }, include: { recipients: { where: { error: { not: null } }, take: 5 } } });
  if (!c) notFound();
  const sent = c.status === "SENT";
  const [audience, tags] = await Promise.all([
    sent ? Promise.resolve([]) : recipients(user.studioId, c.audience as Audience, c.tag),
    db.contact.findMany({ where: { studioId: user.studioId }, select: { tags: true } }).then((r) => [...new Set(r.flatMap((x) => x.tags ?? []))].sort()),
  ]);
  return (
    <>
      <PageHeader title={c.subject} subtitle={sent ? <Badge tone="green">Sent {fmtDateTime(c.sentAt)} to {c.sentCount}</Badge> : `Draft · ${audience.length} would get it right now`} actions={<Link href="/newsletter" className="btn-secondary">All newsletters</Link>} />
      {sp.msg && <p className="mb-4 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">{sp.msg}</p>}
      {sp.error && <p className="mb-4 rounded-md bg-amber-50 px-4 py-2 text-sm text-amber-900">{sp.error}</p>}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Card>
            <form className="space-y-4">
              <input type="hidden" name="id" value={c.id} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Send to"><Select name="audience" defaultValue={c.audience} options={Object.entries(AUDIENCES).map(([value, label]) => ({ value, label }))} /></Field>
                <Field label="Tag (for &ldquo;Contacts with a tag&rdquo;)"><Select name="tag" defaultValue={c.tag} placeholder="—" options={tags.map((t) => ({ value: t, label: t }))} /></Field>
              </div>
              <Field label="Subject"><input name="subject" required defaultValue={c.subject} disabled={sent} className="input" /></Field>
              <Field label="Message ({{first_name}} is filled in for each person; your sign-off and an unsubscribe link are added at the end)"><textarea name="body" required rows={14} defaultValue={c.body} disabled={sent} className="input font-mono text-[13px]" /></Field>
              {!sent && (
                <div className="flex flex-wrap items-center gap-2">
                  <button formAction={saveCampaign} className="btn-secondary">Save</button>
                  <button formAction={testCampaign} className="btn-secondary">Send me a test</button>
                  <label className="ml-auto flex items-center gap-2 text-sm"><input type="checkbox" name="confirm" /> Send to {audience.length} people</label>
                  <button formAction={sendCampaignNow} className="btn-primary">Send now</button>
                </div>
              )}
            </form>
          </Card>
          {c.recipients.length > 0 && <p className="mt-3 text-sm text-amber-800">Some emails failed: {c.recipients.map((r) => `${r.email} (${r.error})`).join("; ")}</p>}
          {!sent && <form action={deleteCampaign} className="mt-3"><input type="hidden" name="id" value={c.id} /><button className="text-xs text-red-600">Delete draft</button></form>}
        </div>
        {!sent && (
          <Card title={`Who gets it (${audience.length})`}>
            <ul className="max-h-96 space-y-1 overflow-y-auto text-sm">{audience.slice(0, 200).map((r) => <li key={r.id}><Link href={`/contacts/${r.id}`} className="link">{r.firstName}</Link> <span className="text-xs text-gray-500">{r.email}</span></li>)}</ul>
            <p className="mt-3 text-xs text-gray-500">Change &ldquo;Send to&rdquo; and Save to update this list. Unsubscribed contacts are left out.</p>
          </Card>
        )}
      </div>
    </>
  );
}
