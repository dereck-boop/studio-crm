"use server";
import { safe } from "@/lib/safeAction";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { req, str } from "@/lib/form";
import { fullName } from "@/lib/format";
import { notifyStudio } from "@/lib/email";
import { notifyAdmins } from "@/lib/bandPage";
import { appUrl } from "@/lib/stripe";
import { allow, HOUR } from "@/lib/rateLimit";

async function member(token: string) {
  const m = await db.artistMember.findUnique({ where: { pageToken: token }, include: { contact: true, artist: true } });
  if (!m) redirect("/");
  return m;
}

async function post(m: Awaited<ReturnType<typeof member>>, body: string) {
  const who = fullName(m.contact);
  // A leaked link can't be used to flood the studio's inbox.
  if (!(await allow(`band:${m.artistId}:${m.contactId}`, 10, HOUR))) throw new Error("You've sent a lot of messages in the last hour. Please try again a little later.");
  await db.bandMessage.create({ data: { studioId: m.artist.studioId, artistId: m.artistId, contactId: m.contactId, body } });
  await notifyAdmins(m.artist.studioId, `${who} (${m.artist.name}): ${body.slice(0, 80)}`, `/artists/${m.artistId}#messages`);
  await notifyStudio(m.artist.studioId, `Message from ${who} (${m.artist.name})`, `${body}\n\nReply: ${appUrl()}/artists/${m.artistId}#messages`);
}

/** A member posts on the band's message wall: the whole band sees it, and the studio gets an email. */
async function sendBandMessage(fd: FormData) {
  if (str(fd, "website")) redirect("/"); // honeypot
  const token = req(fd, "token");
  const m = await member(token);
  await post(m, req(fd, "body", "Message").slice(0, 4000));
  redirect(`/band/${token}?sent=1#messages`);
}

/** "Request my files": asks the studio for a copy of a finished project's session files. */
async function requestFiles(fd: FormData) {
  const token = req(fd, "token");
  const m = await member(token);
  const p = await db.project.findFirst({ where: { id: req(fd, "projectId"), artistId: m.artistId } });
  if (!p) redirect(`/band/${token}`);
  await post(m, `Could I get a copy of the session files for ${p.name}?`);
  redirect(`/band/${token}?files=1#files`);
}

/** A member takes down one of their own posts on the band's wall. */
async function deleteBandMessage(fd: FormData) {
  const token = req(fd, "token");
  const m = await member(token);
  await db.bandMessage.deleteMany({ where: { id: req(fd, "id"), artistId: m.artistId, contactId: m.contactId } });
  redirect(`/band/${token}#messages`);
}

// Thrown errors show as a message on the page instead of a crash screen.
const sendBandMessageAction = safe(sendBandMessage);
const requestFilesAction = safe(requestFiles);
const deleteBandMessageAction = safe(deleteBandMessage);
export { sendBandMessageAction as sendBandMessage, requestFilesAction as requestFiles, deleteBandMessageAction as deleteBandMessage };
