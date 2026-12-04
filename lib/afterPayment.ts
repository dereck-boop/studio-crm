import { rewardReferral } from "./referrals";
import { masteringAfterPayment } from "./mastering";

/** Follow-ups to any payment (card or recorded by hand). Each one is safe to run more than once. */
export async function afterPayment(invoiceId: string) {
  await rewardReferral(invoiceId);
  await masteringAfterPayment(invoiceId);
}
