"use server";
import { safe } from "@/lib/safeAction";
import { db } from "@/lib/db";
import { findArtist } from "@/lib/artists";
import { logActivity } from "@/lib/activity";
import { notifyStudio, sendTemplate } from "@/lib/email";
import { parseLocal, toCents } from "@/lib/format";
import { str } from "@/lib/form";
import { parseFields } from "@/lib/leadForms";
import { appUrl } from "@/lib/stripe";
import { attribution, sourceFrom } from "@/lib/links";
import { setReferrer } from "@/lib/referrals";
import { allowAll, clientIp, DAY, HOUR } from "@/lib/rateLimit";
import { passesTurnstile } from "@/lib/turnstile";

export type SubmitResult = { ok?: string; error?: string } | null;

/** Public web form submission: creates a lead, alerts the studio and auto-replies to the sender. */
async function submitLeadForm(_: SubmitResult, fd: FormData): Promise<SubmitResult> {
  if (str(fd, "website")) return { ok: "Thanks!" }; // honeypot
  const started = Number(str(fd, "t") ?? 0);
  if (started && Date.now() - started < 2500) return { ok: "Thanks!" }; // submitted faster than a person can type

  const ip = await clientIp();
  if (!(await passesTurnstile(fd, ip))) return { error: "Please confirm you're not a robot, then send again." };
  const form = await db.leadForm.findFirst({ where: { id: str(fd, "formId") ?? "", active: true }, include: { studio: true } });
  if (!form) return { error: "This form is no longer accepting submissions." };
  const fields = parseFields(form.fields);

  const answers: Record<string, string> = {};
  const mapped: Partial<Record<string, string>> = {};
  for (const f of fields) {
    const v = (str(fd, f.id) ?? "").slice(0, 5000);
    if (f.required && !v) return { error: `Please fill in "${f.label}".` };
    if (!v) continue;
    if (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return { error: `"${f.label}" doesn't look like an email address.` };
    if (f.type === "select" && f.options?.length && !f.options.includes(v)) return { error: `Please choose an option for "${f.label}".` };
    answers[f.label] = v;
    if (f.target !== "extra" && !mapped[f.target]) mapped[f.target] = v;
  }

  const email = mapped.email?.toLowerCase() ?? null;
  // Each send can email the address typed in, so cap how often one address or one visitor can send.
  const fine = await allowAll([...(email ? [[`form:email:${email}`, 3, DAY] as [string, number, number]] : []), [`form:ip:${ip}`, 5, HOUR], [`form:ip-day:${ip}`, 15, DAY]]);
  if (!fine) return { error: `We've already received a few messages from you today. Please email ${form.studio.email ?? "the studio"} instead.` };
  const name = mapped.name ?? email ?? mapped.phone ?? "Website visitor";
  const contact = email ? await db.contact.findFirst({ where: { studioId: form.studioId, email: { equals: email, mode: "insensitive" } } }) : null;
  const artistName = mapped.artistName?.trim() || null;
  const artist = artistName ? await findArtist(db, form.studioId, artistName) : null;
  const desired = mapped.desiredDate ? parseLocal(`${mapped.desiredDate}T12:00`) : null;

  const came = await attribution(fd, form.studioId);
  if (contact) {
    await db.contact.updateMany({ where: { id: contact.id, firstLinkId: null }, data: { firstLinkId: came.link?.id } });
    await setReferrer(contact.id, came.referralCode);
  }
  const lead = await db.lead.create({
    data: {
      studioId: form.studioId,
      formId: form.id,
      title: `${mapped.projectType ?? mapped.serviceType ?? "Inquiry"}: ${artistName ?? name}`,
      source: sourceFrom(came) ?? `Web form: ${form.name}`,
      linkId: came.link?.id,
      contactId: contact?.id,
      name,
      email,
      artistId: artist?.id,
      artistName,
      phone: mapped.phone,
      message: mapped.message,
      projectType: mapped.projectType,
      serviceType: mapped.serviceType,
      budget: mapped.budget ? toCents(mapped.budget) : null,
      desiredDate: desired && !Number.isNaN(desired.getTime()) ? desired : null,
      formData: answers,
    },
  });

  await logActivity({ studioId: form.studioId, entityType: "lead", entityId: lead.id, action: "created", summary: `New lead from ${form.name}: ${name}` });
  const admins = await db.user.findMany({ where: { studioId: form.studioId, active: true, role: { in: ["OWNER", "ADMIN"] } } });
  await db.notification.createMany({ data: admins.map((u) => ({ studioId: form.studioId, userId: u.id, title: `New lead: ${name}`, href: `/leads/${lead.id}` })) });
  await notifyStudio(
    form.studioId,
    `New lead: ${name} (${form.name})`,
    `${Object.entries(answers).map(([k, v]) => `${k}: ${v}`).join("\n")}\n\n${appUrl()}/leads/${lead.id}`,
    form.notifyEmail,
  );
  if (email) {
    await sendTemplate({
      studioId: form.studioId,
      key: "lead_received",
      to: email,
      entity: { type: "lead", id: lead.id },
      vars: { client_name: name.split(" ")[0], form_name: form.name },
    });
  }
  return { ok: form.successText };
}

// Thrown errors show as a message on the page instead of a crash screen.
const submitLeadFormAction = safe(submitLeadForm);
export { submitLeadFormAction as submitLeadForm };
