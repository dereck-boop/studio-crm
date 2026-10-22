import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { fmtDate, fmtTime } from "@/lib/format";
import { INTAKE_QUESTIONS, type IntakeAnswers } from "@/lib/intake";
import { submitIntake } from "../../actions";

export const metadata = { title: "Before your session", robots: { index: false } };
export const dynamic = "force-dynamic";

/** The client's pre-session questionnaire. They can come back and update their answers until the session. */
export default async function PrepPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ saved?: string }> }) {
  const { token } = await params;
  const { saved } = await searchParams;
  const b = await db.booking.findUnique({ where: { intakeToken: token }, include: { room: true, studio: true } });
  if (!b) notFound();
  const answers = (b.intakeAnswers ?? {}) as IntakeAnswers;
  const s = b.studio;
  return (
    <div className="card p-6 sm:p-10">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {s.logoUrl && <img src={s.logoUrl} alt="" className="mb-4 max-h-14 max-w-[200px] object-contain" />}
      <h1 className="text-3xl text-black">Before your session</h1>
      <p className="mt-1 text-sm text-gray-500">{fmtDate(b.startsAt)}{!b.timeTbd && ` at ${fmtTime(b.startsAt)}`} · {b.room.name}{b.room.address && ` · ${b.room.address}`}</p>
      {saved && <p className="mt-4 rounded-md bg-emerald-50 px-4 py-3 text-sm text-emerald-800">Thanks, {s.name} has your answers. You can change them here any time before the session.</p>}
      <form action={submitIntake} className="mt-6 space-y-5">
        <input type="hidden" name="token" value={token} />
        {INTAKE_QUESTIONS.map((q) => (
          <label key={q.key} className="block">
            <span className="block text-sm font-medium text-gray-900">{q.label}</span>
            <span className="mb-1 block text-xs text-gray-500">{q.hint}</span>
            <textarea name={q.key} rows={q.key === "lyrics" || q.key === "songs" ? 4 : 2} defaultValue={answers[q.key] ?? ""} className="input" />
          </label>
        ))}
        <div className="flex justify-end"><button className="btn-primary px-6">{b.intakeAnsweredAt ? "Update answers" : "Send answers"}</button></div>
      </form>
    </div>
  );
}
