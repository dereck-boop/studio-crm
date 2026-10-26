"use server";
import { safe } from "@/lib/safeAction";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { date, int, req, str } from "@/lib/form";
import { toCents } from "@/lib/format";
import { INCOME_KINDS } from "@/lib/royalties";

const kindOf = (v: string | null) => (v && INCOME_KINDS.includes(v) ? v : "Other");

async function addIncome(fd: FormData) {
  const user = await requireRole("ADMIN");
  const amount = toCents(fd.get("amount"));
  if (!amount) throw new Error("Enter the amount received");
  const sourceId = str(fd, "sourceId");
  const source = sourceId ? await db.incomeSource.findFirst({ where: { id: sourceId, studioId: user.studioId } }) : null;
  await db.incomeEntry.create({
    data: {
      studioId: user.studioId, sourceId: source?.id, kind: source?.kind ?? kindOf(str(fd, "kind")), date: date(fd, "date") ?? new Date(), amount,
      period: str(fd, "period"), songTitle: str(fd, "songTitle"), releaseId: str(fd, "releaseId"), beatId: str(fd, "beatId"), notes: str(fd, "notes"),
    },
  });
  revalidatePath("/royalties");
}

async function deleteIncome(fd: FormData) {
  const user = await requireRole("ADMIN");
  await db.incomeEntry.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath("/royalties");
}

async function saveSource(fd: FormData) {
  const user = await requireRole("ADMIN");
  const id = str(fd, "id");
  const data = { name: req(fd, "name", "Name"), kind: kindOf(str(fd, "kind")), expectEveryMonths: int(fd, "expectEveryMonths"), notes: str(fd, "notes") };
  if (id) await db.incomeSource.updateMany({ where: { id, studioId: user.studioId }, data });
  else await db.incomeSource.create({ data: { ...data, studioId: user.studioId } });
  revalidatePath("/royalties");
}

async function deleteSource(fd: FormData) {
  const user = await requireRole("ADMIN");
  await db.incomeSource.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  revalidatePath("/royalties");
}

/** The usual places music money comes from, ready to fill in. */
async function addUsualSources() {
  const user = await requireRole("ADMIN");
  const usual = [
    { name: "BMI / ASCAP (performance)", kind: "PRO (performance)", expectEveryMonths: 3 },
    { name: "SoundExchange", kind: "SoundExchange", expectEveryMonths: 1 },
    { name: "The MLC (mechanicals)", kind: "Mechanical (The MLC)", expectEveryMonths: 1 },
    { name: "Distributor payouts", kind: "Distributor", expectEveryMonths: 1 },
  ];
  const have = new Set((await db.incomeSource.findMany({ where: { studioId: user.studioId }, select: { kind: true } })).map((s) => s.kind));
  const add = usual.filter((u) => !have.has(u.kind));
  if (add.length) await db.incomeSource.createMany({ data: add.map((a) => ({ ...a, studioId: user.studioId })) });
  revalidatePath("/royalties");
}

// Thrown errors show as a message on the page instead of a crash screen.
const addIncomeAction = safe(addIncome);
const deleteIncomeAction = safe(deleteIncome);
const saveSourceAction = safe(saveSource);
const deleteSourceAction = safe(deleteSource);
const addUsualSourcesAction = safe(addUsualSources);
export { addIncomeAction as addIncome, deleteIncomeAction as deleteIncome, saveSourceAction as saveSource, deleteSourceAction as deleteSource, addUsualSourcesAction as addUsualSources };
