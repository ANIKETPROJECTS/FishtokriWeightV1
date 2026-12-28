import { useMemo, useState } from "react";
import {
  ResponsiveContainer, ComposedChart, AreaChart, Area, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList, Legend, Line,
} from "recharts";
import { Segmented, DeltaPill, Pill } from "./ui";
import {
  FTS_COLOR, FTW_COLOR, WEEK_ORDER, WEEKDAY_SHORT, inr, inrC, numC, num, dayLabel, dayLong, monthLabel, monthLong, hexToRgb,
} from "./format";

type Grain = "day" | "week" | "month";

function weekStart(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function defaultGrain(days: number): Grain {
  if (days <= 45) return "day";
  if (days <= 220) return "week";
  return "month";
}

const axisStyle = { fontSize: 11, fill: "#94A3B8" };

/* ───────────── Revenue / orders over time (stacked FTS + FTW) ───────────── */
export function TrendChart({ daily, height = 300, showSplit = true }: { daily: any[]; height?: number; showSplit?: boolean }) {
  const [metric, setMetric] = useState<"sales" | "orders">("sales");
  const [grain, setGrain] = useState<Grain>(() => defaultGrain(daily.length));

  const rows = useMemo(() => {
    const map = new Map<string, { key: string; fts: number; ftw: number; total: number }>();
    for (const d of daily) {
      const key = grain === "day" ? d.date : grain === "week" ? weekStart(d.date) : d.date.slice(0, 7);
      const row = map.get(key) ?? { key, fts: 0, ftw: 0, total: 0 };
      const fts = metric === "sales" ? d.ftsSales : d.ftsOrders;
      const ftw = metric === "sales" ? d.ftwSales : d.ftwOrders;
      row.fts += fts; row.ftw += ftw; row.total += fts + ftw;
      map.set(key, row);
    }
    return [...map.values()].sort((a, b) => a.key.localeCompare(b.key)).map((r) => ({
      ...r,
      label: grain === "month" ? monthLabel(r.key) : grain === "week" ? `Wk ${dayLabel(r.key)}` : dayLabel(r.key),
    }));
  }, [daily, grain, metric]);

  const fmt = (v: number) => (metric === "sales" ? inr(v) : num(v));
  const tick = (v: number) => (metric === "sales" ? inrC(v) : numC(v));

  const tooltip = ({ active, payload, label }: any) => {
    if (!active || !payload?.length) return null;
    const r = payload[0].payload;
    return (
      <div className="rounded-lg border bg-white p-2.5 text-xs shadow-lg">
        <div className="mb-1 font-semibold text-slate-800">{label}</div>
        {showSplit && (
          <>
            <div className="flex justify-between gap-6"><span style={{ color: FTS_COLOR }}>FTS</span><b>{fmt(r.fts)}</b></div>
            <div className="flex justify-between gap-6"><span style={{ color: FTW_COLOR }}>FTW</span><b>{fmt(r.ftw)}</b></div>
          </>
        )}
        <div className="mt-1 flex justify-between gap-6 border-t pt-1"><span>Total</span><b>{fmt(r.total)}</b></div>
      </div>
    );
  };

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Segmented value={metric} onChange={setMetric} options={[{ value: "sales", label: "Revenue" }, { value: "orders", label: "Orders" }]} />
        <Segmented value={grain} onChange={setGrain} options={[{ value: "day", label: "Daily" }, { value: "week", label: "Weekly" }, { value: "month", label: "Monthly" }]} />
      </div>
      <div style={{ height }}>
        <ResponsiveContainer>
          {grain === "day" ? (
            <AreaChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
              <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} minTickGap={24} />
              <YAxis tick={axisStyle} tickLine={false} axisLine={false} tickFormatter={tick} width={66} />
              <Tooltip content={tooltip} />
              {/* Recharts 2 cannot see series wrapped in a <>fragment</> under React 19, so each series is its own conditional child. */}
              {showSplit && <Area type="monotone" dataKey="fts" stackId="1" stroke={FTS_COLOR} fill={FTS_COLOR} fillOpacity={0.35} isAnimationActive={false} />}
              {showSplit && <Area type="monotone" dataKey="ftw" stackId="1" stroke={FTW_COLOR} fill={FTW_COLOR} fillOpacity={0.45} isAnimationActive={false} />}
              {!showSplit && <Area type="monotone" dataKey="total" stroke={FTS_COLOR} fill={FTS_COLOR} fillOpacity={0.3} isAnimationActive={false} />}
            </AreaChart>
          ) : (
            <BarChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
              <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} minTickGap={12} />
              <YAxis tick={axisStyle} tickLine={false} axisLine={false} tickFormatter={tick} width={66} />
              <Tooltip content={tooltip} cursor={{ fill: "#F1F5F9" }} />
              {showSplit && <Bar dataKey="fts" stackId="1" fill={FTS_COLOR} isAnimationActive={false} />}
              {showSplit && <Bar dataKey="ftw" stackId="1" fill={FTW_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />}
              {!showSplit && <Bar dataKey="total" fill={FTS_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />}
            </BarChart>
          )}
        </ResponsiveContainer>
      </div>
      {showSplit && (
        <div className="mt-2 flex justify-center gap-4 text-xs text-slate-500">
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: FTS_COLOR }} />FTS (team / phone / store)</span>
          <span className="flex items-center gap-1.5"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: FTW_COLOR }} />FTW (website / app)</span>
        </div>
      )}
    </div>
  );
}

/* ───────────── Weekday bars (Mon → Sun) ───────────── */
export function WeekdayBars({
  values, color = FTS_COLOR, format = num, height = 220, unit = "orders",
}: { values: number[]; color?: string; format?: (v: number) => string; height?: number; unit?: string }) {
  const data = WEEK_ORDER.map((i) => ({ day: WEEKDAY_SHORT[i], value: values[i] || 0 }));
  const max = Math.max(...data.map((d) => d.value), 0);
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 22, left: 0, right: 0 }}>
          <XAxis dataKey="day" tick={axisStyle} tickLine={false} axisLine={false} />
          <YAxis hide domain={[0, "dataMax"]} />
          <Tooltip formatter={(v: any) => [format(Number(v)), unit]} cursor={{ fill: "#F1F5F9" }} />
          <Bar dataKey="value" radius={[6, 6, 0, 0]} isAnimationActive={false}>
            {data.map((d, i) => <Cell key={i} fill={color} fillOpacity={d.value === max && max > 0 ? 1 : 0.38} />)}
            <LabelList dataKey="value" position="top" formatter={(v: any) => (Number(v) ? format(Number(v)) : "")} style={{ fontSize: 10, fill: "#475569", fontWeight: 600 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/* ───────────── Hour of day bars, coloured by part of day ───────────── */
const DAYPART_COLORS = ["#F59E0B", "#0EA5E9", "#8B5CF6", "#475569"];
const daypartIndex = (h: number) => (h >= 5 && h < 11 ? 0 : h >= 11 && h < 16 ? 1 : h >= 16 && h < 21 ? 2 : 3);

export function HourBars({ values, height = 220 }: { values: number[]; height?: number }) {
  const data = values.map((v, h) => ({ h, label: `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "a" : "p"}`, value: v }));
  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, left: 0, right: 0 }}>
            <XAxis dataKey="label" tick={{ fontSize: 9, fill: "#94A3B8" }} tickLine={false} axisLine={false} interval={1} />
            <YAxis hide />
            <Tooltip formatter={(v: any) => [num(Number(v)), "orders"]} labelFormatter={(_, p: any) => `${p?.[0]?.payload?.label?.toUpperCase?.() ?? ""}`} cursor={{ fill: "#F1F5F9" }} />
            <Bar dataKey="value" radius={[3, 3, 0, 0]} isAnimationActive={false}>
              {data.map((d) => <Cell key={d.h} fill={DAYPART_COLORS[daypartIndex(d.h)]} />)}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex flex-wrap justify-center gap-3 text-[11px] text-slate-500">
        {["Morning 5–11", "Afternoon 11–4", "Evening 4–9", "Night 9–5"].map((l, i) => (
          <span key={l} className="flex items-center gap-1"><i className="h-2 w-2 rounded-sm" style={{ background: DAYPART_COLORS[i] }} />{l}</span>
        ))}
      </div>
    </div>
  );
}

/* ───────────── Monthly revenue with month-on-month growth chips ───────────── */
export function MonthlyChart({ monthly, height = 260, split = true }: { monthly: any[]; height?: number; split?: boolean }) {
  const growth = monthly.map((m, i) => (i === 0 || !monthly[i - 1].sales ? null : Math.round(((m.sales - monthly[i - 1].sales) / monthly[i - 1].sales) * 1000) / 10));
  const rows = monthly.map((m) => ({ ...m, label: monthLabel(m.month) }));
  return (
    <div>
      <div style={{ height }}>
        <ResponsiveContainer>
          <ComposedChart data={rows} margin={{ left: 0, right: 8, top: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
            <XAxis dataKey="label" tick={axisStyle} tickLine={false} axisLine={false} />
            <YAxis yAxisId="l" tick={axisStyle} tickLine={false} axisLine={false} tickFormatter={inrC} width={66} />
            <YAxis yAxisId="r" orientation="right" tick={axisStyle} tickLine={false} axisLine={false} width={40} />
            <Tooltip formatter={(v: any, n: any) => [n === "Orders" ? num(Number(v)) : inr(Number(v)), n]} />
            {split && <Bar yAxisId="l" dataKey="ftsSales" name="FTS revenue" stackId="a" fill={FTS_COLOR} isAnimationActive={false} />}
            {split && <Bar yAxisId="l" dataKey="ftwSales" name="FTW revenue" stackId="a" fill={FTW_COLOR} radius={[5, 5, 0, 0]} isAnimationActive={false} />}
            {!split && <Bar yAxisId="l" dataKey="sales" name="Revenue" fill={FTS_COLOR} radius={[5, 5, 0, 0]} isAnimationActive={false} />}
            <Line yAxisId="r" type="monotone" dataKey="orders" name="Orders" stroke="#162B4D" strokeWidth={2} dot={{ r: 3 }} isAnimationActive={false} />
            <Legend wrapperStyle={{ fontSize: 11 }} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        {monthly.map((m, i) => (
          <div key={m.month} className="min-w-[104px] rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-center">
            <div className="text-[11px] font-semibold text-slate-500">{monthLong(m.month)}</div>
            <div className="text-sm font-bold text-[#162B4D]">{inrC(m.sales)}</div>
            <div className="mt-0.5 flex justify-center">{growth[i] == null ? <Pill>start</Pill> : <DeltaPill value={growth[i]} />}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────────── Calendar heatmap (one square per day) ───────────── */
export function CalendarHeat({ daily, color = FTS_COLOR }: { daily: any[]; color?: string }) {
  const [r, g, b] = hexToRgb(color);
  const max = Math.max(1, ...daily.map((d) => d.orders));
  const first = daily[0]?.date;
  const lookup = useMemo(() => new Map(daily.map((d) => [d.date, d])), [daily]);
  if (!first) return null;

  const start = new Date(`${weekStart(first)}T00:00:00Z`);
  const end = new Date(`${daily[daily.length - 1].date}T00:00:00Z`);
  const weeks: { date: string; row: any | null; inRange: boolean }[][] = [];
  for (let t = start.getTime(); t <= end.getTime(); ) {
    const col: { date: string; row: any | null; inRange: boolean }[] = [];
    for (let i = 0; i < 7; i++, t += 86_400_000) {
      const key = new Date(t).toISOString().slice(0, 10);
      col.push({ date: key, row: lookup.get(key) ?? null, inRange: t <= end.getTime() && key >= first });
    }
    weeks.push(col);
  }
  const labels = ["Mon", "", "Wed", "", "Fri", "", "Sun"];
  let lastMonth = "";
  return (
    <div className="overflow-x-auto pb-1">
      <div className="flex gap-[3px]">
        <div className="mr-1 flex flex-col gap-[3px] pt-[18px]">
          {labels.map((l, i) => <div key={i} className="h-[15px] text-[9px] leading-[15px] text-slate-400">{l}</div>)}
        </div>
        {weeks.map((col, wi) => {
          const m = col[0].date.slice(0, 7);
          const show = m !== lastMonth;
          lastMonth = m;
          return (
            <div key={wi} className="flex flex-col gap-[3px]">
              <div className="h-[15px] whitespace-nowrap text-[9px] font-semibold leading-[15px] text-slate-500">{show ? monthLabel(m, false) : ""}</div>
              {col.map((c) => {
                const orders = c.row?.orders ?? 0;
                const alpha = orders > 0 ? 0.12 + 0.88 * Math.pow(orders / max, 0.8) : 0;
                return (
                  <div
                    key={c.date}
                    title={c.inRange ? `${dayLong(c.date)} — ${orders} orders · ${inr(c.row?.sales ?? 0)}` : ""}
                    className="h-[15px] w-[15px] rounded-[3px]"
                    style={{ background: !c.inRange ? "transparent" : orders > 0 ? `rgba(${r},${g},${b},${alpha})` : "#F1F5F9" }}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex items-center gap-1.5 text-[10px] text-slate-400">
        Fewer
        {[0.12, 0.35, 0.6, 0.8, 1].map((a) => <i key={a} className="h-3 w-3 rounded-[3px]" style={{ background: `rgba(${r},${g},${b},${a})` }} />)}
        More orders
      </div>
    </div>
  );
}
