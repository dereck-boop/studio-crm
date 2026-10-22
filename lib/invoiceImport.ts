import { parseCsv } from "./csv";

/** Which CSV column holds each field (column index), or -1 when the file has none. */
export type InvoiceColumns = { date: number; customer: number; amount: number; number: number; email: number; status: number };
export type InvoiceImportRow = { date: string; customer: string; email: string | null; amount: number; number: string | null };
export type InvoiceSkip = "noDate" | "noCustomer" | "unpaid" | "otherYear" | "repeat";
export type InvoiceImportPlan = { headers: string[]; columns: InvoiceColumns; rows: InvoiceImportRow[]; skipped: Record<InvoiceSkip, number> };

// Header spellings for each field, best first, compared lowercase with spaces, underscores and punctuation removed.
// Payment dates win over invoice dates so the money lands in the month it was received.
const HEADERS: Record<keyof InvoiceColumns, string[]> = {
  date: ["paymentdate", "datepaid", "paiddate", "lastpaymentdate", "invoicedate", "issuedate", "transactiondate", "date"],
  customer: ["customer", "customername", "client", "clientname", "billto", "name", "contact"],
  amount: ["amountpaid", "totalpaid", "paidamount", "paid", "paymentamount", "payments", "invoicetotal", "total", "amount", "grandtotal"],
  number: ["invoicenumber", "invoiceno", "invoice", "number", "no"],
  email: ["customeremail", "email", "emailaddress"],
  status: ["status", "invoicestatus"],
};

const norm = (h: string) => h.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Guesses the columns from the header row. */
export function detectColumns(headers: string[]): InvoiceColumns {
  const keys = headers.map(norm);
  const find = (names: string[], taken: number[]) => {
    for (const n of names) {
      const i = keys.findIndex((k, idx) => k === n && !taken.includes(idx));
      if (i >= 0) return i;
    }
    return -1;
  };
  const date = find(HEADERS.date, []);
  const amount = find(HEADERS.amount, [date]);
  const number = find(HEADERS.number, [date, amount]);
  const customer = find(HEADERS.customer, [date, amount, number]);
  const email = find(HEADERS.email, [date, amount, number, customer]);
  const status = find(HEADERS.status, [date, amount, number, customer, email]);
  return { date, customer, amount, number, email, status };
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const ymd = (y: number, m: number, d: number) =>
  m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;

/** "2026-03-15", "03/15/2026", "3/15/26", "Mar 15, 2026" or "15 March 2026" → "2026-03-15" (US month-first for slashes). */
export function parseDay(v: string): string | null {
  const s = v.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return ymd(+m[1]!, +m[2]!, +m[3]!);
  m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/);
  if (m) return ymd(m[3]!.length === 2 ? 2000 + +m[3]! : +m[3]!, +m[1]!, +m[2]!);
  m = s.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i);
  if (m && MONTHS.includes(m[1]!.toLowerCase())) return ymd(+m[3]!, MONTHS.indexOf(m[1]!.toLowerCase()) + 1, +m[2]!);
  m = s.match(/^(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s+(\d{4})/i);
  if (m && MONTHS.includes(m[2]!.toLowerCase())) return ymd(+m[3]!, MONTHS.indexOf(m[2]!.toLowerCase()) + 1, +m[1]!);
  return null;
}

/** "$1,250.50", "1250.5" or "(20.00)" → cents; null when it isn't a number. */
export function parseCents(v: string): number | null {
  const s = v.trim();
  if (!s) return null;
  const neg = /^\(.*\)$/.test(s) || s.includes("-");
  const n = Number(s.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(n) || !/\d/.test(s)) return null;
  return Math.round(n * 100) * (neg ? -1 : 1);
}

// Statuses that mean money came in. Anything else in a status column (draft, unpaid, overdue, sent, void) is skipped.
const PAID_STATUSES = ["paid", "partial", "partiallypaid", "overpaid", "complete", "completed", "closed"];

/**
 * Maps an invoice history CSV (date, customer, amount paid; optional invoice number, email and status)
 * to paid invoices. Rows without money received are skipped, as are repeats of an invoice number
 * (exports with one row per line item) and rows outside `year` when one is given.
 */
export function planInvoiceImport(csv: string, opts: { columns?: Partial<InvoiceColumns>; year?: number | null } = {}): InvoiceImportPlan {
  const [header = [], ...data] = parseCsv(csv);
  const headers = header.map((h) => h.trim());
  const columns = { ...detectColumns(headers), ...opts.columns };
  const plan: InvoiceImportPlan = { headers, columns, rows: [], skipped: { noDate: 0, noCustomer: 0, unpaid: 0, otherYear: 0, repeat: 0 } };
  const cell = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const numbers = new Set<string>();
  for (const r of data) {
    // A totals row at the bottom (no date, no customer) isn't an invoice.
    if (!cell(r, columns.date) && !cell(r, columns.customer)) continue;
    const number = cell(r, columns.number) || null;
    if (number && numbers.has(number)) { plan.skipped.repeat++; continue; }
    if (number) numbers.add(number);
    const status = norm(cell(r, columns.status));
    const amount = parseCents(cell(r, columns.amount));
    if ((status && !PAID_STATUSES.includes(status)) || !amount || amount <= 0) { plan.skipped.unpaid++; continue; }
    const date = parseDay(cell(r, columns.date));
    if (!date) { plan.skipped.noDate++; continue; }
    if (opts.year && !date.startsWith(`${opts.year}-`)) { plan.skipped.otherYear++; continue; }
    const customer = cell(r, columns.customer).replace(/\s+/g, " ");
    if (!customer) { plan.skipped.noCustomer++; continue; }
    plan.rows.push({ date, customer, email: cell(r, columns.email).toLowerCase() || null, amount, number });
  }
  return plan;
}
