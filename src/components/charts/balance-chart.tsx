"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ChartTooltip, compactBRL } from "./chart-tooltip";

export function BalanceChart({ data, height = 220 }: { data: Array<{ label: string; balance: number }>; height?: number }) {
  return (
    <div style={{ height }} role="img" aria-label="Gráfico de evolução do saldo">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 4, right: 4, left: -8, bottom: 0 }}>
          <defs>
            <linearGradient id="balanceFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--chart-balance)" stopOpacity={0.22} />
              <stop offset="100%" stopColor="var(--chart-balance)" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} interval="preserveStartEnd" minTickGap={16} />
          <YAxis tickLine={false} axisLine={false} tick={{ fill: "var(--muted)", fontSize: 11 }} tickFormatter={compactBRL} width={56} domain={[(min: number) => Math.min(0, min), (max: number) => Math.max(max, 10000)]} allowDecimals={false} />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--muted)", strokeDasharray: "3 3" }} />
          <Area type="monotone" dataKey="balance" name="Saldo" stroke="var(--chart-balance)" strokeWidth={2} fill="url(#balanceFill)" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)" }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
