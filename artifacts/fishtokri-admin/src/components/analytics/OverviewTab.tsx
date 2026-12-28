import { useMemo } from "react";
import {
  IndianRupee, ShoppingBag, Receipt, Package, Users, XCircle, CalendarDays, Clock, Trophy, Layers, Repeat, Crown, Flame, ArrowRight,
} from "lucide-react";
import { Card, Kpi, Donut, BarList, SplitBar, Highlight, Ring, Pill } from "./ui";
import { TrendChart } from "./charts";
import {
  inr, inrC, num, numC, monthLong, dayLong, hourLabel, WEEKDAY_LONG, PALETTE, FTS_COLOR, FTW_COLOR, BAD, argmax,
} from "./format";
import { STATUS_COLORS, type TabProps } from "./types";

export function OverviewTab({ data, open, goTab }: TabProps) {
  const { kpis, channels, monthly, daily, months } = data;
  const cur = kpis.current;
  const ch = kpis.change;

  const spark = useMemo(() => {
    const series = months.length >= 3 ? monthly : daily;
    return {
      sales: series.map((r: any) => r.sales),
      orders: series.map((r: any) => r.orders),
      aov: series.map((r: any) => (r.orders ? r.sales / r.orders : 0)),
      customers: monthly.map((r: any) => r.customers),
    };
  }, [monthly, daily, months]);

  const best = useMemo(() => {
    const bestMonth = [...monthly].sort((a: any, b: any) => b.sales - a.sales)[0];
    const bestDay = [...daily].sort((a: any, b: any) => b.orders - a.orders)[0];
    const wdIdx = argmax(data.weekday.map((w: any) => w.orders));
    const hrIdx = argmax(data.hourly.map((h: any) => h.orders));
    const totalOrders = cur.orders || 1;
    return { bestMonth, bestDay, wdIdx, hrIdx, totalOrders };
  }, [monthly, daily, data.weekday, data.hourly, cur.orders]);

  const catTotal = data.categories.reduce((s: number, c: any) => s + c.sales, 0) || 1;
  const topProduct = data.products.list[0];
  const topCategory = data.categories[0];

  return (
    <div className="space-y-5">
      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Revenue" value={inr(cur.sales)} icon={<IndianRupee className="h-4 w-4" />} color="#2563EB" delta={ch?.sales} spark={spark.sales}
          caption={!ch ? `${inrC(cur.sales)} total` : undefined} />
        <Kpi label="Orders" value={num(cur.orders)} icon={<ShoppingBag className="h-4 w-4" />} color="#F97316" delta={ch?.orders} spark={spark.orders}
          caption={!ch ? `${cur.avgItemsPerOrder} items / order` : undefined} />
        <Kpi label="Avg order value" value={inr(cur.aov)} icon={<Receipt className="h-4 w-4" />} color="#8B5CF6" delta={ch?.aov} spark={spark.aov} />
        <Kpi label="Items sold" value={num(cur.itemsSold)} icon={<Package className="h-4 w-4" />} color="#10B981" delta={ch?.itemsSold}
          caption={!ch ? `${inrC(cur.discount)} discounts given` : undefined} />
        <Kpi label="Customers" value={num(cur.customers)} icon={<Users className="h-4 w-4" />} color="#0EA5E9" delta={ch?.customers} spark={spark.customers}
          caption={!ch ? `${data.customers.repeatRate}% repeat` : undefined} />
        <Kpi label="Cancelled" value={`${cur.cancelRate}%`} icon={<XCircle className="h-4 w-4" />} color={BAD}
          caption={`${num(cur.cancelledOrders)} orders · ${inrC(cur.cancelledValue)}`} />
      </div>

      {/* Highlights */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {best.bestMonth && (
          <Highlight icon={<CalendarDays className="h-5 w-5" />} color="#2563EB" label="Best month"
            value={monthLong(best.bestMonth.month)} caption={`${inrC(best.bestMonth.sales)} · ${num(best.bestMonth.orders)} orders`} />
        )}
        {best.bestDay?.orders > 0 && (
          <Highlight icon={<Flame className="h-5 w-5" />} color="#F97316" label="Best single day"
            value={dayLong(best.bestDay.date)} caption={`${num(best.bestDay.orders)} orders · ${inrC(best.bestDay.sales)}`} />
        )}
        {best.wdIdx >= 0 && (
          <Highlight icon={<CalendarDays className="h-5 w-5" />} color="#10B981" label="Busiest weekday"
            value={WEEKDAY_LONG[best.wdIdx]} caption={`${Math.round((data.weekday[best.wdIdx].orders / best.totalOrders) * 100)}% of all orders`} />
        )}
        {best.hrIdx >= 0 && (
          <Highlight icon={<Clock className="h-5 w-5" />} color="#8B5CF6" label="Peak ordering hour"
            value={`${hourLabel(best.hrIdx)} – ${hourLabel((best.hrIdx + 1) % 24)}`} caption={`${num(data.hourly[best.hrIdx].orders)} orders`} />
        )}
        {topProduct && (
          <Highlight icon={<Trophy className="h-5 w-5" />} color="#F59E0B" label="Top product"
            value={topProduct.name} caption={`${inrC(topProduct.sales)} · ${num(topProduct.qty)} ${topProduct.unit || "units"}`} />
        )}
        {topCategory && (
          <Highlight icon={<Layers className="h-5 w-5" />} color="#EC4899" label="Top category"
            value={topCategory.category} caption={`${Math.round((topCategory.sales / catTotal) * 100)}% of revenue · ${inrC(topCategory.sales)}`} />
        )}
        <Highlight icon={<Repeat className="h-5 w-5" />} color="#14B8A6" label="Repeat customers"
          value={`${data.customers.repeatRate}%`} caption={`${num(data.customers.repeatCustomers)} of ${num(data.customers.activeInPeriod)} ordered 2+ times`} />
        <Highlight icon={<Crown className="h-5 w-5" />} color="#EF4444" label="Top 10% customers"
          value={`${data.customers.topTenSharePct}% of revenue`} caption="Revenue concentration" />
      </div>

      {/* Trend + channel glance */}
      <div className="grid gap-5 xl:grid-cols-3">
        <Card className="xl:col-span-2" title="Revenue over time" subtitle="Stacked by where the order came from">
          <TrendChart daily={daily} />
        </Card>
        <Card
          title="POS vs Storefront at a glance"
          subtitle="Orders entered by the team compared with customer-placed orders"
          right={<button onClick={() => goTab("channels")} className="flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline">Full comparison <ArrowRight className="h-3 w-3" /></button>}
        >
          <div className="space-y-5">
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Revenue</div>
              <SplitBar a={channels.FTS.sales} b={channels.FTW.sales} format={inrC} />
            </div>
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Orders</div>
              <SplitBar a={channels.FTS.orders} b={channels.FTW.orders} format={numC} />
            </div>
            <div>
              <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Customers (who ordered)</div>
              <SplitBar a={channels.FTS.customers} b={channels.FTW.customers} format={numC} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl p-3 text-center" style={{ background: `${FTS_COLOR}10` }}>
                <div className="text-[10px] font-semibold uppercase text-slate-500">POS avg order</div>
                <div className="text-lg font-bold" style={{ color: FTS_COLOR }}>{inr(channels.FTS.aov)}</div>
              </div>
              <div className="rounded-xl p-3 text-center" style={{ background: `${FTW_COLOR}10` }}>
                <div className="text-[10px] font-semibold uppercase text-slate-500">Storefront avg order</div>
                <div className="text-lg font-bold" style={{ color: FTW_COLOR }}>{inr(channels.FTW.aov)}</div>
              </div>
            </div>
          </div>
        </Card>
      </div>

      {/* Where the money comes from */}
      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Revenue by category" subtitle="Click a category in the Categories tab for a deep dive">
          <Donut
            format={inrC}
            height={170}
            center={{ label: "Revenue", value: inrC(catTotal) }}
            data={data.categories.map((c: any, i: number) => ({ name: c.category, value: c.sales, color: PALETTE[i % PALETTE.length] }))}
          />
        </Card>
        <Card title="Top 8 products" subtitle="By revenue — click for the product's own analytics">
          <BarList
            items={data.products.list.slice(0, 8).map((p: any) => ({
              key: p.key, label: p.name, value: p.sales, display: inrC(p.sales),
              sub: `${num(p.qty)} ${p.unit || "units"} · ${num(p.orders)} orders`,
              image: { src: p.imageUrl, name: p.name },
              onClick: () => open({ type: "product", key: p.key, name: p.name, image: p.imageUrl, category: p.category }),
            }))}
          />
        </Card>
        <Card title="How customers pay">
          <Donut
            format={inrC}
            height={170}
            center={{ label: "Collected", value: inrC(data.paymentModes.reduce((s: number, p: any) => s + p.amount, 0)) }}
            data={data.paymentModes.map((p: any, i: number) => ({ name: p.mode, value: p.amount, color: PALETTE[(i + 2) % PALETTE.length] }))}
          />
        </Card>
      </div>

      {/* Order flow */}
      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="Order status mix" subtitle="Everything placed in this period">
          <Donut
            format={num}
            height={170}
            center={{ label: "Orders", value: num(data.statuses.reduce((s: number, x: any) => s + x.count, 0)) }}
            data={data.statuses.map((s: any) => ({ name: String(s.status).replace(/_/g, " "), value: s.count, color: STATUS_COLORS[s.status] || "#94A3B8" }))}
          />
        </Card>
        <Card title="Delivery type">
          <Donut
            format={num}
            height={170}
            center={{ label: "Revenue", value: inrC(data.deliveryTypes.reduce((s: number, d: any) => s + d.sales, 0)) }}
            data={data.deliveryTypes.map((d: any, i: number) => ({ name: d.type, value: d.orders, color: PALETTE[i % PALETTE.length] }))}
          />
        </Card>
        <Card title="Why orders get cancelled" subtitle={`${num(data.cancellations.count)} cancelled · ${inrC(data.cancellations.value)} order value`}>
          <div className="mb-4 flex items-center gap-4">
            <Ring value={data.cancellations.rate} color={BAD} label="cancel rate" />
            <div className="min-w-0 flex-1 space-y-1 text-xs">
              <div className="flex justify-between"><span className="text-slate-500">POS cancelled</span><b style={{ color: FTS_COLOR }}>{num(data.cancellations.byChannel.FTS.count)}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Storefront cancelled</span><b style={{ color: FTW_COLOR }}>{num(data.cancellations.byChannel.FTW.count)}</b></div>
              <div className="flex justify-between"><span className="text-slate-500">Already paid</span><Pill color={BAD}>{inrC(data.cancellations.paid)}</Pill></div>
            </div>
          </div>
          <BarList
            color={BAD}
            items={data.cancellations.reasons.slice(0, 5).map((r: any) => ({ key: r.reason, label: r.reason, value: r.count, display: num(r.count) }))}
          />
        </Card>
      </div>
    </div>
  );
}
