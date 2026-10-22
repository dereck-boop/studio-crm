import { db } from "./db";
import { fmtDate, fullName } from "./format";
import { render } from "./renderTemplate";
import { sendTemplate } from "./email";
import { clientPageUrl } from "./clientPage";
import { appUrl } from "./stripe";

/** Fill-ins the agreement text can use. */
export const AGREEMENT_VARS = ["client_name", "studio_name", "project", "session_date", "date", "policies", "file_retention_months"];

/** A plain-language studio agreement. Studios edit it under Administration > Agreement. */
export const DEFAULT_AGREEMENT = `RECORDING AGREEMENT

This agreement is between {{studio_name}} ("the studio") and {{client_name}} ("you") for {{project}}.

1. The work. The studio will record, mix and/or master the music described in your quote or booking. Prices, deposits and due dates are on your quote and invoices.

2. Payment first. Final mixes, masters and session files are delivered once your invoices are paid in full. Work may pause while a balance is overdue.

3. Who owns what. Once you've paid in full, you own the recordings made for you (the masters), and your songs stay yours. The studio takes no ownership share and no royalties unless we agree to that in writing. The studio's own gear, plugins, presets, sample libraries and working methods stay the studio's.

4. Session files. The studio keeps your raw session files for {{file_retention_months}} months after your project wraps up, then may delete them. Ask for a copy (stems or the full session) any time before then. Copies you take are yours to back up.

5. Credit. Please credit the studio's work on releases, streaming credits and liner notes, for example "Recorded, mixed and mastered at {{studio_name}}" (or the parts the studio did).

6. Showing the work. The studio may name you as a client and share short clips of released songs to show its work. Never before your release date, and never unreleased music without your OK.

7. Revisions. The mix and master revisions included are listed on your quote. Extra revisions, or changes after you've approved a mix or master, are billed at the studio's normal rate.

8. Cancellations. {{policies}}

9. The space and gear. Please treat the studio and its gear with care. You're responsible for damage you or your guests cause, beyond normal wear.

10. Other people's work. You confirm you have the right to use everything you bring in (lyrics, beats, samples, covers), and you're responsible for clearing samples and licensing cover songs.

11. Splits. Songwriting and publishing splits are agreed between you and your collaborators. The studio can send a split sheet for everyone to sign.

By signing below you agree to these terms.`;

/** The agreement text for one client, with every fill-in written in, as it will be signed. */
export async function agreementBody(studioId: string, opts: { contactId?: string | null; bookingId?: string | null; projectId?: string | null }) {
  const [studio, contact, booking, project] = await Promise.all([
    db.studio.findUniqueOrThrow({ where: { id: studioId } }),
    opts.contactId ? db.contact.findUnique({ where: { id: opts.contactId } }) : null,
    opts.bookingId ? db.booking.findUnique({ where: { id: opts.bookingId }, include: { project: true } }) : null,
    opts.projectId ? db.project.findUnique({ where: { id: opts.projectId } }) : null,
  ]);
  const proj = project ?? booking?.project;
  return render(studio.agreementText || DEFAULT_AGREEMENT, {
    studio_name: studio.name,
    client_name: contact ? fullName(contact) : "the client",
    project: proj ? `"${proj.name}"` : booking ? `sessions starting ${fmtDate(booking.startsAt)}` : "studio sessions and services",
    session_date: booking ? fmtDate(booking.startsAt) : "",
    date: fmtDate(new Date()),
    policies: studio.policies || `Cancelling with less than ${studio.lateCancelHours} hours' notice may lose your deposit${studio.lateCancelFeePercent ? ` and be charged ${studio.lateCancelFeePercent}% of the session` : ""}. Missed sessions may be charged ${studio.noShowFeePercent}% of the session.`,
    file_retention_months: String(studio.fileRetentionMonths),
  });
}

/** Creates the agreement for a client (snapshotting the text) and emails them the signing link. */
export async function sendAgreement(studioId: string, opts: { contactId: string; bookingId?: string | null; projectId?: string | null; userId?: string | null }) {
  const contact = await db.contact.findFirst({ where: { id: opts.contactId, studioId } });
  if (!contact) return { sent: false, error: "Client not found", to: null };
  const body = await agreementBody(studioId, opts);
  const a = await db.agreement.create({ data: { studioId, contactId: contact.id, bookingId: opts.bookingId, projectId: opts.projectId, title: "Recording agreement", body } });
  const r = await sendTemplate({
    studioId,
    key: "agreement_sent",
    to: contact.email,
    userId: opts.userId,
    entity: { type: "contact", id: contact.id },
    vars: { client_name: contact.firstName, link: `${appUrl()}/sign/${a.token}`, client_page: await clientPageUrl(contact.id) },
  });
  if (r.sent) await db.agreement.update({ where: { id: a.id }, data: { sentAt: new Date() } });
  return { ...r, to: contact.email, agreementId: a.id };
}

/** True when the client signed an agreement in the last year, or was sent one in the last 30 days. */
export async function agreementCovered(contactId: string) {
  const now = Date.now();
  const recent = await db.agreement.findFirst({
    where: { contactId, OR: [{ signedAt: { gt: new Date(now - 365 * 864e5) } }, { signedAt: null, sentAt: { gt: new Date(now - 30 * 864e5) } }] },
  });
  return Boolean(recent);
}
