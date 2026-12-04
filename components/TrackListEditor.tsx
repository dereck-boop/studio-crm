"use client";
import { useState } from "react";
import type { OrderTrack } from "@/lib/masteringRates";

type Row = OrderTrack & { key: number };

/**
 * The album-order track list on a mastering order page: titles as they should appear on the release,
 * arrows to reorder, and one "focus track" (the single, or the song that best shows the sound).
 * Posts as JSON in a hidden field named `tracks`.
 */
export function TrackListEditor({ initial, count }: { initial: OrderTrack[]; count: number }) {
  const [rows, setRows] = useState<Row[]>(() => {
    const start: Row[] = initial.map((t, i) => ({ ...t, key: i }));
    while (start.length < Math.max(1, count)) start.push({ key: start.length, title: "", focus: false });
    return start;
  });
  const add = () => setRows((r) => [...r, { key: Math.max(-1, ...r.map((t) => t.key)) + 1, title: "", focus: false }]);
  const set = (key: number, patch: Partial<OrderTrack>) => setRows((r) => r.map((t) => (t.key === key ? { ...t, ...patch } : patch.focus ? { ...t, focus: false } : t)));
  const move = (i: number, by: number) => setRows((r) => {
    const j = i + by;
    if (j < 0 || j >= r.length) return r;
    const copy = [...r];
    [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    return copy;
  });
  const arrow = "flex h-7 w-7 items-center justify-center rounded border border-gray-300 text-gray-600 hover:border-black hover:text-black disabled:opacity-30";
  return (
    <div>
      <input type="hidden" name="tracks" value={JSON.stringify(rows.map(({ title, focus }) => ({ title, focus })))} />
      <ol className="space-y-2">
        {rows.map((t, i) => (
          <li key={t.key} className="flex items-center gap-2">
            <span className="w-6 shrink-0 text-right font-mono text-sm text-gray-500">{i + 1}</span>
            <input value={t.title} onChange={(e) => set(t.key, { title: e.target.value })} maxLength={200} placeholder="Song title, exactly as it should appear" aria-label={`Track ${i + 1} title`} className="input flex-1" />
            <label className="flex shrink-0 items-center gap-1.5 text-xs text-gray-600" title="The single, or the song that best shows the sound you want">
              <input type="radio" name="focusPick" checked={t.focus} onChange={() => set(t.key, { focus: true })} className="h-4 w-4 accent-black" />
              <span className="hidden sm:inline">Focus</span>
            </label>
            <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move track ${i + 1} up`} className={arrow}>↑</button>
            <button type="button" onClick={() => move(i, 1)} disabled={i === rows.length - 1} aria-label={`Move track ${i + 1} down`} className={arrow}>↓</button>
            <button type="button" onClick={() => setRows((r) => (r.length > 1 ? r.filter((x) => x.key !== t.key) : r))} disabled={rows.length === 1} aria-label={`Remove track ${i + 1}`} className={arrow}>×</button>
          </li>
        ))}
      </ol>
      <button type="button" onClick={add} className="mt-3 text-sm font-medium text-black underline decoration-gray-400 underline-offset-2 hover:decoration-black">+ Add a track</button>
      <p className="mt-2 text-xs text-gray-500">List the songs in album order. Mark one as the focus track: the single, or the song that best shows the sound you want.</p>
    </div>
  );
}
