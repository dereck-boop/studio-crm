import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fullName } from "@/lib/format";
import { NETWORK_ROLES } from "@/lib/network";
import { Card, Empty, PageHeader } from "@/components/ui";

export const metadata = { title: "Network" };

/** The people you hire, work with and pitch to: session players, photographers, curators, press. */
export default async function NetworkPage({ searchParams }: { searchParams: Promise<{ role?: string; q?: string }> }) {
  const user = await requireUser();
  const { role, q } = await searchParams;
  const people = await db.contact.findMany({
    where: {
      studioId: user.studioId,
      networkRole: role ? role : { not: null },
      ...(q ? { OR: [{ firstName: { contains: q, mode: "insensitive" } }, { lastName: { contains: q, mode: "insensitive" } }, { notes: { contains: q, mode: "insensitive" } }, { networkRole: { contains: q, mode: "insensitive" } }] } : {}),
    },
    include: { company: true },
    orderBy: [{ networkRole: "asc" }, { firstName: "asc" }],
  });
  const counts = await db.contact.groupBy({ by: ["networkRole"], where: { studioId: user.studioId, networkRole: { not: null } }, _count: true });
  const roles = [...new Set([...NETWORK_ROLES, ...counts.map((c) => c.networkRole!)])].filter((r) => counts.some((c) => c.networkRole === r));
  const byRole = new Map<string, typeof people>();
  for (const p of people) byRole.set(p.networkRole!, [...(byRole.get(p.networkRole!) ?? []), p]);

  return (
    <>
      <PageHeader title="Network" subtitle="Who to call for a session player, a photo shoot, a playlist pitch or press. Anyone with a network role on their contact shows here." actions={<Link href="/contacts/new" className="btn-primary">Add a person</Link>} />
      <form className="mb-4 flex flex-wrap gap-2">
        <input aria-label="Search names, roles, notes" name="q" defaultValue={q ?? ""} placeholder="Search names, roles, notes" className="input w-64" />
        {role && <input type="hidden" name="role" value={role} />}
        <button className="btn-secondary">Search</button>
      </form>
      <div className="mb-6 flex flex-wrap gap-2 text-sm">
        <Link href="/network" className={`rounded-[3px] border px-3 py-1 ${!role ? "border-black bg-black text-white" : "border-gray-300 hover:bg-gray-50"}`}>All</Link>
        {roles.map((r) => <Link key={r} href={`/network?role=${encodeURIComponent(r)}`} className={`rounded-[3px] border px-3 py-1 ${role === r ? "border-black bg-black text-white" : "border-gray-300 hover:bg-gray-50"}`}>{r} ({counts.find((c) => c.networkRole === r)?._count})</Link>)}
      </div>
      {people.length === 0 ? (
        <Card><Empty>Nobody yet. Open a contact, click Edit, and pick a network role (and their rate if they charge one).</Empty></Card>
      ) : (
        <div className="space-y-6">
          {[...byRole.entries()].map(([r, list]) => (
            <Card key={r} title={r}>
              <div className="-mx-5 overflow-x-auto">
                <table className="data-table">
                  <thead><tr><th>Name</th><th>Rate</th><th>Email</th><th>Phone</th><th>Notes</th></tr></thead>
                  <tbody>
                    {list.map((p) => (
                      <tr key={p.id}>
                        <td><Link href={`/contacts/${p.id}`} className="font-medium link">{fullName(p)}</Link>{p.company && <div className="text-xs text-gray-500">{p.company.name}</div>}</td>
                        <td>{p.rate ?? "—"}</td>
                        <td>{p.email ? <a href={`mailto:${p.email}`} className="link">{p.email}</a> : "—"}</td>
                        <td>{p.phone ?? "—"}</td>
                        <td className="max-w-xs truncate text-xs text-gray-500">{p.notes ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
