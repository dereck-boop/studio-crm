import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { PrintButton } from "@/components/PrintButton";
import { signAgreement } from "../../actions";

export const metadata = { title: "Studio agreement", robots: { index: false } };
export const dynamic = "force-dynamic";

/** A client reads and signs the studio's recording agreement. */
export default async function SignAgreement({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const a = await db.agreement.findUnique({ where: { token }, include: { studio: true, contact: true } });
  if (!a) notFound();
  if (!a.viewedAt) await db.agreement.update({ where: { id: a.id }, data: { viewedAt: new Date() } });
  const s = a.studio;
  return (
    <>
      <div className="mb-3 flex justify-end print:hidden"><PrintButton /></div>
      <div className="card p-6 sm:p-10 print:border-0 print:p-0 print:shadow-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.logoUrl && <img src={s.logoUrl} alt="" className="mb-4 max-h-14 max-w-[200px] object-contain" />}
        <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-gray-800">{a.body}</div>
        {a.signedAt && (
          <p className="mt-8 border-t border-gray-200 pt-4 text-sm text-gray-700">Signed by <strong>{a.signedName}</strong> on {fmtDateTime(a.signedAt)}.</p>
        )}
      </div>
      {!a.signedAt && (
        <form action={signAgreement} className="mx-auto mt-6 max-w-md space-y-3 print:hidden">
          <input type="hidden" name="token" value={token} />
          <label className="block"><span className="label">Type your full name to sign</span><input name="name" required autoComplete="name" defaultValue={a.contact ? [a.contact.firstName, a.contact.lastName].filter(Boolean).join(" ") : ""} className="input" /></label>
          <label className="flex items-start gap-2 text-sm text-gray-700"><input type="checkbox" name="agree" required className="mt-1" /> <span>I&apos;ve read this agreement and agree to it.</span></label>
          <div className="flex justify-end"><button className="btn-primary px-6">Sign agreement</button></div>
        </form>
      )}
      {a.signedAt && <p className="mt-6 text-center text-emerald-700 print:hidden">Thanks, you&apos;re all set. You can print or save this page for your records.</p>}
    </>
  );
}
