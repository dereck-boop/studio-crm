import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fmtDate, money } from "@/lib/format";
import { balanceLabel, expired } from "@/lib/packages";
import { appUrl } from "@/lib/stripe";
import { PrintButton } from "@/components/PrintButton";

export const metadata = { title: "Gift card", robots: { index: false } };
export const dynamic = "force-dynamic";

/** A printable gift card (or package voucher) with its code and what's left on it. */
export default async function GiftCard({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const c = await db.credit.findUnique({ where: { code: decodeURIComponent(code).toUpperCase() }, include: { studio: true, uses: true } });
  if (!c) notFound();
  const s = c.studio;
  const isGift = c.kind === "GIFT";
  return (
    <>
      <div className="mb-3 flex justify-end print:hidden"><PrintButton /></div>
      <div className="card mx-auto max-w-xl border-2 border-black p-8 text-center sm:p-12 print:shadow-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.logoUrl && <img src={s.logoUrl} alt={s.name} className="mx-auto mb-6 w-[200px] object-contain" />}
        <div className="text-[11px] uppercase tracking-[0.2em] text-gray-500">{isGift ? "Gift card" : "Prepaid studio days"}</div>
        <div className="mt-2 text-5xl text-black">{isGift ? money(c.total) : `${c.total} day${c.total === 1 ? "" : "s"}`}</div>
        <div className="mt-1 text-sm text-gray-600">at {s.name}</div>
        {(c.recipientName || c.buyerName) && (
          <p className="mt-6 text-base text-gray-800">{c.recipientName && <>For <strong>{c.recipientName}</strong></>}{c.recipientName && c.buyerName && " · "}{c.buyerName && <>From <strong>{c.buyerName}</strong></>}</p>
        )}
        <div className="mt-8 inline-block rounded-md border border-dashed border-gray-400 px-6 py-3 font-mono text-2xl tracking-widest">{c.code}</div>
        <p className="mt-4 text-sm text-gray-600">{expired(c) ? `Expired ${fmtDate(c.expiresAt)}` : <>{balanceLabel(c)}{c.expiresAt && ` · good until ${fmtDate(c.expiresAt)}`}</>}</p>
        <p className="mt-8 text-sm text-gray-700">Request a day at <span className="break-all">{appUrl()}/book/{s.slug}</span> and mention your code.</p>
        {(s.email || s.phone) && <p className="mt-1 text-xs text-gray-500">{[s.email, s.phone].filter(Boolean).join(" · ")}</p>}
      </div>
    </>
  );
}
