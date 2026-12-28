import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft, Loader2, Phone, Wallet, CalendarClock, MapPin, ShoppingBag, IndianRupee, Receipt, Package, Users,
  CalendarDays, Clock, Repeat, Layers, Tag,
} from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, LabelList } from "recharts";
import { apiFetch } from "@/lib/api";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Card, Kpi, Pill, ChannelTag, SplitBar, BarList, Heatmap, Donut, Avatar, Thumb, Empty, Highlight } from "./ui";
import { WeekdayBars, HourBars } from "./charts";
import {
  FTS_COLOR, PALETTE, WEEK_ORDER, WEEKDAY_SHORT, WEEKDAY_LONG, DAYPARTS, DAYPART_HINT,
  inr, inrC, num, monthLabel, dateLabel, daysAgo, argmax,
} from "./format";
import { STATUS_COLORS, type DetailTarget } from "./types";

const axis = { fontSize: 10, fill: "#94A3B8" };

function MonthBars({
  labels, values, color = FTS_COLOR, format = num, height = 190,
}: { labels: string[]; values: number[]; color?: string; format?: (v: number) => string; height?: number }) {
  const first = Math.max(0, values.findIndex((v) => v > 0));
  const rows = labels.map((l, i) => ({ label: l, value: values[i] || 0 })).slice(first);
  if (!rows.length) return <Empty />;
  return (
    <div style={{ height }}>
      <ResponsiveContainer>
        <BarChart data={rows} margin={{ top: 22, left: 0, right: 0 }}>
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
          <YAxis hide />
          <Tooltip formatter={(v: any) => [format(Number(v)), ""]} cursor={{ fill: "#F1F5F9" }} />
          <Bar dataKey="value" fill={color} radius={[5, 5, 0, 0]} isAnimationActive={false}>
            <LabelList dataKey="value" position="top" formatter={(v: any) => (Number(v) ? format(Number(v)) : "")} style={{ fontSize: 10, fill: "#475569", fontWeight: 600 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function DrawerHeader({ left, title, children }: { left: React.ReactNode; title: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-4 border-b border-slate-200 bg-white px-6 py-5 pr-12">
      {left}
      <div className="min-w-0">
        <h2 className="truncate text-xl font-bold text-[#162B4D]">{title}</h2>
        {children}
      </div>
    </div>
  );
}

/* ─────────────────────────── Customer ─────────────────────────── */

function CustomerView({ data, target, open }: { data: any; target: Extract<DetailTarget, { type: "customer" }>; open: (t: DetailTarget) => void }) {
  const row = data.customerDetail?.row;
  const profile = data.customerProfile;
  const name = row?.name || profile?.name || target.name;

  const products: any[] = data.products.list;
  const heatProducts = useMemo(() => products.slice(0, 8), [products]);
  const favDay = row ? row.favDay : -1;

  return (
    <>
      <DrawerHeader left={<Avatar name={name} size={56} />} title={name}>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
          {(row?.phone || profile?.phone) && <span className="flex items-center gap-1"><Phone className="h-3 w-3" />{row?.phone || profile?.phone}</span>}
          {profile?.since && <span className="flex items-center gap-1"><CalendarClock className="h-3 w-3" />Customer since {dateLabel(profile.since)}</span>}
          {profile && <span className="flex items-center gap-1"><Wallet className="h-3 w-3" />Wallet {inr(profile.walletBalance)}</span>}
          {profile?.areas?.length > 0 && <span className="flex items-center gap-1"><MapPin className="h-3 w-3" />{profile.areas.join(", ")}</span>}
        </div>
      </DrawerHeader>

      {!row ? (
        <div className="p-6"><Empty text="This customer has no completed orders yet" /></div>
      ) : (
        <div className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Highlight icon={<CalendarDays className="h-5 w-5" />} color="#8B5CF6" label="Orders most on"
              value={favDay >= 0 ? WEEKDAY_LONG[favDay] : "—"}
              caption={favDay >= 0 ? `${row.weekday[favDay]} of ${row.orders} orders (${Math.round((row.weekday[favDay] / row.orders) * 100)}%)` : undefined} />
            <Highlight icon={<Clock className="h-5 w-5" />} color="#F59E0B" label="Usually orders in the"
              value={row.favDaypart >= 0 ? DAYPARTS[row.favDaypart] : "—"} caption={row.favDaypart >= 0 ? DAYPART_HINT[row.favDaypart] : undefined} />
            <Highlight icon={<Repeat className="h-5 w-5" />} color="#10B981" label="Orders every"
              value={row.avgGapDays != null ? `~${Math.round(row.avgGapDays)} days` : "First order"} caption={`Last order ${daysAgo(row.lastOrder)}`} />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi label="Orders" value={num(row.orders)} icon={<ShoppingBag className="h-4 w-4" />} color="#2563EB" />
            <Kpi label="Total spend" value={inr(row.spend)} icon={<IndianRupee className="h-4 w-4" />} color="#10B981" />
            <Kpi label="Avg order" value={inr(row.aov)} icon={<Receipt className="h-4 w-4" />} color="#8B5CF6" />
            <Kpi label="Items bought" value={num(row.items)} icon={<Package className="h-4 w-4" />} color="#F97316" />
          </div>

          <Card title="Which channel do they use?" subtitle="FTS = team / phone / store · FTW = website / app">
            <SplitBar a={row.fts} b={row.ftw} format={(v) => `${v} orders`} />
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Orders by weekday" subtitle="Tallest bar is their favourite day">
              <WeekdayBars values={data.weekday.map((w: any) => w.orders)} color="#8B5CF6" height={190} />
            </Card>
            <Card title="Orders by time of day">
              <HourBars values={data.hourly.map((h: any) => h.orders)} height={160} />
            </Card>
          </div>

          <Card title="Spend by month">
            <MonthBars labels={data.monthly.map((m: any) => monthLabel(m.month))} values={data.monthly.map((m: any) => m.sales)} format={inrC} color="#10B981" />
          </Card>

          <Card title="Which day do they order each product?" subtitle="Quantity per weekday for their top products. Outlined square = that product's strongest day for this customer.">
            <Heatmap
              rowLabels={heatProducts.map((p) => p.name)}
              colLabels={WEEK_ORDER.map((i) => WEEKDAY_SHORT[i])}
              values={heatProducts.map((p) => WEEK_ORDER.map((i) => p.weekday[i]))}
              normalize="row"
              color="#0EA5E9"
              labelWidth={170}
              cellHeight={30}
              format={(v) => num(v)}
              rowRight={(r) => {
                const b = argmax(heatProducts[r].weekday);
                return b >= 0 ? <Pill color="#8B5CF6">{WEEKDAY_SHORT[b]}</Pill> : null;
              }}
            />
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Favourite products" subtitle="By spend">
              <BarList
                items={products.slice(0, 8).map((p) => ({
                  key: p.key, label: p.name, value: p.sales, display: inrC(p.sales),
                  sub: `${num(p.qty)} ${p.unit || "units"} · in ${p.orders} orders`,
                  image: { src: p.imageUrl, name: p.name },
                  onClick: () => open({ type: "product", key: p.key, name: p.name, image: p.imageUrl, category: p.category }),
                }))}
              />
            </Card>
            <Card title="Favourite categories">
              <Donut
                format={inrC}
                height={150}
                data={data.categories.map((c: any, i: number) => ({ name: c.category, value: c.sales, color: PALETTE[i % PALETTE.length] }))}
              />
            </Card>
          </div>

          <Card title="Recent orders" subtitle="Latest 30">
            <ul className="divide-y divide-slate-100">
              {data.customerDetail.recentOrders.map((o: any) => (
                <li key={o.orderId} className="py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-semibold text-slate-800">{o.orderId}</span>
                    <ChannelTag channel={o.channel} />
                    <Pill color={STATUS_COLORS[o.status] || "#64748B"}>{String(o.status).replace(/_/g, " ")}</Pill>
                    <span className="ml-auto text-sm font-bold tabular-nums text-[#162B4D]">{inr(o.total)}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">{dateLabel(o.createdAt)} · {o.paymentMode}</div>
                  <div className="mt-0.5 text-xs text-slate-600">{o.items.join(" · ")}{o.itemCount > o.items.length ? ` · +${o.itemCount - o.items.length} more` : ""}</div>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}
    </>
  );
}

/* ─────────────────────────── Product ─────────────────────────── */

function CustomerList({ rows, open, valueLabel }: { rows: any[]; open: (t: DetailTarget) => void; valueLabel: (c: any) => string }) {
  if (!rows.length) return <Empty />;
  return (
    <BarList
      color="#0EA5E9"
      items={rows.slice(0, 10).map((c) => ({
        key: c.key, label: c.name, avatar: c.name, value: c.spend, display: inrC(c.spend),
        sub: valueLabel(c),
        right: c.favDay >= 0 ? <Pill color="#8B5CF6">{WEEKDAY_SHORT[c.favDay]}</Pill> : undefined,
        onClick: () => open({ type: "customer", key: c.key, name: c.name }),
      }))}
    />
  );
}

function ProductView({ data, target, open }: { data: any; target: Extract<DetailTarget, { type: "product" }>; open: (t: DetailTarget) => void }) {
  const p = data.products.list[0];
  const k = data.kpis.current;
  const best = p ? argmax(p.weekday) : -1;
  return (
    <>
      <DrawerHeader left={<Thumb src={p?.imageUrl || target.image} name={target.name} size={60} />} title={p?.name || target.name}>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          {(p?.category || target.category) && <Pill color="#64748B"><Tag className="h-3 w-3" />{p?.category || target.category}</Pill>}
          <span>{data.meta.allTime ? "All time" : `${dateLabel(data.meta.from)} – ${dateLabel(data.meta.to)}`}</span>
        </div>
      </DrawerHeader>
      {!p ? (
        <div className="p-6"><Empty text="No sales of this product in the selected period" /></div>
      ) : (
        <div className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <Highlight icon={<CalendarDays className="h-5 w-5" />} color="#8B5CF6" label="Sells most on"
              value={best >= 0 ? WEEKDAY_LONG[best] : "—"} caption={best >= 0 ? `${num(p.weekday[best])} ${p.unit || "units"} on that day` : undefined} />
            <Highlight icon={<Package className="h-5 w-5" />} color="#F97316" label="Typical order"
              value={`${num(p.avgQtyPerOrder)} ${p.unit || "units"}`} caption={`${inr(p.avgPrice)} per ${p.unit || "unit"} on average`} />
            <Highlight icon={<Layers className="h-5 w-5" />} color="#10B981" label="Recent demand"
              value={p.trendChange == null ? "New" : `${p.trendChange > 0 ? "+" : ""}${p.trendChange}%`} caption={data.products.trendLabel} />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi label="Revenue" value={inr(k.sales)} icon={<IndianRupee className="h-4 w-4" />} color="#2563EB" />
            <Kpi label="Quantity sold" value={`${num(p.qty)}`} icon={<Package className="h-4 w-4" />} color="#10B981" caption={p.unit} />
            <Kpi label="In orders" value={num(k.orders)} icon={<ShoppingBag className="h-4 w-4" />} color="#F97316" />
            <Kpi label="Buyers" value={num(k.customers)} icon={<Users className="h-4 w-4" />} color="#8B5CF6" />
          </div>

          <Card title="POS vs Storefront" subtitle="Where this product is bought">
            <div className="space-y-4">
              <SplitBar a={p.ftsSales} b={p.ftwSales} format={inrC} />
              <SplitBar a={p.ftsQty} b={p.ftwQty} format={(v) => `${num(v)} ${p.unit || ""}`} />
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Quantity by weekday" subtitle="Which day customers buy it">
              <WeekdayBars values={p.weekday} color="#0EA5E9" height={190} />
            </Card>
            <Card title="Orders by time of day">
              <HourBars values={data.hourly.map((h: any) => h.orders)} height={160} />
            </Card>
          </div>

          <Card title="Quantity by month">
            <MonthBars labels={data.months.map((m: string) => monthLabel(m))} values={p.monthly} color="#0EA5E9" />
          </Card>

          <Card title="Who buys it most" subtitle="Tag shows the weekday each customer usually orders this product">
            <CustomerList rows={data.customers.top} open={open}
              valueLabel={(c) => `${c.orders} orders · ${num(c.items)} ${p.unit || "units"} · usually ${c.favDay >= 0 ? WEEKDAY_LONG[c.favDay] : "—"}`} />
          </Card>
        </div>
      )}
    </>
  );
}

/* ─────────────────────────── Category ─────────────────────────── */

function CategoryView({ data, target, open }: { data: any; target: Extract<DetailTarget, { type: "category" }>; open: (t: DetailTarget) => void }) {
  const c = data.categories[0];
  const k = data.kpis.current;
  const best = c ? argmax(c.weekday) : -1;
  const dpTotal = c ? c.dayparts.reduce((s: number, v: number) => s + v, 0) || 1 : 1;
  return (
    <>
      <DrawerHeader left={<span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-50 text-blue-600"><Layers className="h-7 w-7" /></span>} title={target.name}>
        <div className="mt-1 text-xs text-slate-500">{data.meta.allTime ? "All time" : `${dateLabel(data.meta.from)} – ${dateLabel(data.meta.to)}`}</div>
      </DrawerHeader>
      {!c ? (
        <div className="p-6"><Empty text="No sales in this category for the selected period" /></div>
      ) : (
        <div className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <Highlight icon={<CalendarDays className="h-5 w-5" />} color="#8B5CF6" label="Sells most on"
              value={best >= 0 ? WEEKDAY_LONG[best] : "—"} caption={best >= 0 ? `${num(c.weekday[best])} orders on that day` : undefined} />
            <Highlight icon={<Clock className="h-5 w-5" />} color="#F59E0B" label="Busiest part of day"
              value={DAYPARTS[argmax(c.dayparts)] ?? "—"} caption={`${Math.round((Math.max(...c.dayparts) / dpTotal) * 100)}% of its orders`} />
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Kpi label="Revenue" value={inr(k.sales)} icon={<IndianRupee className="h-4 w-4" />} color="#2563EB" />
            <Kpi label="In orders" value={num(c.orders)} icon={<ShoppingBag className="h-4 w-4" />} color="#F97316" />
            <Kpi label="Products" value={num(c.products)} icon={<Package className="h-4 w-4" />} color="#10B981" />
            <Kpi label="Buyers" value={num(c.customers)} icon={<Users className="h-4 w-4" />} color="#8B5CF6" />
          </div>

          <Card title="POS vs Storefront" subtitle="Revenue and orders by channel">
            <div className="space-y-4">
              <SplitBar a={c.ftsSales} b={c.ftwSales} format={inrC} />
              <SplitBar a={c.ftsOrders} b={c.ftwOrders} format={(v) => `${num(v)} orders`} />
            </div>
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Orders by weekday">
              <WeekdayBars values={c.weekday} color="#2563EB" height={190} />
            </Card>
            <Card title="Orders by time of day">
              <HourBars values={data.hourly.map((h: any) => h.orders)} height={160} />
            </Card>
          </div>

          <Card title="Revenue by month">
            <MonthBars labels={data.months.map((m: string) => monthLabel(m))} values={c.monthlySales} format={inrC} color="#2563EB" />
          </Card>

          <div className="grid gap-4 md:grid-cols-2">
            <Card title="Best sellers in this category">
              <BarList
                items={data.products.list.slice(0, 10).map((p: any) => ({
                  key: p.key, label: p.name, value: p.sales, display: inrC(p.sales),
                  sub: `${num(p.qty)} ${p.unit || "units"} · ${p.orders} orders`,
                  image: { src: p.imageUrl, name: p.name },
                  right: argmax(p.weekday) >= 0 ? <Pill color="#8B5CF6">{WEEKDAY_SHORT[argmax(p.weekday)]}</Pill> : undefined,
                  onClick: () => open({ type: "product", key: p.key, name: p.name, image: p.imageUrl, category: p.category }),
                }))}
              />
            </Card>
            <Card title="Top buyers" subtitle="Tag = weekday they usually order from this category">
              <CustomerList rows={data.customers.top} open={open}
                valueLabel={(cu) => `${cu.orders} orders · usually ${cu.favDay >= 0 ? WEEKDAY_LONG[cu.favDay] : "—"}`} />
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

/* ─────────────────────────── Drawer shell ─────────────────────────── */

export function DetailDrawer({
  stack, baseParams, push, back, close,
}: {
  stack: DetailTarget[]; baseParams: string; push: (t: DetailTarget) => void; back: () => void; close: () => void;
}) {
  const top = stack[stack.length - 1];

  const query = useMemo(() => {
    if (!top) return "";
    if (top.type === "customer") return new URLSearchParams({ customer: top.key }).toString();
    const p = new URLSearchParams(baseParams);
    if (top.type === "product") p.set("product", top.key);
    if (top.type === "category") p.set("category", top.name);
    return p.toString();
  }, [top, baseParams]);

  const { data, isLoading, error } = useQuery({
    queryKey: ["analytics-detail", query],
    queryFn: () => apiFetch(`/api/analytics/overview?${query}`),
    enabled: !!top,
    staleTime: 60_000,
  });

  return (
    <Sheet open={!!top} onOpenChange={(o) => { if (!o) close(); }}>
      <SheetContent side="right" className="w-full overflow-y-auto bg-[#F4F6FA] p-0 sm:max-w-[780px]">
        <SheetTitle className="sr-only">{top?.name ?? "Details"}</SheetTitle>
        <SheetDescription className="sr-only">Detailed analytics</SheetDescription>
        {stack.length > 1 && (
          <div className="border-b border-slate-200 bg-white px-5 pb-0 pt-3">
            <button onClick={back} className="flex items-center gap-1 rounded-md py-1 text-xs font-semibold text-blue-600 hover:underline">
              <ArrowLeft className="h-3.5 w-3.5" /> Back to {stack[stack.length - 2].name}
            </button>
          </div>
        )}
        {isLoading && <div className="flex h-64 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>}
        {error && <p className="m-6 rounded-lg bg-red-50 p-4 text-sm text-red-600">{(error as Error).message}</p>}
        {data && top && !data.empty && (
          top.type === "customer" ? <CustomerView data={data} target={top} open={push} />
            : top.type === "product" ? <ProductView data={data} target={top} open={push} />
            : <CategoryView data={data} target={top} open={push} />
        )}
      </SheetContent>
    </Sheet>
  );
}
