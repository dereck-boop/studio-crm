import Link from "next/link";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { requireRolePage } from "@/lib/auth";
import { fmtDate, fullName, money, toDateInput } from "@/lib/format";
import { balanceLabel, expired, remaining } from "@/lib/packages";
import { appUrl } from "@/lib/stripe";
import { ClientSelect } from "@/components/ClientSelect";
import { CopyLink } from "@/components/CopyLink";
import { Badge, Card, EmailFlash, Field, PageHeader } from "@/components/ui";
import { addManualUse, deleteCredit, emailGiftCard, undoUse, updateCredit } from "../actions";

export default async function PackagePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ emailed?: string; email_error?: string }> }) {
  const user = await requireRolePage("ADMIN");
  const { id } = await params;
  const flash = await searchParams;
  const c = await db.credit.findFirst({
    where: { id, studioId: user.studioId },
    include: { contact: true, saleInvoice: true, uses: { orderBy: { createdAt: "desc" }, include: { booking: { select: { id: true, title: true, startsAt: true } }, invoice: { select: { id: true, number: true } } } } },
  });
  if (!c) notFound();
  const contacts = await db.contact.findMany({ where: { studioId: user.studioId }, orderBy: { firstName: "asc" }, select: { id: true, firstName: true, lastName: true } });
  const isGift = c.kind === "GIFT";
  const left = remaining(c);
  const link = `${appUrl()}/gift/${c.code}`;
  const to = c.recipientEmail ?? c.contact?.email;
  const fmt = (n: number) => (isGift ? money(n) : `${n} day${n === 1 ? "" : "s"}`);

  return (
    <>
      <PageHeader
        title={c.title}
        subtitle={<><span className="font-mono">{c.code}</span> · {balanceLabel(c)}{c.expiresAt && ` · ${expired(c) ? "expired" : "expires"} ${fmtDate(c.expiresAt)}`}</>}
        actions={<Link href="/packages" className="btn-secondary">All packages</Link>}
      />
      <EmailFlash emailed={flash.emailed} error={flash.email_error} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Used">
            {c.uses.length === 0 ? <p className="text-sm text-gray-500">Nothing used yet.</p> : (
              <ul className="divide-y divide-gray-100 text-sm">
                {c.uses.map((u) => (
                  <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span>
                      <strong>{fmt(u.amount)}</strong>{" "}
                      {u.booking ? <Link href={`/bookings/${u.booking.id}`} className="link">{u.booking.title} ({fmtDate(u.booking.startsAt)})</Link> : u.invoice ? <Link href={`/invoices/${u.invoice.id}`} className="link">Invoice #{u.invoice.number}</Link> : u.note}
                      <span className="ml-2 text-xs text-gray-500">{fmtDate(u.createdAt)}</span>
                    </span>
                    {!u.invoiceId && <form action={undoUse}><input type="hidden" name="useId" value={u.id} /><button className="text-xs text-red-600">Undo</button></form>}
                  </li>
                ))}
              </ul>
            )}
            {left > 0 && (
              <form action={addManualUse} className="mt-4 flex flex-wrap items-end gap-2 border-t border-gray-100 pt-3">
                <input type="hidden" name="id" value={c.id} />
                <Field label={isGift ? "Amount ($)" : "Days"}><input name="amount" required inputMode="decimal" defaultValue={isGift ? "" : "1"} className="input w-24" /></Field>
                <Field label="What for" className="flex-1"><input name="note" placeholder="e.g. Used before the CRM" className="input" /></Field>
                <button className="btn-secondary">Record use</button>
              </form>
            )}
            <p className="mt-3 text-xs text-gray-500">{isGift ? "Gift cards are used from an invoice: open the invoice and use “Apply gift card”." : "Days are used from a booking: open it and click “Use a package day”."}</p>
          </Card>
          {isGift && (
            <Card title="The gift card">
              <p className="mb-3 text-sm text-gray-600">A printable page with the code. Email it, or open it and print.</p>
              <div className="flex flex-wrap items-center gap-3">
                <a href={link} target="_blank" className="btn-secondary">Open</a>
                <CopyLink url={link} label="Copy link" />
                <form action={emailGiftCard}><input type="hidden" name="id" value={c.id} /><button className="btn-primary" disabled={!to}>{to ? `Email it to ${to}` : "Add their email to send it"}</button></form>
              </div>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          <Card title="Details">
            <dl className="mb-4 space-y-1 text-sm">
              <div className="flex justify-between"><dt className="text-gray-500">{isGift ? "Worth" : "Days"}</dt><dd>{fmt(c.total)}</dd></div>
              <div className="flex justify-between"><dt className="text-gray-500">Price</dt><dd>{money(c.price)}</dd></div>
              {c.dayValue != null && <div className="flex justify-between"><dt className="text-gray-500">Each day is worth</dt><dd>{money(c.dayValue)}</dd></div>}
              {c.saleInvoice && <div className="flex justify-between"><dt className="text-gray-500">Invoice</dt><dd><Link href={`/invoices/${c.saleInvoice.id}`} className="link">#{c.saleInvoice.number}</Link> <Badge tone={c.saleInvoice.status === "PAID" ? "green" : "amber"}>{c.saleInvoice.status.toLowerCase()}</Badge></dd></div>}
              {c.buyerName && <div className="flex justify-between"><dt className="text-gray-500">From</dt><dd>{c.buyerName}</dd></div>}
              {c.contact && <div className="flex justify-between"><dt className="text-gray-500">Client</dt><dd><Link href={`/contacts/${c.contact.id}`} className="link">{fullName(c.contact)}</Link></dd></div>}
            </dl>
            <form action={updateCredit} className="space-y-3 border-t border-gray-100 pt-3">
              <input type="hidden" name="id" value={c.id} />
              <Field label="Name"><input name="title" required defaultValue={c.title} className="input" /></Field>
              <ClientSelect key={c.contactId ?? ""} name="contactId" options={contacts.map((x) => ({ value: x.id, label: fullName(x) }))} defaultValue={c.contactId} />
              {isGift && (
                <div className="grid grid-cols-2 gap-3">
                  <Field label="To (name)"><input name="recipientName" defaultValue={c.recipientName ?? ""} className="input" /></Field>
                  <Field label="Their email"><input name="recipientEmail" type="email" defaultValue={c.recipientEmail ?? ""} className="input" /></Field>
                </div>
              )}
              <Field label="Expires"><input name="expiresAt" type="date" defaultValue={c.expiresAt ? toDateInput(c.expiresAt) : ""} className="input" /></Field>
              <Field label="Notes"><textarea name="notes" rows={3} defaultValue={c.notes ?? ""} className="input" /></Field>
              <button className="btn-primary btn-sm">Save</button>
            </form>
            {c.uses.length === 0 && <form action={deleteCredit} className="mt-3"><input type="hidden" name="id" value={c.id} /><button className="text-xs text-red-600">Delete</button></form>}
          </Card>
        </div>
      </div>
    </>
  );
}
