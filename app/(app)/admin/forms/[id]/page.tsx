import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { parseFields } from "@/lib/leadForms";
import { appUrl } from "@/lib/stripe";
import { CopyLink } from "@/components/CopyLink";
import { FormBuilder } from "@/components/FormBuilder";
import { Card, Field, PageHeader } from "@/components/ui";
import { deleteLeadForm, saveLeadForm } from "../actions";

export default async function EditFormPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ saved?: string }> }) {
  const user = await requireRole("ADMIN");
  const { id } = await params;
  const { saved } = await searchParams;
  const form = await db.leadForm.findFirst({ where: { id, studioId: user.studioId }, include: { _count: { select: { leads: true } } } });
  if (!form) notFound();
  const url = `${appUrl()}/f/${user.studio.slug}/${form.slug}`;
  const embed = `<iframe src="${url}?embed=1" data-studio-form style="width:100%;height:900px;border:0" title="${form.name}"></iframe>\n<script src="${appUrl()}/embed.js" async></script>`;
  return (
    <>
      <PageHeader
        title={form.name}
        subtitle={<Link href={`/leads?view=list&form=${form.id}`} className="link">{form._count.leads} submissions</Link>}
        actions={<><a href={url} target="_blank" rel="noreferrer" className="btn-secondary">Open form</a><CopyLink url={url} label="Copy link" /></>}
      />
      {saved && <p className="mb-4 rounded-md bg-emerald-50 px-4 py-2 text-sm text-emerald-800">Saved.</p>}
      <div className="grid gap-6 xl:grid-cols-3">
        <form action={saveLeadForm} className="space-y-6 xl:col-span-2">
          <input type="hidden" name="id" value={form.id} />
          <Card title="Settings">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Form name"><input name="name" required defaultValue={form.name} className="input" /></Field>
              <Field label="Link name"><input name="slug" defaultValue={form.slug} className="input" /></Field>
              <Field label="Intro text" className="sm:col-span-2"><textarea name="description" rows={2} defaultValue={form.description ?? ""} className="input" /></Field>
              <Field label="Message after sending" className="sm:col-span-2"><input name="successText" defaultValue={form.successText} className="input" /></Field>
              <Field label="Send new-lead alerts to"><input name="notifyEmail" type="email" defaultValue={form.notifyEmail ?? ""} placeholder={user.studio.email ?? "studio email"} className="input" /></Field>
              <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={form.active} /> Form is live</label>
            </div>
          </Card>
          <Card title="Questions">
            <FormBuilder initial={parseFields(form.fields)} />
          </Card>
          <button className="btn-primary">Save form</button>
        </form>
        <div className="space-y-6">
          <Card title="Put it on your website">
            <p className="mb-2 text-sm text-gray-600">Paste this where the form should appear. It resizes to fit.</p>
            <textarea aria-label="Form fields" readOnly rows={5} value={embed} className="input font-mono text-xs" />
            <div className="mt-2"><CopyLink url={embed} label="Copy embed code" /></div>
            <p className="mt-4 text-sm text-gray-600">Or link to it directly: <a href={url} target="_blank" rel="noreferrer" className="link break-all">{url}</a></p>
          </Card>
          <Card title="Delete">
            <form action={deleteLeadForm}>
              <input type="hidden" name="id" value={form.id} />
              <p className="mb-2 text-sm text-gray-600">Leads already submitted are kept.</p>
              <button className="btn-danger btn-sm">Delete form</button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
