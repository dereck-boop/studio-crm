import { money } from "@/lib/format";

type Row = { key: string; label: string; actual: number; target: number; money?: boolean };

/** One bar per goal; the tick marks how far through the month we are, so "on pace" is easy to see. */
export function GoalBars({ rows, elapsed }: { rows: readonly Row[]; elapsed: number }) {
  return (
    <ul className="space-y-4">
      {rows.map((r) => {
        const pct = Math.min(100, r.target ? (r.actual / r.target) * 100 : 0);
        const onPace = r.actual >= r.target * elapsed;
        const fmt = (n: number) => ("money" in r && r.money ? money(n) : n.toLocaleString());
        return (
          <li key={r.key}>
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium">{r.label}</span>
              <span className="tabular-nums"><span className="font-medium">{fmt(r.actual)}</span> <span className="text-gray-500">of {fmt(r.target)}</span></span>
            </div>
            <div className="relative mt-1.5 h-2 overflow-hidden rounded-full bg-gray-200">
              <div className={`h-full ${r.actual >= r.target ? "bg-emerald-500" : onPace ? "bg-black" : "bg-amber-500"}`} style={{ width: `${pct}%` }} />
              <div className="absolute inset-y-0 w-px bg-gray-500" style={{ left: `${elapsed * 100}%` }} />
            </div>
            <div className="mt-1 text-xs text-gray-500">{r.actual >= r.target ? "Done" : onPace ? "On pace" : `Behind pace: about ${fmt(Math.ceil(r.target * elapsed - r.actual))} short so far`}</div>
          </li>
        );
      })}
    </ul>
  );
}
