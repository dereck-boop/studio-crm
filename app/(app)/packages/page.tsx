import Link from "next/link";
import { db } from "@/lib/db";
import { requireRolePage } from "@/lib/auth";
import { fmtDate, fullName, money } from "@/lib/format";
import { balanceLabel, expired, remaining } from "@/lib/packages";
import { ClientSelect } from "@/components/ClientSelect";
import { Badge, Card, Empty, Field, PageHeader } from "@/components/ui";
import { createCredit } from "./actions";

export const metadata = { title: "Packages and gift cards" };

/** Prepaid day packages (sell 5 days up front) and gift cards, with what's left on each. */
export default async function PackagesPage() {
  const user = await requireRolePage("ADMIN");
  const [list, contacts] = await Promise.all([
    db.credit.findMany({ where: { studioId: user.studioId }, include: { uses: true, contact: true, saleInvoice: { select: { id: true, number: true, status: true } } }, orderBy: { createdAt: "desc" } }),
    db.contact.findMany({ where: { studioId: user.studioId }, orderBy: { firstName: "asc" }, select: { id: true, firstName: true, lastName: true } }),
  ]);
  const clientOptions = contacts.map((c) => ({ value: c.id, label: fullName(c) }));
  const owed = list.filter((c) => c.kind === "GIFT" && !expired(c)).reduce((s, c) => s + remaining(c), 0);
  const daysOwed = list.filter((c) => c.kind === "PACKAGE" && !expired(c)).reduce((s, c) => s + remaining(c), 0);

  return (
    <>
      <PageHeader
        title="Packages & gift cards"
        subtitle={list.length ? `Still owed to clients: ${daysOwed} prepaid day${daysOwed === 1 ? "" : "s"} and ${money(owed)} on gift cards.` : "Sell studio days up front, or gift cards people can give."}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="card lg:col-span-2">
          {list.length === 0 ? <Empty>No packages or gift cards yet.</Empty> : (
            <table className="data-table">
              <thead><tr><th>Name</th><th>Who</th><th>Left</th><th>Paid</th><th /></tr></thead>
              <tbody>
                {list.map((c) => (
                  <tr key={c.id}>
                    <td><Link href={`/packages/${c.id}`} className="font-medium link">{c.title}</Link><div className="font-mono text-xs text-gray-500">{c.code}</div></td>
                    <td className="text-sm">{c.contact ? fullName(c.contact) : c.recipientName ?? c.buyerName ?? "—"}</td>
                    <td className="text-sm">{balanceLabel(c)}{c.expiresAt && <div className="text-xs text-gray-500">{expired(c) ? "expired" : "expires"} {fmtDate(c.expiresAt)}</div>}</td>
                    <td>{c.saleInvoice ? <Link href={`/invoices/${c.saleInvoice.id}`} className="text-xs link">#{c.saleInvoice.number} {c.saleInvoice.status.toLowerCase()}</Link> : <span className="text-xs text-gray-500">{c.price ? money(c.price) : "—"}</span>}</td>
                    <td>{expired(c) ? <Badge>expired</Badge> : remaining(c) === 0 ? <Badge>used up</Badge> : <Badge tone="green">active</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        <div className="space-y-6">
          <Card title="Sell a day package">
            <form action={createCredit} className="space-y-3">
              <input type="hidden" name="kind" value="PACKAGE" />
              <ClientSelect name="contactId" options={clientOptions} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Days"><input name="days" required inputMode="numeric" defaultValue="5" className="input" /></Field>
                <Field label="Price ($)"><input name="price" required inputMode="decimal" className="input" /></Field>
              </div>
              <Field label="Name (optional)"><input name="title" placeholder="e.g. 5-day EP package" className="input" /></Field>
              <Field label="Expires (optional)"><input name="expiresAt" type="date" className="input" /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="makeInvoice" defaultChecked /> Make an invoice for it</label>
              <button className="btn-primary w-full">Create package</button>
              <p className="text-xs text-gray-500">On each booking for this client you&apos;ll see &ldquo;Use a package day&rdquo;. The day then shows as prepaid on its invoice.</p>
            </form>
          </Card>
          <Card title="Sell a gift card">
            <form action={createCredit} className="space-y-3">
              <input type="hidden" name="kind" value="GIFT" />
              <ClientSelect name="contactId" label="Buyer (gets the invoice)" options={clientOptions} />
              <div className="grid grid-cols-2 gap-3">
                <Field label="Worth ($)"><input name="value" required inputMode="decimal" className="input" /></Field>
                <Field label="Price ($)"><input name="price" inputMode="decimal" placeholder="same" className="input" /></Field>
              </div>
              <Field label="From (name on the card)"><input name="buyerName" className="input" /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="To (name)"><input name="recipientName" className="input" /></Field>
                <Field label="Their email"><input name="recipientEmail" type="email" className="input" /></Field>
              </div>
              <Field label="Expires (optional)"><input name="expiresAt" type="date" className="input" /></Field>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="makeInvoice" defaultChecked /> Make an invoice for the buyer</label>
              <button className="btn-primary w-full">Create gift card</button>
              <p className="text-xs text-gray-500">Some states don&apos;t allow gift cards to expire in under 5 years; leave it blank if unsure.</p>
            </form>
          </Card>
        </div>
      </div>
    </>
  );
}
