import Link from "next/link";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate, fullName } from "@/lib/format";
import { findByCode, labelCode } from "@/lib/gear";
import { GearCheck } from "@/components/GearCheck";
import { ScanBox } from "@/components/ScanBox";
import { Badge, Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Scan gear" };

/** Check gear in and out by scanning its label. Also lists everything out right now. */
export default async function ScanPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const user = await requireUser();
  const { code } = await searchParams;
  const [item, out] = await Promise.all([
    code ? findByCode(user.studioId, code) : null,
    db.equipmentCheckout.findMany({ where: { checkedInAt: null, equipment: { studioId: user.studioId } }, include: { equipment: true, contact: true }, orderBy: { dueBackAt: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="Scan gear" subtitle="Check things out and back in by scanning their label." actions={<><Link href="/equipment/labels" className="btn-secondary">Print labels</Link><Link href="/equipment" className="btn-secondary">All gear</Link></>} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Scan"><ScanBox /></Card>
          {code && !item && <p className="rounded-md bg-amber-50 px-4 py-3 text-sm text-amber-900">Nothing matches &ldquo;{code}&rdquo;. Add the code to an item&apos;s Barcode field, or print its label from the gear page.</p>}
          {item && (
            <Card title={item.name} actions={<Link href={`/equipment/${item.id}`} className="text-sm link">Open</Link>}>
              <p className="mb-3 text-xs text-gray-500">{[item.category, [item.make, item.model].filter(Boolean).join(" "), item.serialNumber && `S/N ${item.serialNumber}`, labelCode(item)].filter(Boolean).join(" · ")}</p>
              <GearCheck studioId={user.studioId} gear={item} back={`/equipment/scan?code=${encodeURIComponent(code!)}`} />
            </Card>
          )}
        </div>
        <Card title={`Out right now · ${out.length}`}>
          {out.length === 0 ? <p className="text-sm text-gray-500">Everything is in.</p> : (
            <ul className="divide-y divide-gray-100 text-sm">
              {out.map((c) => (
                <li key={c.id} className="py-2">
                  <Link href={`/equipment/${c.equipmentId}`} className="font-medium link">{c.equipment.name}</Link>
                  <div className="text-xs text-gray-500">{c.contact ? fullName(c.contact) : c.outTo}{c.dueBackAt && <> · due {fmtDate(c.dueBackAt)}</>} {c.dueBackAt && c.dueBackAt < new Date() && <Badge tone="red">late</Badge>}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
