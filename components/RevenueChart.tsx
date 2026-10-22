"use client";
import { CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type RevenuePoint = { month: string; payments: number; invoices: number; quotes: number };

const usd = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

export function RevenueChart({ data }: { data: RevenuePoint[] }) {
  return (
    <div className="h-72 w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
          <CartesianGrid stroke="#eef0f2" vertical={false} />
          <XAxis dataKey="month" tick={{ fontSize: 12, fill: "#6b7280" }} axisLine={false} tickLine={false} />
          <YAxis tickFormatter={usd} tick={{ fontSize: 12, fill: "#6b7280" }} axisLine={false} tickLine={false} width={64} />
          <Tooltip formatter={(v) => usd(Number(v))} />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 12 }} />
          <Line type="monotone" dataKey="payments" name="Payments" stroke="#000000" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="invoices" name="Invoices" stroke="#8a9196" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="quotes" name="Quotes" stroke="#c2c8cc" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
