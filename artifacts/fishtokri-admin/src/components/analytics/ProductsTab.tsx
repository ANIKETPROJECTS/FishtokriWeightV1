import { useMemo, useState } from "react";
import { Search, TrendingUp, TrendingDown, Sparkles, Link2 } from "lucide-react";
import { Card, Segmented, Heatmap, Thumb, Pill, Empty } from "./ui";
import {
  FTS_COLOR, FTW_COLOR, GOOD, BAD, WEEK_ORDER, WEEKDAY_SHORT, inr, inrC, num, argmax,
} from "./format";
import type { TabProps, DetailTarget } from "./types";

type SortKey = "sales" | "orders" | "customers" | "qty";
const SORTS: { value: SortKey; label: string }[] = [
  { value: "sales", label: "Revenue" },
  { value: "orders", label: "Orders" },
  { value: "customers", label: "Customers" },
  { value: "qty", label: "Quantity" },
];
const MEDALS = ["#F59E0B", "#94A3B8", "#B45309"];

const target = (p: any): DetailTarget => ({ type: "product", key: p.key, name: p.name, image: p.imageUrl, category: p.category });

function Podium({ items, sort, open }: { items: any[]; sort: SortKey; open: TabProps["open"] }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {items.slice(0, 3).map((p, i) => (
        <button
          key={p.key}
          onClick={() => open(target(p))}
          className="group relative flex items-center gap-3 overflow-hidden rounded-2xl border border-slate-200 bg-white p-3.5 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
        >
          <span className="absolute right-3 top-3 flex h-7 w-7 items-center justify-center rounded-full text-xs font-extrabold text-white" style={{ background: MEDALS[i] }}>{i + 1}</span>
          <Thumb src={p.imageUrl} name={p.name} size={72} />
          <div className="min-w-0 pr-6">
            <div className="line-clamp-2 text-sm font-semibold leading-snug text-slate-800">{p.name}</div>
            <div className="mt-1 text-lg font-bold text-[#162B4D]">{sort === "qty" ? `${num(p.qty)} ${p.unit || "units"}` : sort === "orders" ? `${num(p.orders)} orders` : sort === "customers" ? `${num(p.customers)} buyers` : inrC(p.sales)}</div>
            <div className="text-[11px] text-slate-500">{inrC(p.sales)} · {num(p.qty)} {p.unit || "units"} · {num(p.orders)} orders</div>
          </div>
        </button>
      ))}
    </div>
  );
}

function TrendCard({
  title, subtitle, icon, color, rows, open, kind,
}: { title: string; subtitle: string; icon: React.ReactNode; color: string; rows: any[]; open: TabProps["open"]; kind: "up" | "down" | "new" }) {
  return (
    <Card
      title={<span className="flex items-center gap-2"><span className="flex h-6 w-6 items-center justify-center rounded-lg" style={{ background: `${color}18`, color }}>{icon}</span>{title}</span>}
      subtitle={subtitle}
    >
      {rows.length === 0 ? <Empty text="Nothing to show for this comparison" /> : (
        <ul className="space-y-2.5">
          {rows.slice(0, 6).map((p) => (
            <li key={p.key}>
              <button onClick={() => open({ type: "product", key: p.key, name: p.name, image: p.imageUrl })} className="flex w-full items-center gap-3 rounded-lg text-left hover:bg-slate-50">
                <Thumb src={p.imageUrl} name={p.name} size={38} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[13px] font-medium text-slate-800">{p.name}</div>
                  <div className="text-[11px] text-slate-400">
                    {kind === "new" ? `${num(p.cur)} ${p.unit || "units"} sold, none before` : `${num(p.prev)} → ${num(p.cur)} ${p.unit || "units"}`}
                  </div>
                </div>
                {kind === "new" ? <Pill color={color}>NEW</Pill> : <Pill color={color}>{p.change > 0 ? "+" : ""}{p.change}%</Pill>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function ProductsTab({ data, open }: TabProps) {
  const [sort, setSort] = useState<SortKey>("sales");
  const [query, setQuery] = useState("");
  const [visible, setVisible] = useState(15);

  const list: any[] = data.products.list;
  const sorted = useMemo(() => [...list].sort((a, b) => b[sort] - a[sort]), [list, sort]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? sorted.filter((p) => p.name.toLowerCase().includes(q) || String(p.category).toLowerCase().includes(q)) : sorted;
  }, [sorted, query]);
  const maxSales = Math.max(1, ...list.map((p) => p.sales));

  const heatRows = useMemo(() => [...list].sort((a, b) => b.sales - a.sales).slice(0, 14), [list]);
  const trend = data.products.trendLabel as string;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#162B4D]">{num(data.products.total)} products sold</h2>
          <p className="text-xs text-slate-500">Click any product for its own day-of-week, customer and trend breakdown.</p>
        </div>
        <Segmented value={sort} onChange={setSort} options={SORTS} />
      </div>

      <Podium items={sorted} sort={sort} open={open} />

      <Card
        title="Product leaderboard"
        subtitle="Bar length = revenue. Blue part came from POS orders, orange part from storefront orders."
        right={
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              value={query}
              onChange={(e) => { setQuery(e.target.value); setVisible(15); }}
              placeholder="Find a product…"
              className="h-8 w-44 rounded-lg border border-slate-200 bg-white pl-8 pr-2 text-xs outline-none focus:border-blue-400"
            />
          </div>
        }
      >
        {filtered.length === 0 ? <Empty text="No product matches your search" /> : (
          <ul className="space-y-1">
            {filtered.slice(0, visible).map((p, i) => {
              const best = argmax(p.weekday);
              const ftsW = p.sales ? (p.ftsSales / p.sales) * 100 : 0;
              return (
                <li key={p.key}>
                  <button onClick={() => open(target(p))} className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition hover:bg-slate-50">
                    <span className="w-6 shrink-0 text-center text-xs font-bold text-slate-300">{i + 1}</span>
                    <Thumb src={p.imageUrl} name={p.name} size={44} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2">
                        <span className="truncate text-[13px] font-semibold text-slate-800">{p.name}</span>
                        <span className="rounded bg-slate-100 px-1.5 py-px text-[10px] font-medium text-slate-500">{p.category}</span>
                      </div>
                      <div className="mt-1.5 flex h-2 overflow-hidden rounded-full bg-slate-100" style={{ width: `${Math.max(3, (p.sales / maxSales) * 100)}%` }}>
                        <div style={{ width: `${ftsW}%`, background: FTS_COLOR }} />
                        <div style={{ width: `${100 - ftsW}%`, background: FTW_COLOR }} />
                      </div>
                      <div className="mt-1 text-[11px] text-slate-400">
                        {num(p.qty)} {p.unit || "units"} · {num(p.orders)} orders · {num(p.customers)} customers · avg {inr(p.avgPrice)}/{p.unit || "unit"}
                      </div>
                    </div>
                    <div className="hidden shrink-0 text-right sm:block">
                      <div className="text-sm font-bold tabular-nums text-[#162B4D]">{inrC(p.sales)}</div>
                      {best >= 0 && <div className="mt-0.5"><Pill color="#8B5CF6">Best day: {WEEKDAY_SHORT[best]}</Pill></div>}
                    </div>
                    <div className="shrink-0 text-right text-sm font-bold tabular-nums text-[#162B4D] sm:hidden">{inrC(p.sales)}</div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {filtered.length > visible && (
          <button onClick={() => setVisible((v) => v + 20)} className="mt-3 w-full rounded-xl border border-slate-200 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
            Show more ({filtered.length - visible} left)
          </button>
        )}
      </Card>

      <Card
        title="Which day does each product sell on?"
        subtitle="Quantity sold per weekday. Each row is compared with itself — the outlined square is that product's strongest day."
      >
        <Heatmap
          rowLabels={heatRows.map((p) => p.name)}
          colLabels={WEEK_ORDER.map((i) => WEEKDAY_SHORT[i])}
          values={heatRows.map((p) => WEEK_ORDER.map((i) => p.weekday[i]))}
          normalize="row"
          color="#0EA5E9"
          labelWidth={210}
          cellHeight={30}
          format={(v) => num(v)}
          cellTitle={(r, c, v) => `${heatRows[r].name} · ${WEEKDAY_SHORT[WEEK_ORDER[c]]}: ${num(v)} ${heatRows[r].unit || "units"}`}
          rowRight={(r) => {
            const b = argmax(heatRows[r].weekday);
            return b >= 0 ? <Pill color="#8B5CF6">{WEEKDAY_SHORT[b]}</Pill> : null;
          }}
        />
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <TrendCard title="Gaining demand" subtitle={trend} icon={<TrendingUp className="h-3.5 w-3.5" />} color={GOOD} rows={data.products.gaining} open={open} kind="up" />
        <TrendCard title="Losing demand" subtitle={trend} icon={<TrendingDown className="h-3.5 w-3.5" />} color={BAD} rows={data.products.losing} open={open} kind="down" />
        <TrendCard title="Newly selling" subtitle="Sold in the recent window, nothing before it" icon={<Sparkles className="h-3.5 w-3.5" />} color="#8B5CF6" rows={data.products.newlySelling} open={open} kind="new" />
      </div>

      <Card
        title={<span className="flex items-center gap-2"><Link2 className="h-4 w-4 text-slate-400" />Bought together</span>}
        subtitle="Products that customers put in the same order most often — good bundle ideas"
      >
        {data.products.boughtTogether.length === 0 ? <Empty text="Not enough multi-item orders" /> : (
          <ul className="grid gap-2.5 md:grid-cols-2">
            {data.products.boughtTogether.slice(0, 8).map((pair: any, i: number) => {
              const top = data.products.boughtTogether[0].count || 1;
              return (
                <li key={i} className="rounded-xl border border-slate-200 p-3">
                  <div className="flex items-center gap-2 text-[13px]">
                    <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{pair.a}</span>
                    <span className="shrink-0 text-slate-300">+</span>
                    <span className="min-w-0 flex-1 truncate text-right font-medium text-slate-800">{pair.b}</span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div className="h-full rounded-full bg-violet-500" style={{ width: `${(pair.count / top) * 100}%` }} />
                    </div>
                    <span className="text-xs font-bold tabular-nums text-violet-600">{num(pair.count)} orders</span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}
