"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { FIELD_TARGETS, FIELD_TYPES, type FieldTarget, type FieldType, type FormField } from "@/lib/leadForms";

const TYPE_LABELS: Record<FieldType, string> = { text: "Short text", email: "Email", tel: "Phone", textarea: "Long text", select: "Dropdown", date: "Date", number: "Number" };

/** Edits a web form's fields; the result is posted as JSON in the hidden "fields" input. */
export function FormBuilder({ initial }: { initial: FormField[] }) {
  const [fields, setFields] = useState(initial);
  const update = (i: number, patch: Partial<FormField>) => setFields((fs) => fs.map((f, n) => (n === i ? { ...f, ...patch } : f)));
  const move = (i: number, d: number) =>
    setFields((fs) => {
      const j = i + d;
      if (j < 0 || j >= fs.length) return fs;
      const next = [...fs];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  return (
    <div className="space-y-3">
      <input type="hidden" name="fields" value={JSON.stringify(fields)} />
      {fields.map((f, i) => (
        <div key={f.id} className="space-y-2 rounded-lg border border-gray-200 p-3">
          <div className="flex items-center gap-1">
            <input value={f.label} onChange={(e) => update(i, { label: e.target.value })} placeholder="Question" className="input flex-1" required />
            <button type="button" onClick={() => move(i, -1)} className="p-1 text-gray-400 hover:text-gray-700" title="Move up"><ArrowUp className="h-4 w-4" /></button>
            <button type="button" onClick={() => move(i, 1)} className="p-1 text-gray-400 hover:text-gray-700" title="Move down"><ArrowDown className="h-4 w-4" /></button>
            <button type="button" onClick={() => setFields((fs) => fs.filter((_, n) => n !== i))} className="p-1 text-gray-400 hover:text-red-600" title="Remove"><Trash2 className="h-4 w-4" /></button>
          </div>
          <div className="grid gap-2 sm:grid-cols-[160px_1fr_auto] sm:items-center">
            <select value={f.type} onChange={(e) => update(i, { type: e.target.value as FieldType })} className="input">
              {FIELD_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
            </select>
            <select value={f.target} onChange={(e) => update(i, { target: e.target.value as FieldTarget })} className="input" title="Where the answer is saved on the lead">
              {Object.entries(FIELD_TARGETS).map(([k, v]) => <option key={k} value={k}>Saves to: {v}</option>)}
            </select>
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={f.required} onChange={(e) => update(i, { required: e.target.checked })} /> Required</label>
          </div>
          {f.type === "select" && (
            <input
              defaultValue={(f.options ?? []).join(", ")}
              onChange={(e) => update(i, { options: e.target.value.split(",").map((o) => o.trim()).filter(Boolean) })}
              placeholder="Choices, separated by commas"
              className="input"
            />
          )}
        </div>
      ))}
      <button
        type="button"
        className="btn-secondary btn-sm"
        onClick={() => setFields((fs) => [...fs, { id: `f_${Date.now().toString(36)}`, label: "", type: "text", required: false, target: "extra" }])}
      >
        <Plus className="h-4 w-4" /> Add question
      </button>
    </div>
  );
}
