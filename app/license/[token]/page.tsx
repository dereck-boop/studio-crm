import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fmtDate } from "@/lib/format";
import { saleFiles } from "@/lib/beats";
import { PrintButton } from "@/components/PrintButton";

/** The buyer's license and download links. Files show only once the invoice is paid. */
export default async function LicensePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const sale = await db.beatSale.findUnique({ where: { token }, include: { beat: true, tier: true, invoice: true, studio: true } });
  if (!sale) notFound();
  const paid = sale.invoice.status === "PAID";
  return (
    <main className="min-h-screen bg-black px-4 py-12 print:bg-white print:p-0">
      <div className="mx-auto max-w-2xl rounded-md bg-white px-7 py-9">
        <img src="/quiethouse-logo.png" alt={sale.studio.name} className="mb-6 h-auto w-[160px]" />
        <h1 className="text-3xl">{sale.tier.name}: &ldquo;{sale.beat.title}&rdquo;</h1>
        <p className="mt-1 text-sm text-gray-600">Licensed to {sale.buyerName}{sale.artistName && ` (${sale.artistName})`} · {fmtDate(sale.createdAt)}</p>
        {paid ? (
          <section className="mt-6 print:hidden">
            <h2 className="text-lg">Your files</h2>
            <ul className="mt-2 space-y-2">
              {saleFiles(sale.beat, sale.tier.files).map((f) => (
                <li key={f.label}>{f.url ? <a href={f.url} target="_blank" rel="noreferrer" className="btn-primary">Download {f.label}</a> : <span className="text-sm text-gray-500">{f.label}: on its way. {sale.studio.name} will email it shortly.</span>}</li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="mt-6 rounded bg-amber-50 px-4 py-3 text-sm text-amber-800">Your files will appear here once <a href={`/i/${sale.invoice.publicToken}`} className="underline">the invoice</a> is paid.</p>
        )}
        <section className="mt-8">
          <h2 className="text-lg">License</h2>
          <div className="mt-2 whitespace-pre-line text-sm leading-relaxed text-gray-800">{sale.licenseText}</div>
        </section>
        <div className="mt-6 print:hidden"><PrintButton /></div>
      </div>
    </main>
  );
}
