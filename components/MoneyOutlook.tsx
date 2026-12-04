import Link from "next/link";
import { money } from "@/lib/format";
import type { moneyOutlook } from "@/lib/outlook";
import { Card } from "@/components/ui";

/** The next few months at a glance: expected in, usual spending, tax set-aside, what's left. */
export function MoneyOutlook({ outlook, compact = false }: { outlook: Awaited<ReturnType<typeof moneyOutlook>>; compact?: boolean }) {
  const { months, usualSpend, taxPercent, unpriced } = outlook;
  return (
    <Card title="Money outlook" actions={compact ? <Link href="/reports#outlook" className="text-xs link">Details</Link> : undefined}>
      <div className={`grid gap-3 ${compact ? "grid-cols-3" : "sm:grid-cols-3"}`}>
        {months.map((m) => (
          <div key={m.label} className={`border border-gray-200 p-3 ${m.left < 0 ? "bg-red-50" : "bg-hover"}`}>
            <div className="text-xs text-gray-500">{m.label}</div>
            <div className={`font-serif text-[20px] italic tabular-nums ${m.left < 0 ? "text-red-700" : ""}`}>{money(m.left)}</div>
            <div className="text-xs text-gray-500">left after costs{taxPercent ? " and taxes" : ""}</div>
            {!compact && (
              <dl className="mt-2 space-y-0.5 text-xs text-gray-600">
                <div className="flex justify-between"><dt>Invoices due</dt><dd className="tabular-nums">{money(m.invoiced)}</dd></div>
                <div className="flex justify-between"><dt>{m.sessionCount} booked session{m.sessionCount === 1 ? "" : "s"}</dt><dd className="tabular-nums">{money(m.sessions)}</dd></div>
                <div className="flex justify-between"><dt>Usual spending</dt><dd className="tabular-nums">−{money(m.spend)}</dd></div>
                {taxPercent > 0 && <div className="flex justify-between"><dt>Put aside for taxes</dt><dd className="tabular-nums">−{money(m.taxes)}</dd></div>}
              </dl>
            )}
          </div>
        ))}
      </div>
      {!compact && (
        <p className="mt-3 text-xs text-gray-500">
          A rough guide: open invoices by due date (late ones count this month), plus sessions on the calendar that aren&apos;t billed yet, less their deposit.
          Spending is your average of the last 3 months ({money(usualSpend)}); log <Link href="/expenses" className="link">expenses</Link> to make it real.
          {unpriced > 0 && ` ${unpriced} booked session${unpriced === 1 ? " has" : "s have"} no price yet, so ${unpriced === 1 ? "it isn't" : "they aren't"} counted.`}
        </p>
      )}
    </Card>
  );
}
