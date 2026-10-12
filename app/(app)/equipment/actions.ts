"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import type { EquipmentStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth";
import { toCents } from "@/lib/format";
import { date, req, str } from "@/lib/form";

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
    location: str(fd, "location"),
    purchaseDate: date(fd, "purchaseDate"),
    purchasePrice: toCents(fd.get("purchasePrice")),
    currentValue: toCents(fd.get("currentValue")),
    photoUrl: str(fd, "photoUrl"),
    notes: str(fd, "notes"),
    status: STATUSES.includes(status) ? status : "AVAILABLE",
  };
}

export async function createEquipment(fd: FormData) {
  const user = await requireUser();
  const data = fields(fd);
  await db.equipment.create({ data: { studioId: user.studioId, ...data, valuedAt: data.currentValue != null ? new Date() : null } });
  revalidatePath("/equipment");
  if (fd.get("addAnother") === null) redirect("/equipment");
}

export async function updateEquipment(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  const before = await db.equipment.findFirst({ where: { id, studioId: user.studioId } });
  if (!before) throw new Error("Not found");
  const data = fields(fd);
  // Re-stamp the valuation date whenever the value is changed or re-confirmed.
  const revalued = data.currentValue !== before.currentValue || fd.get("confirmValue") !== null;
  await db.equipment.update({ where: { id }, data: { ...data, valuedAt: revalued && data.currentValue != null ? new Date() : before.valuedAt } });
  revalidatePath(`/equipment/${id}`);
  revalidatePath("/equipment");
}

export async function deleteEquipment(fd: FormData) {
  const user = await requireUser();
  await db.equipment.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  redirect("/equipment");
}
