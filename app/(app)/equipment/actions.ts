"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { EquipmentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { toCents } from "@/lib/format";
import { date, req, str } from "@/lib/form";
import { logActivity } from "@/lib/activity";
import { resolveClient } from "@/lib/contacts";
import { createInvoice } from "@/lib/invoices";
import { fmtDateTime } from "@/lib/format";
import { gearClash } from "@/lib/gear";

const STATUSES: EquipmentStatus[] = ["AVAILABLE", "CHECKED_OUT", "REPAIR", "RETIRED"];

function fields(fd: FormData) {
  const status = (str(fd, "status") ?? "AVAILABLE") as EquipmentStatus;
  return {
    name: req(fd, "name", "Name"),
    category: str(fd, "category"),
    make: str(fd, "make"),
    model: str(fd, "model"),
    serialNumber: str(fd, "serialNumber"),
    assetTag: str(fd, "assetTag"),
    barcode: str(fd, "barcode"),
    rentalRate: toCents(fd.get("rentalRate")),
    location: str(fd, "location"),
    purchaseDate: date(fd, "purchaseDate"),
    purchasePrice: toCents(fd.get("purchasePrice")),
    currentValue: toCents(fd.get("currentValue")),
    photoUrl: str(fd, "photoUrl"),
    notes: str(fd, "notes"),
    status: STATUSES.includes(status) ? status : "AVAILABLE",
  };
}

async function barcodeFree(studioId: string, barcode: string | null, id?: string) {
  if (!barcode) return;
  const other = await db.equipment.findFirst({ where: { studioId, barcode, id: id ? { not: id } : undefined } });
  if (other) throw new Error(`Barcode ${barcode} is already on “${other.name}”`);
}

async function createEquipment(fd: FormData) {
  const user = await requireUser();
  const data = fields(fd);
  await barcodeFree(user.studioId, data.barcode);
  await db.equipment.create({ data: { studioId: user.studioId, ...data, valuedAt: data.currentValue != null ? new Date() : null } });
  revalidatePath("/equipment");
  if (fd.get("addAnother") === null) redirect("/equipment");
}

async function updateEquipment(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  const before = await db.equipment.findFirst({ where: { id, studioId: user.studioId } });
  if (!before) throw new Error("Not found");
  const data = fields(fd);
  await barcodeFree(user.studioId, data.barcode, id);
  // Re-stamp the valuation date whenever the value is changed or re-confirmed.
  const revalued = data.currentValue !== before.currentValue || fd.get("confirmValue") !== null;
  await db.equipment.update({ where: { id }, data: { ...data, valuedAt: revalued && data.currentValue != null ? new Date() : before.valuedAt } });
  revalidatePath(`/equipment/${id}`);
  revalidatePath("/equipment");
}

async function deleteEquipment(fd: FormData) {
  const user = await requireUser();
  await db.equipment.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  redirect("/equipment");
}

async function ownGear(studioId: string, id: string) {
  const g = await db.equipment.findFirst({ where: { id, studioId }, include: { checkouts: { where: { checkedInAt: null } } } });
  if (!g) throw new Error("Not found");
  return g;
}

const back = (fd: FormData, id: string) => str(fd, "back") ?? `/equipment/${id}`;

/** Hands an item to a client, engineer or anyone else, with when it's due back and its condition. */
async function checkOutGear(fd: FormData) {
  const user = await requireUser();
  const g = await ownGear(user.studioId, req(fd, "id"));
  if (g.checkouts.length) throw new Error(`${g.name} is already checked out. Check it in first.`);
  const contactId = await resolveClient(fd, user.studioId, "contactId");
  const outTo = str(fd, "outTo");
  if (!contactId && !outTo) throw new Error("Who is taking it?");
  await db.$transaction([
    db.equipmentCheckout.create({ data: { equipmentId: g.id, userId: user.id, contactId, outTo, bookingId: str(fd, "bookingId"), dueBackAt: date(fd, "dueBackAt"), conditionOut: str(fd, "conditionOut"), notes: str(fd, "notes") } }),
    db.equipment.update({ where: { id: g.id }, data: { status: "CHECKED_OUT" } }),
  ]);
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "equipment", entityId: g.id, action: "updated", summary: `Checked out ${g.name}` });
  revalidatePath("/equipment");
  redirect(back(fd, g.id));
}

/** Takes an item back; reporting damage logs an issue and can send it for repair. */
async function checkInGear(fd: FormData) {
  const user = await requireUser();
  const g = await ownGear(user.studioId, req(fd, "id"));
  const open = g.checkouts[0];
  if (!open) redirect(back(fd, g.id));
  const damage = str(fd, "damage");
  const repair = damage && fd.get("sendToRepair") !== null;
  await db.$transaction([
    db.equipmentCheckout.update({ where: { id: open.id }, data: { checkedInAt: new Date(), conditionIn: str(fd, "conditionIn") ?? (damage ? "Damaged" : null) } }),
    db.equipment.update({ where: { id: g.id }, data: { status: repair ? "REPAIR" : "AVAILABLE" } }),
    ...(damage ? [db.equipmentIssue.create({ data: { equipmentId: g.id, checkoutId: open.id, description: damage, chargeTo: fd.get("chargeClient") !== null ? open.contactId : null } })] : []),
  ]);
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "equipment", entityId: g.id, action: "updated", summary: `Checked in ${g.name}${damage ? " (damage reported)" : ""}` });
  revalidatePath("/equipment");
  redirect(back(fd, g.id));
}

async function reportIssue(fd: FormData) {
  const user = await requireUser();
  const g = await ownGear(user.studioId, req(fd, "id"));
  await db.equipmentIssue.create({ data: { equipmentId: g.id, description: req(fd, "description", "What's wrong"), repairCost: toCents(fd.get("repairCost")), chargeTo: str(fd, "chargeTo") } });
  if (fd.get("sendToRepair") !== null) await db.equipment.update({ where: { id: g.id }, data: { status: "REPAIR" } });
  revalidatePath(`/equipment/${g.id}`);
}

/**
 * Closes an issue: what was done, what it cost (optionally logged as a repair expense), and
 * optionally an invoice to the client who damaged it. The item goes back in service once no
 * issues are left open.
 */
async function resolveIssue(fd: FormData) {
  const user = await requireUser();
  const issue = await db.equipmentIssue.findFirst({ where: { id: req(fd, "issueId"), equipment: { studioId: user.studioId } }, include: { equipment: true } });
  if (!issue) throw new Error("Not found");
  const cost = toCents(fd.get("repairCost")) ?? issue.repairCost;
  const chargeTo = str(fd, "chargeTo") ?? issue.chargeTo;
  let expenseId: string | null = issue.expenseId;
  if (cost && fd.get("logExpense") !== null && !expenseId) {
    const e = await db.expense.create({ data: { studioId: user.studioId, date: new Date(), vendor: str(fd, "vendor") ?? "Repair", category: "Repairs and maintenance", amount: cost, paidWith: str(fd, "paidWith"), description: `Repair: ${issue.equipment.name}. ${issue.description}` } });
    expenseId = e.id;
  }
  let invoiceId: string | null = issue.invoiceId;
  const charge = toCents(fd.get("chargeAmount")) ?? cost;
  if (chargeTo && charge && fd.get("billClient") !== null && !invoiceId) {
    const inv = await createInvoice(
      user.studioId,
      { contactId: chargeTo, dueDate: new Date(Date.now() + 14 * 864e5), terms: user.studio.invoiceTerms },
      [{ description: `Damage to ${issue.equipment.name}: ${issue.description}`, quantity: 1, unitPrice: charge, taxable: false }],
    );
    invoiceId = inv.id;
  }
  await db.equipmentIssue.update({ where: { id: issue.id }, data: { resolvedAt: new Date(), resolution: str(fd, "resolution"), repairCost: cost, chargeTo, expenseId, invoiceId } });
  const stillOpen = await db.equipmentIssue.count({ where: { equipmentId: issue.equipmentId, resolvedAt: null } });
  if (!stillOpen && issue.equipment.status === "REPAIR") await db.equipment.update({ where: { id: issue.equipmentId }, data: { status: "AVAILABLE" } });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "equipment", entityId: issue.equipmentId, action: "updated", summary: `Resolved an issue on ${issue.equipment.name}` });
  if (invoiceId && !issue.invoiceId) redirect(`/invoices/${invoiceId}`);
  revalidatePath(`/equipment/${issue.equipmentId}`);
}

/** Reserves gear for a session, warning when it's booked elsewhere at the same time or in repair. */
async function reserveGear(fd: FormData) {
  const user = await requireUser();
  const b = await db.booking.findFirst({ where: { id: req(fd, "bookingId"), studioId: user.studioId } });
  if (!b) throw new Error("Booking not found");
  const to = (msg?: string) => redirect(`/bookings/${b.id}${msg ? `?gear_error=${encodeURIComponent(msg)}` : ""}#gear`);
  const g = await db.equipment.findFirst({ where: { id: req(fd, "equipmentId", "Gear"), studioId: user.studioId } });
  if (!g) to("Pick an item");
  if (fd.get("override") === null) {
    const clash = await gearClash(user.studioId, g!.id, b);
    if (clash) to(`${g!.name} is already reserved for “${clash.booking.title}” (${fmtDateTime(clash.booking.startsAt)}). Tick “Reserve anyway” to double-book it.`);
    if (g!.status === "REPAIR" || g!.status === "RETIRED") to(`${g!.name} is ${g!.status === "REPAIR" ? "in repair" : "retired"}. Tick “Reserve anyway” if it'll be back in time.`);
  }
  await db.equipmentReservation.upsert({
    where: { equipmentId_bookingId: { equipmentId: g!.id, bookingId: b.id } },
    create: { equipmentId: g!.id, bookingId: b.id, billable: fd.get("billable") !== null },
    update: { billable: fd.get("billable") !== null },
  });
  to();
}

async function unreserveGear(fd: FormData) {
  const user = await requireUser();
  const bookingId = req(fd, "bookingId");
  await db.equipmentReservation.deleteMany({ where: { bookingId, equipmentId: req(fd, "equipmentId"), booking: { studioId: user.studioId } } });
  redirect(`/bookings/${bookingId}#gear`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const createEquipmentAction = safe(createEquipment);
const updateEquipmentAction = safe(updateEquipment);
const deleteEquipmentAction = safe(deleteEquipment);
const checkOutGearAction = safe(checkOutGear);
const checkInGearAction = safe(checkInGear);
const reportIssueAction = safe(reportIssue);
const resolveIssueAction = safe(resolveIssue);
const reserveGearAction = safe(reserveGear);
const unreserveGearAction = safe(unreserveGear);
export { createEquipmentAction as createEquipment, updateEquipmentAction as updateEquipment, deleteEquipmentAction as deleteEquipment, checkOutGearAction as checkOutGear, checkInGearAction as checkInGear, reportIssueAction as reportIssue, resolveIssueAction as resolveIssue, reserveGearAction as reserveGear, unreserveGearAction as unreserveGear };
