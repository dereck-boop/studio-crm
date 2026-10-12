"use client";
import { useState } from "react";

export const NEW_CLIENT = "__new";

/**
 * Client dropdown with a "New client" choice that opens inline fields.
 * Server actions turn the submitted fields into a contact via resolveClient().
 */
export function ClientSelect({ name, options, defaultValue, placeholder = "—", label = "Client", values }: {
  name: string;
  options: { value: string; label: string }[];
  defaultValue?: string | null;
  placeholder?: string;
  label?: string;
  /** Previously submitted form values, to refill the inline new-client fields. */
  values?: Record<string, string>;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  const isNew = value === NEW_CLIENT;
  return (
    <>
      <label className="block">
        <span className="label">{label}</span>
        <select name={name} value={value} onChange={(e) => setValue(e.target.value)} className="input">
          <option value="">{placeholder}</option>
          <option value={NEW_CLIENT}>+ New client…</option>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </label>
      {isNew && (
        <div className="col-span-full grid gap-3 rounded-lg border border-dashed border-gray-300 p-4 sm:grid-cols-4">
          <input name={`${name}_firstName`} defaultValue={values?.[`${name}_firstName`]} placeholder="First name" required autoFocus className="input" />
          <input name={`${name}_lastName`} defaultValue={values?.[`${name}_lastName`]} placeholder="Last name" className="input" />
          <input name={`${name}_email`} defaultValue={values?.[`${name}_email`]} type="email" placeholder="Email" className="input" />
          <input name={`${name}_phone`} defaultValue={values?.[`${name}_phone`]} type="tel" placeholder="Phone" className="input" />
        </div>
      )}
    </>
  );
}
