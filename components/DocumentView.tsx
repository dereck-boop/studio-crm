import type { Contact, Studio } from "@prisma/client";
import { fmtDate, fullName, money } from "@/lib/format";
import { totals, type LineItem } from "@/lib/money";

/** Printable quote / invoice body, used in the app and on the public client pages. */
export function DocumentView({ kind, studio, number, contact, issueDate, secondDate, items, taxRate, discount, notes, terms, amountPaid }: {
  kind: "Quote" | "Invoice";
  studio: Studio;
  number: string;
  contact: Contact | null;
  issueDate: Date;
  secondDate: Date | null;
  items: LineItem[];
  taxRate: number;
  discount: number;
  notes: string | null;
  terms: string | null;
  amountPaid?: number;
}) {
  const t = totals(items, taxRate, discount);
  return (
    <div className="text-sm text-gray-800">
      <div className="flex flex-wrap justify-between gap-6">
        <div>
          <div className="text-xl font-bold text-brand-600">{studio.name}</div>
          <div className="mt-1 whitespace-pre-line text-gray-500">{[studio.address, studio.email, studio.phone].filter(Boolean).join("\n")}</div>
        </div>
        <div className="text-right">
          <div className="text-2xl font-semibold uppercase tracking-wide text-gray-400">{kind}</div>
          <div className="font-medium">{number}</div>
          <div className="text-gray-500">Issued {fmtDate(issueDate)}</div>
          {secondDate && <div className="text-gray-500">{kind === "Quote" ? "Valid until" : "Due"} {fmtDate(secondDate)}</div>}
        </div>
      </div>
      {contact && (
        <div className="mt-6">
          <div className="label">{kind === "Quote" ? "Prepared for" : "Bill to"}</div>
          <div className="font-medium">{fullName(contact)}</div>
          <div className="text-gray-500">{contact.email}</div>
        </div>
      )}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[480px]">
          <thead>
            <tr className="border-b border-gray-200 text-left text-xs uppercase tracking-wide text-gray-500">
              <th className="py-2">Description</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Price</th><th className="py-2 text-right">Amount</th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i} className="border-b border-gray-100">
                <td className="py-2">{it.description}</td>
                <td className="py-2 text-right tabular-nums">{it.quantity}</td>
                <td className="py-2 text-right tabular-nums">{money(it.unitPrice)}</td>
                <td className="py-2 text-right tabular-nums">{money(t.lines[i])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="ml-auto mt-4 grid max-w-xs grid-cols-2 gap-y-1 tabular-nums">
        <span className="text-gray-500">Subtotal</span><span className="text-right">{money(t.subtotal)}</span>
        {t.discount > 0 && <><span className="text-gray-500">Discount</span><span className="text-right">−{money(t.discount)}</span></>}
        {t.tax > 0 && <><span className="text-gray-500">Tax ({taxRate}%)</span><span className="text-right">{money(t.tax)}</span></>}
        <span className="font-semibold">Total</span><span className="text-right font-semibold">{money(t.total)}</span>
        {amountPaid != null && amountPaid > 0 && (
          <>
            <span className="text-gray-500">Paid</span><span className="text-right">−{money(amountPaid)}</span>
            <span className="font-semibold">Balance due</span><span className="text-right font-semibold">{money(Math.max(0, t.total - amountPaid))}</span>
          </>
        )}
      </div>
      {(notes || terms) && (
        <div className="mt-8 grid gap-6 sm:grid-cols-2">
          {notes && <div><div className="label">Notes</div><p className="whitespace-pre-wrap">{notes}</p></div>}
          {terms && <div><div className="label">Terms</div><p className="whitespace-pre-wrap">{terms}</p></div>}
        </div>
      )}
    </div>
  );
}
