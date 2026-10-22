import { randomBytes } from "crypto";
import { db } from "./db";
import { appUrl } from "./stripe";

/** The client's "say a few words" page for a project (/kind-words/<token>), making the token the first time. */
export async function feedbackUrl(projectId: string) {
  const p = await db.project.findUniqueOrThrow({ where: { id: projectId }, select: { feedbackToken: true } });
  let token = p.feedbackToken;
  if (!token) {
    token = randomBytes(18).toString("base64url");
    await db.project.update({ where: { id: projectId }, data: { feedbackToken: token } });
  }
  return `${appUrl()}/kind-words/${token}`;
}
