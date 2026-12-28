import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, Loader2, Users, Repeat, Wallet, Crown, UserPlus, IndianRupee } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { Card, Segmented, Avatar, Pill, Kpi, BarList, Empty } from "./ui";
import { WeekdayBars } from "./charts";
import {
  FTS_COLOR, FTW_COLOR, WEEKDAY_SHORT, WEEKDAY_LONG, DAYPARTS, inr, inrC, num, daysAgo, dateLabel,
} from "./format";
import { SEGMENT_COLORS, type TabProps, type DetailTarget } from "./types";

export function CustomerSearch({ onPick, autoFocus = false }: { onPick: (t: DetailTarget) => void; autoFocus?: boolean }) {
  const [q, setQ] = useState("");
  const [term, setTerm] = useState("");
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setTerm(q.trim()), 250);
    return () => clearTimeout(t);
  }, [q]);

  const { data, isFetching } = useQuery({
    queryKey: ["analytics-customer-search", term],
    queryFn: () => apiFetch(`/api/analytics/customers/search?q=${encodeURIComponent(term)}`),
    enabled: term.length >= 2,
    staleTime: 30_000,
  });
  const results: any[] = data?.results ?? [];

  return (
    <div className="relative">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          autoFocus={autoFocus}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          placeholder="Search any customer by name or phone number…"
          className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-10 text-sm shadow-sm outline-none focus:border-blue-400"
        />
        {isFetching && <Loader2 className="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin text-slate-400" />}
      </div>
      {focused && term.length >= 2 && (
        <div className="absolute z-30 mt-1.5 max-h-80 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
          {results.length === 0 && !isFetching && <div className="px-3 py-4 text-center text-sm text-slate-400">No customer found</div>}
          {results.map((r) => (
            <button
              key={r.key}
              onMouseDown={(e) => { e.preventDefault(); onPick({ type: "customer", key: r.key, name: r.name }); setQ(""); setTerm(""); }}
              className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50"
            >
              <Avatar name={r.name} size={34} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-slate-800">{r.name}</div>
                <div className="text-[11px] text-slate-400">{r.phone}</div>
              </div>
              <div className="text-right">
                <div className="text-sm font-bold tabular-nums text-[#162B4D]">{r.orders} orders</div>
                <div className="text-[11px] text-slate-400">{inrC(r.spend)}</div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const favDayLabel = (c: any) => (c.favDay >= 0 ? `${WEEKDAY_SHORT[c.favDay]} · ${c.weekday[c.favDay]} of ${c.orders}` : "—");

export function CustomersTab({ data, open }: TabProps) {
  const [mode, setMode] = useState<"spend" | "orders">("spend");
  const cu = data.customers;
  const rows: any[] = mode === "spend" ? cu.top : cu.mostFrequent;
  const maxSpend = Math.max(1, ...rows.map((r) => r.spend));
  const segTotal = cu.segments.reduce((s: number, x: any) => s + x.customers, 0) || 1;
  const freqMax = Math.max(1, ...cu.frequency.map((f: any) => f.customers));
  const peakFav = Math.max(...cu.favDayDistribution);
  const favWinner = peakFav > 0 ? cu.favDayDistribution.indexOf(peakFav) : -1;

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-50 to-white p-4">
        <div className="mb-2 text-sm font-semibold text-[#162B4D]">Look up one customer</div>
        <CustomerSearch onPick={open} />
        <p className="mt-2 text-xs text-slate-500">
          Opens a full profile: favourite weekday, favourite products, which day they buy each product, spend by month and recent orders.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <Kpi label="Customers ordered" value={num(cu.activeInPeriod)} icon={<Users className="h-4 w-4" />} color="#2563EB"
          caption={cu.newInPeriod != null ? `${num(cu.newInPeriod)} new · ${num(cu.returningInPeriod)} returning` : `${num(cu.totalKnown)} ever ordered`} />
        <Kpi label="Repeat rate" value={`${cu.repeatRate}%`} icon={<Repeat className="h-4 w-4" />} color="#10B981"
          caption={`${num(cu.repeatCustomers)} ordered 2+ times`} />
        <Kpi label="Orders / customer" value={num(cu.avgOrdersPerCustomer)} icon={<UserPlus className="h-4 w-4" />} color="#8B5CF6" />
        <Kpi label="Spend / customer" value={inr(cu.avgSpendPerCustomer)} icon={<IndianRupee className="h-4 w-4" />} color="#F97316" />
        <Kpi label="Top 10% share" value={`${cu.topTenSharePct}%`} icon={<Crown className="h-4 w-4" />} color="#EF4444" caption="of revenue from best customers" />
        <Kpi label="Wallet held" value={data.wallet ? inrC(data.wallet.totalBalance) : "—"} icon={<Wallet className="h-4 w-4" />} color="#14B8A6"
          caption={data.wallet ? `${num(data.wallet.customersWithBalance)} of ${num(data.wallet.registered)} customers` : undefined} />
      </div>

      <Card title="Customer health" subtitle="Every customer who has ever ordered, grouped by how recently and how often they buy (all-time)">
        <div className="mb-4 flex h-5 overflow-hidden rounded-full bg-slate-100">
          {cu.segments.map((s: any) => (
            <div key={s.id} title={`${s.label}: ${s.customers}`} style={{ width: `${(s.customers / segTotal) * 100}%`, background: SEGMENT_COLORS[s.id] }} />
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          {cu.segments.map((s: any) => (
            <div key={s.id} className="rounded-xl border border-slate-200 p-3" style={{ borderTop: `3px solid ${SEGMENT_COLORS[s.id]}` }}>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{s.label}</div>
              <div className="mt-1 text-2xl font-bold text-[#162B4D]">{num(s.customers)}</div>
              <div className="text-[11px] text-slate-400">{Math.round((s.customers / segTotal) * 100)}% · {inrC(s.spend)} lifetime</div>
              <div className="mt-1.5 text-[10px] leading-tight text-slate-400">{s.hint}</div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card
          title="Which weekday do customers order on?"
          subtitle="Each customer with 3+ orders counted once, on the weekday they order most"
        >
          <WeekdayBars values={cu.favDayDistribution} color="#8B5CF6" unit="customers" height={230} />
          {favWinner >= 0 && (
            <p className="mt-1 text-center text-xs text-slate-500">
              Most regulars have <b className="text-violet-600">{WEEKDAY_LONG[favWinner]}</b> as their favourite ordering day.
            </p>
          )}
        </Card>
        <Card title="How often do customers order?" subtitle="Customers grouped by number of orders in this selection">
          <ul className="space-y-3">
            {cu.frequency.map((f: any, i: number) => (
              <li key={f.label} className="flex items-center gap-3">
                <span className="w-20 shrink-0 text-xs font-medium text-slate-600">{f.label}</span>
                <div className="h-6 flex-1 overflow-hidden rounded-md bg-slate-100">
                  <div className="flex h-full items-center rounded-md px-2 text-[11px] font-bold text-white" style={{ width: `${Math.max(4, (f.customers / freqMax) * 100)}%`, background: i === 0 ? "#94A3B8" : "#2563EB" }}>
                    {f.customers > freqMax * 0.12 ? num(f.customers) : ""}
                  </div>
                </div>
                {f.customers <= freqMax * 0.12 && <span className="w-10 text-xs font-bold tabular-nums text-slate-700">{num(f.customers)}</span>}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card
        title="Top customers"
        subtitle="Click a customer for their full profile"
        right={<Segmented value={mode} onChange={setMode} options={[{ value: "spend", label: "By spend" }, { value: "orders", label: "By orders" }]} />}
      >
        {rows.length === 0 ? <Empty /> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead>
                <tr className="border-b text-left text-[11px] uppercase tracking-wide text-slate-400">
                  <th className="w-8 py-2 pr-2 font-semibold">#</th>
                  <th className="py-2 pr-3 font-semibold">Customer</th>
                  <th className="py-2 pr-3 text-right font-semibold">Orders</th>
                  <th className="w-44 py-2 pr-3 font-semibold">Spend</th>
                  <th className="py-2 pr-3 font-semibold">Orders most on</th>
                  <th className="py-2 pr-3 font-semibold">Usually in the</th>
                  <th className="py-2 pr-3 font-semibold">Favourite product</th>
                  <th className="py-2 text-right font-semibold">Last order</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c, i) => (
                  <tr key={c.key} onClick={() => open({ type: "customer", key: c.key, name: c.name })} className="cursor-pointer border-b last:border-0 hover:bg-slate-50">
                    <td className="py-2.5 pr-2 text-xs font-bold text-slate-300">{i + 1}</td>
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={c.name} size={34} />
                        <div className="min-w-0">
                          <div className="max-w-[180px] truncate font-semibold text-slate-800">{c.name}</div>
                          <div className="text-[11px] text-slate-400">{c.phone}</div>
                        </div>
                      </div>
                    </td>
                    <td className="py-2.5 pr-3 text-right">
                      <div className="font-bold tabular-nums text-[#162B4D]">{c.orders}</div>
                      <div className="flex justify-end gap-1 text-[10px] font-semibold">
                        {c.fts > 0 && <span style={{ color: FTS_COLOR }}>FTS {c.fts}</span>}
                        {c.ftw > 0 && <span style={{ color: FTW_COLOR }}>FTW {c.ftw}</span>}
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <div className="font-bold tabular-nums text-[#162B4D]">{inr(c.spend)}</div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                        <div className="h-full rounded-full bg-blue-500" style={{ width: `${(c.spend / maxSpend) * 100}%` }} />
                      </div>
                    </td>
                    <td className="py-2.5 pr-3">{c.favDay >= 0 ? <Pill color="#8B5CF6">{favDayLabel(c)}</Pill> : "—"}</td>
                    <td className="py-2.5 pr-3 text-xs text-slate-600">{c.favDaypart >= 0 ? DAYPARTS[c.favDaypart] : "—"}</td>
                    <td className="py-2.5 pr-3">
                      <div className="max-w-[200px] truncate text-xs text-slate-700">{c.topProduct || "—"}</div>
                      <div className="text-[10px] text-slate-400">{c.topCategory}</div>
                    </td>
                    <td className="py-2.5 text-right text-xs text-slate-500">{daysAgo(c.lastOrder)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card
        title="Likely to order again soon"
        subtitle={`Customers whose usual gap between orders has just passed — a reminder message now is most likely to convert (${num(cu.likelyTotal)} found, richest shown first)`}
      >
        {cu.likelyToBuyAgain.length === 0 ? <Empty text="Nobody is due right now" /> : (
          <BarList
            color="#0EA5E9"
            items={cu.likelyToBuyAgain.slice(0, 12).map((c: any) => ({
              key: c.key, label: c.name, avatar: c.name, value: Math.max(1, c.spend), display: inrC(c.spend),
              sub: `${c.phone} · orders every ~${Math.round(c.avgGapDays)} days · last ${daysAgo(c.lastOrder)} (${dateLabel(c.lastOrder)})`,
              right: c.overdueByDays > 0 ? <Pill color="#F59E0B">{c.overdueByDays}d overdue</Pill> : <Pill color="#10B981">due now</Pill>,
              onClick: () => open({ type: "customer", key: c.key, name: c.name }),
            }))}
          />
        )}
      </Card>
    </div>
  );
}
