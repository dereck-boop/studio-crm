import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, fullName, money, titleCase } from "@/lib/format";
import { LEAD_STATUSES, leadTone } from "@/lib/status";
import { LeadForm } from "@/components/LeadForm";
import { NotesPanel } from "@/components/NotesPanel";
import { TasksPanel } from "@/components/TasksPanel";
import { Badge, Card, PageHeader } from "@/components/ui";
import { convertLead, deleteLead, setLeadStatus, updateLead } from "../actions";

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const lead = await db.lead.findFirst({
    where: { id, studioId: user.studioId },
    include: { contact: true, artist: true, project: true, form: true },
  });
  if (!lead) notFound();
  const path = `/leads/${id}`;
  const formData = lead.formData as Record<string, string> | null;
  return (
    <>
      <PageHeader
        title={lead.title}
        subtitle={<span className="flex items-center gap-2"><Badge tone={leadTone[lead.status]}>{titleCase(lead.status)}</Badge>{lead.source && <span>via {lead.source}</span>}</span>}
        actions={lead.project ? (
          <Link href={`/projects/${lead.project.id}`} className="btn-primary">Open project</Link>
        ) : (
          <form action={convertLead}>
            <input type="hidden" name="id" value={id} />
            <button className="btn-primary">Convert to project</button>
          </form>
        )}
      />
      <div className="mb-6 flex flex-wrap gap-1">
        {LEAD_STATUSES.map((s) => (
          <form key={s} action={setLeadStatus}>
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="status" value={s} />
            <button className={`rounded-[3px] border px-3 py-1 text-xs ${lead.status === s ? "border-brand-600 bg-brand-600 text-white" : "border-gray-300 bg-white text-gray-600 hover:bg-gray-50"}`}>
              {titleCase(s)}
            </button>
          </form>
        ))}
      </div>
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Summary">
            <dl className="grid gap-3 text-sm sm:grid-cols-3">
              <div><dt className="label">Contact person</dt><dd>{lead.contact ? <Link className="link" href={`/contacts/${lead.contact.id}`}>{fullName(lead.contact)}</Link> : lead.name ?? "—"}</dd></div>
              <div><dt className="label">Band / artist</dt><dd>{lead.artist ? <Link className="link" href={`/artists/${lead.artist.id}`}>{lead.artist.name}</Link> : lead.artistName ? <>{lead.artistName} <span className="text-xs text-gray-500">(added to Artists when converted)</span></> : "—"}</dd></div>
              <div><dt className="label">Budget</dt><dd>{lead.budget ? money(lead.budget) : "—"}</dd></div>
              <div><dt className="label">Project type</dt><dd>{lead.projectType ?? "—"}</dd></div>
              <div><dt className="label">Service</dt><dd>{lead.serviceType ?? "—"}</dd></div>
              <div><dt className="label">Desired start</dt><dd>{fmtDate(lead.desiredDate)}</dd></div>
            </dl>
            {lead.message && <p className="mt-4 whitespace-pre-wrap rounded-md bg-gray-50 p-3 text-sm text-gray-700">{lead.message}</p>}
            {formData && (
              <div className="mt-4">
                <div className="label">Submitted on {lead.form?.name ?? "web form"}</div>
                <dl className="grid gap-2 text-sm sm:grid-cols-2">
                  {Object.entries(formData).map(([k, v]) => <div key={k}><dt className="text-gray-500">{k}</dt><dd>{String(v)}</dd></div>)}
                </dl>
              </div>
            )}
          </Card>
          <NotesPanel parent={{ leadId: id }} path={path} />
        </div>
        <div className="space-y-6">
          <TasksPanel parent={{ leadId: id }} path={path} studioId={user.studioId} />
          <Card title="Edit lead">
            <LeadForm studioId={user.studioId} lead={lead} action={updateLead} submit="Save" />
            <form action={deleteLead} className="mt-4 border-t border-gray-100 pt-4">
              <input type="hidden" name="id" value={id} />
              <button className="btn-danger btn-sm">Delete lead</button>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
