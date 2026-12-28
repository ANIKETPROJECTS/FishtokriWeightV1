import { useState } from "react";
import { Banknote, Clock3, PackageCheck, Truck, Users, Wallet } from "lucide-react";
import { BarList, Card, Donut, Empty, Kpi } from "./ui";
import { FTS_COLOR, FTW_COLOR, PALETTE, inr, inrC, monthLabel, num } from "./format";
import type { TabProps } from "./types";

function duration(value: number | null | undefined) {
  if (value == null) return "—";
  const minutes = Math.max(1, Math.ceil(value));
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

const stages = [
  ["assignmentToPickup", "Assignment → pickup"],
  ["pickupToDelivered", "Pickup → delivered"],
  ["assignmentToDelivered", "Assignment → delivered"],
] as const;

export function DeliveryTab({ data }: TabProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const d = data.delivery;
  if (!d) return <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">Delivery analytics are unavailable. Please refresh after the server is updated.</p>;
  const person = d.people.find((p: any) => p.id === selected);

  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-blue-50 px-4 py-3 text-xs text-blue-800">
        Delivery Report orders: delivered, out for delivery and takeaway. The period uses order creation date; amounts are full order values even when product or category filters are selected. Cancelled orders are excluded.
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Report orders" value={num(d.orders)} icon={<Truck />} caption={`${num(d.delivered)} delivered`} />
        <Kpi label="Out for delivery" value={num(d.outForDelivery)} icon={<Truck />} color="#8B5CF6" />
        <Kpi label="Takeaway" value={num(d.takeaway)} icon={<PackageCheck />} color="#0EA5E9" />
        <Kpi label="Order value" value={inrC(d.sales)} icon={<Wallet />} caption="Full order value" color="#10B981" />
        <Kpi label="Collected" value={inrC(d.collected)} icon={<Banknote />} caption="Non-wallet payments" color="#F59E0B" />
        <Kpi label="Outstanding" value={inrC(d.due)} icon={<Users />} caption={`${num(d.unassigned)} unassigned`} color="#F97316" />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {stages.map(([key, label]) => {
          const t = d.timing[key];
          return (
            <Card key={key} title={label} subtitle="Recorded delivery-person timestamps">
              <div className="flex items-center gap-3">
                <span className="rounded-xl bg-blue-50 p-3 text-blue-600"><Clock3 className="h-5 w-5" /></span>
                <div><div className="text-2xl font-bold text-[#162B4D]">{duration(t.averageMinutes)}</div>
                  <div className="text-xs text-slate-500">Average · {num(t.count)} complete records</div></div>
              </div>
              <div className="mt-3 text-xs text-slate-500">Range: {t.count ? `${duration(t.minMinutes)} – ${duration(t.maxMinutes)}` : "No complete records"}</div>
            </Card>
          );
        })}
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Card title="Delivery people" subtitle="Ranked by report orders · select a person for details" className="xl:col-span-2">
          <BarList items={d.people.map((p: any) => ({
            key: p.id, label: p.name, value: p.orders, display: `${num(p.orders)} orders`,
            sub: `${num(p.fts)} FTS · ${num(p.ftw)} FTW · ${inrC(p.collected)} collected`,
            onClick: () => setSelected(p.id),
          }))} />
        </Card>
        <Card title="FTS vs FTW" subtitle="Delivery Report orders by channel">
          <Donut data={[
            { name: "FTS", value: d.fts, color: FTS_COLOR },
            { name: "FTW", value: d.ftw, color: FTW_COLOR },
          ]} format={num} center={{ label: "Orders", value: num(d.orders) }} />
        </Card>
      </div>

      {person && (
        <Card title={person.name} subtitle="Selected delivery person · timing includes only complete timestamp pairs" right={<button type="button" className="text-xs font-semibold text-blue-600" onClick={() => setSelected(null)}>Close</button>}>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[["Orders", num(person.orders)], ["Order value", inr(person.sales)], ["Collected", inr(person.collected)], ["Outstanding", inr(person.due)]].map(([label, value]) =>
              <div key={label} className="rounded-xl bg-slate-50 p-3"><div className="text-xs text-slate-500">{label}</div><div className="font-bold text-[#162B4D]">{value}</div></div>)}
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            {stages.map(([key, label]) => <div key={key} className="rounded-xl border border-slate-100 p-3">
              <div className="text-xs text-slate-500">{label}</div>
              <div className="font-bold text-[#162B4D]">{duration(person.timing[key].averageMinutes)}</div>
              <div className="text-xs text-slate-400">{num(person.timing[key].count)} complete records</div>
            </div>)}
          </div>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Delivery areas" subtitle="Report orders by recorded delivery area">
          {d.areas.length ? <BarList color={PALETTE[1]} items={d.areas.slice(0, 15).map((a: any) => ({ key: a.name, label: a.name, value: a.orders, display: num(a.orders) }))} /> : <Empty />}
        </Card>
        <Card title="Orders by month" subtitle="Based on order creation date">
          {d.months.length ? <BarList items={d.months.map((m: any) => ({ key: m.month, label: monthLabel(m.month), value: m.orders, display: num(m.orders) }))} /> : <Empty />}
        </Card>
      </div>
    </div>
  );
}
