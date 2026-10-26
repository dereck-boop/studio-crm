import QRCode from "qrcode";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { labelCode } from "@/lib/gear";
import { appUrl } from "@/lib/stripe";
import { PrintButton } from "@/components/PrintButton";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "Gear labels" };

/**
 * Printable QR labels. The QR opens the item's scan page, so any phone camera can check it out or
 * in; a USB or Bluetooth scanner on the Scan page reads it the same way. The code is printed too.
 */
export default async function LabelsPage({ searchParams }: { searchParams: Promise<{ ids?: string; category?: string }> }) {
  const user = await requireUser();
  const { ids, category } = await searchParams;
  const list = await db.equipment.findMany({
    where: { studioId: user.studioId, status: { not: "RETIRED" }, ...(ids ? { id: { in: ids.split(",") } } : {}), ...(category ? { category } : {}) },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });
  const labels = await Promise.all(list.map(async (g) => {
    const code = labelCode(g);
    return { id: g.id, name: g.name, code, qr: await QRCode.toDataURL(`${appUrl()}/equipment/scan?code=${encodeURIComponent(code)}`, { margin: 0, width: 160 }) };
  }));
  return (
    <>
      <div className="print:hidden">
        <PageHeader title="Gear labels" subtitle={`${labels.length} label${labels.length === 1 ? "" : "s"}. Print on sticker paper (or plain paper and tape), cut out and stick on.`} actions={<PrintButton />} />
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-2">
        {labels.map((l) => (
          <div key={l.id} className="flex items-center gap-3 rounded-md border border-gray-300 bg-white p-3 break-inside-avoid">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={l.qr} alt="" width={72} height={72} />
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-black">{l.name}</div>
              <div className="font-mono text-xs text-gray-700">{l.code}</div>
              <div className="text-[10px] uppercase tracking-wider text-gray-500">{user.studio.name}</div>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
