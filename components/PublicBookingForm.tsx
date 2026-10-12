"use client";
import { useActionState } from "react";
import { requestBooking } from "@/app/book/[slug]/actions";

type Opt = { value: string; label: string };

export function PublicBookingForm({ slug, rooms, services }: { slug: string; rooms: Opt[]; services: Opt[] }) {
  const [state, action, pending] = useActionState(requestBooking, null);
  if (state?.ok) {
    return (
      <div className="rounded-lg bg-brand-50 p-6 text-center">
        <p className="text-lg font-semibold text-brand-700">Request received!</p>
        <p className="mt-1 text-sm text-gray-600">We&apos;ll confirm your session by email shortly.</p>
      </div>
    );
  }
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="slug" value={slug} />
      <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
      {services.length > 0 && (
        <label className="sm:col-span-2"><span className="label">Package</span>
          <select name="serviceId" className="input"><option value="">Choose a package…</option>{services.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
        </label>
      )}
      <label><span className="label">Studio</span>
        <select name="roomId" required className="input">{rooms.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}</select>
      </label>
      <label><span className="label">Hours</span><input name="hours" type="number" min={1} max={16} defaultValue={4} className="input" /></label>
      <label className="sm:col-span-2"><span className="label">Preferred start</span><input name="startsAt" type="datetime-local" required className="input" /></label>
      <label><span className="label">Your name</span><input name="name" required className="input" /></label>
      <label><span className="label">Email</span><input name="email" type="email" required className="input" /></label>
      <label className="sm:col-span-2"><span className="label">Phone</span><input name="phone" className="input" /></label>
      <label className="sm:col-span-2"><span className="label">Tell us about your project</span><textarea name="notes" rows={4} className="input" /></label>
      {state?.error && <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 sm:col-span-2">{state.error}</p>}
      <div className="sm:col-span-2"><button className="btn-primary w-full" disabled={pending}>{pending ? "Sending…" : "Request this session"}</button></div>
    </form>
  );
}
