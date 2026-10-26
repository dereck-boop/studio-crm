import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { ago, fullName, money, titleCase } from "@/lib/format";
import { LEAD_STATUSES, leadTone } from "@/lib/status";
import { Badge, PageHeader } from "@/components/ui";

export const metadata = { title: "Leads" };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<{ view?: string; form?: string }> }) {
  const user = await requireUser();
  const { view, form } = await searchParams;
  const leads = await db.lead.findMany({
    where: { studioId: user.studioId, ...(form ? { formId: form } : {}) },
    orderBy: { createdAt: "desc" },
    include: { contact: true, artist: true, owner: { select: { name: true } } },
  });
  const person = (l: (typeof leads)[number]) => (l.contact ? fullName(l.contact) : l.name ?? l.email ?? "—");
  const act = (l: (typeof leads)[number]) => l.artist?.name ?? l.artistName;
  const who = (l: (typeof leads)[number]) => [act(l), person(l)].filter(Boolean).join(" · ");
  const board = view !== "list";
  return (
    <>
      <PageHeader
        title="Leads"
        subtitle={`${leads.filter((l) => !["WON", "LOST"].includes(l.status)).length} active in pipeline`}
        actions={
          <>
            <Link href={board ? "/leads?view=list" : "/leads"} className="btn-secondary">{board ? "List view" : "Board view"}</Link>
            <Link href="/leads/dm" className="btn-secondary">Log a DM</Link>
            <Link href="/leads/new" className="btn-primary">New lead</Link>
          </>
        }
      />
      {board ? (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {LEAD_STATUSES.map((s) => {
            const col = leads.filter((l) => l.status === s);
            return (
              <div key={s} className="w-56 shrink-0 xl:w-auto xl:min-w-0 xl:flex-1">
                <div className="mb-2 flex items-center justify-between px-1">
                  <Badge tone={leadTone[s]}>{titleCase(s)}</Badge>
                  <span className="text-xs text-gray-500">{col.length}</span>
                </div>
                <div className="space-y-2">
                  {col.map((l) => (
                    <Link key={l.id} href={`/leads/${l.id}`} className="card block p-3 hover:border-brand-500">
                      <div className="text-sm font-medium text-gray-900">{l.title}</div>
                      <div className="mt-0.5 text-xs text-gray-500">{who(l)}</div>
                      <div className="mt-2 flex justify-between text-xs text-gray-400">
                        <span>{l.budget ? money(l.budget) : l.source ?? ""}</span>
                        <span>{ago(l.createdAt)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="data-table">
            <thead><tr><th>Lead</th><th>Band / artist</th><th>Contact</th><th>Status</th><th>Source</th><th>Budget</th><th>Owner</th><th>Created</th></tr></thead>
            <tbody>
              {leads.map((l) => (
                <tr key={l.id}>
                  <td><Link href={`/leads/${l.id}`} className="font-medium link">{l.title}</Link></td>
                  <td>{act(l)}</td>
                  <td>{person(l)}</td>
                  <td><Badge tone={leadTone[l.status]}>{titleCase(l.status)}</Badge></td>
                  <td>{l.source}</td>
                  <td>{l.budget ? money(l.budget) : ""}</td>
                  <td>{l.owner?.name}</td>
                  <td>{ago(l.createdAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
