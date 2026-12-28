import { useState, type ReactNode } from "react";
import { ResponsiveContainer, AreaChart, Area, PieChart, Pie, Cell, Tooltip } from "recharts";
import { TrendingUp, TrendingDown, Minus } from "lucide-react";
import { FTS_COLOR, FTW_COLOR, PALETTE, GOOD, BAD, hexToRgb, initials } from "./format";

/* ─────────────────────────── Containers ─────────────────────────── */

export function Card({
  title, subtitle, right, children, className = "", bodyClassName = "",
}: {
  title?: ReactNode; subtitle?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; bodyClassName?: string;
}) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white shadow-sm ${className}`}>
      {(title || right) && (
        <header className="flex items-start justify-between gap-3 px-5 pt-4">
          <div className="min-w-0">
            {title && <h3 className="text-[15px] font-semibold text-[#162B4D]">{title}</h3>}
            {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
          </div>
          {right && <div className="shrink-0">{right}</div>}
        </header>
      )}
      <div className={`px-5 pb-5 ${title || right ? "pt-3" : "pt-5"} ${bodyClassName}`}>{children}</div>
    </section>
  );
}

export function Pill({ children, color = "#64748B", solid = false }: { children: ReactNode; color?: string; solid?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold"
      style={solid ? { background: color, color: "#fff" } : { background: `${color}1A`, color }}
    >
      {children}
    </span>
  );
}

export function ChannelTag({ channel }: { channel: "FTS" | "FTW" | string }) {
  const color = channel === "FTW" ? FTW_COLOR : FTS_COLOR;
  return <Pill color={color}>{channel}</Pill>;
}

export function Segmented<T extends string>({
  value, onChange, options, className = "",
}: {
  value: T; onChange: (v: NoInfer<T>) => void; options: { value: NoInfer<T>; label: ReactNode; color?: string }[]; className?: string;
}) {
  return (
    <div className={`inline-flex rounded-xl bg-slate-100 p-1 ${className}`}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              active ? "bg-white text-[#162B4D] shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {o.color && <span className="h-2 w-2 rounded-full" style={{ background: o.color }} />}
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Empty({ text = "No data for this selection" }: { text?: string }) {
  return <div className="flex h-28 items-center justify-center text-sm text-slate-400">{text}</div>;
}

/* ─────────────────────────── KPI ─────────────────────────── */

export function DeltaPill({ value }: { value: number | null | undefined }) {
  if (value == null) return null;
  const flat = Math.abs(value) < 0.05;
  const up = value > 0;
  const Icon = flat ? Minus : up ? TrendingUp : TrendingDown;
  const color = flat ? "#64748B" : up ? GOOD : BAD;
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold" style={{ background: `${color}1A`, color }}>
      <Icon className="h-3 w-3" />
      {up ? "+" : ""}{value}%
    </span>
  );
}

export function Spark({ data, color, height = 44 }: { data: number[]; color: string; height?: number }) {
  if (!data || data.length < 2) return <div style={{ height }} />;
  const id = `sp${color.replace("#", "")}`;
  return (
    <div style={{ height }} className="-mx-1">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data.map((y, i) => ({ i, y }))} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area type="monotone" dataKey="y" stroke={color} strokeWidth={2} fill={`url(#${id})`} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Kpi({
  label, value, icon, color = "#2563EB", delta, caption, spark,
}: {
  label: string; value: ReactNode; icon: ReactNode; color?: string; delta?: number | null; caption?: ReactNode; spark?: number[];
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">{label}</span>
        <span className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ background: `${color}15`, color }}>{icon}</span>
      </div>
      <div className="mt-2 text-[26px] font-bold leading-none text-[#162B4D]">{value}</div>
      <div className="mt-2 flex min-h-[20px] items-center gap-2 text-xs text-slate-500">
        {delta != null && <DeltaPill value={delta} />}
        {caption}
      </div>
      {spark && <Spark data={spark} color={color} />}
    </div>
  );
}

/* ─────────────────────────── Charts ─────────────────────────── */

export function Donut({
  data, format, center, height = 190, legendRows = 8,
}: {
  data: { name: string; value: number; color?: string }[];
  format: (v: number) => string;
  center?: { label: string; value: string };
  height?: number;
  legendRows?: number;
}) {
  const rows = data.filter((d) => d.value > 0);
  const total = rows.reduce((s, d) => s + d.value, 0);
  if (!rows.length) return <Empty />;
  const colored = rows.map((d, i) => ({ ...d, color: d.color || PALETTE[i % PALETTE.length] }));
  return (
    <div className="flex flex-col items-center gap-3 sm:flex-row">
      <div className="relative shrink-0" style={{ width: height, height }}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={colored} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="92%" paddingAngle={1.5} stroke="none" isAnimationActive={false}>
              {colored.map((d, i) => <Cell key={i} fill={d.color} />)}
            </Pie>
            <Tooltip formatter={(v: any, n: any) => [format(Number(v)), n]} />
          </PieChart>
        </ResponsiveContainer>
        {center && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <div className="text-lg font-bold leading-tight text-[#162B4D]">{center.value}</div>
            <div className="text-[10px] uppercase tracking-wide text-slate-400">{center.label}</div>
          </div>
        )}
      </div>
      <ul className="w-full min-w-0 flex-1 space-y-1.5">
        {colored.slice(0, legendRows).map((d) => (
          <li key={d.name} className="flex items-center gap-2 text-xs">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: d.color }} />
            <span className="min-w-0 flex-1 truncate text-slate-700">{d.name}</span>
            <span className="font-semibold tabular-nums text-slate-900">{format(d.value)}</span>
            <span className="w-10 text-right tabular-nums text-slate-400">{total ? Math.round((d.value / total) * 100) : 0}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Thumb({ src, name, size = 36 }: { src?: string; name: string; size?: number }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span
        className="flex shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-bold text-slate-400"
        style={{ width: size, height: size }}
      >
        {name?.[0]?.toUpperCase() ?? "?"}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="shrink-0 rounded-lg bg-slate-100 object-cover"
      style={{ width: size, height: size }}
    />
  );
}

export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  let hash = 0;
  for (const ch of name || "?") hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  const color = PALETTE[hash % PALETTE.length];
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-full font-bold text-white"
      style={{ width: size, height: size, background: color, fontSize: size * 0.38 }}
    >
      {initials(name)}
    </span>
  );
}

export interface BarItem {
  key: string;
  label: ReactNode;
  value: number;
  display: ReactNode;
  sub?: ReactNode;
  image?: { src?: string; name: string };
  avatar?: string;
  color?: string;
  right?: ReactNode;
  onClick?: () => void;
}

/** Horizontal leaderboard bars — the visual workhorse for rankings. */
export function BarList({ items, color = FTS_COLOR, empty }: { items: BarItem[]; color?: string; empty?: string }) {
  if (!items.length) return <Empty text={empty} />;
  const max = Math.max(...items.map((i) => i.value), 1);
  return (
    <ul className="space-y-2.5">
      {items.map((it, idx) => {
        const Row: any = it.onClick ? "button" : "div";
        return (
          <li key={it.key}>
            <Row
              type={it.onClick ? "button" : undefined}
              onClick={it.onClick}
              className={`flex w-full items-center gap-3 text-left ${it.onClick ? "rounded-lg transition hover:bg-slate-50" : ""}`}
            >
              <span className="w-5 shrink-0 text-center text-xs font-bold text-slate-300">{idx + 1}</span>
              {it.image && <Thumb src={it.image.src} name={it.image.name} />}
              {it.avatar && <Avatar name={it.avatar} size={32} />}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="line-clamp-2 break-words text-[13px] font-medium leading-snug text-slate-800" title={typeof it.label === "string" ? it.label : undefined}>{it.label}</span>
                  <span className="shrink-0 text-[13px] font-bold tabular-nums text-[#162B4D]">{it.display}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full" style={{ width: `${Math.max(2, (it.value / max) * 100)}%`, background: it.color || color }} />
                </div>
                {it.sub && <div className="mt-0.5 text-[11px] text-slate-400">{it.sub}</div>}
              </div>
              {it.right}
            </Row>
          </li>
        );
      })}
    </ul>
  );
}

/** Two-segment proportion bar (e.g. FTS vs FTW share). */
export function SplitBar({
  a, b, aLabel = "FTS", bLabel = "FTW", aColor = FTS_COLOR, bColor = FTW_COLOR, format,
}: {
  a: number; b: number; aLabel?: string; bLabel?: string; aColor?: string; bColor?: string; format: (v: number) => string;
}) {
  const total = a + b;
  const ap = total ? (a / total) * 100 : 50;
  return (
    <div>
      <div className="flex h-3 overflow-hidden rounded-full bg-slate-100">
        <div style={{ width: `${ap}%`, background: aColor }} />
        <div style={{ width: `${100 - ap}%`, background: bColor }} />
      </div>
      <div className="mt-1.5 flex justify-between text-xs">
        <span className="font-semibold" style={{ color: aColor }}>{aLabel} · {format(a)} <span className="text-slate-400">({total ? Math.round(ap) : 0}%)</span></span>
        <span className="font-semibold" style={{ color: bColor }}>{bLabel} · {format(b)} <span className="text-slate-400">({total ? Math.round(100 - ap) : 0}%)</span></span>
      </div>
    </div>
  );
}

/** Colour-intensity grid: weekday × hour, product × weekday, category × daypart… */
export function Heatmap({
  rowLabels, colLabels, values, color = FTS_COLOR, normalize = "global", showValues = true,
  rowRight, cellTitle, labelWidth = 120, format = (v: number) => String(Math.round(v)), cellHeight = 30,
}: {
  rowLabels: ReactNode[]; colLabels: string[]; values: number[][]; color?: string; normalize?: "global" | "row";
  showValues?: boolean; rowRight?: (rowIndex: number) => ReactNode; cellTitle?: (r: number, c: number, v: number) => string;
  labelWidth?: number; format?: (v: number) => string; cellHeight?: number;
}) {
  const [r, g, b] = hexToRgb(color);
  const globalMax = Math.max(1, ...values.flat());
  const hasRight = !!rowRight;
  return (
    <div className="overflow-x-auto">
      <div
        className="grid items-center gap-[3px]"
        style={{
          minWidth: Math.max(320, labelWidth + colLabels.length * (showValues ? 40 : 18)),
          gridTemplateColumns: `${labelWidth}px repeat(${colLabels.length}, minmax(0, 1fr))${hasRight ? " auto" : ""}`,
        }}
      >
        <div />
        {colLabels.map((c, i) => (
          <div key={i} className="truncate text-center text-[10px] font-medium text-slate-400">{c}</div>
        ))}
        {hasRight && <div />}
        {values.map((row, ri) => {
          const max = normalize === "row" ? Math.max(1, ...row) : globalMax;
          const best = row.indexOf(Math.max(...row));
          return (
            <FragmentRow key={ri}>
              <div className="line-clamp-2 break-words pr-2 text-[11px] font-medium leading-tight text-slate-700" title={typeof rowLabels[ri] === "string" ? (rowLabels[ri] as string) : undefined}>{rowLabels[ri]}</div>
              {row.map((v, ci) => {
                const ratio = v / max;
                const alpha = v > 0 ? 0.08 + 0.92 * Math.pow(ratio, 0.85) : 0;
                const isBest = normalize === "row" && ci === best && v > 0;
                return (
                  <div
                    key={ci}
                    title={cellTitle ? cellTitle(ri, ci, v) : `${rowLabels[ri]} · ${colLabels[ci]}: ${format(v)}`}
                    className={`flex items-center justify-center rounded-[5px] text-[10px] font-semibold ${isBest ? "ring-2 ring-offset-1" : ""}`}
                    style={{
                      height: cellHeight,
                      background: v > 0 ? `rgba(${r},${g},${b},${alpha})` : "#F1F5F9",
                      color: alpha > 0.5 ? "#fff" : "#475569",
                      ["--tw-ring-color" as any]: color,
                    }}
                  >
                    {showValues && v > 0 ? format(v) : ""}
                  </div>
                );
              })}
              {hasRight && <div className="pl-2">{rowRight!(ri)}</div>}
            </FragmentRow>
          );
        })}
      </div>
    </div>
  );
}

function FragmentRow({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

/** Circular progress ring. */
export function Ring({ value, size = 84, color = GOOD, label }: { value: number; size?: number; color?: string; label?: ReactNode }) {
  const pct = Math.max(0, Math.min(100, value));
  const r = (size - 12) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#E2E8F0" strokeWidth={9} />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={9} strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * c} ${c}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-base font-bold text-[#162B4D]">{Math.round(pct)}%</span>
        {label && <span className="text-[9px] uppercase tracking-wide text-slate-400">{label}</span>}
      </div>
    </div>
  );
}

/** Small "big number" tile used for highlights. */
export function Highlight({
  icon, label, value, caption, color = "#2563EB",
}: { icon: ReactNode; label: string; value: ReactNode; caption?: ReactNode; color?: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-sm">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl" style={{ background: `${color}15`, color }}>{icon}</span>
      <div className="min-w-0">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{label}</div>
        <div className="truncate text-[17px] font-bold leading-tight text-[#162B4D]">{value}</div>
        {caption && <div className="truncate text-[11px] text-slate-500">{caption}</div>}
      </div>
    </div>
  );
}
