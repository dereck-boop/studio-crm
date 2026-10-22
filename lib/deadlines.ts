import { db } from "./db";
import { fmtDate, format, inTz, parseLocal } from "./format";
import { addMonthsLocal } from "./expenses";
import { notifyStudio } from "./email";
import { appUrl } from "./stripe";

export const DEADLINE_CATEGORIES = ["Taxes", "Insurance", "License", "Renewal", "Other"];
export const REPEATS = { none: "Once", monthly: "Every month", quarterly: "Every 3 months", yearly: "Every year" } as const;
export type Repeat = keyof typeof REPEATS;

/** Midnight (studio time) on the day of `d`. */
const dayStart = (d: Date) => parseLocal(format(d, "yyyy-MM-dd"))!;

export function nextDue(d: Date, repeat: string) {
  return repeat === "monthly" ? addMonthsLocal(d, 1) : repeat === "quarterly" ? addMonthsLocal(d, 3) : addMonthsLocal(d, 12);
}

/** The next time a fixed month/day comes round, today included. */
function nextOn(month: number, day: number, now = new Date()) {
  const y = inTz(now).getFullYear();
  const at = (year: number) => parseLocal(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`)!;
  return at(y) >= dayStart(now) ? at(y) : at(y + 1);
}

/** The usual dates for a US sole-proprietor studio, added with one click. */
export function usualDeadlines(now = new Date()) {
  return [
    { title: "Estimated tax payment (Q1)", category: "Taxes", dueDate: nextOn(4, 15, now), notes: "Pay at irs.gov/payments (Direct Pay) and your state. Tax Time shows how much you've put aside." },
    { title: "Estimated tax payment (Q2)", category: "Taxes", dueDate: nextOn(6, 15, now), notes: "Pay at irs.gov/payments (Direct Pay) and your state." },
    { title: "Estimated tax payment (Q3)", category: "Taxes", dueDate: nextOn(9, 15, now), notes: "Pay at irs.gov/payments (Direct Pay) and your state." },
    { title: "Estimated tax payment (Q4)", category: "Taxes", dueDate: nextOn(1, 15, now), notes: "Pay at irs.gov/payments (Direct Pay) and your state." },
    { title: "Send 1099-NEC forms to people you paid", category: "Taxes", dueDate: nextOn(1, 31, now), notes: "Tax Time lists who needs one." },
    { title: "Income tax return (with Schedule C)", category: "Taxes", dueDate: nextOn(4, 15, now), notes: "Send your accountant the files from Tax Time in February." },
  ];
}

/** One-click starting points that still need their date. */
export const QUICK_ADD = [
  { title: "Studio insurance renewal", category: "Insurance" },
  { title: "Business license renewal", category: "License" },
  { title: "LLC annual report", category: "License" },
  { title: "Sales tax return", category: "Taxes" },
  { title: "Domain name renewal", category: "Renewal" },
  { title: "Software subscription renewal", category: "Renewal" },
];

/**
 * Emails the studio about deadlines: once when the reminder window opens, and again on the day.
 * Returns how many reminders went out.
 */
export async function remindDeadlines(now = new Date()) {
  const today = dayStart(now);
  const list = await db.deadline.findMany({ where: { dueDate: { lt: new Date(today.getTime() + 61 * 864e5) } }, orderBy: { dueDate: "asc" } });
  let n = 0;
  for (const d of list) {
    const due = dayStart(d.dueDate);
    const windowOpen = today.getTime() >= due.getTime() - d.remindDays * 864e5;
    const onTheDay = today.getTime() === due.getTime();
    const first = windowOpen && !d.lastRemindedAt;
    const dayOf = onTheDay && (!d.lastRemindedAt || d.lastRemindedAt < today);
    if (!first && !dayOf || today > due) continue;
    const when = onTheDay ? "today" : `on ${fmtDate(d.dueDate)}`;
    await notifyStudio(d.studioId, `Due ${onTheDay ? "today" : fmtDate(d.dueDate)}: ${d.title}`, `${d.title} is due ${when}.${d.notes ? `\n\n${d.notes}` : ""}\n\nMark it done here (the next one is set automatically if it repeats):\n${appUrl()}/deadlines`);
    const admins = await db.user.findMany({ where: { studioId: d.studioId, active: true, role: { in: ["OWNER", "ADMIN"] } }, select: { id: true } });
    await db.notification.createMany({ data: admins.map((u) => ({ studioId: d.studioId, userId: u.id, title: `Due ${onTheDay ? "today" : fmtDate(d.dueDate)}: ${d.title}`, href: "/deadlines" })) });
    await db.deadline.update({ where: { id: d.id }, data: { lastRemindedAt: now } });
    n++;
  }
  return n;
}
