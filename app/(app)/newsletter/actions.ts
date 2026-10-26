"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireRole, requireUser } from "@/lib/auth";
import { req, str } from "@/lib/form";
import { AUDIENCES, sendCampaign, type Audience } from "@/lib/newsletter";
import { draftNewsletter } from "@/lib/ai";
import { sendEmail } from "@/lib/email";
import { render } from "@/lib/renderTemplate";
import { appUrl } from "@/lib/stripe";

const back = (id: string, kind: "msg" | "error", text: string) => redirect(`/newsletter/${id}?${kind}=${encodeURIComponent(text)}`);

function fields(fd: FormData) {
  const audience = (str(fd, "audience") ?? "clients") as Audience;
  return { subject: req(fd, "subject", "Subject"), body: req(fd, "body", "Message"), audience: audience in AUDIENCES ? audience : "clients", tag: str(fd, "tag") };
}

async function createCampaign(fd: FormData) {
  const user = await requireUser();
  const brief = str(fd, "brief");
  let draft = { subject: str(fd, "subject") ?? "News from the studio", body: str(fd, "body") ?? `Hi {{first_name}},\n\n\n\nBook a day: ${appUrl()}/book/${user.studio.slug}` };
  if (brief) {
    try {
      draft = await draftNewsletter(user.studio, `${appUrl()}/book/${user.studio.slug}`, brief);
    } catch (e) {
      redirect(`/newsletter?error=${encodeURIComponent((e as Error).message)}`);
    }
  }
  const c = await db.campaign.create({ data: { studioId: user.studioId, subject: draft.subject, body: draft.body, audience: "clients" } });
  redirect(`/newsletter/${c.id}`);
}

async function saveCampaign(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  await db.campaign.updateMany({ where: { id, studioId: user.studioId, status: "DRAFT" }, data: fields(fd) });
  revalidatePath(`/newsletter/${id}`);
}

/** Sends one copy to the person signed in, with their own name filled in. */
async function testCampaign(fd: FormData) {
  const user = await requireUser();
  const id = req(fd, "id");
  await db.campaign.updateMany({ where: { id, studioId: user.studioId, status: "DRAFT" }, data: fields(fd) });
  const c = await db.campaign.findFirstOrThrow({ where: { id, studioId: user.studioId } });
  const vars = { first_name: user.name.split(" ")[0], studio_name: user.studio.name };
  const r = await sendEmail({ to: user.email, subject: `[Test] ${render(c.subject, vars)}`, text: `${render(c.body, vars)}\n\n${user.studio.emailSignOff || user.studio.name}` });
  back(id, r.sent ? "msg" : "error", r.sent ? `Test sent to ${user.email}.` : `Test not sent: ${r.error}`);
}

async function sendCampaignNow(fd: FormData) {
  const user = await requireRole("ADMIN");
  const id = req(fd, "id");
  await db.campaign.updateMany({ where: { id, studioId: user.studioId, status: "DRAFT" }, data: fields(fd) });
  if (fd.get("confirm") === null) back(id, "error", "Tick the box to confirm before sending.");
  let result;
  try {
    result = await sendCampaign(id);
  } catch (e) {
    back(id, "error", (e as Error).message);
  }
  back(id, "msg", `Sent to ${result!.sent} of ${result!.total}.`);
}

async function deleteCampaign(fd: FormData) {
  const user = await requireUser();
  await db.campaign.deleteMany({ where: { id: req(fd, "id"), studioId: user.studioId, status: "DRAFT" } });
  redirect("/newsletter");
}

// Thrown errors show as a message on the page instead of a crash screen.
const createCampaignAction = safe(createCampaign);
const saveCampaignAction = safe(saveCampaign);
const testCampaignAction = safe(testCampaign);
const sendCampaignNowAction = safe(sendCampaignNow);
const deleteCampaignAction = safe(deleteCampaign);
export { createCampaignAction as createCampaign, saveCampaignAction as saveCampaign, testCampaignAction as testCampaign, sendCampaignNowAction as sendCampaignNow, deleteCampaignAction as deleteCampaign };
