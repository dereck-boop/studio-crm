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
          <Line type="monotone" dataKey="payments" name="Payments" stroke="#3aa6b9" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="invoices" name="Invoices" stroke="#4cb782" strokeWidth={2} dot={{ r: 3 }} />
          <Line type="monotone" dataKey="quotes" name="Quotes" stroke="#9ca3af" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
