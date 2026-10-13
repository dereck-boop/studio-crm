import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { fmtDate } from "@/lib/format";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const dollars = (c: number | null) => (c == null ? "" : (c / 100).toFixed(2));

/** Inventory as a spreadsheet for the insurance company (excludes retired gear). */
export async function GET() {
  const user = await requireUser();
  const gear = await db.equipment.findMany({ where: { studioId: user.studioId, status: { not: "RETIRED" } }, orderBy: [{ category: "asc" }, { name: "asc" }] });
  const rows = [
    ["Item", "Category", "Make", "Model", "Serial number", "Asset tag", "Location", "Purchase date", "Purchase price", "Current value", "Value checked", "Notes"],
    ...gear.map((g) => [g.name, g.category, g.make, g.model, g.serialNumber, g.assetTag, g.location, g.purchaseDate ? fmtDate(g.purchaseDate) : "", dollars(g.purchasePrice), dollars(g.currentValue), g.valuedAt ? fmtDate(g.valuedAt) : "", g.notes]),
    [],
    ["Total", "", "", "", "", "", "", "", dollars(gear.reduce((s, g) => s + (g.purchasePrice ?? 0), 0)), dollars(gear.reduce((s, g) => s + (g.currentValue ?? 0), 0))],
  ];
  const csv = rows.map((r) => r.map(cell).join(",")).join("\r\n");
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="equipment-inventory-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
