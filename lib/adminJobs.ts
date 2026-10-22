import { db } from "./db";
import { emailBackup } from "./backup";
import { inTz } from "./format";
import { copyMonthlyExpenses } from "./expenses";
import { fillStripeFees } from "./stripeFees";
import { remindDeadlines } from "./deadlines";
import { archiveNotices, sendReleaseCheckIns, sendWrapUps } from "./followUps";
import { catchUpGoogle } from "./google";

/**
 * The business-admin part of the daily job. Each step is independent and never throws, so one
 * failure can't stop the rest of the morning run.
 */
export async function adminJobs(today: Date) {
  const out: Record<string, number> = {};
  const step = async (name: string, fn: () => Promise<number>) => {
    try { out[name] = await fn(); } catch (e) { console.error(`daily job ${name} failed`, e); out[name] = -1; }
  };
  await step("backupsEmailed", () => weeklyBackups(today));
  await step("monthlyExpensesCopied", () => copyMonthlyExpenses());
  await step("cardFeesFilled", () => fillStripeFees());
  await step("deadlineReminders", () => remindDeadlines());
  await step("projectWrapUps", () => sendWrapUps(today));
  await step("releaseCheckIns", () => sendReleaseCheckIns(today));
  await step("archiveNotices", () => archiveNotices());
  await step("googleCalendarSynced", () => catchUpGoogle());
  return out;
}

/** Mondays (and the first run ever): email each studio's owners a backup. */
async function weeklyBackups(today: Date) {
  const monday = inTz(today).getDay() === 1;
  const studios = await db.studio.findMany({ where: { backupWeekly: true }, select: { id: true, lastBackupAt: true } });
  let n = 0;
  for (const s of studios) {
    const due = !s.lastBackupAt || (monday && Date.now() - s.lastBackupAt.getTime() > 5 * 864e5);
    if (due && (await emailBackup(s.id)).sent) n++;
  }
  return n;
}
