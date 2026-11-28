"use client";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis, Line, LineChart, Legend } from "recharts";

const AXIS = { stroke: "#8b96a3", fontSize: 11, tickLine: false, axisLine: false } as const;
const TT = { contentStyle: { background: "#111418", border: "1px solid #232a31", borderRadius: 10, fontSize: 12 }, labelStyle: { color: "#8b96a3" } };
const money = (v: number) => (Math.abs(v) >= 1000 ? `$${(v / 1000).toFixed(1)}k` : `$${Math.round(v)}`);

export function ProfitAreaChart({ data, height = 240 }: { data: { month: string; revenue: number; profit: number }[]; height?: number }) {
  return (
    <div style={{ height }} role="img" aria-label="Monthly revenue and profit chart">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
          <defs>
            <linearGradient id="gp" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#2bff88" stopOpacity={0.35} />
              <stop offset="100%" stopColor="#2bff88" stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid stroke="#232a31" vertical={false} />
          <XAxis dataKey="month" {...AXIS} />
          <YAxis {...AXIS} tickFormatter={money} width={52} />
          <Tooltip {...TT} formatter={(v: number) => money(v)} />
          <Area type="monotone" dataKey="revenue" stroke="#5cc8ff" fill="transparent" strokeWidth={1.5} name="Revenue" />
          <Area type="monotone" dataKey="profit" stroke="#2bff88" fill="url(#gp)" strokeWidth={2} name="Net profit" />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function HBarChart({ data, height = 240, valueLabel = "Profit" }: { data: { name: string; value: number }[]; height?: number; valueLabel?: string }) {
  return (
    <div style={{ height }} role="img" aria-label={`${valueLabel} by category`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
          <CartesianGrid stroke="#232a31" horizontal={false} />
          <XAxis type="number" {...AXIS} tickFormatter={money} />
          <YAxis type="category" dataKey="name" {...AXIS} width={120} />
          <Tooltip {...TT} formatter={(v: number) => money(v)} />
          <Bar dataKey="value" name={valueLabel} radius={[0, 6, 6, 0]}>
            {data.map((d, i) => (
              <Cell key={i} fill={d.value >= 0 ? "#2bff88" : "#ff5c6c"} fillOpacity={0.85} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function EstVsActualChart({ data, height = 240 }: { data: { title: string; estimated: number; actual: number }[]; height?: number }) {
  return (
    <div style={{ height }} role="img" aria-label="Estimated versus actual profit">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ left: 0, right: 8 }}>
          <CartesianGrid stroke="#232a31" vertical={false} />
          <XAxis dataKey="title" {...AXIS} interval={0} tick={{ fontSize: 10 }} />
          <YAxis {...AXIS} tickFormatter={money} width={52} />
          <Tooltip {...TT} formatter={(v: number) => money(v)} />
          <Legend wrapperStyle={{ fontSize: 11 }} />
          <Bar dataKey="estimated" name="Estimated" fill="#5cc8ff" radius={[4, 4, 0, 0]} />
          <Bar dataKey="actual" name="Actual" fill="#2bff88" radius={[4, 4, 0, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function PriceHistoryChart({ data, height = 200 }: { data: { date: string; price: number; kind: string }[]; height?: number }) {
  return (
    <div style={{ height }} role="img" aria-label="Comparable price history">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
          <CartesianGrid stroke="#232a31" vertical={false} />
          <XAxis dataKey="date" {...AXIS} />
          <YAxis {...AXIS} tickFormatter={money} width={52} domain={["auto", "auto"]} />
          <Tooltip {...TT} formatter={(v: number) => money(v)} />
          <Line type="monotone" dataKey="price" stroke="#2bff88" strokeWidth={2} dot={{ r: 3, fill: "#2bff88" }} name="Price" />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
