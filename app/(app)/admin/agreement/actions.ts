"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole, requireUser } from "@/lib/auth";
import { req, str } from "@/lib/form";
import { sendAgreement } from "@/lib/agreement";
import { emailFlash } from "@/lib/flash";

async function saveAgreementText(fd: FormData) {
  const user = await requireRole("ADMIN");
  const text = fd.get("reset") ? null : req(fd, "text", "Agreement");
  await db.studio.update({ where: { id: user.studioId }, data: { agreementText: text } });
  revalidatePath("/admin/agreement");
}

/** Sends the agreement to a client from their contact, booking or project page. */
async function sendAgreementNow(fd: FormData) {
  const user = await requireUser();
  const contactId = req(fd, "contactId", "Client");
  const r = await sendAgreement(user.studioId, { contactId, bookingId: str(fd, "bookingId"), projectId: str(fd, "projectId"), userId: user.id });
  const back = str(fd, "back") ?? `/contacts/${contactId}`;
  redirect(`${back}${emailFlash(r, r.to)}`);
}

async function deleteAgreement(fd: FormData) {
  const user = await requireUser();
  await db.agreement.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId, signedAt: null } });
  revalidatePath(str(fd, "back") ?? "/admin/agreement");
}

// Thrown errors show as a message on the page instead of a crash screen.
const saveAgreementTextAction = safe(saveAgreementText);
const sendAgreementNowAction = safe(sendAgreementNow);
const deleteAgreementAction = safe(deleteAgreement);
export { saveAgreementTextAction as saveAgreementText, sendAgreementNowAction as sendAgreementNow, deleteAgreementAction as deleteAgreement };
