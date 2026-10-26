"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { logActivity } from "@/lib/activity";
import { money, toCents } from "@/lib/format";
import { date, req, str } from "@/lib/form";
import { EXPENSE_CATEGORIES } from "@/lib/expenses";
import { resolveClient } from "@/lib/contacts";

const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"];

async function fields(fd: FormData, studioId: string) {
  const amount = toCents(fd.get("amount"));
  if (!amount || amount <= 0) throw new Error("Enter what you paid");
  const category = req(fd, "category", "Category");
  return {
    date: date(fd, "date") ?? new Date(),
    vendor: req(fd, "vendor", "Paid to"),
    category: EXPENSE_CATEGORIES.some(([c]) => c === category) ? category : "Other",
    amount,
    paidWith: str(fd, "paidWith"),
    description: str(fd, "description"),
    projectId: str(fd, "projectId"),
    payeeId: await resolveClient(fd, studioId, "payeeId"),
    repeatMonthly: fd.get("repeatMonthly") !== null,
  };
}

async function receiptFrom(fd: FormData) {
  const file = fd.get("receipt");
  if (!(file instanceof File) || file.size === 0) return null;
  if (!RECEIPT_TYPES.includes(file.type)) throw new Error("Receipts can be a photo (JPG, PNG, HEIC) or a PDF");
  if (file.size > 3_900_000) throw new Error("That receipt is over 4 MB. Try a smaller photo or PDF.");
  return { name: file.name || "receipt", mimeType: file.type, data: Buffer.from(await file.arrayBuffer()) };
}

async function createExpense(fd: FormData) {
  const user = await requireRole("ADMIN");
  const data = await fields(fd, user.studioId);
  const receipt = await receiptFrom(fd);
  const e = await db.expense.create({ data: { studioId: user.studioId, ...data, ...(receipt ? { receipt: { create: receipt } } : {}) } });
  await logActivity({ studioId: user.studioId, userId: user.id, entityType: "expense", entityId: e.id, action: "created", summary: `Spent ${money(e.amount)} at ${e.vendor}` });
  revalidatePath("/expenses");
  const back = str(fd, "back");
  if (back) redirect(back);
}

async function updateExpense(fd: FormData) {
  const user = await requireRole("ADMIN");
  const id = req(fd, "id");
  const before = await db.expense.findFirst({ where: { id, studioId: user.studioId } });
  if (!before) throw new Error("Expense not found");
  const data = await fields(fd, user.studioId);
  const receipt = await receiptFrom(fd);
  await db.expense.update({
    where: { id },
    // Only the original of a monthly expense repeats; copies stay single.
    data: { ...data, repeatMonthly: before.repeatOfId ? false : data.repeatMonthly, ...(receipt ? { receipt: { upsert: { create: receipt, update: receipt } } } : {}) },
  });
  revalidatePath(`/expenses/${id}`);
  revalidatePath("/expenses");
}

async function removeReceipt(fd: FormData) {
  const user = await requireRole("ADMIN");
  const id = req(fd, "id");
  await db.expenseReceipt.deleteMany({ where: { expenseId: id, expense: { studioId: user.studioId } } });
  revalidatePath(`/expenses/${id}`);
}

async function deleteExpense(fd: FormData) {
  const user = await requireRole("ADMIN");
  await db.expense.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId } });
  redirect("/expenses");
}

// Thrown errors show as a message on the page instead of a crash screen.
const createExpenseAction = safe(createExpense);
const updateExpenseAction = safe(updateExpense);
const removeReceiptAction = safe(removeReceipt);
const deleteExpenseAction = safe(deleteExpense);
export { createExpenseAction as createExpense, updateExpenseAction as updateExpense, removeReceiptAction as removeReceipt, deleteExpenseAction as deleteExpense };
