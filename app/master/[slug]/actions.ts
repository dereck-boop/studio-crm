"use server";
import { safe, friendlyMessage } from "@/lib/safeAction";
import { db } from "@/lib/db";
import { logActivity } from "@/lib/activity";
import { notifyStudio, sendTemplate } from "@/lib/email";
import { int, req, str } from "@/lib/form";
import { money, parseLocal } from "@/lib/format";
import { attribution, sourceFrom } from "@/lib/links";
import { draftQuoteForOrder, newOrderToken } from "@/lib/mastering";
import { MASTERING_FORMATS, RELEASE_TYPES, readRates } from "@/lib/masteringRates";
import { fromRows, totals } from "@/lib/money";
import { allowAll, clientIp, DAY, HOUR } from "@/lib/rateLimit";
import { setReferrer } from "@/lib/referrals";
import { socialUrl } from "@/lib/requestServices";
import { appUrl } from "@/lib/stripe";
import { isEmail, passesTurnstile } from "@/lib/turnstile";

export type MasteringRequestResult = { ok?: boolean; error?: string } | null;

const field = (fd: FormData, key: string, label: string, max: number) => req(fd, key, label).slice(0, max);

/**
 * The public mastering request form. Mastering has no session to book, so instead of a calendar
 * request this saves the job's details, makes the contact and a lead, and drafts the quote from the
 * studio's mastering rates for the studio to review and send.
 */
async function requestMastering(_: MasteringRequestResult, fd: FormData): Promise<MasteringRequestResult> {
  if (str(fd, "website")) return { ok: true }; // honeypot: bots fill hidden fields
  try {
    const ip = await clientIp();
    if (!(await passesTurnstile(fd, ip))) return { error: "Please confirm you're not a robot, then send again." };
    const studio = await db.studio.findUnique({ where: { slug: req(fd, "slug") } });
    if (!studio) return { error: "Studio not found." };

    const firstName = field(fd, "firstName", "First name", 80);
    const lastName = field(fd, "lastName", "Last name", 80);
    const name = `${firstName} ${lastName}`;
    const email = field(fd, "email", "Email", 200).toLowerCase();
    if (!isEmail(email)) return { error: "Please check your email address." };
    const phone = str(fd, "phone")?.slice(0, 40) ?? null;
    const artist = field(fd, "artist", "Artist or band name", 120);
    const title = field(fd, "title", "Release title", 160);
    const releaseType = str(fd, "releaseType");
    if (!releaseType || !(RELEASE_TYPES as readonly string[]).includes(releaseType)) return { error: "Please choose single, EP or album." };
    const songCount = int(fd, "songCount") ?? 0;
    if (songCount < 1 || songCount > 60) return { error: "Please enter how many songs need mastering (1 to 60)." };
    const altCount = Math.min(120, Math.max(0, int(fd, "altCount") ?? 0));
    const formats = fd.getAll("formats").map(String).filter((f) => (MASTERING_FORMATS as readonly string[]).includes(f));
    if (!formats.length) return { error: "Please choose at least one format." };
    const rush = fd.get("rush") !== null;
    const deadlineRaw = str(fd, "deadline");
    const deadline = deadlineRaw ? parseLocal(`${deadlineRaw}T12:00`) : null;
    const mixedBy = str(fd, "mixedBy")?.slice(0, 160) ?? null;
    const linkRaw = str(fd, "musicLink")?.slice(0, 300) ?? null;
    const musicLink = linkRaw ? socialUrl(linkRaw) : null;
    const notes = str(fd, "notes")?.slice(0, 4000) ?? null;

    // Each request emails the address typed in, so cap how often one address or one visitor can send.
    const fine = await allowAll([[`master:email:${email}`, 3, DAY], [`master:ip:${ip}`, 5, HOUR], [`master:ip-day:${ip}`, 15, DAY]]);
    if (!fine) return { error: `We've already received a few requests from you today. Please email ${studio.email ?? "the studio"} instead and we'll get back to you.` };

    const came = await attribution(fd, studio.id);
    const source = sourceFrom(came) ?? "Mastering request form";
    // A quote can only be emailed to a contact, so the person is saved straight away.
    const existing = await db.contact.findFirst({ where: { studioId: studio.id, email: { equals: email, mode: "insensitive" } } });
    const contact = existing ?? (await db.contact.create({ data: { studioId: studio.id, firstName, lastName, email, phone, source, firstLinkId: came.link?.id } }));
    if (existing) {
      await db.contact.updateMany({ where: { id: existing.id, firstLinkId: null }, data: { firstLinkId: came.link?.id } });
      if (!existing.phone && phone) await db.contact.update({ where: { id: existing.id }, data: { phone } });
    }
    await setReferrer(contact.id, came.referralCode);

    const details: Record<string, string> = {
      "Release": `${title} (${releaseType})`,
      "Songs": String(songCount),
      "Alternate versions": String(altCount),
      "Formats": formats.join(", "),
      "Rush (24 hours)": rush ? "Yes" : "No",
      ...(deadline ? { "Needed by": deadlineRaw! } : {}),
      ...(mixedBy ? { "Mixed by": mixedBy } : {}),
      ...(musicLink ? { "Link": musicLink } : {}),
    };
    const lead = await db.lead.create({
      data: {
        studioId: studio.id,
        title: `Mastering: ${artist} – ${title}`,
        status: "PROPOSAL",
        source,
        linkId: came.link?.id,
        contactId: contact.id,
        name,
        email,
        phone,
        artistName: artist,
        projectType: releaseType,
        serviceType: "Mastering",
        desiredDate: deadline,
        message: notes,
        formData: details,
      },
    });
    const order = await db.masteringOrder.create({
      data: { studioId: studio.id, token: newOrderToken(), contactId: contact.id, leadId: lead.id, artist, title, releaseType, songCount, altCount, formats, rush, deadline, mixedBy, musicLink, notes, trusted: Boolean(existing && (await db.invoice.count({ where: { contactId: existing.id, status: "PAID" } })) > 0) },
    });
    const quote = await draftQuoteForOrder(order.id);
    const items = await db.quoteItem.findMany({ where: { quoteId: quote.id } });
    const total = totals(fromRows(items), Number(quote.taxRate), quote.discount).total;

    await logActivity({ studioId: studio.id, entityType: "lead", entityId: lead.id, action: "created", summary: `Mastering request from ${name}: ${artist} – ${title}` });
    await logActivity({ studioId: studio.id, entityType: "quote", entityId: quote.id, action: "created", summary: `Quote ${quote.number} drafted from the mastering request form` });
    const admins = await db.user.findMany({ where: { studioId: studio.id, active: true, role: { in: ["OWNER", "ADMIN"] } } });
    await db.notification.createMany({ data: admins.map((u) => ({ studioId: studio.id, userId: u.id, title: `Mastering request: ${artist} – ${title}${rush ? " (rush)" : ""}`, href: `/quotes/${quote.id}` })) });
    await notifyStudio(
      studio.id,
      `Mastering request: ${artist} – ${title}${rush ? " (RUSH)" : ""}`,
      [
        `${name} (${email}${phone ? `, ${phone}` : ""}) asked for mastering.${existing ? " They're already in your contacts." : ""}`,
        Object.entries(details).map(([k, v]) => `${k}: ${v}`).join("\n"),
        notes ? `Notes and references:\n${notes}` : "",
        `Quote ${quote.number} is drafted at ${money(total, studio.currency)}. Check it and click "Email to client":\n${appUrl()}/quotes/${quote.id}`,
      ].filter(Boolean).join("\n\n"),
    );
    await sendTemplate({
      studioId: studio.id,
      key: "mastering_request_received",
      to: email,
      entity: { type: "lead", id: lead.id },
      vars: { client_name: firstName, project: `${artist} – ${title}`, turnaround: rush ? "24 hours after your files and payment are in" : readRates(studio.masteringRates).turnaround },
    });
    return { ok: true };
  } catch (e) {
    if (!(e instanceof Error && e.constructor === Error)) console.error("Mastering request failed", e);
    return { error: friendlyMessage(e) };
  }
}

// Thrown errors show as a message on the page instead of a crash screen.
const requestMasteringAction = safe(requestMastering);
export { requestMasteringAction as requestMastering };
