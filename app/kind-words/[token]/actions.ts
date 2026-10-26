"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { req, str } from "@/lib/form";
import { fullName } from "@/lib/format";
import { appUrl } from "@/lib/stripe";

/** A client leaves a few words about a project. The studio decides whether to show them. */
async function leaveKindWords(fd: FormData) {
  if (str(fd, "website")) redirect("/"); // honeypot
  const token = req(fd, "token");
  const p = await db.project.findUnique({ where: { feedbackToken: token }, include: { client: true } });
  if (!p) redirect("/");
  const body = req(fd, "body", "A few words").slice(0, 2000);
  const name = str(fd, "name") ?? (p.client ? fullName(p.client) : "A client");
  await db.testimonial.create({ data: { studioId: p.studioId, projectId: p.id, contactId: p.clientId, name, body, canShare: fd.get("canShare") !== null } });
  const admins = await db.user.findMany({ where: { studioId: p.studioId, active: true, role: { in: ["OWNER", "ADMIN"] } } });
  await db.notification.createMany({ data: admins.map((u) => ({ studioId: p.studioId, userId: u.id, title: `${name} left kind words on ${p.name}`, href: "/portfolio" })) });
  redirect(`${appUrl()}/kind-words/${token}?thanks=1`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const leaveKindWordsAction = safe(leaveKindWords);
export { leaveKindWordsAction as leaveKindWords };
