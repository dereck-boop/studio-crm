"use client";
import { submitKeeping } from "./keepForm";
import { useActionState, useEffect, useRef, useState } from "react";
import { requestMastering } from "@/app/master/[slug]/actions";
import { MASTERING_FORMATS, RELEASE_TYPES } from "@/lib/masteringRates";
import type { Attribution } from "./PublicBookingForm";
import { resetTurnstile, Turnstile } from "./Turnstile";

function Field({ label, optional, wide, hint, children }: { label: string; optional?: boolean; wide?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <label className={wide ? "sm:col-span-2" : undefined}>
      <span className="mb-1.5 flex items-baseline justify-between text-sm font-medium text-gray-700">
        {label}
        {optional && <span className="text-xs font-normal text-gray-400">Optional</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </label>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="grid gap-4 sm:grid-cols-2">
      <legend className="mb-4 flex w-full items-center gap-3 text-xs font-semibold uppercase tracking-[0.15em] text-brand-700">
        {title}
        <span className="h-px flex-1 bg-gray-100" />
      </legend>
      {children}
    </fieldset>
  );
}

const input = "w-full rounded border border-gray-300 bg-white px-3.5 py-2.5 text-[15px] text-gray-900 outline-none transition placeholder:text-gray-400 hover:border-gray-400 focus:border-black focus:ring-4 focus:ring-accent/50";
const tick = "flex items-center gap-2.5 rounded border border-gray-300 px-3.5 py-2.5 text-[15px] text-gray-900 hover:border-gray-400 has-[:checked]:border-black has-[:checked]:bg-gray-50";

export function MasteringRequestForm({ slug, today, embedded, attribution, turnstileSiteKey, rushNote }: { slug: string; today: string; embedded?: boolean; attribution?: Attribution; turnstileSiteKey?: string | null; rushNote?: string | null }) {
  const [state, action, pending] = useActionState(requestMastering, null);
  const ref = useRef<HTMLDivElement>(null);
  const [type, setType] = useState("");

  // Inside an iframe, tell the host page (embed.js) how tall we are so it can resize.
  useEffect(() => {
    if (!embedded || !ref.current || window.parent === window) return;
    const post = () => window.parent.postMessage({ type: "studio-form-height", height: ref.current!.getBoundingClientRect().bottom }, "*");
    const ro = new ResizeObserver(post);
    ro.observe(ref.current);
    post();
    return () => ro.disconnect();
  }, [embedded, state]);
  // A Turnstile answer only works once, so get a fresh one when the form comes back with an error.
  useEffect(() => { if (state?.error) resetTurnstile(); }, [state]);

  if (state?.ok) {
    return (
      <div ref={ref} className="flex h-full flex-col items-center justify-center py-12 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-xl text-brand-600">✓</span>
        <p className="mt-4 font-display text-2xl">Request received</p>
        <p className="mt-2 max-w-sm text-sm text-gray-500">Thanks! Your quote is on its way by email. Once you accept it, you&apos;ll get one link to pay and send your mixes.</p>
      </div>
    );
  }
  return (
    <div ref={ref}>
      <form onSubmit={submitKeeping(action)} className="space-y-8">
        <input type="hidden" name="slug" value={slug} />
        {attribution?.ref && <input type="hidden" name="ref" value={attribution.ref} />}
        {attribution?.referral && <input type="hidden" name="referral" value={attribution.referral} />}
        <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
        <Section title="About you">
          <Field label="First name"><input name="firstName" required maxLength={80} autoComplete="given-name" className={input} /></Field>
          <Field label="Last name"><input name="lastName" required maxLength={80} autoComplete="family-name" className={input} /></Field>
          <Field label="Email"><input name="email" type="email" required maxLength={200} autoComplete="email" className={input} /></Field>
          <Field label="Phone number" optional><input name="phone" type="tel" maxLength={40} autoComplete="tel" className={input} /></Field>
        </Section>
        <Section title="The release">
          <Field label="Artist / band name"><input name="artist" required maxLength={120} className={input} /></Field>
          <Field label="Release title"><input name="title" required maxLength={160} placeholder="Song, EP or album title" className={input} /></Field>
          <Field label="What is it?">
            <select name="releaseType" required value={type} onChange={(e) => setType(e.target.value)} className={input}>
              <option value="" disabled>Choose…</option>
              {RELEASE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Songs to master"><input key={type === "Single" ? "one" : "many"} name="songCount" type="number" inputMode="numeric" min={1} max={60} required defaultValue={type === "Single" ? 1 : undefined} className={input} /></Field>
          <div className="sm:col-span-2">
            <span className="mb-1.5 block text-sm font-medium text-gray-700">Formats you need</span>
            <div className="grid gap-2 sm:grid-cols-2">
              {MASTERING_FORMATS.map((f, i) => (
                <label key={f} className={tick}><input type="checkbox" name="formats" value={f} defaultChecked={i === 0} className="h-4 w-4 accent-black" />{f}</label>
              ))}
            </div>
          </div>
          <Field label="Alternate versions" optional hint="How many instrumentals, a cappellas or clean edits, in total. They need to arrive with the main mixes.">
            <input name="altCount" type="number" inputMode="numeric" min={0} max={120} placeholder="0" className={input} />
          </Field>
          <Field label="Needed by" optional><input name="deadline" type="date" min={today} className={input} /></Field>
          <label className={`${tick} sm:col-span-2`}>
            <input type="checkbox" name="rush" className="h-4 w-4 accent-black" />
            <span>Rush: masters back within 24 hours{rushNote && <span className="text-gray-500"> ({rushNote})</span>}</span>
          </label>
        </Section>
        <Section title="The sound">
          <Field label="Who mixed it?" optional><input name="mixedBy" maxLength={160} className={input} /></Field>
          <Field label="Link to your music" optional><input name="musicLink" maxLength={300} placeholder="Streaming, Bandcamp or @instagram" className={input} /></Field>
          <Field label="References and notes" optional wide hint="Records you want it to sit beside, what you're going for, anything about the mixes I should know.">
            <textarea name="notes" rows={4} maxLength={4000} className={input} />
          </Field>
        </Section>
        <Turnstile siteKey={turnstileSiteKey} />
        {state?.error && <p role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-700">{state.error}</p>}
        <div className="space-y-3">
          <button className="btn-primary w-full py-3 text-[15px]" disabled={pending}>{pending ? "Sending…" : "Get my quote"}</button>
          <p className="text-center text-xs text-gray-400">No payment or files now. You&apos;ll send your mixes after you accept the quote.</p>
        </div>
      </form>
    </div>
  );
}
