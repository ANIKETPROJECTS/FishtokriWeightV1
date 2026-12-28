import { useMemo, useState } from "react";
import { Clock, CalendarDays, Sun, Sunset, Moon, Sunrise } from "lucide-react";
import { Card, Segmented, Heatmap, BarList, Donut, Highlight } from "./ui";
import { WeekdayBars, HourBars, CalendarHeat, MonthlyChart } from "./charts";
import {
  FTS_COLOR, PALETTE, WEEK_ORDER, WEEKDAY_SHORT, WEEKDAY_LONG, DAYPARTS, DAYPART_HINT, inr, inrC, num, hourLabel, hourShort,
} from "./format";
import type { TabProps } from "./types";

const dayPartIdx = (h: number) => (h >= 5 && h < 11 ? 0 : h >= 11 && h < 16 ? 1 : h >= 16 && h < 21 ? 2 : 3);
const PART_ICONS = [Sunrise, Sun, Sunset, Moon];
const PART_COLORS = ["#F59E0B", "#0EA5E9", "#8B5CF6", "#475569"];

export function TimingTab({ data }: TabProps) {
  const [metric, setMetric] = useState<"orders" | "sales">("orders");
  const [wdMetric, setWdMetric] = useState<"orders" | "sales">("orders");

  const matrix: number[][] = metric === "orders" ? data.heat : data.heatSales;
  const rows = WEEK_ORDER.map((i) => matrix[i]);

  const peak = useMemo(() => {
    let best = { d: -1, h: -1, v: 0 };
    (data.heat as number[][]).forEach((row, d) => row.forEach((v, h) => { if (v > best.v) best = { d, h, v }; }));
    return best;
  }, [data.heat]);

  const quiet = useMemo(() => {
    // quietest weekday with at least some activity overall
    const totals = data.weekday.map((w: any) => w.orders);
    let idx = -1;
    totals.forEach((v: number, i: number) => { if (idx < 0 || v < totals[idx]) idx = i; });
    return idx;
  }, [data.weekday]);

  const dayparts = useMemo(() => {
    const out = DAYPARTS.map((name, i) => ({ name, hint: DAYPART_HINT[i], orders: 0, sales: 0 }));
    for (const h of data.hourly) {
      const p = out[dayPartIdx(h.hour)];
      p.orders += h.orders;
      p.sales += h.sales;
    }
    return out;
  }, [data.hourly]);
  const partTotal = dayparts.reduce((s, p) => s + p.orders, 0) || 1;

  const colLabels = Array.from({ length: 24 }, (_, h) => (h % 3 === 0 ? hourShort(h) : ""));
  const fmtCell = (v: number) => (metric === "orders" ? String(Math.round(v)) : inrC(v));
  const busiestWd = [...data.weekday].sort((a: any, b: any) => b.orders - a.orders)[0];

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {peak.d >= 0 && (
          <Highlight icon={<Clock className="h-5 w-5" />} color="#2563EB" label="Busiest hour of the week"
            value={`${WEEKDAY_LONG[peak.d]} ${hourLabel(peak.h)}`} caption={`${num(peak.v)} orders in that hour overall`} />
        )}
        {busiestWd?.orders > 0 && (
          <Highlight icon={<CalendarDays className="h-5 w-5" />} color="#10B981" label="Busiest weekday"
            value={WEEKDAY_LONG[WEEKDAY_SHORT.indexOf(busiestWd.day)]} caption={`${num(busiestWd.orders)} orders · ${inrC(busiestWd.sales)}`} />
        )}
        {quiet >= 0 && (
          <Highlight icon={<CalendarDays className="h-5 w-5" />} color="#F59E0B" label="Quietest weekday"
            value={WEEKDAY_LONG[quiet]} caption={`${num(data.weekday[quiet].orders)} orders only`} />
        )}
        <Highlight icon={<Sun className="h-5 w-5" />} color="#8B5CF6" label="Busiest part of day"
          value={[...dayparts].sort((a, b) => b.orders - a.orders)[0].name}
          caption={`${Math.round(([...dayparts].sort((a, b) => b.orders - a.orders)[0].orders / partTotal) * 100)}% of orders`} />
      </div>

      <Card
        title="When do orders come in?"
        subtitle="Darker square = more orders at that weekday and hour (India time). Hover any square for the number."
        right={<Segmented value={metric} onChange={setMetric} options={[{ value: "orders", label: "Orders" }, { value: "sales", label: "Revenue" }]} />}
      >
        <Heatmap
          rowLabels={WEEK_ORDER.map((i) => WEEKDAY_LONG[i])}
          colLabels={colLabels}
          values={rows}
          color={FTS_COLOR}
          showValues={false}
          cellHeight={30}
          labelWidth={92}
          format={fmtCell}
          cellTitle={(r, c, v) => `${WEEKDAY_LONG[WEEK_ORDER[r]]}, ${hourLabel(c)} – ${hourLabel((c + 1) % 24)}: ${metric === "orders" ? `${v} orders` : inr(v)}`}
        />
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card
          title="Weekday"
          subtitle="Busiest day highlighted"
          right={<Segmented value={wdMetric} onChange={setWdMetric} options={[{ value: "orders", label: "Orders" }, { value: "sales", label: "Revenue" }]} />}
        >
          <WeekdayBars
            values={data.weekday.map((w: any) => (wdMetric === "orders" ? w.orders : w.sales))}
            format={wdMetric === "orders" ? num : inrC}
            unit={wdMetric === "orders" ? "orders" : "revenue"}
          />
        </Card>
        <Card title="Hour of day" subtitle="Orders placed in each hour">
          <HourBars values={data.hourly.map((h: any) => h.orders)} />
        </Card>
        <Card title="Part of day">
          <div className="space-y-3">
            {dayparts.map((p, i) => {
              const Icon = PART_ICONS[i];
              const share = Math.round((p.orders / partTotal) * 100);
              return (
                <div key={p.name} className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${PART_COLORS[i]}18`, color: PART_COLORS[i] }}>
                    <Icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between">
                      <span className="text-sm font-semibold text-slate-800">{p.name} <span className="text-[11px] font-normal text-slate-400">{p.hint}</span></span>
                      <span className="text-sm font-bold tabular-nums text-[#162B4D]">{num(p.orders)}</span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full" style={{ width: `${share}%`, background: PART_COLORS[i] }} />
                    </div>
                  </div>
                  <span className="w-10 text-right text-xs tabular-nums text-slate-400">{share}%</span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <Card title="Every day at a glance" subtitle="One square per day — darker means more orders. Hover for the day's numbers.">
        <CalendarHeat daily={data.daily} />
      </Card>

      <Card title="Month by month" subtitle="Revenue bars (blue FTS, orange FTW) with the order-count line; chips show growth over the previous month">
        <MonthlyChart monthly={data.monthly} />
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Popular delivery slots" subtitle="Slot the customer chose" className="xl:col-span-2">
          <BarList
            items={data.timeslots.map((t: any) => ({
              key: t.label, label: t.label, value: t.orders, display: `${num(t.orders)} orders`, sub: inr(t.sales),
            }))}
          />
        </Card>
        <div className="space-y-5">
          <Card title="Delivery type">
            <Donut
              format={num}
              height={150}
              data={data.deliveryTypes.map((d: any, i: number) => ({ name: d.type, value: d.orders, color: PALETTE[i % PALETTE.length] }))}
            />
          </Card>
          <Card title="Sub hubs" subtitle="Revenue and cancellations">
            <BarList
              color="#8B5CF6"
              items={data.subHubs.map((s: any) => ({
                key: s.name, label: s.name, value: s.sales, display: inrC(s.sales),
                sub: `${num(s.orders)} orders · avg ${inr(s.aov)}${s.cancelled ? ` · ${s.cancelled} cancelled` : ""}`,
              }))}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}
