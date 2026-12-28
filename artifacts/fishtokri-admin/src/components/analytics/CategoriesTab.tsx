import { useMemo } from "react";
import { ResponsiveContainer, Treemap, Tooltip, BarChart, Bar, XAxis, YAxis, CartesianGrid, Legend } from "recharts";
import { Card, Heatmap, Pill, SplitBar } from "./ui";
import {
  PALETTE, WEEK_ORDER, WEEKDAY_SHORT, DAYPARTS, DAYPART_HINT, inr, inrC, num, argmax, monthLabel,
} from "./format";
import type { TabProps } from "./types";

function TreeCell(props: any) {
  const { x, y, width, height, index, name, value, total, onPick, depth } = props;
  if (depth === 0 || !width || !height || x == null) return null;
  const share = total ? Math.round((value / total) * 100) : 0;
  const fill = PALETTE[index % PALETTE.length];
  return (
    <g onClick={() => onPick?.(name)} style={{ cursor: "pointer" }}>
      <rect x={x} y={y} width={width} height={height} rx={10} fill={fill} stroke="#fff" strokeWidth={3} />
      {width > 78 && height > 46 && (
        <>
          <text x={x + 12} y={y + 24} fill="#fff" fontSize={14} fontWeight={700}>{String(name).length > Math.floor(width / 8.5) ? `${String(name).slice(0, Math.floor(width / 8.5) - 1)}…` : name}</text>
          <text x={x + 12} y={y + 43} fill="#fff" fillOpacity={0.92} fontSize={12}>{inrC(value)} · {share}%</text>
        </>
      )}
    </g>
  );
}

const axis = { fontSize: 11, fill: "#94A3B8" };

export function CategoriesTab({ data, open }: TabProps) {
  const cats: any[] = data.categories;
  const total = cats.reduce((s, c) => s + c.sales, 0) || 1;
  const pick = (name: string) => open({ type: "category", name });

  // Monthly stacked: top 6 categories + "Other"
  const stack = useMemo(() => {
    const top = cats.slice(0, 6);
    const rest = cats.slice(6);
    const keys = [...top.map((c) => c.category), ...(rest.length ? ["Other"] : [])];
    const rows = data.months.map((m: string, i: number) => {
      const row: Record<string, any> = { label: monthLabel(m) };
      for (const c of top) row[c.category] = c.monthlySales[i] || 0;
      if (rest.length) row.Other = rest.reduce((s, c) => s + (c.monthlySales[i] || 0), 0);
      return row;
    });
    return { keys, rows };
  }, [cats, data.months]);

  const wdRows = cats.slice(0, 14);

  return (
    <div className="space-y-5">
      <Card title="Where the revenue comes from" subtitle="Bigger tile = bigger share of revenue. Click a tile to open that category.">
        <div className="h-[300px]">
          <ResponsiveContainer>
            <Treemap
              data={cats.map((c) => ({ name: c.category, size: c.sales }))}
              dataKey="size"
              isAnimationActive={false}
              content={<TreeCell total={total} onPick={pick} />}
            >
              <Tooltip formatter={(v: any) => inr(Number(v))} />
            </Treemap>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cats.slice(0, 8).map((c, i) => {
          const best = argmax(c.weekday);
          return (
            <button
              key={c.category}
              onClick={() => pick(c.category)}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
            >
              <div className="flex items-center gap-2">
                <i className="h-3 w-3 rounded-sm" style={{ background: PALETTE[i % PALETTE.length] }} />
                <span className="truncate text-sm font-semibold text-slate-800">{c.category}</span>
                <span className="ml-auto text-xs font-bold text-slate-400">{Math.round((c.sales / total) * 100)}%</span>
              </div>
              <div className="mt-2 text-2xl font-bold text-[#162B4D]">{inrC(c.sales)}</div>
              <div className="mt-0.5 text-[11px] text-slate-500">{num(c.orders)} orders · {num(c.products)} products · {num(c.customers)} buyers</div>
              <div className="mt-3 flex items-center justify-between">
                {best >= 0 ? <Pill color="#8B5CF6">Best day: {WEEKDAY_SHORT[best]}</Pill> : <span />}
                <span className="text-[11px] font-semibold text-blue-600">Open →</span>
              </div>
            </button>
          );
        })}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Which weekday does each category sell on?" subtitle="Orders containing the category, per weekday. Outlined square = that category's strongest day.">
          <Heatmap
            rowLabels={wdRows.map((c) => c.category)}
            colLabels={WEEK_ORDER.map((i) => WEEKDAY_SHORT[i])}
            values={wdRows.map((c) => WEEK_ORDER.map((i) => c.weekday[i]))}
            normalize="row"
            color="#2563EB"
            labelWidth={120}
            cellHeight={32}
            rowRight={(r) => {
              const b = argmax(wdRows[r].weekday);
              return b >= 0 ? <Pill color="#8B5CF6">{WEEKDAY_SHORT[b]}</Pill> : null;
            }}
          />
        </Card>
        <Card title="What time of day does each category sell?" subtitle="Orders containing the category, by part of day">
          <Heatmap
            rowLabels={wdRows.map((c) => c.category)}
            colLabels={DAYPARTS}
            values={wdRows.map((c) => c.dayparts)}
            normalize="row"
            color="#F97316"
            labelWidth={120}
            cellHeight={32}
            cellTitle={(r, c, v) => `${wdRows[r].category} · ${DAYPARTS[c]} (${DAYPART_HINT[c]}): ${num(v)} orders`}
          />
        </Card>
      </div>

      <Card title="Revenue by category, month by month" subtitle="Each colour is a category">
        <div className="h-72">
          <ResponsiveContainer>
            <BarChart data={stack.rows} margin={{ left: 0, right: 8, top: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
              <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
              <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={inrC} width={58} />
              <Tooltip formatter={(v: any, n: any) => [inr(Number(v)), n]} cursor={{ fill: "#F1F5F9" }} />
              <Legend wrapperStyle={{ fontSize: 11 }} />
              {stack.keys.map((k, i) => (
                <Bar key={k} dataKey={k} stackId="c" fill={k === "Other" ? "#CBD5E1" : PALETTE[i % PALETTE.length]} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <Card title="POS vs Storefront by category" subtitle="Which channel sells each category (revenue)">
        <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
          {cats.slice(0, 10).map((c) => (
            <div key={c.category}>
              <button onClick={() => pick(c.category)} className="mb-1 text-xs font-semibold text-slate-700 hover:text-blue-600 hover:underline">{c.category}</button>
              <SplitBar a={c.ftsSales} b={c.ftwSales} format={inrC} />
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}
