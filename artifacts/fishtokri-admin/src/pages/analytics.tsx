import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient, keepPreviousData } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import {
  BarChart3, Loader2, SlidersHorizontal, LayoutDashboard, GitCompare, Clock, Package, Layers, Users, FilterX, Truck, LockKeyhole,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch, setAnalyticsAccess } from "@/lib/api";
import { Segmented } from "@/components/analytics/ui";
import { OverviewTab } from "@/components/analytics/OverviewTab";
import { ChannelsTab } from "@/components/analytics/ChannelsTab";
import { TimingTab } from "@/components/analytics/TimingTab";
import { ProductsTab } from "@/components/analytics/ProductsTab";
import { CategoriesTab } from "@/components/analytics/CategoriesTab";
import { CustomersTab } from "@/components/analytics/CustomersTab";
import { DeliveryTab } from "@/components/analytics/DeliveryTab";
import { DetailDrawer } from "@/components/analytics/DetailDrawer";
import type { Channel, DetailTarget, TabId } from "@/components/analytics/types";
import {
  FTS_COLOR, FTW_COLOR, istDay, istMonth, lastDayOfMonth, monthsBetween, monthLong, shiftMonth, dateLabel,
} from "@/components/analytics/format";

type Period = "all" | "this" | "last" | "month" | "custom";

const TABS: { id: TabId; label: string; icon: LucideIcon }[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "channels", label: "FTS vs FTW", icon: GitCompare },
  { id: "timing", label: "Sales & Timing", icon: Clock },
  { id: "products", label: "Products", icon: Package },
  { id: "categories", label: "Categories", icon: Layers },
  { id: "customers", label: "Customers", icon: Users },
  { id: "delivery", label: "Delivery", icon: Truck },
];

const STATUSES = ["pending", "confirmed", "out_for_delivery", "delivered", "takeaway", "cancelled"];

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-9 whitespace-nowrap rounded-full border px-4 text-xs font-semibold transition ${
        active ? "border-[#162B4D] bg-[#162B4D] text-white shadow-sm" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
      }`}
    >
      {children}
    </button>
  );
}

export default function AnalyticsGate() {
  const [unlocked, setUnlocked] = useState(false);
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    const lock = () => { setAnalyticsAccess(""); setUnlocked(false); setPin(""); queryClient.removeQueries({ queryKey: ["analytics-overview"] }); queryClient.removeQueries({ queryKey: ["analytics-detail"] }); queryClient.removeQueries({ queryKey: ["analytics-options"] }); queryClient.removeQueries({ queryKey: ["analytics-customer-search"] }); };
    window.addEventListener("analytics-locked", lock);
    return () => { window.removeEventListener("analytics-locked", lock); setAnalyticsAccess(""); queryClient.removeQueries({ queryKey: ["analytics-overview"] }); queryClient.removeQueries({ queryKey: ["analytics-detail"] }); queryClient.removeQueries({ queryKey: ["analytics-options"] }); queryClient.removeQueries({ queryKey: ["analytics-customer-search"] }); };
  }, [queryClient]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(pin) || busy) return;
    setBusy(true); setError("");
    try {
      const result = await apiFetch("/api/analytics/unlock", { method: "POST", body: JSON.stringify({ pin }) });
      setAnalyticsAccess(result.accessToken);
      setPin("");
      setUnlocked(true);
    } catch (err) {
      setPin("");
      setError(err instanceof Error ? err.message : "Unable to unlock Business Analytics.");
    } finally { setBusy(false); }
  };

  if (unlocked) return <Analytics />;
  return (
    <div className="flex min-h-full items-center justify-center bg-[#F4F6FA] px-4 py-12" style={{ fontFamily: "Poppins, sans-serif" }}>
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-7 text-center shadow-sm">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#162B4D] text-white"><LockKeyhole className="h-5 w-5" /></div>
        <h1 className="mt-4 text-lg font-bold text-[#162B4D]">Business Analytics</h1>
        <p className="mt-1 text-sm text-slate-500">Enter your six-digit PIN to continue.</p>
        <label htmlFor="analytics-pin" className="sr-only">Six-digit PIN</label>
        <input id="analytics-pin" type="password" inputMode="numeric" autoComplete="off" maxLength={6} value={pin}
          onChange={(e) => { setPin(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }}
          className="mt-6 h-12 w-full rounded-xl border border-slate-300 text-center text-xl tracking-[0.5em] text-[#162B4D] outline-none focus:border-blue-500"
          placeholder="••••••" autoFocus />
        {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
        <Button type="submit" disabled={pin.length !== 6 || busy} className="mt-4 h-11 w-full bg-[#162B4D] hover:bg-[#243e68]">
          {busy ? "Checking…" : "Unlock analytics"}
        </Button>
      </form>
    </div>
  );
}

function Analytics() {
  const now = new Date();
  const today = istDay(now);
  const thisMonth = istMonth(now);

  const [period, setPeriod] = useState<Period>("all");
  const [month, setMonth] = useState(thisMonth);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState(today);
  const [channel, setChannel] = useState<Channel>("ALL");
  const [subHubId, setSubHubId] = useState("");
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [product, setProduct] = useState("");
  const [showMore, setShowMore] = useState(false);
  const [tab, setTab] = useState<TabId>("overview");
  const [stack, setStack] = useState<DetailTarget[]>([]);
  const [systemStart, setSystemStart] = useState("");

  const range = useMemo(() => {
    if (period === "this") return { from: `${thisMonth}-01`, to: today };
    if (period === "last") {
      const prev = shiftMonth(thisMonth, -1);
      return { from: `${prev}-01`, to: lastDayOfMonth(prev) };
    }
    if (period === "month") return { from: `${month}-01`, to: month === thisMonth ? today : lastDayOfMonth(month) };
    if (period === "custom" && customFrom) return { from: customFrom, to: customTo || today };
    return { from: "", to: "" };
  }, [period, month, customFrom, customTo, thisMonth, today]);

  const filterParams = useMemo(() => {
    const p = new URLSearchParams();
    if (range.from) { p.set("from", range.from); p.set("to", range.to); }
    if (channel !== "ALL") p.set("channel", channel);
    if (subHubId) p.set("subHubId", subHubId);
    if (status) p.set("status", status);
    if (category) p.set("category", category);
    if (product) p.set("product", product);
    return p.toString();
  }, [range, channel, subHubId, status, category, product]);

  const { data, isLoading, isFetching, error } = useQuery({
    queryKey: ["analytics-overview", filterParams],
    queryFn: () => apiFetch(`/api/analytics/overview?${filterParams}`),
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });

  const { data: options } = useQuery({
    queryKey: ["analytics-options"],
    queryFn: () => apiFetch("/api/analytics/options"),
    staleTime: 5 * 60_000,
  });
  const { data: subHubsData } = useQuery({
    queryKey: ["all-sub-hubs"],
    queryFn: () => apiFetch("/api/sub-hubs"),
  });
  const subHubs: any[] = subHubsData?.subHubs ?? [];

  useEffect(() => {
    if (data?.meta?.systemStart && !systemStart) setSystemStart(data.meta.systemStart);
  }, [data, systemStart]);

  const monthOptions = useMemo(
    () => (systemStart ? monthsBetween(systemStart.slice(0, 7), thisMonth).reverse() : [thisMonth]),
    [systemStart, thisMonth],
  );

  const categoryOptions: string[] = options?.categories ?? [];
  const productOptions: { key: string; name: string; category: string }[] = useMemo(
    () => (options?.products ?? []).filter((p: any) => !category || p.category === category),
    [options, category],
  );

  const activeFilterCount = [subHubId, status, category, product].filter(Boolean).length + (channel !== "ALL" ? 1 : 0);
  const clearFilters = () => { setChannel("ALL"); setSubHubId(""); setStatus(""); setCategory(""); setProduct(""); };

  const push = (t: DetailTarget) => setStack((s) => [...s, t]);
  const back = () => setStack((s) => s.slice(0, -1));
  const close = () => setStack([]);

  const tabProps = data && !data.empty ? { data, channel, open: push, goTab: setTab } : null;
  const noOrders = data && !data.empty && data.kpis.current.orders === 0 && data.kpis.current.cancelledOrders === 0;

  const periodText = !data?.meta ? "" : data.meta.allTime ? "All time" : "Selected period";
  const rangeText = data?.meta ? `${dateLabel(data.meta.from)} – ${dateLabel(data.meta.to)}` : "";
  const channelText = channel === "ALL" ? "FTS + FTW orders" : channel === "FTS" ? "FTS orders only" : "FTW orders only";

  const sel = "h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 outline-none focus:border-blue-400";
  const headerSlot = document.getElementById("page-header-slot");
  const headerContent = (
    <div className="flex min-w-0 items-center gap-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#162B4D] text-white shadow-sm">
        <BarChart3 className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <h1 className="truncate text-sm font-bold leading-tight text-[#162B4D]">Business Analytics</h1>
        <p className="truncate text-[10px] leading-tight text-slate-500">
          {data?.meta
            ? `${periodText} · ${rangeText} · ${channelText}`
            : "Loading the whole business history…"}
        </p>
      </div>
      {isFetching && <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-slate-400" />}
    </div>
  );

  return (
    <div
      className="-m-4 min-h-[calc(100%+2rem)] bg-[#F4F6FA] p-4 sm:-m-6 sm:min-h-[calc(100%+3rem)] sm:p-6 lg:-m-8 lg:min-h-[calc(100%+4rem)] lg:p-8"
      style={{ fontFamily: "Poppins, sans-serif" }}
    >
      <div className="mx-auto max-w-[1440px] space-y-4">
        {/* Filters */}
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Period</span>
              <Chip active={period === "all"} onClick={() => setPeriod("all")}>All time</Chip>
              <Chip active={period === "this"} onClick={() => setPeriod("this")}>This month</Chip>
              <Chip active={period === "last"} onClick={() => setPeriod("last")}>Last month</Chip>
              <select
                value={period === "month" ? month : ""}
                onChange={(e) => { if (e.target.value) { setMonth(e.target.value); setPeriod("month"); } }}
                className={`h-9 rounded-full border px-3 text-xs font-semibold outline-none ${
                  period === "month" ? "border-[#162B4D] bg-[#162B4D] text-white" : "border-slate-200 bg-white text-slate-600"
                }`}
              >
                <option value="" disabled>Pick a month</option>
                {monthOptions.map((m) => <option key={m} value={m}>{monthLong(m)}</option>)}
              </select>
              <Chip active={period === "custom"} onClick={() => setPeriod("custom")}>Custom range</Chip>
              {period === "custom" && (
                <div className="flex items-center gap-1.5">
                  <input type="date" value={customFrom} min={systemStart || undefined} max={customTo || today} onChange={(e) => setCustomFrom(e.target.value)} className={sel} />
                  <span className="text-xs text-slate-400">to</span>
                  <input type="date" value={customTo} min={customFrom || undefined} max={today} onChange={(e) => setCustomTo(e.target.value)} className={sel} />
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <span className="mr-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">Orders</span>
              <Segmented
                value={channel}
                onChange={setChannel}
                options={[
                  { value: "ALL", label: "All" },
                  { value: "FTS", label: "FTS", color: FTS_COLOR },
                  { value: "FTW", label: "FTW", color: FTW_COLOR },
                ]}
              />
            </div>

            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              className="ml-auto flex h-9 items-center gap-1.5 rounded-full border border-slate-200 px-3.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" /> More filters
              {activeFilterCount > 0 && <span className="rounded-full bg-blue-600 px-1.5 text-[10px] font-bold text-white">{activeFilterCount}</span>}
            </button>
          </div>

          {showMore && (
            <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
              <select value={subHubId} onChange={(e) => setSubHubId(e.target.value)} className={sel}>
                <option value="">All sub hubs</option>
                {subHubs.map((s) => <option key={s._id || s.id} value={s._id || s.id}>{s.name}</option>)}
              </select>
              <select value={status} onChange={(e) => setStatus(e.target.value)} className={sel}>
                <option value="">All statuses</option>
                {STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
              </select>
              <select value={category} onChange={(e) => { setCategory(e.target.value); setProduct(""); }} className={sel}>
                <option value="">All categories</option>
                {categoryOptions.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <select value={product} onChange={(e) => setProduct(e.target.value)} className={`${sel} max-w-[240px]`}>
                <option value="">All products</option>
                {productOptions.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
              </select>
              {activeFilterCount > 0 && (
                <button type="button" onClick={clearFilters} className="flex h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-red-500 hover:bg-red-50">
                  <FilterX className="h-3.5 w-3.5" /> Clear filters
                </button>
              )}
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`flex items-center gap-2 whitespace-nowrap rounded-xl px-4 py-2.5 text-[13px] font-semibold transition ${
                  active ? "bg-white text-[#162B4D] shadow-sm ring-1 ring-slate-200" : "text-slate-500 hover:bg-white/60 hover:text-slate-800"
                }`}
              >
                <Icon className="h-4 w-4" style={active ? { color: "#2563EB" } : undefined} />
                {t.label}
              </button>
            );
          })}
        </div>

        {isLoading && <div className="flex justify-center py-24"><Loader2 className="h-7 w-7 animate-spin text-slate-400" /></div>}
        {error && <p className="rounded-xl bg-red-50 p-4 text-sm text-red-600">{(error as Error).message}</p>}
        {data?.empty && <p className="py-20 text-center text-slate-400">No sub hubs are assigned to your account.</p>}
        {data?.meta?.truncated && (
          <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-700">
            This selection has more than 60,000 orders, so only the most recent 60,000 were analysed. Pick a shorter period for exact figures.
          </p>
        )}

        {noOrders && tab !== "delivery" && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
            <p className="text-sm text-slate-500">No orders match this period and these filters.</p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setPeriod("all")}>Show all time</Button>
              {activeFilterCount > 0 && <Button size="sm" variant="outline" onClick={clearFilters}>Clear filters</Button>}
            </div>
          </div>
        )}

        {tabProps && (!noOrders || tab === "delivery") && (
          <div className={isFetching ? "opacity-60 transition-opacity" : "transition-opacity"}>
            {tab === "overview" && <OverviewTab {...tabProps} />}
            {tab === "channels" && <ChannelsTab {...tabProps} />}
            {tab === "timing" && <TimingTab {...tabProps} />}
            {tab === "products" && <ProductsTab {...tabProps} />}
            {tab === "categories" && <CategoriesTab {...tabProps} />}
            {tab === "customers" && <CustomersTab {...tabProps} />}
            {tab === "delivery" && <DeliveryTab {...tabProps} />}
            <p className="mt-6 text-center text-[11px] text-slate-400">
              Revenue counts delivered, confirmed, pending and takeaway orders; cancelled orders and failed online payments are excluded. Times are India time.
              Product page views and cart activity are not tracked by the system.
            </p>
          </div>
        )}
      </div>

      {headerSlot && createPortal(headerContent, headerSlot)}
      <DetailDrawer stack={stack} baseParams={filterParams} push={push} back={back} close={close} />
    </div>
  );
}
