"use client";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type RevenuePoint = { month: string; payments: number; invoices: number; quotes: number };

// Hex colors read on both the light and dark themes; the tooltip follows the theme through CSS variables.
const TICK = { fontSize: 10.5, fill: "#7d907f", fontFamily: "var(--font-sans)" };
const TIP = { background: "var(--color-white)", border: "1.5px solid var(--color-gray-300)", borderRadius: 3, fontSize: 13, color: "var(--color-gray-900)" };

const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

export function RevenueChart({ data }: { data: RevenuePoint[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
          <CartesianGrid stroke="#7d907f" strokeOpacity={0.18} vertical={false} />
          <XAxis dataKey="month" tick={TICK} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={usd} tick={TICK} axisLine={false} tickLine={false} width={64} />
          <Tooltip formatter={(v) => usd(Number(v))} contentStyle={TIP} labelStyle={{ color: "var(--color-gray-900)" }} cursor={{ stroke: "#7d907f", strokeOpacity: 0.4 }} />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, fontFamily: "var(--font-sans)" }} />
          <Line type="monotone" dataKey="payments" name="Payments" stroke="#3f7d4e" strokeWidth={2.4} dot={false} activeDot={{ r: 4.5 }} />
          <Line type="monotone" dataKey="invoices" name="Invoices" stroke="#c49a2c" strokeWidth={1.8} dot={false} />
          <Line type="monotone" dataKey="quotes" name="Quotes" stroke="#879a89" strokeWidth={1.8} strokeDasharray="3 4" dot={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
