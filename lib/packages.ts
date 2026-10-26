import { randomBytes } from "crypto";
import type { Prisma } from "@prisma/client";
import { db } from "./db";
import { recalcTotal } from "./invoices";
import { money } from "./format";

type Tx = Prisma.TransactionClient;

/** Short, readable code for a package or gift card, e.g. QH-7K3F9P (no 0/O or 1/I to misread). */
export function newCode(studioName: string) {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  // 10 characters from 32: far too many combinations to guess a card's code from the public gift page.
  const bytes = randomBytes(10);
  const prefix = studioName.replace(/[^A-Za-z]/g, "").slice(0, 2).toUpperCase() || "GC";
  return `${prefix}-${[...bytes].map((b) => letters[b % letters.length]).join("")}`;
}

export const used = (c: { uses: { amount: number }[] }) => c.uses.reduce((s, u) => s + u.amount, 0);
export const remaining = (c: { total: number; uses: { amount: number }[] }) => Math.max(0, c.total - used(c));
export const expired = (c: { expiresAt: Date | null }) => !!c.expiresAt && c.expiresAt < new Date();
/** "3 of 5 days left" or "$120 of $200 left". */
export const balanceLabel = (c: { kind: string; total: number; uses: { amount: number }[] }) =>
  c.kind === "PACKAGE" ? `${remaining(c)} of ${c.total} day${c.total === 1 ? "" : "s"} left` : `${money(remaining(c))} of ${money(c.total)} left`;

const giftLine = (code: string) => `Gift card ${code}`;
export const packageLine = (code: string) => `Prepaid package ${code}`;

/** Takes a gift card's balance (up to what's owed) off an invoice as a credit line. */
export async function redeemGiftCard(studioId: string, invoiceId: string, code: string) {
  return db.$transaction(async (tx) => {
    const card = await tx.credit.findFirst({ where: { studioId, code: code.trim().toUpperCase(), kind: "GIFT" }, include: { uses: true } });
    if (!card) throw new Error("No gift card with that code");
    if (expired(card)) throw new Error("That gift card has expired");
    const inv = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId }, include: { items: true } });
    if (inv.items.some((i) => i.description === giftLine(card.code))) throw new Error("That gift card is already on this invoice");
    const amount = Math.min(remaining(card), Math.max(0, inv.total - inv.amountPaid));
    if (amount <= 0) throw new Error(remaining(card) ? "Nothing left to pay on this invoice" : "That gift card has been used up");
    await tx.invoiceItem.create({ data: { invoiceId, description: giftLine(card.code), quantity: 1, unitPrice: -amount, taxable: false, sortOrder: inv.items.length } });
    await tx.creditUse.create({ data: { creditId: card.id, amount, invoiceId, note: `Invoice ${inv.number}` } });
    await recalcTotal(tx, invoiceId);
    return { amount, card };
  });
}

/** After an invoice's lines are edited or it's voided: gift cards whose line is gone get their balance back. */
export async function releaseRemovedGiftCards(tx: Tx, invoiceId: string, all = false) {
  const uses = await tx.creditUse.findMany({ where: { invoiceId, credit: { kind: "GIFT" } }, include: { credit: true } });
  const items = all ? [] : await tx.invoiceItem.findMany({ where: { invoiceId }, select: { description: true } });
  const gone = uses.filter((u) => !items.some((i) => i.description === giftLine(u.credit.code)));
  if (gone.length) await tx.creditUse.deleteMany({ where: { id: { in: gone.map((u) => u.id) } } });
}

/** The client's packages that still have days left, newest first. */
export async function activePackages(contactId: string | null) {
  if (!contactId) return [];
  const list = await db.credit.findMany({ where: { contactId, kind: "PACKAGE" }, include: { uses: true }, orderBy: { createdAt: "desc" } });
  return list.filter((c) => remaining(c) > 0 && !expired(c));
}
