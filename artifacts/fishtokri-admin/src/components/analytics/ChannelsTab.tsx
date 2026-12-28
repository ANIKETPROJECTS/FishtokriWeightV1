import { Store, Globe, Info } from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, AreaChart, Area, Legend,
} from "recharts";
import { Card, SplitBar, BarList, Ring } from "./ui";
import {
  FTS_COLOR, FTW_COLOR, GOOD, BAD, inr, inrC, num, numC, hourShort, monthLabel, WEEK_ORDER, WEEKDAY_SHORT,
} from "./format";
import type { TabProps } from "./types";

const axis = { fontSize: 11, fill: "#94A3B8" };

function ChannelCard({
  code, title, tagline, color, icon, d, share, open,
}: {
  code: string; title: string; tagline: string; color: string; icon: React.ReactNode; d: any; share: number; open: TabProps["open"];
}) {
  const stats = [
    { label: "Orders", value: num(d.orders) },
    { label: "Customers", value: num(d.customers) },
    { label: "Avg order", value: inr(d.aov) },
    { label: "Items / order", value: num(d.avgItemsPerOrder) },
    { label: "Discounts", value: inrC(d.discount) },
    { label: "Cancelled", value: `${d.cancelRate}%` },
  ];
  return (
    <div className="overflow-hidden rounded-2xl border bg-white shadow-sm" style={{ borderColor: `${color}55` }}>
      <div className="px-5 py-4 text-white" style={{ background: `linear-gradient(135deg, ${color}, ${color}D0)` }}>
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/20">{icon}</span>
          <div className="min-w-0">
            <div className="text-lg font-bold leading-tight">{code} <span className="text-sm font-medium opacity-90">· {title}</span></div>
            <div className="text-xs opacity-80">{tagline}</div>
          </div>
        </div>
        <div className="mt-4 flex items-end justify-between">
          <div>
            <div className="text-[11px] uppercase tracking-wider opacity-80">Revenue</div>
            <div className="text-3xl font-bold">{inr(d.sales)}</div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider opacity-80">Share of revenue</div>
            <div className="text-2xl font-bold">{share}%</div>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-px bg-slate-100">
        {stats.map((s) => (
          <div key={s.label} className="bg-white px-3 py-2.5 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">{s.label}</div>
            <div className="text-[15px] font-bold text-[#162B4D]">{s.value}</div>
          </div>
        ))}
      </div>
      <div className="p-5">
        <div className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Best sellers on {code}</div>
        <BarList
          color={color}
          empty={`No ${code} sales in this selection`}
          items={d.topProducts.slice(0, 5).map((p: any) => ({
            key: p.key, label: p.name, value: p.sales, display: inrC(p.sales),
            sub: `${num(p.qty)} ${p.unit || "units"}`,
            image: { src: p.imageUrl, name: p.name },
            onClick: () => open({ type: "product", key: p.key, name: p.name, image: p.imageUrl }),
          }))}
        />
      </div>
    </div>
  );
}

function VersusRow({
  label, a, b, fmt, lowerBetter = false,
}: { label: string; a: number; b: number; fmt: (v: number) => string; lowerBetter?: boolean }) {
  const max = Math.max(a, b, 1e-9);
  const tie = a === b;
  const winA = !tie && (lowerBetter ? a < b : a > b);
  const winB = !tie && (lowerBetter ? b < a : b > a);
  return (
    <div className="grid grid-cols-[1fr_92px_1fr] items-center gap-2 sm:grid-cols-[1fr_130px_1fr] sm:gap-3">
      <div className="flex items-center justify-end gap-2">
        <span className={`text-sm tabular-nums ${winA ? "font-bold" : "text-slate-500"}`} style={winA ? { color: FTS_COLOR } : undefined}>{fmt(a)}</span>
        <div className="flex h-3 w-full max-w-[200px] justify-end overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full" style={{ width: `${(a / max) * 100}%`, background: FTS_COLOR, opacity: winB ? 0.4 : 1 }} />
        </div>
      </div>
      <div className="text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400">{label}</div>
      <div className="flex items-center gap-2">
        <div className="h-3 w-full max-w-[200px] overflow-hidden rounded-full bg-slate-100">
          <div className="h-full rounded-full" style={{ width: `${(b / max) * 100}%`, background: FTW_COLOR, opacity: winA ? 0.4 : 1 }} />
        </div>
        <span className={`text-sm tabular-nums ${winB ? "font-bold" : "text-slate-500"}`} style={winB ? { color: FTW_COLOR } : undefined}>{fmt(b)}</span>
      </div>
    </div>
  );
}

function Funnel({ f }: { f: any }) {
  const parts = [
    { key: "paid", label: "Paid", n: f.paid, color: GOOD },
    { key: "failed", label: "Payment failed", n: f.failed, color: BAD },
    { key: "timedOut", label: "Timed out", n: f.timedOut, color: "#F59E0B" },
    { key: "awaiting", label: "Pending / pay later", n: f.awaiting, color: "#94A3B8" },
  ];
  const lost = (f.failedValue || 0) + (f.timedOutValue || 0);
  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
      <Ring value={f.successRate} size={110} label="success" />
      <div className="min-w-0 flex-1 space-y-3">
        <div className="text-xs text-slate-500">{num(f.attempts)} website checkouts started</div>
        <div className="flex h-4 overflow-hidden rounded-full bg-slate-100">
          {parts.map((p) => (
            <div key={p.key} title={`${p.label}: ${p.n}`} style={{ width: `${f.attempts ? (p.n / f.attempts) * 100 : 0}%`, background: p.color }} />
          ))}
        </div>
        <ul className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
          {parts.map((p) => (
            <li key={p.key} className="flex items-center gap-2">
              <i className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} />
              <span className="flex-1 text-slate-600">{p.label}</span>
              <b className="tabular-nums text-slate-900">{num(p.n)}</b>
            </li>
          ))}
        </ul>
        {lost > 0 && (
          <div className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
            <b>{inrC(lost)}</b> of cart value was lost in failed or timed-out payments.
          </div>
        )}
      </div>
    </div>
  );
}

export function ChannelsTab({ data, channel, open }: TabProps) {
  const { channels, monthly, paymentModes } = data;
  const fts = channels.FTS;
  const ftw = channels.FTW;
  const total = fts.sales + ftw.sales || 1;
  const overlap = channels.customerOverlap;
  const overlapTotal = overlap.onlyFts + overlap.onlyFtw + overlap.both || 1;

  const weekdayRows = WEEK_ORDER.map((i) => ({ day: WEEKDAY_SHORT[i], FTS: data.weekday[i].fts, FTW: data.weekday[i].ftw }));
  const hourRows = data.hourly.map((h: any) => ({ label: hourShort(h.hour), FTS: h.fts, FTW: h.ftw }));
  const monthRows = monthly.map((m: any) => ({ label: monthLabel(m.month), FTS: m.ftsSales, FTW: m.ftwSales, newFts: m.newFts, newFtw: m.newFtw }));

  return (
    <div className="space-y-5">
      {channel !== "ALL" && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          You are viewing {channel === "FTS" ? "POS / team" : "Storefront"} only. Switch the channel selector at the top to <b className="mx-1">All</b> to compare both sales channels.
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 shadow-sm sm:text-sm">
        <b style={{ color: FTS_COLOR }}>POS / team</b> = orders entered in the FishKaata admin system (including counter orders; stored with the <code className="rounded bg-slate-100 px-1">FTS</code> prefix).
        {" "}<b style={{ color: FTW_COLOR }}>Storefront</b> = orders customers place themselves on the website / app (stored with the <code className="rounded bg-slate-100 px-1">FTW</code> prefix).
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <ChannelCard code="FTS" title="Team orders" tagline="Phone, WhatsApp, store and admin panel" color={FTS_COLOR}
          icon={<Store className="h-5 w-5" />} d={fts} share={Math.round((fts.sales / total) * 100)} open={open} />
        <ChannelCard code="FTW" title="Website / app orders" tagline="Customers ordering on their own" color={FTW_COLOR}
          icon={<Globe className="h-5 w-5" />} d={ftw} share={Math.round((ftw.sales / total) * 100)} open={open} />
      </div>

      <Card title="Channel comparison" subtitle="Longer bar and bold number win; for cancel rate, lower is better">
        <div className="space-y-3.5">
          <div className="grid grid-cols-[1fr_92px_1fr] gap-2 text-xs font-bold sm:grid-cols-[1fr_130px_1fr]">
            <div className="text-right" style={{ color: FTS_COLOR }}>FTS</div><div />
            <div style={{ color: FTW_COLOR }}>FTW</div>
          </div>
          <VersusRow label="Revenue" a={fts.sales} b={ftw.sales} fmt={inrC} />
          <VersusRow label="Orders" a={fts.orders} b={ftw.orders} fmt={numC} />
          <VersusRow label="Customers" a={fts.customers} b={ftw.customers} fmt={numC} />
          <VersusRow label="Avg order" a={fts.aov} b={ftw.aov} fmt={inr} />
          <VersusRow label="Items / order" a={fts.avgItemsPerOrder} b={ftw.avgItemsPerOrder} fmt={num} />
          <VersusRow label="Cancel rate" a={fts.cancelRate} b={ftw.cancelRate} fmt={(v) => `${v}%`} lowerBetter />
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="Revenue by month" subtitle="Blue = FTS, orange = FTW">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={monthRows} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
                <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
                <YAxis tick={axis} tickLine={false} axisLine={false} tickFormatter={inrC} width={58} />
                <Tooltip formatter={(v: any, n: any) => [inr(Number(v)), n]} cursor={{ fill: "#F1F5F9" }} />
                <Bar dataKey="FTS" fill={FTS_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="FTW" fill={FTW_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="New customers each month" subtitle="Counted on the channel of their very first order">
          <div className="h-64">
            <ResponsiveContainer>
              <BarChart data={monthRows} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
                <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
                <YAxis tick={axis} tickLine={false} axisLine={false} width={40} />
                <Tooltip cursor={{ fill: "#F1F5F9" }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="newFts" name="Joined via FTS" stackId="n" fill={FTS_COLOR} isAnimationActive={false} />
                <Bar dataKey="newFtw" name="Joined via FTW" stackId="n" fill={FTW_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="Which weekday does each channel get orders?">
          <div className="h-60">
            <ResponsiveContainer>
              <BarChart data={weekdayRows} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
                <XAxis dataKey="day" tick={axis} tickLine={false} axisLine={false} />
                <YAxis tick={axis} tickLine={false} axisLine={false} width={40} />
                <Tooltip cursor={{ fill: "#F1F5F9" }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="FTS" fill={FTS_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="FTW" fill={FTW_COLOR} radius={[4, 4, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
        <Card title="What time of day does each channel get orders?">
          <div className="h-60">
            <ResponsiveContainer>
              <AreaChart data={hourRows} margin={{ left: 0, right: 8, top: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF2F6" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#94A3B8" }} tickLine={false} axisLine={false} interval={2} />
                <YAxis tick={axis} tickLine={false} axisLine={false} width={40} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Area type="monotone" dataKey="FTS" stroke={FTS_COLOR} fill={FTS_COLOR} fillOpacity={0.25} isAnimationActive={false} />
                <Area type="monotone" dataKey="FTW" stroke={FTW_COLOR} fill={FTW_COLOR} fillOpacity={0.3} isAnimationActive={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card title="How each channel's customers pay" subtitle="Number of orders by payment mode">
          <div className="space-y-4">
            {paymentModes.slice(0, 5).map((p: any) => (
              <div key={p.mode}>
                <div className="mb-1 text-xs font-semibold text-slate-700">{p.mode}</div>
                <SplitBar a={p.fts} b={p.ftw} format={num} />
              </div>
            ))}
          </div>
        </Card>

        <Card title="Do customers use both?" subtitle="People who ordered in this selection">
          <div className="space-y-4">
            <div className="flex h-5 overflow-hidden rounded-full bg-slate-100">
              <div style={{ width: `${(overlap.onlyFts / overlapTotal) * 100}%`, background: FTS_COLOR }} title={`Only FTS: ${overlap.onlyFts}`} />
              <div style={{ width: `${(overlap.both / overlapTotal) * 100}%`, background: "#8B5CF6" }} title={`Both: ${overlap.both}`} />
              <div style={{ width: `${(overlap.onlyFtw / overlapTotal) * 100}%`, background: FTW_COLOR }} title={`Only FTW: ${overlap.onlyFtw}`} />
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl p-2.5" style={{ background: `${FTS_COLOR}12` }}>
                <div className="text-xl font-bold" style={{ color: FTS_COLOR }}>{num(overlap.onlyFts)}</div>
                <div className="text-[11px] text-slate-500">Only FTS</div>
              </div>
              <div className="rounded-xl bg-violet-50 p-2.5">
                <div className="text-xl font-bold text-violet-600">{num(overlap.both)}</div>
                <div className="text-[11px] text-slate-500">Both</div>
              </div>
              <div className="rounded-xl p-2.5" style={{ background: `${FTW_COLOR}12` }}>
                <div className="text-xl font-bold" style={{ color: FTW_COLOR }}>{num(overlap.onlyFtw)}</div>
                <div className="text-[11px] text-slate-500">Only FTW</div>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              {Math.round((overlap.both / overlapTotal) * 100)}% of customers have ordered through both channels.
            </p>
          </div>
        </Card>

        {channels.ftwFunnel ? (
          <Card title="Website payment success" subtitle="Every FTW checkout, including ones that never completed">
            <Funnel f={channels.ftwFunnel} />
          </Card>
        ) : (
          <Card title="Website payment success">
            <p className="py-6 text-center text-sm text-slate-400">Not available while an FTS-only, product or category filter is applied.</p>
          </Card>
        )}
      </div>
    </div>
  );
}
