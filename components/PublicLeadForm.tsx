"use client";
import { submitKeeping } from "./keepForm";
import { useActionState, useEffect, useRef, useState } from "react";
import { submitLeadForm } from "@/app/f/[studio]/[form]/actions";
import type { FormField } from "@/lib/leadForms";
import { resetTurnstile, Turnstile } from "./Turnstile";

const INPUT_TYPES: Record<string, string> = { email: "email", tel: "tel", date: "date", number: "number", text: "text" };

export function PublicLeadForm({ formId, fields, embedded, attribution, turnstileSiteKey }: { formId: string; fields: FormField[]; embedded: boolean; attribution?: { ref?: string; referral?: string }; turnstileSiteKey?: string | null }) {
  const [state, action, pending] = useActionState(submitLeadForm, null);
  const [started] = useState(() => Date.now());
  const ref = useRef<HTMLDivElement>(null);

  // Inside an iframe, tell the host page (embed.js) how tall we are so it can resize.
  useEffect(() => {
    if (!embedded || !ref.current || window.parent === window) return;
    const post = () => window.parent.postMessage({ type: "studio-form-height", height: document.documentElement.scrollHeight }, "*");
    const ro = new ResizeObserver(post);
    ro.observe(ref.current);
    post();
    return () => ro.disconnect();
  }, [embedded, state]);
  useEffect(() => { if (state?.error) resetTurnstile(); }, [state]);

  return (
    <div ref={ref}>
      {state?.ok ? (
        <div className="rounded-lg bg-brand-50 p-6 text-center">
          <p className="text-lg font-semibold text-brand-700">Thank you!</p>
          <p className="mt-1 text-sm text-gray-600">{state.ok}</p>
        </div>
      ) : (
        <form onSubmit={submitKeeping(action)} className="grid gap-4">
          <input type="hidden" name="formId" value={formId} />
          <input type="hidden" name="t" value={started} />
          <input name="website" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden />
          {attribution?.ref && <input type="hidden" name="ref" value={attribution.ref} />}
          {attribution?.referral && <input type="hidden" name="referral" value={attribution.referral} />}
          {fields.map((f) => (
            <label key={f.id} className="block">
              <span className="label">{f.label}{f.required && <span className="text-red-500"> *</span>}</span>
              {f.type === "textarea" ? (
                <textarea name={f.id} required={f.required} rows={5} className="input" />
              ) : f.type === "select" ? (
                <select name={f.id} required={f.required} defaultValue="" className="input">
                  <option value="" disabled={f.required}>Choose…</option>
                  {f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : (
                <input name={f.id} type={INPUT_TYPES[f.type] ?? "text"} required={f.required} min={f.type === "number" ? 0 : undefined} className="input" />
              )}
            </label>
          ))}
          <Turnstile siteKey={turnstileSiteKey} />
          {state?.error && <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</p>}
          <button className="btn-primary w-full" disabled={pending}>{pending ? "Sending…" : "Send"}</button>
        </form>
      )}
    </div>
  );
}
