import Link from "next/link";
import { requireRole } from "@/lib/auth";
import { money } from "@/lib/format";
import { Card, PageHeader } from "@/components/ui";
import { importInvoices } from "../actions";

const SKIPS = [
  ["already", "were imported before"],
  ["unpaid", "had no money paid (draft, unpaid or $0)"],
  ["otherYear", "were from another year"],
  ["repeat", "repeated an invoice number (extra line items)"],
  ["noDate", "had no date we could read"],
  ["noCustomer", "had no customer"],
] as const;

type Result = Partial<Record<"added" | "total" | "contacts" | (typeof SKIPS)[number][0], string>>;

export const metadata = { title: "Import invoices" };

export default async function ImportInvoicesPage({ searchParams }: { searchParams: Promise<Result> }) {
  await requireRole("ADMIN");
  const result = await searchParams;
  const skipped = SKIPS.map(([k, label]) => [Number(result[k] ?? 0), label] as const).filter(([n]) => n > 0);
  const year = new Date().getFullYear();
  return (
    <>
      <PageHeader title="Import invoice history" subtitle="Bring in paid invoices from Wave or another app" />
      {result.added != null && (
        <div className="mb-4 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <p className="font-medium">
            Added {result.added} paid invoice{result.added === "1" ? "" : "s"} ({money(Number(result.total ?? 0))})
            {Number(result.contacts) > 0 && ` and ${result.contacts} new contact${result.contacts === "1" ? "" : "s"}`}.{" "}
            <Link href="/invoices?f=paid" className="link">View paid invoices</Link>
          </p>
          {skipped.length > 0 && (
            <ul className="mt-1 list-disc pl-5">
              {skipped.map(([n, label]) => <li key={label}>Skipped {n} that {label}</li>)}
            </ul>
          )}
        </div>
      )}
      <div className="space-y-4">
        <Card title="Your Wave invoices for 2026">
          <form action={importInvoices} className="space-y-3">
            <input type="hidden" name="bundled" value="wave2026" />
            <p className="text-sm text-gray-600">
              The list you sent: 41 paid invoices, $17,850.00 in total (the $0 invoice #17 is left out). Each one is added as a paid invoice on its date, so it
              counts toward revenue, profit and Tax Time. Nothing is emailed to clients. Customers already in your contacts
              (by name, or by band/artist name) are matched; anyone new is added as a contact.
            </p>
            <button className="btn-primary">Import my Wave 2026 invoices</button>
          </form>
        </Card>
        <Card title="Upload another file">
          <form action={importInvoices} className="space-y-4">
            <p className="text-sm text-gray-600">
              The file needs a header row with a date, a customer and the amount paid (columns named like &ldquo;Date&rdquo;,
              &ldquo;Customer&rdquo;, &ldquo;Total&rdquo; or &ldquo;Amount Paid&rdquo;). An invoice number, email and status
              column are used if there. Rows with a status other than paid, or no amount, are skipped. Invoices already
              imported are skipped, so importing the same file twice is safe.
            </p>
            <div className="flex flex-wrap gap-4">
              <label className="text-sm">
                <span className="label">Came from</span>
                <input name="source" defaultValue="Wave" className="input" />
              </label>
              <label className="text-sm">
                <span className="label">Which invoices</span>
                <select name="year" defaultValue={String(year)} className="input">
                  <option value={year}>{year} only</option>
                  <option value={year - 1}>{year - 1} only</option>
                  <option value="">All years</option>
                </select>
              </label>
            </div>
            <input type="file" name="file" accept=".csv,text/csv" required className="block text-sm" />
            <button className="btn-secondary">Import file</button>
          </form>
        </Card>
      </div>
    </>
  );
}
