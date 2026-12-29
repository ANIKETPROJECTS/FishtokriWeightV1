import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { useCustomerDisplay } from "@/hooks/use-customer-display";
import {
  Search, X, RefreshCw, ClipboardList, Clock, CheckCircle2, XCircle,
  Truck, Package, ChevronLeft, ChevronRight, Eye, MapPin,
  Phone, User, UserPlus, SlidersHorizontal, ArrowUpDown, UserCheck,
  ShoppingBag, Building2, AlertCircle, ChevronDown, Check,
  Pencil, Trash2, Plus, Store, Home, Trash, Mail, Calendar, Tag, Ticket, Zap, RotateCcw,
  Wallet, CreditCard, Banknote, Smartphone, Landmark, FileText, Printer, MoreVertical,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { InvoiceModal } from "@/components/InvoiceModal";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle, SheetFooter,
} from "@/components/ui/sheet";
import iconView from "@/assets/icon-view.png";
import iconEdit from "@/assets/icon-edit.png";
import iconDelete from "@/assets/icon-delete.png";
import recycleIcon from "@/assets/recycling-symbol.png";
import iconUser from "@/assets/icon-user.png";
import iconPhoneCall from "@/assets/icon-phone-call.png";
import iconPin from "@/assets/icon-pin.png";
import iconGrocery from "@/assets/icon-grocery.png";
import foodScaleIcon from "@/assets/food-scale.png";
import iconWallet from "@/assets/icon-wallet.png";
import iconMotorbike from "@/assets/icon-motorbike.png";
import iconGroup from "@/assets/icon-group.png";
import iconClipboardCheck from "@/assets/icon-clipboard-check.png";
import { BRAND_COLORS } from "@/lib/brand";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { playOrderAlertOnce } from "@/hooks/use-order-alert";
import { printHtmlWithQZ } from "@/lib/qz-print";
import { useLocation } from "wouter";
import { getCurrentAdminScope } from "@/lib/api";
import { normalizeOrderReference } from "@/lib/order-reference";
import { DayPicker, type Matcher } from "react-day-picker";
import { format } from "date-fns";
import "react-day-picker/style.css";

/**
 * Tinted PNG icon — uses CSS mask-image so the provided black PNG silhouettes
 * can be re-coloured with the brand palette (e.g. #F05B4E).
 */
function MaskIcon({ src, color = BRAND_COLORS.primary, className = "w-4 h-4" }: { src: string; color?: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={`inline-block ${className}`}
      style={{
        backgroundColor: color,
        WebkitMaskImage: `url(${src})`,
        maskImage: `url(${src})`,
        WebkitMaskRepeat: "no-repeat",
        maskRepeat: "no-repeat",
        WebkitMaskPosition: "center",
        maskPosition: "center",
        WebkitMaskSize: "contain",
        maskSize: "contain",
      }}
    />
  );
}

function getToken() {
  return "";
}
function getBase() {
  return import.meta.env.BASE_URL?.replace(/\/$/, "") || "";
}

const POS_CART_DRAFT_KEY = "fishkaata_pos_cart_draft_v1";

type PosSelectedProduct = {
  productId: string;
  name: string;
  price: number;
  unit: string;
  quantity: number;
  isCombo?: boolean;
  partNote?: string;
  partName?: string;
  batchId?: string;
};
type PosOrderItem = { name: string; price: string; quantity: string; unit: string };
type PosScaleEntry = {
  id: string;
  productId: string;
  kg: string;
  grams: string;
  partNote: string;
  partName: string;
  batchId: string;
  price: number;
};
type PosCartDraft = {
  selectedProducts: PosSelectedProduct[];
  orderItems: PosOrderItem[];
  scaleEntries: PosScaleEntry[];
  selectedSuperHubId: string;
  selectedSubHubId: string;
  orderDeliveryType: "delivery" | "takeaway";
  posProductMode: "normal" | "preorder";
  mainPaymentMode: "upi" | "cash" | "card";
  takeawayUnpaid: boolean;
};

function readPosCartDraft(): PosCartDraft | null {
  try {
    const raw = localStorage.getItem(POS_CART_DRAFT_KEY);
    if (!raw) return null;
    const stored = JSON.parse(raw);
    const selectedProducts: PosSelectedProduct[] = (Array.isArray(stored.selectedProducts) ? stored.selectedProducts : [])
      .filter((item: any) =>
        item && typeof item.productId === "string" && typeof item.name === "string" &&
        Number.isFinite(Number(item.quantity)) && Number(item.quantity) > 0,
      )
      .map((item: any) => ({
        productId: item.productId,
        name: item.name,
        price: Number(item.price) || 0,
        unit: String(item.unit ?? ""),
        quantity: Number(item.quantity),
        ...(item.isCombo ? { isCombo: true } : {}),
        ...(typeof item.partNote === "string" ? { partNote: item.partNote } : {}),
        ...(typeof item.partName === "string" ? { partName: item.partName } : {}),
        ...(typeof item.batchId === "string" ? { batchId: item.batchId } : {}),
      }));
    const orderItems: PosOrderItem[] = (Array.isArray(stored.orderItems) ? stored.orderItems : [])
      .filter((item: any) => item && typeof item.name === "string")
      .map((item: any) => ({
        name: item.name,
        price: String(item.price ?? ""),
        quantity: String(item.quantity ?? ""),
        unit: String(item.unit ?? ""),
      }));
    const scaleEntries: PosScaleEntry[] = (Array.isArray(stored.scaleEntries) ? stored.scaleEntries : [])
      .filter((item: any) => item && typeof item.id === "string" && typeof item.productId === "string")
      .map((item: any) => ({
        id: item.id,
        productId: item.productId,
        kg: String(item.kg ?? ""),
        grams: String(item.grams ?? ""),
        partNote: String(item.partNote ?? ""),
        partName: String(item.partName ?? ""),
        batchId: String(item.batchId ?? ""),
        price: Number(item.price) || 0,
      }));
    if (selectedProducts.length === 0 && orderItems.length === 0 && scaleEntries.length === 0) return null;
    return {
      selectedProducts,
      orderItems,
      scaleEntries,
      selectedSuperHubId: typeof stored.selectedSuperHubId === "string" ? stored.selectedSuperHubId : "",
      selectedSubHubId: typeof stored.selectedSubHubId === "string" ? stored.selectedSubHubId : "",
      orderDeliveryType: stored.orderDeliveryType === "delivery" ? "delivery" : "takeaway",
      posProductMode: stored.posProductMode === "preorder" ? "preorder" : "normal",
      mainPaymentMode: ["upi", "cash", "card"].includes(stored.mainPaymentMode) ? stored.mainPaymentMode : "cash",
      takeawayUnpaid: stored.takeawayUnpaid === true,
    };
  } catch {
    return null;
  }
}

function hasPosCartDraft(draft: PosCartDraft | null): draft is PosCartDraft {
  return Boolean(draft && (draft.selectedProducts.length || draft.orderItems.length || draft.scaleEntries.length));
}

// POS edit state can contain hydrated Mongo/React objects from legacy order
// data. Keep request serialization defensive: the API only needs the plain
// fields assembled in the payload, and a circular metadata reference must not
// prevent an otherwise valid order update from being sent.
function stringifyRequestBody(value: unknown): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(value, (_key, nestedValue) => {
    if (nestedValue && typeof nestedValue === "object") {
      if (seen.has(nestedValue)) return undefined;
      seen.add(nestedValue);
    }
    return nestedValue;
  });
}

async function apiFetch(path: string, opts: RequestInit = {}) {
  const res = await fetch(`${getBase()}${path}`, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getToken()}`,
      ...(opts.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message ?? "Request failed");
  }
  return res.json();
}

// ─── STATUS CONFIG ─────────────────────────────────────────────────────────────
const STATUS_CONFIG: Record<string, { label: string; color: string; bg: string; icon: any }> = {
  created:   { label: "Created",   color: "text-amber-600",   bg: "bg-amber-50 border-amber-200",   icon: Clock },
  pending:   { label: "Pending",   color: "text-amber-600",   bg: "bg-amber-50 border-amber-200",   icon: Clock },
  confirmed: { label: "Confirmed", color: "text-blue-600",    bg: "bg-blue-50 border-blue-200",     icon: CheckCircle2 },
  out_for_delivery: { label: "Out for Delivery", color: "text-indigo-600", bg: "bg-indigo-50 border-indigo-200", icon: Truck },
  takeaway:  { label: "Takeaway",  color: "text-emerald-700", bg: "bg-emerald-50 border-emerald-200", icon: ShoppingBag },
  handed_over: { label: "Handed Over", color: "text-emerald-700", bg: "bg-emerald-50 border-emerald-200", icon: CheckCircle2 },
  delivered: { label: "Delivered", color: "text-green-600",   bg: "bg-green-50 border-green-200",   icon: CheckCircle2 },
  cancelled: { label: "Cancelled", color: "text-red-600",     bg: "bg-red-50 border-red-200",       icon: XCircle },
};

const ACTIVE_STATUSES = ["created", "pending", "confirmed", "out_for_delivery"];
const HISTORY_STATUSES = ["delivered", "cancelled"];
const ALL_STATUSES = Object.keys(STATUS_CONFIG);
const ORDER_STATUS_FILTERS = ["takeaway", "cancelled"];

// Takeaway orders are treated as completed and shown in History.
function isHistoryOrder(o: any) {
  return HISTORY_STATUSES.includes(o?.status) || o?.deliveryType === "takeaway";
}

// For takeaway orders that are still in the active flow (pending/confirmed/preparing/out_for_delivery),
// show a single "Takeaway" badge so it's clear there's no delivery involved. Once delivered or cancelled,
// the actual final status is shown.
function displayStatus(status: string, deliveryType?: string, orderType?: string) {
  if (String(orderType ?? "").toLowerCase() === "preorder") {
    if (status === "pending" || status === "confirmed") return "created";
    if (status === "takeaway") return "handed_over";
    return status;
  }
  if (deliveryType === "takeaway" && ACTIVE_STATUSES.includes(status)) return "takeaway";
  return status;
}

function getStatusActionValue(order: any): string {
  const status = String(order?.status ?? "");
  if (String(order?.orderType ?? "").toLowerCase() === "preorder") {
    if (status === "cancelled") return "cancelled";
    if (status === "handed_over" || status === "takeaway") return "handed_over";
    return "created";
  }
  return status === "cancelled" ? "cancelled" : "takeaway";
}

function StatusBadge({ status, deliveryType, orderType }: { status: string; deliveryType?: string; orderType?: string }) {
  const eff = displayStatus(status, deliveryType, orderType);
  const cfg = STATUS_CONFIG[eff] ?? { label: eff, color: "text-gray-600", bg: "bg-gray-50 border-gray-200", icon: Clock };
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${cfg.color} ${cfg.bg}`}>
      <Icon className="w-3 h-3" />
      {cfg.label}
    </span>
  );
}

const SOLID_STATUS_BG: Record<string, string> = {
  created: "bg-amber-500",
  pending: "bg-amber-500",
  confirmed: "bg-blue-600",
  out_for_delivery: "bg-indigo-600",
  takeaway: "bg-emerald-600",
  handed_over: "bg-emerald-600",
  delivered: "bg-green-600",
  cancelled: "bg-red-600",
};

function SolidStatusBadge({ status, deliveryType, orderType }: { status: string; deliveryType?: string; orderType?: string }) {
  const eff = displayStatus(status, deliveryType, orderType);
  const cfg = STATUS_CONFIG[eff] ?? { label: eff };
  const bg = SOLID_STATUS_BG[eff] ?? "bg-gray-500";
  return (
    <span className={`inline-flex items-center text-[11px] font-semibold px-2.5 py-1 rounded-full text-white ${bg}`}>
      {cfg.label}
    </span>
  );
}

/** Returns the composite key used by the payment-mode filter. */
function orderPaymentModeKey(order: any): string {
  const pays: any[] = Array.isArray(order?.payments) ? order.payments : [];
  const modes = pays.map((p: any) => String(p?.mode || "").toLowerCase().trim()).filter(Boolean);
  const hasWallet = modes.includes("wallet");
  const nonWallet = modes.filter(m => m !== "wallet");
  if (hasWallet && nonWallet.length > 0) {
    const other = nonWallet[0];
    if (other === "cash" || other === "cod") return "wallet+cod";
    if (other === "upi") return "wallet+upi";
    if (other === "card") return "wallet+card";
  }
  if (hasWallet) return "wallet";
  const raw = String(order?.paymentMode || modes[0] || "").toLowerCase().trim();
  if (raw === "cash" || raw === "cod" || raw === "") return "cod";
  return raw; // upi | card | etc.
}

function formatTime12(t: string): string {
  const str = String(t).trim();
  // If the string already has an AM/PM suffix (12-hour format), parse and re-format it.
  const ampmMatch = str.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (ampmMatch) {
    const h = parseInt(ampmMatch[1], 10) % 12 || 12;
    return `${h}:${ampmMatch[2]} ${ampmMatch[3].toUpperCase()}`;
  }
  // Otherwise treat as 24-hour format.
  const m = str.match(/(\d{1,2}):(\d{2})/);
  if (!m) return str;
  let h = parseInt(m[1], 10);
  const min = m[2];
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${min} ${ampm}`;
}

function formatTimeSlot(o: any): string | null {
  const start = o?.timeslotStart;
  const end = o?.timeslotEnd;
  if (start && end) return `${formatTime12(start)} to ${formatTime12(end)}`;
  const label = o?.timeslotLabel;
  if (label) {
    const m = String(label).match(/\(([^)]+)\)/);
    if (m) return m[1].replace(/\s*[-–]\s*/, " to ");
    return label;
  }
  return null;
}

function preorderHandoverOpen(order: any): boolean {
  const deliveryDate = String(order?.deliveryDate ?? "").slice(0, 10);
  const start = String(order?.timeslotStart ?? "").trim();
  const match = start.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!deliveryDate || !match) return false;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3]?.toUpperCase();
  if (period === "PM" && hour !== 12) hour += 12;
  if (period === "AM" && hour === 12) hour = 0;
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const today = `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, "0")}-${String(ist.getUTCDate()).padStart(2, "0")}`;
  if (deliveryDate < today) return true;
  return deliveryDate === today && ist.getUTCHours() * 60 + ist.getUTCMinutes() >= hour * 60 + minute;
}

/** Returns today's date as YYYY-MM-DD in IST (UTC+5:30). */
function getTodayIST() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const mo = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}

/** Returns tomorrow's date as YYYY-MM-DD in IST. */
function getTomorrowIST() {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  ist.setUTCDate(ist.getUTCDate() + 1);
  const y = ist.getUTCFullYear();
  const mo = String(ist.getUTCMonth() + 1).padStart(2, "0");
  const d = String(ist.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}

const _DAY_NAMES_DOW = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/**
 * Returns true if the given day-of-week (0=Sun..6=Sat) is "on" in a timeslot's activeDays.
 * Handles both new {day,status}[] format and legacy number[] format.
 * Defaults to true (all days active) when activeDays is missing/empty.
 */
function isDayActive(activeDays: any[], dow: number): boolean {
  if (!Array.isArray(activeDays) || activeDays.length === 0) return true;
  if (typeof activeDays[0] === "object" && activeDays[0] !== null && "day" in activeDays[0]) {
    const dayName = _DAY_NAMES_DOW[dow];
    const entry = (activeDays as { day: string; status: string }[]).find((d) => d.day === dayName);
    return entry ? entry.status === "on" : true;
  }
  // Legacy: number array of active day indices
  return (activeDays as number[]).includes(dow);
}

function isProductAvailableForPreorder(product: any, date: string): boolean {
  let availability = product?.preorderAvailability;
  if (typeof availability === "string") {
    try {
      availability = JSON.parse(availability);
    } catch {
      availability = null;
    }
  }
  if (!availability || typeof availability !== "object") return true;

  const type = String(availability.type ?? "all");
  const usesDateRange = type === "date_range" || type === "date_range_and_weekdays";
  const usesWeekdays = type === "weekdays" || type === "date_range_and_weekdays";

  if (usesDateRange) {
    const startDate = String(availability.startDate ?? "");
    const endDate = String(availability.endDate ?? "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) return false;
    if (date < startDate || date > endDate) return false;
  }

  if (usesWeekdays) {
    const targetDow = /^\d{4}-\d{2}-\d{2}$/.test(date)
      ? new Date(`${date}T00:00:00Z`).getUTCDay()
      : new Date().getDay();
    const weekdays = Array.isArray(availability.weekdays)
      ? availability.weekdays.map(Number)
      : [];
    if (!weekdays.includes(targetDow)) return false;
  }

  return type === "all" || usesDateRange || usesWeekdays;
}

function isProductTimeslotAllowedForPreorder(product: any, date: string, timeslotId: string): boolean {
  let availability = product?.preorderAvailability;
  if (typeof availability === "string") {
    try { availability = JSON.parse(availability); } catch { availability = null; }
  }
  const rules = availability?.timeslotIdsByWeekday;
  if (!rules || typeof rules !== "object" || Array.isArray(rules)) return true;
  const dow = /^\d{4}-\d{2}-\d{2}$/.test(date)
    ? new Date(`${date}T00:00:00Z`).getUTCDay()
    : new Date().getDay();
  const rule = rules[String(dow)];
  return !Array.isArray(rule) || rule.map(String).includes(String(timeslotId));
}

function dateToISODate(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

function isPreorderOnlyProduct(product: any): boolean {
  // `preorderMode` is the current field. Keep legacy aliases so the POS does
  // not silently hide products created by an older admin build.
  const rawMode = product?.preorderMode ??
    product?.preOrderMode ??
    product?.preorderType ??
    product?.salesMode ??
    product?.sales_mode ??
    product?.productType ??
    "";
  const mode = String(
    rawMode,
  ).trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (
    product?.preorderOnly === true ||
    product?.isPreorder === true ||
    product?.preorder === true
  ) {
    return true;
  }
  return [
    "preorder_only",
    "preorderonly",
    "preorder",
    "pre_order",
    "pre_order_only",
    "preorder_product",
  ].includes(mode);
}

function formatDate(d: any) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function formatLifecycleTime(d: any) {
  if (!d) return "—";
  return new Date(d).toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit",
  });
}

function formatDeliveryDate(d: any) {
  if (!d) return "—";
  // deliveryDate is stored as "YYYY-MM-DD" string — parse without timezone shift
  const s = String(d);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const [y, m, day] = s.split("-");
    return `${day} ${["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][Number(m)-1]} ${y}`;
  }
  return new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function formatRupees(n: number) {
  return `₹${Number(n || 0).toLocaleString("en-IN")}`;
}

function getWeightPricing(unit?: string) {
  const normalized = String(unit || "").trim().toLowerCase();
  if (normalized.includes("kg")) return { isWeightBased: true, basisGrams: 1000 };
  const gramMatch = normalized.match(/(\d+(?:\.\d+)?)\s*g/);
  if (gramMatch) return { isWeightBased: true, basisGrams: Number(gramMatch[1]) };
  return { isWeightBased: false, basisGrams: 1 };
}

function isWeightBasedProduct(product: any) {
  return !product?.isCombo && getWeightPricing(product?.unit).isWeightBased;
}

const POS_WEIGHT_OVERAGE_LIMIT_KG = 1;

function formatOrderWeight(weightInKg: number) {
  const grams = Math.round((Number(weightInKg) || 0) * 1000);
  if (grams < 1000) return `${grams} g`;
  return `${Number(weightInKg || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 })} kg`;
}

function orderProductAmount(product: { price: number; unit?: string }, quantity: number) {
  const basis = getWeightPricing(product.unit);
  return basis.isWeightBased
    ? (Number(product.price) || 0) * (Number(quantity) || 0) * (1000 / basis.basisGrams)
    : (Number(product.price) || 0) * (Number(quantity) || 0);
}

function orderProductPriceForApi(product: { price: number; unit?: string }) {
  const basis = getWeightPricing(product.unit);
  return basis.isWeightBased
    ? (Number(product.price) || 0) * (1000 / basis.basisGrams)
    : Number(product.price) || 0;
}

function orderLineAmount(item: any) {
  const basis = getWeightPricing(item?.unit);
  const price = Number(item?.price) || 0;
  const quantity = Number(item?.quantity) || 0;
  return basis.isWeightBased
    ? price * quantity * (1000 / basis.basisGrams)
    : price * (quantity || 1);
}

function orderLineSummary(item: any) {
  const basis = getWeightPricing(item?.unit);
  const price = Number(item?.price) || 0;
  const quantity = Number(item?.quantity) || 0;
  if (basis.isWeightBased) {
    const ratePerKg = price * (1000 / basis.basisGrams);
    return `${formatOrderWeight(quantity)} @ ${formatRupees(ratePerKg)}/kg`;
  }
  return `${quantity || 1} × ${formatRupees(price)}`;
}

function orderTotal(items: any[]) {
  return (items ?? []).reduce((s: number, item: any) => s + orderLineAmount(item), 0);
}

// Returns the final amount payable for an order, honouring any saved
// `total` (which already accounts for coupon discounts and slot charges).
// A saved total of zero is valid, for example when a full discount was
// applied, so only fall back when the field is genuinely absent.
function effectiveOrderTotal(o: any): number {
  if (o?.total !== undefined && o?.total !== null && o?.total !== "") {
    const saved = Number(o.total);
    if (Number.isFinite(saved)) return Math.max(0, saved);
  }
  // Fallback for orders without a stored total: recompute from components.
  // Must mirror the detail-breakdown math so line items and grand total stay consistent.
  const items = Array.isArray(o?.items) ? o.items : [];
  const subtotal = orderTotal(items);
  const discount = Number(o?.discount) || 0;
  const slot = Number(o?.slotCharge) || 0;
  const delivery = Number(o?.deliveryCharge) || 0;
  const instant = Number(o?.instantDeliveryCharge) || 0;
  return Math.max(0, subtotal - discount + slot + delivery + instant);
}

function formatOrderId(o: any, dailySeq?: number): string {
  const d = o?.createdAt ? new Date(o.createdAt) : null;
  const datePart = d
    ? `${String(d.getDate()).padStart(2, "0")}${String(d.getMonth() + 1).padStart(2, "0")}${d.getFullYear()}`
    : "00000000";
  const seqStr = dailySeq != null ? String(dailySeq).padStart(2, "0") : "??";
  return `#FTS${datePart}${seqStr}`;
}

function displayOrderId(rawOrderId: unknown, order: any, dailySeq?: number): string {
  const raw = String(rawOrderId ?? "").trim();
  if (raw) return normalizeOrderReference(raw, order);
  return raw || formatOrderId(order, dailySeq);
}

function numberToWords(n: number): string {
  const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  function helper(x: number): string {
    if (x < 20) return ones[x];
    if (x < 100) return tens[Math.floor(x / 10)] + (x % 10 ? " " + ones[x % 10] : "");
    if (x < 1000) return ones[Math.floor(x / 100)] + " Hundred" + (x % 100 ? " " + helper(x % 100) : "");
    if (x < 100000) return helper(Math.floor(x / 1000)) + " Thousand" + (x % 1000 ? " " + helper(x % 1000) : "");
    if (x < 10000000) return helper(Math.floor(x / 100000)) + " Lakh" + (x % 100000 ? " " + helper(x % 100000) : "");
    return helper(Math.floor(x / 10000000)) + " Crore" + (x % 10000000 ? " " + helper(x % 10000000) : "");
  }
  const int = Math.floor(Math.abs(n));
  const dec = Math.round((Math.abs(n) - int) * 100);
  if (int === 0 && dec === 0) return "Zero Rupees";
  let result = int > 0 ? helper(int) + " Rupees" : "";
  if (dec > 0) result += (result ? " and " : "") + helper(dec) + " Paise";
  return result;
}


// ─── ADDRESS LABEL AUTO-NUMBERING ─────────────────────────────────────────────
function resolveAddressLabel(baseLabel: string, existingAddresses: any[]): string {
  const normalize = (lbl: string) => (lbl || "").replace(/\s+\d+$/, "").trim().toLowerCase();
  const base = normalize(baseLabel);
  const count = existingAddresses.filter((a) => normalize(a.label || "") === base).length;
  if (count === 0) return baseLabel;
  return `${baseLabel} ${count + 1}`;
}

function buildDisplayLabels(addresses: any[]): string[] {
  const normalize = (lbl: string) => (lbl || "").replace(/\s+\d+$/, "").trim().toLowerCase();
  const totalCounts: Record<string, number> = {};
  for (const a of addresses) {
    const raw = a?.label || "";
    const key = normalize(raw);
    totalCounts[key] = (totalCounts[key] ?? 0) + 1;
  }
  const seen: Record<string, number> = {};
  return addresses.map((a) => {
    const raw = (a?.label || "").replace(/\s+\d+$/, "").trim() || "Address";
    const key = normalize(raw);
    seen[key] = (seen[key] ?? 0) + 1;
    if (totalCounts[key] <= 1) return raw;
    return seen[key] === 1 ? raw : `${raw} ${seen[key]}`;
  });
}

// ─── ADDRESS FORMATTING ───────────────────────────────────────────────────────
function getAddressFields(a: any) {
  if (!a) return null;
  return {
    label: a.label || a.type || "",
    contactName: a.name || a.contactName || "",
    phone: a.phone || a.contactPhone || a.mobile || "",
    houseNo: a.houseNo || a.flatNo || a.house || a.apartment || "",
    building: a.building || a.buildingName || a.society || "",
    street: a.street || a.streetName || a.road || a.addressLine1 || "",
    area: a.area || a.locality || a.neighbourhood || "",
    landmark: a.landmark || "",
    city: a.city || "",
    state: a.state || "",
    pincode: a.pincode || a.zipCode || a.zip || "",
    instructions: a.instructions || a.deliveryInstructions || "",
    isDefault: !!a.isDefault,
  };
}

function formatAddressLines(a: any): string[] {
  const f = getAddressFields(a);
  if (!f) return [];
  const lines = [
    [f.houseNo, f.building].filter(Boolean).join(", "),
    [f.street, f.area].filter(Boolean).join(", "),
    f.landmark ? `Landmark: ${f.landmark}` : "",
    [f.city, f.state, f.pincode].filter(Boolean).join(", "),
  ].filter(Boolean);
  // Fallbacks for legacy short-form addresses
  if (lines.length === 0) {
    const legacy = a?.address || a?.line1 || a?.fullAddress || "";
    if (legacy) lines.push(legacy);
    if (f.area && !legacy.includes(f.area)) lines.push(f.area);
  }
  return lines;
}

function formatAddressOneLine(a: any): string {
  return formatAddressLines(a).join(" · ");
}

function addMinutesToTimeStr(timeStr: string, mins: number): string {
  if (!mins || !timeStr) return timeStr;
  const match = timeStr.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (!match) return timeStr;
  const [, hStr, mStr, period] = match;
  let h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (period.toUpperCase() === "PM" && h !== 12) h += 12;
  if (period.toUpperCase() === "AM" && h === 12) h = 0;
  const total = h * 60 + m + mins;
  const newH = Math.floor(total / 60) % 24;
  const newM = total % 60;
  const newPeriod = newH >= 12 ? "PM" : "AM";
  const displayH = newH === 0 ? 12 : newH > 12 ? newH - 12 : newH;
  return `${displayH}:${String(newM).padStart(2, "0")} ${newPeriod}`;
}

// ─── FILTER DELIVERY PERSONS BY HUB ───────────────────────────────────────────
function getDeliveryPersonsForOrder(order: any, allPersons: any[]) {
  const orderSuperIds: string[] = [
    ...(Array.isArray(order.superHubIds) ? order.superHubIds : []),
    ...(order.superHubId ? [String(order.superHubId)] : []),
  ].map(String).filter(Boolean);

  const orderSubIds: string[] = [
    ...(Array.isArray(order.subHubIds) ? order.subHubIds : []),
    ...(order.subHubId ? [String(order.subHubId)] : []),
  ].map(String).filter(Boolean);

  if (orderSuperIds.length === 0 && orderSubIds.length === 0) {
    return { persons: allPersons, filtered: false };
  }

  const matched = allPersons.filter((p) => {
    const pSuperIds = (p.superHubIds ?? []).map(String);
    const pSubIds = (p.subHubIds ?? []).map(String);
    const matchesSuper = orderSuperIds.some((id) => pSuperIds.includes(id) || String(p.superHubId) === id);
    const matchesSub = orderSubIds.some((id) => pSubIds.includes(id) || String(p.subHubId) === id);
    return matchesSuper || matchesSub;
  });

  return { persons: matched, filtered: true };
}

// ─── HUB BADGE ─────────────────────────────────────────────────────────────────
function HubBadge({ person }: { person: any }) {
  const hubs = [
    ...(person.superHubNames ?? (person.superHubName ? [person.superHubName] : [])),
    ...(person.subHubNames ?? (person.subHubName ? [person.subHubName] : [])),
  ].filter(Boolean);

  if (hubs.length === 0) return null;
  return (
    <span className="inline-flex items-center gap-0.5 text-[9px] font-semibold text-blue-600 bg-blue-50 border border-blue-100 px-1.5 py-0.5 rounded-full">
      <Building2 className="w-2.5 h-2.5" />
      {hubs[0]}{hubs.length > 1 ? ` +${hubs.length - 1}` : ""}
    </span>
  );
}

// ─── INLINE DELIVERY ASSIGN ───────────────────────────────────────────────────
function InlineDeliverySelect({
  order,
  persons,
  saving,
  onAssign,
}: {
  order: any;
  persons: any[];
  saving: boolean;
  onAssign: (orderId: string, personId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const { persons: filtered, filtered: isFiltered } = getDeliveryPersonsForOrder(order, persons);
  const assigned = order.assignedDeliveryPersonId;
  const assignedName = order.assignedDeliveryPersonName;

  if (saving) {
    return (
      <div className="flex items-center gap-2 px-2 py-1.5">
        <div className="w-4 h-4 rounded-full border-2 border-orange-300 border-t-orange-600 animate-spin" />
        <span className="text-[11px] text-gray-400">Saving…</span>
      </div>
    );
  }

  // Porter/express orders show the Porter badge unless a real person is already
  // assigned as a fallback (in which case treat it like a normal dropdown).
  const isExpressOrder = !!order.isExpress || order.scheduleType === "express";
  const isPorterAssigned = assigned === "porter_delivery";
  const hasRealPerson = !!assigned && !isPorterAssigned;
  const isPorterLocked = isPorterAssigned || (isExpressOrder && !hasRealPerson);
  if (isPorterLocked) {
    return (
      <div className="flex items-center gap-1.5 rounded-full border border-orange-300 bg-orange-50 px-3 py-1 max-w-[130px]">
        <span className="text-xs font-semibold text-orange-700 truncate">Porter Deliv.</span>
      </div>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          className="flex items-center gap-2 rounded-full border border-black bg-white px-3 py-1 text-xs font-medium text-black w-full max-w-[130px] hover:bg-gray-50"
        >
          <span className="flex-1 text-left truncate leading-tight">
            {assigned ? assignedName || "Assigned" : "Unassigned"}
          </span>
          <ChevronDown className={`w-3 h-3 flex-shrink-0 text-black transition-transform ${open ? "rotate-180" : ""}`} />
        </button>
      </PopoverTrigger>
      <PopoverContent className="p-0 w-64 shadow-md border border-gray-200 rounded-md overflow-hidden bg-white" align="start" sideOffset={6}>
        {/* Header */}
        <div className="px-3 py-2 border-b border-gray-200">
          <p className="text-[11px] font-semibold text-black uppercase tracking-wide">Assign Delivery Partner</p>
        </div>

        {/* Options list */}
        <div className="max-h-56 overflow-y-auto py-1">
          {/* Unassign option */}
          <button
            onClick={() => { onAssign(String(order._id), ""); setOpen(false); }}
            className="w-full flex items-center px-3 py-2 hover:bg-gray-50 transition-colors text-left"
          >
            <span className="text-xs font-medium text-black">Remove assignment</span>
            {!assigned && <Check className="w-3 h-3 text-black ml-auto" />}
          </button>

          {/* Divider */}
          <div className="mx-3 my-1 border-t border-gray-200" />

          {filtered.length === 0 ? (
            <div className="px-3 py-3 text-center">
              <p className="text-[11px] text-black">No partners for this hub</p>
            </div>
          ) : (
            filtered.map((p) => {
              const isSelected = assigned === p.id;
              const superHubs = (p.superHubNames ?? (p.superHubName ? [p.superHubName] : [])).filter(Boolean);
              const subHubs = (p.subHubNames ?? (p.subHubName ? [p.subHubName] : [])).filter(Boolean);
              return (
                <button
                  key={p.id}
                  onClick={() => { onAssign(String(order._id), p.id); setOpen(false); }}
                  className="w-full flex items-start gap-2 px-3 py-2 hover:bg-gray-50 transition-colors text-left"
                >
                  <div className="flex-1 min-w-0">
                    <p className="text-xs font-semibold text-black truncate">{p.name}</p>
                    {p.phone && <p className="text-[11px] text-gray-500 truncate">{p.phone}</p>}
                    {superHubs.length > 0 && (
                      <div className="flex items-center gap-1 mt-0.5">
                        <span className="text-[9px] font-bold text-blue-500 uppercase tracking-wide">Hub:</span>
                        <span className="text-[10px] text-gray-600 truncate">{superHubs.join(", ")}</span>
                      </div>
                    )}
                    {subHubs.length > 0 && (
                      <div className="flex items-center gap-1">
                        <span className="text-[9px] font-bold text-indigo-500 uppercase tracking-wide">Sub:</span>
                        <span className="text-[10px] text-gray-600 truncate">{subHubs.join(", ")}</span>
                      </div>
                    )}
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-black flex-shrink-0 mt-0.5" />}
                </button>
              );
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function comboIncludeProductId(include: any): string {
  const raw = include?.productId ?? include?.id ?? "";
  return String(raw?.$oid ?? raw?._id ?? raw);
}

function comboAvailableQuantity(combo: any, products: any[]): number {
  const includes = Array.isArray(combo?.includes) ? combo.includes : [];
  if (includes.length === 0) return 0;
  return Math.max(0, Math.min(...includes.map((include: any) => {
    const product = products.find((item) => String(item._id) === comboIncludeProductId(include));
    if (!product) return 0;
    const quantityPerCombo = Math.max(1, Number(include.quantity) || 1);
    return Math.floor(Math.max(0, Number(product.quantity) || 0) / quantityPerCombo);
  })));
}

function isBigFishSelectorProduct(product: any): boolean {
  const normalizedName = String(product?.name ?? "").trim().toLowerCase();
  return product?.demoKey === "big-fish-parts"
    || product?.isDemoBigFishSelector === true
    || normalizedName === "surmai"
    || normalizedName === "big fish"
    || normalizedName === "big fish (demo)";
}

const SURMAI_PART_NAMES = ["Head", "Body", "Tail"] as const;
type SurmaiPartName = typeof SURMAI_PART_NAMES[number];

function isSurmaiPartName(value: string): value is SurmaiPartName {
  return (SURMAI_PART_NAMES as readonly string[]).includes(value);
}

// ─── MAIN PAGE ─────────────────────────────────────────────────────────────────
export default function Orders() {
  const { toast } = useToast();
  const [location, setLocation] = useLocation();
  const isEditPage = location.startsWith("/orders/edit/");
  const editIdFromUrl = isEditPage ? location.replace("/orders/edit/", "") : "";
  const isCreatePage = location === "/orders/new" || location.endsWith("/orders/new") || isEditPage;
  const [initialPosDraft] = useState<PosCartDraft | null>(() =>
    isCreatePage && !isEditPage ? readPosCartDraft() : null,
  );
  const posDraftHydratedRef = useRef(false);
  const skipPosDraftWriteRef = useRef(false);
  const posDraftSaveFailedRef = useRef(false);
  const hasInitialCartDraft = hasPosCartDraft(initialPosDraft);
  const skipSubHubResetRef = useRef(hasInitialCartDraft);
  const skipMenuResetRef = useRef(hasInitialCartDraft);

  const [activeTab, setActiveTab] = useState<"current" | "history" | "all" | "invoices" | "preorder" | "deleted">("all");
  const [invoiceOrder, setInvoiceOrder] = useState<any | null>(null);

  // Filters
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [deliveryTypeFilter, setDeliveryTypeFilter] = useState("");
  const [sortField, setSortField] = useState("createdAt");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [showDatePicker, setShowDatePicker] = useState(false);
  // Tracks storefront order IDs with an in-flight UPI mode fix request.
  // Removed on completion (success or failure) so polls re-check until the DB confirms.
  const ftwInFlightRef = useRef<Set<string>>(new Set());
  const orderLoadErrorShownRef = useRef(false);

  // Paid orders client-side filter
  const [payFilter, setPayFilter] = useState(false);
  const [payModeFilter, setPayModeFilter] = useState("");

  // UPI Variants
  const [upiVariants, setUpiVariants] = useState<string[]>([]);
  const [managingUpiVariants, setManagingUpiVariants] = useState(false);
  const [upiVariantInput, setUpiVariantInput] = useState("");
  const [editingVariant, setEditingVariant] = useState<string | null>(null);
  const [editVariantValue, setEditVariantValue] = useState("");

  // Payment Types
  const [customPaymentTypes, setCustomPaymentTypes] = useState<string[]>([]);
  const [managingPaymentTypes, setManagingPaymentTypes] = useState(false);
  const [paymentTypeInput, setPaymentTypeInput] = useState("");
  const [editingPayType, setEditingPayType] = useState<string | null>(null);
  const [editPayTypeValue, setEditPayTypeValue] = useState("");

  // Pagination
  const [page, setPage] = useState(1);
  const LIMIT = 20;

  // Data
  const [orders, setOrders] = useState<any[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [statsData, setStatsData] = useState<Record<string, number>>({});
  const [statsTotals, setStatsTotals] = useState<{ total?: number; currentTotal?: number; historyTotal?: number; todayTotal?: number; preorderTotal?: number; deletedTotal?: number }>({});

  // Order alert is now handled globally in Layout (useGlobalOrderAlert)

  // Detail modal
  const [selectedOrder, setSelectedOrder] = useState<any>(null);
  const showPreorderHandoverAt = String(selectedOrder?.orderType ?? "").trim().toLowerCase() === "preorder"
    && Boolean(selectedOrder?.posHandedOverAt);
  const [editStatus, setEditStatus] = useState("");
  const [savingStatus, setSavingStatus] = useState(false);
  const [preorderStatusDrafts, setPreorderStatusDrafts] = useState<Record<string, string>>({});
  const [savingPreorderStatusId, setSavingPreorderStatusId] = useState<string | null>(null);

  // Payment-on-deliver dialog
  const [deliverPayOpen, setDeliverPayOpen] = useState(false);
  const [deliverPayStatus, setDeliverPayStatus] = useState<"unpaid" | "paid">("paid");
  const [deliverPayEntries, setDeliverPayEntries] = useState<{ mode: string; amount: string; reference: string }[]>([]);

  // Delivery assignment
  const [deliveryPersons, setDeliveryPersons] = useState<any[]>([]);
  const [assigningDelivery, setAssigningDelivery] = useState(false);
  const [selectedDeliveryPersonId, setSelectedDeliveryPersonId] = useState("");
  const [inlineAssigningId, setInlineAssigningId] = useState<string | null>(null);
  const [showAllPersons, setShowAllPersons] = useState(false);
  const [showPorterFallback, setShowPorterFallback] = useState(false);

  // Edit order (full edit reuses the create form via /orders/edit/:id)
  const [editingOrderId, setEditingOrderId] = useState<string>("");
  const [editingOrder, setEditingOrder] = useState<any>(null);
  const [editForm, setEditForm] = useState({ customerName: "", phone: "", address: "", deliveryArea: "", notes: "", status: "" });
  const [savingEdit, setSavingEdit] = useState(false);

  // Delete order (soft-delete → Deleted tab)
  const [deletingOrder, setDeletingOrder] = useState<any>(null);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  // Permanently delete an order from the Deleted tab
  const [permanentlyDeletingOrder, setPermanentlyDeletingOrder] = useState<any>(null);
  const [confirmingPermanentDelete, setConfirmingPermanentDelete] = useState(false);

  // Restore order (from Deleted tab)
  const [restoringOrderId, setRestoringOrderId] = useState<string | null>(null);

  // Accept / Reject order
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [rejectingOrder, setRejectingOrder] = useState<any>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [confirmingReject, setConfirmingReject] = useState(false);

  // Accept-order sub-hub picker (shown when a pending order has no subHubId)
  const [pendingAcceptOrder, setPendingAcceptOrder] = useState<any>(null);
  const [acceptPickSubHubId, setAcceptPickSubHubId] = useState("");
  const [acceptPickSubHubs, setAcceptPickSubHubs] = useState<{ id: string; name: string }[]>([]);
  const [loadingAcceptSubHubs, setLoadingAcceptSubHubs] = useState(false);

  // Create order
  // Create-order open state is driven by URL (/orders/new)
  const [creatingSaving, setCreatingSaving] = useState(false);
  const [customerMode, setCustomerMode] = useState<"existing" | "new">("existing");
  const [allCustomers, setAllCustomers] = useState<any[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [customerDropdownOpen, setCustomerDropdownOpen] = useState(false);
  const [customerSearch, setCustomerSearch] = useState("");
  const [chosenCustomer, setChosenCustomer] = useState<any>(null);
  const [newCustomer, setNewCustomer] = useState({ name: "", phone: "", email: "", dateOfBirth: "" });
  const [orderItems, setOrderItems] = useState<PosOrderItem[]>(() => initialPosDraft?.orderItems ?? []);
  // The unified POS editor only creates and edits hub takeaway orders.
  const [orderDeliveryType, setOrderDeliveryType] = useState<"delivery" | "takeaway">(() => initialPosDraft?.orderDeliveryType ?? "takeaway");
  const [orderAddressMode, setOrderAddressMode] = useState<"saved" | "new">("saved");
  const [selectedAddressIdx, setSelectedAddressIdx] = useState<number | null>(null);
  const [editedSavedAddress, setEditedSavedAddress] = useState({ label: "Home", name: "", phone: "", building: "", street: "", area: "", landmark: "", pincode: "", city: "", state: "" });
  const [newAddress, setNewAddress] = useState({
    label: "Home", name: "", phone: "",
    building: "", street: "", area: "", pincode: "",
  });
  const [orderNotes, setOrderNotes] = useState("");
  const [posRightTab, setPosRightTab] = useState<"cart" | "details">("cart");

  // Hub & product picker state
  const [superHubs, setSuperHubs] = useState<any[]>([]);
  const [loadingSuperHubs, setLoadingSuperHubs] = useState(false);
  const [selectedSuperHubId, setSelectedSuperHubId] = useState<string>(() => initialPosDraft?.selectedSuperHubId ?? "");
  const [subHubs, setSubHubs] = useState<any[]>([]);
  const [loadingSubHubs, setLoadingSubHubs] = useState(false);
  const [selectedSubHubId, setSelectedSubHubId] = useState<string>(() => initialPosDraft?.selectedSubHubId ?? "");
  const [subHubPincodes, setSubHubPincodes] = useState<any[]>([]);
  const [subHubProducts, setSubHubProducts] = useState<any[]>([]);
  const [subHubCombos, setSubHubCombos] = useState<any[]>([]);
  const [subHubCategories, setSubHubCategories] = useState<any[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [pickerCategory, setPickerCategory] = useState<string | null>(null);
  const [posProductMode, setPosProductMode] = useState<"normal" | "preorder">(() => initialPosDraft?.posProductMode ?? "normal");
  const [selectedProducts, setSelectedProducts] = useState<PosSelectedProduct[]>(() => initialPosDraft?.selectedProducts ?? []);
  const [scaleEntries, setScaleEntries] = useState<PosScaleEntry[]>(() => initialPosDraft?.scaleEntries ?? []);
  const [weighingMode, setWeighingMode] = useState<"manual" | "automated">("manual");
  const [editingWeighedItem, setEditingWeighedItem] = useState<{
    productId: string;
    kg: string;
    grams: string;
    partNote: string;
    partName?: string;
    batchId?: string;
  } | null>(null);

  useEffect(() => {
    if (!isCreatePage) return;
    let active = true;
    apiFetch("/api/auth/pos-settings")
      .then((data) => {
        if (!active) return;
        setWeighingMode(data.weighingMode === "automated" ? "automated" : "manual");
      })
      .catch((error: any) => {
        if (!active) return;
        setWeighingMode("manual");
        toast({
          title: "Could not load POS weighing mode",
          description: `${error?.message || "The saved setting could not be read."} Manual weight entry remains available.`,
          variant: "destructive",
        });
      });
    return () => { active = false; };
  }, [isCreatePage, toast]);

  useEffect(() => {
    if (editingWeighedItem && !selectedProducts.some((item) => item.productId === editingWeighedItem.productId)) {
      setEditingWeighedItem(null);
    }
  }, [editingWeighedItem, selectedProducts]);

  // Coupons / timeslots / scheduling
  const [coupons, setCoupons] = useState<any[]>([]);
  const [loadingCoupons, setLoadingCoupons] = useState(false);
  const [appliedCouponIds, setAppliedCouponIds] = useState<string[]>([]);
  const [couponCode, setCouponCode] = useState<string>("");
  const [couponError, setCouponError] = useState<string>("");
  const [timeslots, setTimeslots] = useState<any[]>([]);
  const [loadingTimeslots, setLoadingTimeslots] = useState(false);
  const [selectedTimeslotId, setSelectedTimeslotId] = useState<string>("");
  const [orderScheduleType, setOrderScheduleType] = useState<"instant" | "slot">("slot");
  const [orderDate, setOrderDate] = useState<string>(() => getTodayIST());
  const [showPreorderDatePicker, setShowPreorderDatePicker] = useState(false);
  const [isOutstationDelivery, setIsOutstationDelivery] = useState(false);
  const [isExpressOrder, setIsExpressOrder] = useState(false);

  // Delivery charge override + extra discount
  const [deliveryChargeInput, setDeliveryChargeInput] = useState<string>("");
  const [extraDiscount, setExtraDiscount] = useState<string>("");
  const [extraDiscountType, setExtraDiscountType] = useState<"percentage" | "flat">("percentage");

  // Payment
  type PaymentEntry = { mode: string; amount: string; reference: string };
  const [paymentStatus, setPaymentStatus] = useState<"unpaid" | "partial" | "paid">("unpaid");
  const [paymentEntries, setPaymentEntries] = useState<PaymentEntry[]>([]);
  const [mainPaymentMode, setMainPaymentMode] = useState<"upi" | "cash" | "card">(() => initialPosDraft?.mainPaymentMode ?? "cash");
  const [useWallet, setUseWallet] = useState(false);
  // Takeaway orders default to "paid at pickup" — this flag lets the cashier mark
  // a takeaway order as unpaid when the customer didn't pay at the counter.
  const [takeawayUnpaid, setTakeawayUnpaid] = useState(() => initialPosDraft?.takeawayUnpaid ?? false);
  // Tracks the walletUsed from the order being edited so the wallet UI remains
  // visible even though the customer's balance was already deducted when the
  // original order was placed.
  const [editingOrderWalletUsed, setEditingOrderWalletUsed] = useState(0);
  // The customer ID of the order being edited — wallet credit is only added
  // back when the chosen customer still matches the original order's customer.
  const [editingOrderCustomerId, setEditingOrderCustomerId] = useState("");
  // When populating from an existing order, skip the payment-recompute effect once
  // so the saved payment entries aren't overwritten by the derived logic.
  const skipPaymentRecomputeRef = useRef(false);
  // Prevents the pincodeDeliveryCharge sync effect from overwriting a value
  // that was manually restored when loading an existing order for editing.
  const skipDeliveryChargeSyncRef = useRef(false);
  const [savingAddress, setSavingAddress] = useState(false);
  // Track whether the new address form has been saved so the Save button hides
  // until the user makes a new change.
  const [newAddressSaved, setNewAddressSaved] = useState(false);
  // Stores the last-committed version of the saved address. Save/Cancel only
  // appear when editedSavedAddress differs from this baseline (i.e. user has
  // made a change). After saving, the baseline is updated so buttons hide.
  const emptyAddr = { label: "Home", name: "", phone: "", building: "", street: "", area: "", landmark: "", pincode: "", city: "", state: "" };
  const [originalSavedAddress, setOriginalSavedAddress] = useState(emptyAddr);

  const resetCreateForm = useCallback(() => {
    try {
      localStorage.removeItem(POS_CART_DRAFT_KEY);
    } catch {
      // Form reset and order completion must still succeed if browser storage is unavailable.
    }
    setCustomerMode("existing");
    setCustomerSearch(""); setChosenCustomer(null); setCustomerDropdownOpen(false);
    setNewCustomer({ name: "", phone: "", email: "", dateOfBirth: "" });
    setOrderItems([]);
    setOrderDeliveryType("takeaway");
    setOrderAddressMode("saved"); setSelectedAddressIdx(null);
    setNewAddress({
      label: "Home", name: "", phone: "",
      building: "", street: "", area: "", pincode: "",
    });
    setOrderNotes("");
    // Keep hub selection (super + sub) so the user doesn't have to re-pick every time.
    // Clear only the cart and per-order state.
    setSelectedProducts([]);
    setScaleEntries([]);
    setProductSearch(""); setProductPickerOpen(false);
    setPosProductMode("normal");
    setAppliedCouponIds([]); setCouponCode(""); setCouponError("");
    setSelectedTimeslotId("");
    setOrderScheduleType("slot");
    setOrderDate(getTodayIST());
    setIsOutstationDelivery(false);
    setIsExpressOrder(false);
    setDeliveryChargeInput("");
    setExtraDiscount("");
    setExtraDiscountType("percentage");
    setPaymentStatus("unpaid");
    setPaymentEntries([]);
    setMainPaymentMode("cash");
    setUseWallet(false);
    setTakeawayUnpaid(false);
    setEditingOrderWalletUsed(0);
    setEditingOrderCustomerId("");
    setEditingOrderId("");
  }, []);

  const openNewOrder = useCallback(() => {
    const draft = readPosCartDraft();
    if (hasPosCartDraft(draft)) {
      skipPosDraftWriteRef.current = true;
      skipSubHubResetRef.current = draft.selectedSuperHubId
        ? draft.selectedSuperHubId !== selectedSuperHubId
        : !selectedSuperHubId;
      skipMenuResetRef.current = draft.selectedSubHubId
        ? draft.selectedSubHubId !== selectedSubHubId
        : !selectedSubHubId;
      if (draft.selectedSuperHubId) setSelectedSuperHubId(draft.selectedSuperHubId);
      if (draft.selectedSubHubId) setSelectedSubHubId(draft.selectedSubHubId);
      setSelectedProducts(draft.selectedProducts);
      setOrderItems(draft.orderItems);
      setScaleEntries(draft.scaleEntries);
      setOrderDeliveryType(draft.orderDeliveryType);
      setPosProductMode(draft.posProductMode);
      setMainPaymentMode(draft.mainPaymentMode);
      setTakeawayUnpaid(draft.takeawayUnpaid);
    } else {
      resetCreateForm();
    }
    setLocation("/orders/new");
  }, [resetCreateForm, selectedSuperHubId, selectedSubHubId, setLocation]);

  // Keep an unfinished POS cart across admin route changes and browser reloads.
  // Edit-order pages are deliberately excluded; they must load the saved order.
  useEffect(() => {
    if (!isCreatePage || isEditPage || editingOrderId) {
      posDraftHydratedRef.current = false;
      return;
    }
    if (posDraftHydratedRef.current) return;
    posDraftHydratedRef.current = true;

    const draft = readPosCartDraft();
    if (!hasPosCartDraft(draft)) return;
    skipPosDraftWriteRef.current = true;
    setSelectedProducts(draft.selectedProducts);
    setOrderItems(draft.orderItems);
    setScaleEntries(draft.scaleEntries);
    setOrderDeliveryType(draft.orderDeliveryType);
    setPosProductMode(draft.posProductMode);
    setMainPaymentMode(draft.mainPaymentMode);
    setTakeawayUnpaid(draft.takeawayUnpaid);
  }, [isCreatePage, isEditPage, editingOrderId]);

  const posDraftSnapshotRef = useRef<PosCartDraft | null>(null);
  posDraftSnapshotRef.current = {
    selectedProducts,
    orderItems,
    scaleEntries,
    selectedSuperHubId,
    selectedSubHubId,
    orderDeliveryType,
    posProductMode,
    mainPaymentMode,
    takeawayUnpaid,
  };

  const flushPosCartDraft = useCallback(() => {
    if (!posDraftHydratedRef.current) return;
    const draft = posDraftSnapshotRef.current;
    if (!draft) return;
    try {
      if (hasPosCartDraft(draft)) localStorage.setItem(POS_CART_DRAFT_KEY, JSON.stringify(draft));
      else localStorage.removeItem(POS_CART_DRAFT_KEY);
    } catch {
      // Keep route navigation working if browser storage is unavailable.
    }
  }, []);

  // Save synchronously when leaving the POS route or page. The regular state
  // effect below handles changes while POS stays open; this closes the gap
  // when a cashier switches modules before that effect has run.
  useEffect(() => {
    if (!isCreatePage || isEditPage || editingOrderId) return;
    window.addEventListener("pagehide", flushPosCartDraft);
    return () => {
      window.removeEventListener("pagehide", flushPosCartDraft);
      flushPosCartDraft();
    };
  }, [isCreatePage, isEditPage, editingOrderId, flushPosCartDraft]);

  useEffect(() => {
    if (!isCreatePage || isEditPage || editingOrderId || !posDraftHydratedRef.current) return;
    if (skipPosDraftWriteRef.current) {
      skipPosDraftWriteRef.current = false;
      return;
    }

    const draft: PosCartDraft = {
      selectedProducts,
      orderItems,
      scaleEntries,
      selectedSuperHubId,
      selectedSubHubId,
      orderDeliveryType,
      posProductMode,
      mainPaymentMode,
      takeawayUnpaid,
    };
    try {
      if (hasPosCartDraft(draft)) localStorage.setItem(POS_CART_DRAFT_KEY, JSON.stringify(draft));
      else localStorage.removeItem(POS_CART_DRAFT_KEY);
      posDraftSaveFailedRef.current = false;
    } catch {
      if (!posDraftSaveFailedRef.current) {
        posDraftSaveFailedRef.current = true;
        toast({
          title: "Could not save the unfinished POS order",
          description: "Keep this POS page open until the order is placed.",
          variant: "destructive",
        });
      }
    }
  }, [
    isCreatePage, isEditPage, editingOrderId, selectedProducts, orderItems, scaleEntries,
    selectedSuperHubId, selectedSubHubId, orderDeliveryType, posProductMode, mainPaymentMode, takeawayUnpaid, toast,
  ]);

  useEffect(() => {
    if (!isCreatePage) return;
    if (posProductMode === "preorder") {
      setOrderDeliveryType("takeaway");
      setIsExpressOrder(false);
      setOrderScheduleType("slot");
      // Keep the saved slot when an existing preorder is being edited. New
      // preorder orders should start without a slot selected.
      if (!editingOrderId) setSelectedTimeslotId("");
      if (orderDate <= getTodayIST()) setOrderDate(getTomorrowIST());
    } else if (!editingOrderId) {
      setOrderScheduleType("slot");
      if (orderDate > getTomorrowIST()) setOrderDate(getTodayIST());
    }
  }, [posProductMode, isCreatePage, editingOrderId]);

  // When a customer is picked from the dropdown, immediately show them for
  // responsive UX, then re-fetch their document so activeCoupons / usedCoupons
  // are always up-to-date. This prevents exhausted coupons from showing.
  const handleSelectCustomer = useCallback((c: any) => {
    setChosenCustomer(c);
    setAppliedCouponIds([]); setCouponCode(""); setCouponError("");
    const addrs = Array.isArray(c.addresses) ? c.addresses : [];
    // When customer has multiple addresses, require explicit selection (null = unselected)
    // When only one address, auto-select it
    const defaultIdx = addrs.findIndex((a: any) => getAddressFields(a)?.isDefault);
    const initIdx = addrs.length === 0 ? null : addrs.length === 1 ? 0 : (defaultIdx >= 0 ? defaultIdx : null);
    setSelectedAddressIdx(initIdx);
    setOrderAddressMode(addrs.length ? "saved" : "new");
    if (initIdx !== null && addrs[initIdx]) {
      const f = getAddressFields(addrs[initIdx]);
      if (f) setEditedSavedAddress({ label: f.label || "Home", name: f.contactName || "", phone: f.phone || "", building: [f.houseNo, f.building].filter(Boolean).join(", ") || "", street: f.street || "", area: f.area || "", landmark: f.landmark || "", pincode: f.pincode || "", city: f.city || "", state: f.state || "" });
    }
    setCustomerSearch("");
    setNewAddress((a: any) => ({ ...a, name: c.name || "", phone: c.phone || "" }));
    // Fetch fresh customer data in the background to get current coupon usage
    if (c.id) {
      apiFetch(`/api/customers/${c.id}`)
        .then((d) => { if (d?.customer) setChosenCustomer(d.customer); })
        .catch(() => {}); // silently ignore; stale data is fine as fallback
    }
  }, []);

  // Debounced server-side customer search — fires when the POS search box changes.
  // Replaces the old bulk 100-customer local load; now searches all 2700+ customers instantly.
  const customerSearchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!isCreatePage) return;
    const q = customerSearch.trim();
    if (customerSearchDebounceRef.current) clearTimeout(customerSearchDebounceRef.current);
    if (!q) {
      setAllCustomers([]);
      return;
    }
    customerSearchDebounceRef.current = setTimeout(() => {
      setLoadingCustomers(true);
      apiFetch(`/api/customers/pos-search?q=${encodeURIComponent(q)}`)
        .then((d) => setAllCustomers(d.customers ?? []))
        .catch(() => setAllCustomers([]))
        .finally(() => setLoadingCustomers(false));
    }, 300);
    return () => { if (customerSearchDebounceRef.current) clearTimeout(customerSearchDebounceRef.current); };
  }, [isCreatePage, customerSearch]);

  // Load super-hubs when create-order modal opens
  useEffect(() => {
    if (!isCreatePage) return;
    if (superHubs.length === 0) {
      setLoadingSuperHubs(true);
      apiFetch(`/api/super-hubs`)
        .then((d) => setSuperHubs(d.superHubs ?? []))
        .catch(() => setSuperHubs([]))
        .finally(() => setLoadingSuperHubs(false));
    }
  }, [isCreatePage, superHubs.length]);

  // Refs to avoid wiping pre-populated edit-form values when super/sub-hub effects fire.
  // Load sub-hubs when super-hub changes
  // Auto-select hub for super_hub users when only one option is available.
  const adminScope = useMemo(() => getCurrentAdminScope(), []);

  // Build a per-day sequential order number map from loaded orders
  const dailySeqMap = useMemo(() => {
    const map = new Map<string, number>();
    const sorted = [...orders].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    const dayCounters = new Map<string, number>();
    for (const o of sorted) {
      const d = new Date(o.createdAt);
      const day = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
      const seq = (dayCounters.get(day) ?? 0) + 1;
      dayCounters.set(day, seq);
      map.set(String(o._id), seq);
    }
    return map;
  }, [orders]);

  useEffect(() => {
    if (selectedSuperHubId) return;
    if (superHubs.length === 0) return;
    setSelectedSuperHubId(superHubs[0].id);
  }, [superHubs, selectedSuperHubId]);
  useEffect(() => {
    if (selectedSubHubId) return;
    if (subHubs.length === 0) return;
    setSelectedSubHubId(subHubs[0].id);
  }, [subHubs, selectedSubHubId]);

  useEffect(() => {
    if (!selectedSuperHubId) { setSubHubs([]); setSelectedSubHubId(""); return; }
    setLoadingSubHubs(true);
    apiFetch(`/api/super-hubs/${selectedSuperHubId}/sub-hubs`)
      .then((d) => setSubHubs(d.subHubs ?? []))
      .catch(() => setSubHubs([]))
      .finally(() => setLoadingSubHubs(false));
    if (skipSubHubResetRef.current) {
      skipSubHubResetRef.current = false;
      return;
    }
    setSelectedSubHubId("");
    setSubHubProducts([]);
    setSubHubCombos([]);
    setSelectedProducts([]);
  }, [selectedSuperHubId]);

  // Load products, coupons, timeslots when sub-hub changes
  useEffect(() => {
    if (!selectedSubHubId) {
      setSubHubProducts([]); setSubHubCombos([]); setCoupons([]); setTimeslots([]);
      setSubHubCategories([]);
      setSubHubPincodes([]);
      setAppliedCouponIds([]); setSelectedTimeslotId("");
      return;
    }
    setLoadingProducts(true);
    apiFetch(`/api/sub-hubs/${selectedSubHubId}/menu/products`)
      .then((d) => setSubHubProducts(d.products ?? []))
      .catch(() => setSubHubProducts([]))
      .finally(() => setLoadingProducts(false));
    apiFetch(`/api/sub-hubs/${selectedSubHubId}/menu/combos`)
      .then((d) => setSubHubCombos(d.combos ?? []))
      .catch(() => setSubHubCombos([]));
    apiFetch(`/api/sub-hubs/${selectedSubHubId}/menu/categories`)
      .then((d) => setSubHubCategories(d.categories ?? []))
      .catch(() => setSubHubCategories([]));

    setLoadingCoupons(true);
    apiFetch(`/api/sub-hubs/${selectedSubHubId}/menu/coupons`)
      .then((d) => setCoupons(d.coupons ?? []))
      .catch(() => setCoupons([]))
      .finally(() => setLoadingCoupons(false));

    if (skipMenuResetRef.current) {
      skipMenuResetRef.current = false;
      return;
    }
    setSelectedProducts([]);
    setAppliedCouponIds([]); setCouponCode(""); setCouponError("");
    setSelectedTimeslotId("");
  }, [selectedSubHubId]);

  // Service areas live in the sub-hub database. The legacy subHubs[].pincodes
  // field may be stale or absent after the database-backed migration.
  useEffect(() => {
    if (!selectedSubHubId) {
      setSubHubPincodes([]);
      return;
    }
    apiFetch(`/api/sub-hubs/${selectedSubHubId}/menu/pincodes`)
      .then((d) => setSubHubPincodes(Array.isArray(d.pincodes) ? d.pincodes : []))
      .catch(() => setSubHubPincodes([]));
  }, [selectedSubHubId]);

  // Reload slot availability whenever the delivery date changes. The API
  // returns capacity for this exact date, while activeDays is also evaluated
  // locally so future preorder dates behave like normal delivery dates.
  useEffect(() => {
    if (!selectedSubHubId) {
      setTimeslots([]);
      return;
    }
    setLoadingTimeslots(true);
    const dateParam = orderDate ? `?deliveryDate=${encodeURIComponent(orderDate)}` : "";
    apiFetch(`/api/sub-hubs/${selectedSubHubId}/menu/timeslots${dateParam}`)
      .then((d) => setTimeslots(d.timeslots ?? []))
      .catch(() => setTimeslots([]))
      .finally(() => setLoadingTimeslots(false));
  }, [selectedSubHubId, orderDate]);

  // Sync editedSavedAddress (and the baseline) whenever the selected saved address changes.
  // Both are set together so Save/Cancel don't appear until the user edits something.
  useEffect(() => {
    if (selectedAddressIdx === null || !chosenCustomer) return;
    const a = (chosenCustomer.addresses ?? [])[selectedAddressIdx];
    const f = getAddressFields(a);
    if (!f) return;
    const fresh = {
      label: f.label || "Home",
      name: f.contactName || "",
      phone: f.phone || "",
      building: [f.houseNo, f.building].filter(Boolean).join(", ") || "",
      street: f.street || "",
      area: f.area || "",
      landmark: f.landmark || "",
      pincode: f.pincode || "",
      city: f.city || "",
      state: f.state || "",
    };
    setEditedSavedAddress(fresh);
    setOriginalSavedAddress(fresh);
  }, [selectedAddressIdx, chosenCustomer]);

  // Poll timeslot counts every 1 s while the create-order panel is open so
  // changes in the DB appear without a page refresh.
  useEffect(() => {
    if (!isCreatePage || !selectedSubHubId) return;
    const id = setInterval(() => {
      const dateParam = orderDate ? `?deliveryDate=${encodeURIComponent(orderDate)}` : "";
      apiFetch(`/api/sub-hubs/${selectedSubHubId}/menu/timeslots${dateParam}`)
        .then((d) => setTimeslots(d.timeslots ?? []))
        .catch(() => {/* silent – keep existing list */});
    }, 1000);
    return () => clearInterval(id);
  }, [isCreatePage, selectedSubHubId, orderDate]);

  // Poll products and coupons so customer-display picks and offers follow Admin changes.
  useEffect(() => {
    if (!isCreatePage || !selectedSubHubId) return;
    const id = setInterval(() => {
      apiFetch(`/api/sub-hubs/${selectedSubHubId}/menu/products`)
        .then((d) => setSubHubProducts(d.products ?? []))
        .catch(() => {/* silent – keep existing list */});
      apiFetch(`/api/sub-hubs/${selectedSubHubId}/menu/combos`)
        .then((d) => setSubHubCombos(d.combos ?? []))
        .catch(() => {/* silent – keep existing combos */});
      apiFetch(`/api/sub-hubs/${selectedSubHubId}/menu/coupons`)
        .then((d) => setCoupons(d.coupons ?? []))
        .catch(() => {/* silent – keep existing offers */});
    }, 1000);
    return () => clearInterval(id);
  }, [isCreatePage, selectedSubHubId]);

  const activeCoupons = useMemo(() => {
    const now = Date.now();
    const customerActiveCoupons: any[] = chosenCustomer?.activeCoupons ?? [];
    const customerUsedCoupons: any[] = chosenCustomer?.usedCoupons ?? [];
    return coupons.filter((c) => {
      if (c.isActive === false) return false;
      if (c.expiresAt && new Date(c.expiresAt).getTime() < now) return false;
      // If the coupon is restricted to specific customers, only show it for those customers
      const restrictedCustomers: string[] = Array.isArray(c.applicableCustomers)
        ? c.applicableCustomers.map((x: any) => String(x))
        : [];
      if (restrictedCustomers.length > 0) {
        // If no customer is selected yet, hide restricted coupons
        if (!chosenCustomer) return false;
        if (!restrictedCustomers.includes(String(chosenCustomer.id))) return false;
      }
      // Hide coupons the customer has already exhausted their usage limit for
      if (c.maxUsage != null && Number(c.maxUsage) > 0 && chosenCustomer) {
        const couponId = String(c._id);
        const activeEntry = customerActiveCoupons.find((ac: any) => String(ac.couponId) === couponId);
        const activeCount = activeEntry
          ? (activeEntry.usedCount != null ? Number(activeEntry.usedCount) : 1)
          : 0;
        const historicalCount = customerUsedCoupons.filter((uc: any) => String(uc.couponId) === couponId).length;
        if (activeCount + historicalCount >= Number(c.maxUsage)) return false;
      }
      return true;
    });
  }, [coupons, chosenCustomer]);

  const stockOf = useCallback((productId: string): number => {
    const p = subHubProducts.find((x) => String(x._id) === productId);
    if (p) {
      const q = Number(p.quantity);
      return Number.isFinite(q) ? q : Infinity;
    }
    const combo = subHubCombos.find((x) => String(x._id) === productId);
    if (combo) return comboAvailableQuantity(combo, subHubProducts);
    return Infinity;
  }, [subHubProducts, subHubCombos]);

  const itemsSubtotal = useMemo(() => {
    const customSum = orderItems.reduce((s, it) => s + (Number(it.price) || 0) * (Number(it.quantity) || 0), 0);
    const productSum = selectedProducts.reduce((s, p) => s + orderProductAmount(p, p.quantity), 0);
    return customSum + productSum;
  }, [orderItems, selectedProducts]);

  const isCouponApplicable = useCallback((c: any): boolean => {
    const normalizeRef = (value: any) => String(value?.$oid ?? value?._id ?? value ?? "").trim().toLowerCase();
    const apProds = (Array.isArray(c.applicableProducts) ? c.applicableProducts : []).map(normalizeRef);
    const apCats = (Array.isArray(c.applicableCategories) ? c.applicableCategories : []).map((x: any) => String(x).toLowerCase());
    if (apProds.length === 0 && apCats.length === 0) return true;
    if (selectedProducts.length === 0) return false;
    for (const sp of selectedProducts) {
      if (apProds.includes(normalizeRef(sp.productId))) return true;
      const prod = subHubProducts.find((x) => String(x._id) === sp.productId)
        ?? subHubCombos.find((x) => String(x._id) === sp.productId);
      const rawCategory = prod?.category;
      const categoryName = String(
        rawCategory && typeof rawCategory === "object" ? rawCategory.name ?? "" : rawCategory ?? "",
      ).trim().toLowerCase();
      const categoryId = normalizeRef(
        prod?.categoryId ??
        prod?.categoryID ??
        prod?.category_id ??
        (rawCategory && typeof rawCategory === "object" ? rawCategory._id : ""),
      );
      const categoryDoc = subHubCategories.find((category) =>
        apCats.includes(normalizeRef(category?._id)) && String(category?.name ?? "").trim().toLowerCase() === categoryName,
      );
      if (
        (categoryName && apCats.includes(categoryName)) ||
        (categoryId && apCats.includes(categoryId)) ||
        Boolean(categoryDoc) ||
        (sp.isCombo && apCats.includes("combos"))
      ) return true;
    }
    return false;
  }, [selectedProducts, subHubProducts, subHubCombos, subHubCategories]);

  const couponEligibleSubtotal = useCallback((c: any): number => {
    const normalizeRef = (value: any) => String(value?.$oid ?? value?._id ?? value ?? "").trim().toLowerCase();
    const apProds = (Array.isArray(c.applicableProducts) ? c.applicableProducts : []).map(normalizeRef);
    const apCats = (Array.isArray(c.applicableCategories) ? c.applicableCategories : []).map((x: any) => normalizeRef(x));
    const unrestricted = apProds.length === 0 && apCats.length === 0;
    if (unrestricted) return itemsSubtotal;

    const productSubtotal = selectedProducts.reduce((sum, sp) => {
      const prod = subHubProducts.find((x) => String(x._id) === String(sp.productId))
        ?? subHubCombos.find((x) => String(x._id) === String(sp.productId));
      const rawCategory = prod?.category;
      const categoryName = String(
        rawCategory && typeof rawCategory === "object" ? rawCategory.name ?? "" : rawCategory ?? "",
      ).trim().toLowerCase();
      const categoryId = normalizeRef(
        prod?.categoryId ??
        prod?.categoryID ??
        prod?.category_id ??
        (rawCategory && typeof rawCategory === "object" ? rawCategory._id : ""),
      );
      const categoryDoc = subHubCategories.find((category) =>
        apCats.includes(normalizeRef(category?._id)) && String(category?.name ?? "").trim().toLowerCase() === categoryName,
      );
      const matchesProduct = apProds.includes(normalizeRef(sp.productId));
      const matchesCategory =
        (categoryName && apCats.includes(categoryName)) ||
        (categoryId && apCats.includes(categoryId)) ||
        Boolean(categoryDoc) ||
        (sp.isCombo && apCats.includes("combos"));
      return matchesProduct || matchesCategory
        ? sum + orderProductAmount(sp, sp.quantity)
        : sum;
    }, 0);

    // Custom order lines have no product/category identity, so restricted
    // coupons must not silently discount them.
    return productSubtotal;
  }, [itemsSubtotal, selectedProducts, subHubProducts, subHubCombos, subHubCategories]);

  const activeTimeslots = useMemo(() => {
    const todayISO = getTodayIST();
    const isToday = orderDate === todayISO;

    // Compute the actual weekday for the selected delivery date. This matters
    // for preorders because their date can be any future day, not just tomorrow.
    const now = new Date();
    const istNow = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
    const targetDow = /^\d{4}-\d{2}-\d{2}$/.test(orderDate)
      ? new Date(`${orderDate}T00:00:00Z`).getUTCDay()
      : istNow.getUTCDay();

    return timeslots.filter((t) => {
      if (t.isActive === false) return false;

      // Hide slots whose activeDays marks the target day as "off".
      if (!isDayActive(t.activeDays, targetDow)) return false;

      if (posProductMode === "preorder" && selectedProducts.length > 0) {
        const selectedProductIds = new Set(selectedProducts.map((item) => String(item.productId)));
        const preorderProducts = subHubProducts.filter((product) =>
          selectedProductIds.has(String(product._id)) && isPreorderOnlyProduct(product),
        );
        if (preorderProducts.length > 0 && !preorderProducts.every((product) =>
          isProductTimeslotAllowedForPreorder(product, orderDate, String(t._id)),
        )) return false;
      }

       // Hide slots that have hit their order limit for the selected date.
       // Future preorder dates use the exact-date count returned by the API.
      const limit = Number(t.orderLimit) || 0;
      if (limit > 0) {
         const booked = isToday
           ? Number(t.todaysOrderCount) || 0
           : orderDate === getTomorrowIST()
             ? Number(t.nextDayOrderCount) || 0
             : Number(t.orderCountForDate) || 0;
         if (booked >= limit) return false;
      }
      if (!isToday) return true;
      const match = (t.startTime ?? "").match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
      if (!match) return true;
      let h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      if (match[3].toUpperCase() === "PM" && h !== 12) h += 12;
      if (match[3].toUpperCase() === "AM" && h === 12) h = 0;
      const slotStartMins = h * 60 + m;
      const currentMins = istNow.getUTCHours() * 60 + istNow.getUTCMinutes();
      return slotStartMins > currentMins + 30;
    });
  }, [timeslots, orderDate, posProductMode, selectedProducts, subHubProducts]);

  // A slot selected for one date must never carry over to another date if
  // that slot is disabled, inactive, or full on the newly selected date.
  useEffect(() => {
    // Do not clear the saved slot while the date-specific slot request is
    // still in flight during edit-form initialization.
    if (
      selectedTimeslotId &&
      !loadingTimeslots &&
      timeslots.length > 0 &&
      !activeTimeslots.some((t) => String(t._id) === selectedTimeslotId)
    ) {
      setSelectedTimeslotId("");
    }
  }, [activeTimeslots, loadingTimeslots, selectedTimeslotId, timeslots.length]);

  const productsForMode = useMemo(() => {
    const products = subHubProducts.filter((p) => posProductMode === "preorder"
      ? isPreorderOnlyProduct(p) && isProductAvailableForPreorder(p, orderDate)
      : !isPreorderOnlyProduct(p));
    if (posProductMode === "preorder") return products.filter((product) => !isBigFishSelectorProduct(product));
    const combos = subHubCombos
      .filter((combo) => combo.isActive !== false)
      .map((combo) => ({
        ...combo,
        category: "Combos",
        subCategory: "",
        shortCode: "",
        price: Number(combo.discountedPrice ?? combo.price) || 0,
        unit: combo.weight ?? "",
        quantity: comboAvailableQuantity(combo, subHubProducts),
        isCombo: true,
      }));
    const fishCandidates = products.filter(isBigFishSelectorProduct);
    // Prefer the real catalog SKU when present. The old demo SKU remains a
    // fallback for projects that have not yet got a regular Surmai product.
    const savedBigFish = fishCandidates.find((product) => product.demoKey !== "big-fish-parts")
      ?? fishCandidates[0];
    const selector = savedBigFish
      ? {
        ...savedBigFish,
        unit: savedBigFish.unit || "per kg",
        isDemoBigFishSelector: true,
      }
      : null;
    return [
      ...products.filter((product) => !isBigFishSelectorProduct(product)),
      ...combos,
      ...(selector ? [selector] : []),
    ];
  }, [subHubProducts, subHubCombos, posProductMode, orderDate]);

  // A preorder date must be valid for every product already in the cart.
  // Before anything is selected, use the union of preorder product schedules
  // so the cashier can first choose a date on which at least one product can
  // be sold. Once products are selected, only those products participate in
  // the calendar and their schedules are intersected.
  const selectedPreorderProducts = useMemo(() => {
    const productsById = new Map(
      subHubProducts.map((product) => [String(product._id), product]),
    );
    return selectedProducts
      .map((item) => productsById.get(String(item.productId)))
      .filter((product): product is any => Boolean(product) && isPreorderOnlyProduct(product));
  }, [subHubProducts, selectedProducts]);

  const preorderDateProducts = useMemo(() => {
    if (selectedProducts.length > 0) return selectedPreorderProducts;
    return subHubProducts.filter(isPreorderOnlyProduct);
  }, [subHubProducts, selectedPreorderProducts, selectedProducts.length]);

  const preorderDisabledDays = useMemo<Matcher[]>(() => {
    const tomorrow = new Date(`${getTomorrowIST()}T00:00:00`);
    return [
      { before: tomorrow },
      (date: Date) => {
        const isoDate = dateToISODate(date);
        if (preorderDateProducts.length === 0) return true;
        if (selectedProducts.length > 0) {
          // A missing product record must not accidentally make every date
          // look valid; all selected cart products must be represented.
          if (preorderDateProducts.length !== selectedProducts.length) return true;
          return !preorderDateProducts.every((product) => isProductAvailableForPreorder(product, isoDate));
        }
        return !preorderDateProducts.some((product) => isProductAvailableForPreorder(product, isoDate));
      },
    ];
  }, [preorderDateProducts, selectedProducts.length]);

  // A product may be in the cart when the preorder date changes. Keep the
  // cart aligned with the availability schedule configured on the product.
  useEffect(() => {
    if (posProductMode !== "preorder") return;
    setSelectedProducts((current) => {
      const next = current.filter((selected) => {
        const product = subHubProducts.find((item) => String(item._id) === String(selected.productId));
        return !product || isProductAvailableForPreorder(product, orderDate);
      });
      return next.length === current.length ? current : next;
    });
  }, [posProductMode, orderDate, subHubProducts]);

  const productCategories = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of productsForMode) {
      const cat = String(p.category || "").trim() || "Uncategorized";
      map.set(cat, (map.get(cat) || 0) + 1);
    }
    return Array.from(map.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [productsForMode]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    let list = productsForMode;
    if (pickerCategory) {
      const target = pickerCategory === "Uncategorized" ? "" : pickerCategory.toLowerCase();
      list = list.filter((p) => {
        const c = String(p.category ?? "").trim().toLowerCase();
        return target === "" ? c === "" : c === target;
      });
    }
    if (q) {
      list = list.filter((p) =>
        [p.name, p.description, p.category, p.subCategory, p.shortCode, ...(Array.isArray(p.tags) ? p.tags : [])]
          .some((v) => String(v ?? "").toLowerCase().includes(q))
      );
    }
    // In-stock products first, then out-of-stock
    return [...list].sort((a, b) => {
      const aStock = Number(a.quantity) || 0;
      const bStock = Number(b.quantity) || 0;
      if (aStock > 0 && bStock <= 0) return -1;
      if (aStock <= 0 && bStock > 0) return 1;
      return 0;
    });
  }, [productsForMode, productSearch, pickerCategory]);

  const weightForScaleEntry = (entry: { kg: string; grams: string }) => Math.round((
    Math.max(0, Number(entry.kg) || 0) +
    Math.max(0, Number(entry.grams) || 0) / 1000
  ) * 1000) / 1000;
  const newestParts = (product: any) => {
    const latest = (product?.batches ?? [])
      .map((batch: any, index: number) => ({ batch, index }))
      .filter(({ batch }: any) => Number(batch.quantity) > 0 && Array.isArray(batch.parts) && batch.parts.length > 0)
      .sort((a: any, b: any) =>
        new Date(b.batch.createdAt ?? b.batch.receivedDate ?? 0).getTime() -
          new Date(a.batch.createdAt ?? a.batch.receivedDate ?? 0).getTime() ||
        b.index - a.index
      )[0]?.batch;
    return latest?.parts ?? [];
  };
  const productsWithPartCards = filteredProducts.flatMap((product: any) => {
    const productId = String(product._id);
    const partCards = newestParts(product).map((part: any) => ({
      ...product,
      name: `${product.name} - ${part.name}`,
      price: Number(part.price) || 0,
      posPartName: String(part.name),
      posCardKey: `${productId}:part:${part.name}`,
    }));
    return [{ ...product, posPartName: undefined, posCardKey: `${productId}:whole` }, ...partCards];
  });
  const scaleEntryPrice = (product: any, entry: { price?: number; partName?: string }) =>
    Number(entry.price ?? product?.price) || 0;
  const orderLineKey = (item: { productId: string; batchId?: string; partName?: string }) =>
    `${item.productId}:${item.batchId ?? ""}:${item.partName ?? ""}`;

  const scaleQueueTotals = scaleEntries.reduce((totals, entry) => {
    const product = productsForMode.find((candidate) => String(candidate._id) === entry.productId);
    const weightKg = weightForScaleEntry(entry);
    return {
      weightKg: totals.weightKg + weightKg,
      amount: totals.amount + (product ? scaleEntryPrice(product, entry) * weightKg : 0),
    };
  }, { weightKg: 0, amount: 0 });

  const maxScaleEntryWeight = (entry: (typeof scaleEntries)[number]) => {
    const product = productsForMode.find((candidate) => String(candidate._id) === entry.productId);
    if (!product) return 0;
    const batch = (product.batches ?? []).find((item: any) => String(item._id ?? item.id) === entry.batchId);
    const available = Math.max(0, Number(batch?.quantity ?? product.quantity) || 0);
    const sameStock = (item: { productId: string; batchId?: string }) =>
      item.productId === entry.productId && (item.batchId ?? "") === (entry.batchId ?? "");
    const alreadyInOrder = selectedProducts
      .filter(sameStock)
      .reduce((total, item) => total + Math.max(0, Number(item.quantity) || 0), 0);
    const otherQueuedWeight = scaleEntries
      .filter((candidate) => candidate.id !== entry.id && sameStock(candidate))
      .reduce((total, candidate) => total + weightForScaleEntry(candidate), 0);
    const canUsePosBuffer =
      orderDeliveryType === "takeaway" &&
      posProductMode === "normal" &&
      isWeightBasedProduct(product) &&
      !entry.partName &&
      available > 0;
    const allowedTotal = available + (canUsePosBuffer ? POS_WEIGHT_OVERAGE_LIMIT_KG : 0);
    return Math.max(0, allowedTotal - alreadyInOrder - otherQueuedWeight);
  };

  const hasOverLimitScaleEntry = scaleEntries.some((entry) =>
    weightForScaleEntry(entry) > maxScaleEntryWeight(entry) + 1e-9
  );

  const addScaleWeightsToOrder = () => {
    if (scaleEntries.length === 0) {
      toast({ title: "Select products to weigh", description: "Choose one or more weight-based products first.", variant: "destructive" });
      return;
    }

    const preparedEntries = scaleEntries.map((entry) => ({
      entry,
      product: productsForMode.find((candidate) => String(candidate._id) === entry.productId),
      weightKg: weightForScaleEntry(entry),
    }));
    const unavailableEntry = preparedEntries.find(({ product }) => !product);
    if (unavailableEntry) {
      toast({ title: "Product unavailable", description: "Remove unavailable products from the weighing list and try again.", variant: "destructive" });
      return;
    }

    const entriesWithoutWeight = preparedEntries.filter(({ weightKg }) => weightKg <= 0);
    if (entriesWithoutWeight.length > 0) {
      toast({
        title: "Enter a weight for every selected product",
        description: `Add a weight or remove: ${entriesWithoutWeight.map(({ product }) => product.name).join(", ")}.`,
        variant: "destructive",
      });
      return;
    }

    const batchWeightsByProduct = new Map<string, number>();
    for (const { entry, product, weightKg } of preparedEntries) {
      const productId = entry.productId;
      const batch = (product.batches ?? []).find((item: any) => String(item._id ?? item.id) === entry.batchId);
      const available = Math.max(0, Number(batch?.quantity ?? product.quantity) || 0);
      const stockKey = `${productId}:${entry.batchId || ""}`;
      const existingProductWeight = selectedProducts
        .filter((item) => item.productId === productId && (item.batchId ?? "") === (entry.batchId ?? ""))
        .reduce((total, item) => total + Math.max(0, Number(item.quantity) || 0), 0)
        + (batchWeightsByProduct.get(stockKey) || 0);
      const totalRequestedWeight = existingProductWeight + weightKg;
      const overageKg = Math.max(0, totalRequestedWeight - available);
      const canUsePosBuffer =
        orderDeliveryType === "takeaway" &&
        posProductMode === "normal" &&
        isWeightBasedProduct(product) &&
        !entry.partName;
      if (
        overageKg > 0 &&
        (!canUsePosBuffer || available <= 0 || overageKg > POS_WEIGHT_OVERAGE_LIMIT_KG + 1e-9)
      ) {
        const allowed = canUsePosBuffer && available > 0
          ? available + POS_WEIGHT_OVERAGE_LIMIT_KG
          : available;
        toast({
          title: "Weight exceeds the POS limit",
          description: canUsePosBuffer && available > 0
            ? `${product.name} already has ${formatOrderWeight(existingProductWeight)} in the order. The maximum total is ${formatOrderWeight(allowed)}.`
            : `${product.name}: only ${formatOrderWeight(available)} is available.`,
          variant: "destructive",
        });
        return;
      }
      batchWeightsByProduct.set(stockKey, (batchWeightsByProduct.get(stockKey) || 0) + weightKg);
    }

    setSelectedProducts((current) => {
      let next = [...current];
      for (const { entry, product, weightKg } of preparedEntries) {
        const productId = entry.productId;
        const partNote = product.isDemoBigFishSelector && !entry.partName
          ? entry.partNote.trim() || undefined
          : undefined;
        const currentLine = next.find((item) => orderLineKey(item) === orderLineKey({
          productId, batchId: entry.batchId, partName: entry.partName,
        }));
        if (currentLine) {
          next = next.map((item) => orderLineKey(item) === orderLineKey(currentLine)
            ? { ...item, quantity: item.quantity + weightKg, partNote: partNote ?? item.partNote }
            : item);
        } else {
          next.push({
            productId,
            name: entry.partName ? `${product.name} - ${entry.partName}` : product.name,
            price: scaleEntryPrice(product, entry),
            unit: product.unit ?? "",
            quantity: weightKg,
            isCombo: false,
            ...(entry.batchId ? { batchId: entry.batchId } : {}),
            ...(entry.partName ? { partName: entry.partName } : {}),
            ...(partNote ? { partNote } : {}),
          });
        }
      }
      return next;
    });
    toast({
      title: "Weights added to order",
      description: preparedEntries.map(({ entry, product, weightKg }) => {
        const partNote = entry.partName || (product.isDemoBigFishSelector ? entry.partNote.trim() : "");
        return `${product.name}${partNote ? ` · ${partNote}` : ""} · ${formatOrderWeight(weightKg)}`;
      }).join(", "),
    });
    setScaleEntries([]);
  };

  const removeSelectedProduct = (line: { productId: string; batchId?: string; partName?: string }) => {
    const key = orderLineKey(line);
    setSelectedProducts((current) => current.filter((item) => orderLineKey(item) !== key));
    setScaleEntries((current) => current.filter((entry) => orderLineKey(entry) !== key));
    setEditingWeighedItem((current) => current && orderLineKey(current) === key ? null : current);
  };

  const beginEditingWeighedItem = (item: (typeof selectedProducts)[number]) => {
    const wholeKg = Math.floor(Math.max(0, Number(item.quantity) || 0));
    const grams = Math.round((Math.max(0, Number(item.quantity) || 0) - wholeKg) * 1000);
    setEditingWeighedItem({
      productId: item.productId,
      kg: String(wholeKg),
      grams: String(grams),
      partNote: item.partNote ?? "",
      partName: item.partName,
      batchId: item.batchId,
    });
  };

  const saveWeighedItemEdit = () => {
    if (!editingWeighedItem) return;
    const kgValue = editingWeighedItem.kg.trim() === "" ? 0 : Number(editingWeighedItem.kg);
    const gramsValue = editingWeighedItem.grams.trim() === "" ? 0 : Number(editingWeighedItem.grams);
    if (
      !Number.isInteger(kgValue) || kgValue < 0 ||
      !Number.isInteger(gramsValue) || gramsValue < 0 || gramsValue > 999
    ) {
      toast({ title: "Enter a valid weight", description: "Kilograms must be a whole number and grams must be from 0 to 999.", variant: "destructive" });
      return;
    }

    const nextWeight = Math.round((kgValue + gramsValue / 1000) * 1000) / 1000;
    if (nextWeight <= 0) {
      toast({ title: "Weight must be greater than zero", description: "Remove the item from the order if it should not be billed.", variant: "destructive" });
      return;
    }

    const product = productsForMode.find((candidate) => String(candidate._id) === editingWeighedItem.productId);
    if (!product) {
      toast({ title: "Product unavailable", description: "This item is no longer available in the selected hub.", variant: "destructive" });
      return;
    }

    const selectedBatch = (product.batches ?? []).find((batch: any) => String(batch._id ?? batch.id) === editingWeighedItem.batchId);
    const available = Math.max(0, Number(selectedBatch?.quantity ?? product.quantity) || 0);
    const canUsePosBuffer =
      orderDeliveryType === "takeaway" &&
      posProductMode === "normal" &&
      isWeightBasedProduct(product) &&
      !editingWeighedItem.partName &&
      available > 0;
    const currentLineWeight = selectedProducts.find((item) => orderLineKey(item) === orderLineKey(editingWeighedItem))?.quantity ?? 0;
    const maxAllowed = Math.max(
      available + (canUsePosBuffer ? POS_WEIGHT_OVERAGE_LIMIT_KG : 0),
      editingOrderId ? currentLineWeight : 0,
    );
    if (nextWeight > maxAllowed + 1e-9) {
      toast({
        title: "Weight exceeds the POS limit",
        description: canUsePosBuffer
          ? `${product.name}: the maximum total is ${formatOrderWeight(maxAllowed)}.`
          : `${product.name}: only ${formatOrderWeight(available)} is available.`,
        variant: "destructive",
      });
      return;
    }

    const updatedPartNote = editingWeighedItem.partNote.trim().slice(0, 100) || undefined;
    setSelectedProducts((current) => current.map((item) => orderLineKey(item) === orderLineKey(editingWeighedItem)
      ? {
          ...item,
          quantity: nextWeight,
          ...(product.isDemoBigFishSelector ? { partNote: updatedPartNote } : {}),
        }
      : item));
    setEditingWeighedItem(null);
    toast({
      title: "Weighed item updated",
      description: `${product.name}${editingWeighedItem.partName ? ` - ${editingWeighedItem.partName}` : ""} · ${formatOrderWeight(nextWeight)} · ${formatRupees(Number(selectedProducts.find((item) => orderLineKey(item) === orderLineKey(editingWeighedItem))?.price ?? product.price) * nextWeight)}`,
    });
  };

  const filteredCategories = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return productCategories;
    return productCategories.filter((c) => c.name.toLowerCase().includes(q));
  }, [productCategories, productSearch]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.trim().toLowerCase();
    if (!q) return allCustomers;
    return allCustomers.filter((c) =>
      [c.name, c.email, c.phone].some((v) => String(v ?? "").toLowerCase().includes(q))
    );
  }, [allCustomers, customerSearch]);

  const isNewCustomerEntry = useMemo(() => {
    const searchTrimmed = customerSearch.trim();
    if (!/^\d+$/.test(searchTrimmed)) return false;
    const digits = searchTrimmed.replace(/\D/g, "");
    if (digits.length !== 10) return false;
    const phoneMatches = allCustomers.filter((c: any) => (c.phone || "").replace(/\D/g, "").includes(digits));
    return phoneMatches.length === 0;
  }, [customerSearch, allCustomers]);

  const totalItemCount = useMemo(() => {
    const cust = orderItems.filter((it) => it.name.trim() && Number(it.quantity) > 0).length;
    return cust + selectedProducts.length;
  }, [orderItems, selectedProducts]);

  const appliedCoupons = useMemo(
    () => appliedCouponIds
      .map((id) => activeCoupons.find((c) => String(c._id) === id))
      .filter(Boolean) as any[],
    [activeCoupons, appliedCouponIds]
  );

  const couponDiscount = useMemo(() => {
    if (appliedCoupons.length === 0) return 0;
    let total = 0;
    for (const c of appliedCoupons) {
      const min = Number(c.minOrderAmount) || 0;
      if (itemsSubtotal < min) continue;
      if (!isCouponApplicable(c)) continue;
      const eligibleSubtotal = couponEligibleSubtotal(c);
      if (eligibleSubtotal <= 0) continue;
      const v = Number(c.discountValue) || 0;
      if (c.type === "percentage") {
        total += Math.round((eligibleSubtotal * v) / 100);
      } else {
        total += Math.min(eligibleSubtotal, v);
      }
    }
    return Math.min(itemsSubtotal, total);
  }, [appliedCoupons, itemsSubtotal, isCouponApplicable, couponEligibleSubtotal]);

  const selectedTimeslot = useMemo(
    () => activeTimeslots.find((t) => String(t._id) === selectedTimeslotId) || null,
    [activeTimeslots, selectedTimeslotId]
  );

  const slotExtraCharge = useMemo(() => Number(selectedTimeslot?.extraCharge) || 0, [selectedTimeslot]);

  const deliveryPincode = useMemo(() => {
    if (orderDeliveryType !== "delivery") return "";
    if (orderAddressMode === "saved" && chosenCustomer && selectedAddressIdx !== null) {
      return editedSavedAddress.pincode || "";
    }
    return newAddress.pincode || "";
  }, [orderDeliveryType, orderAddressMode, chosenCustomer, selectedAddressIdx, editedSavedAddress.pincode, newAddress.pincode]);

  const pincodeEntry = useMemo(() => {
    if (!deliveryPincode || !selectedSubHubId) return null;
    const normalizedPincode = String(deliveryPincode).trim();
    return subHubPincodes.find((p: any) => String(p?.pincode ?? "").trim() === normalizedPincode) || null;
  }, [deliveryPincode, selectedSubHubId, subHubPincodes]);

  const pincodeDeliveryCharge = useMemo(() => {
    if (orderDeliveryType !== "delivery") return 0;
    return Number(pincodeEntry?.charge) || 0;
  }, [pincodeEntry, orderDeliveryType]);

  const pincodeTimeDelay = useMemo(() => {
    if (orderDeliveryType !== "delivery") return 0;
    return Number(pincodeEntry?.timeDelay) || 0;
  }, [pincodeEntry, orderDeliveryType]);

  const isOutstationNeeded = useMemo(() =>
    orderDeliveryType === "delivery" && deliveryPincode.length === 6 && pincodeEntry === null,
    [orderDeliveryType, deliveryPincode, pincodeEntry]
  );

  // Auto-reset outstation toggle when pincode becomes serviceable or is cleared
  useEffect(() => {
    if (!isOutstationNeeded) setIsOutstationDelivery(false);
  }, [isOutstationNeeded]);

  // Reset new-address "saved" flag whenever the user edits any field.
  useEffect(() => { setNewAddressSaved(false); }, [newAddress]);

  // Derive whether the user has changed anything vs the last-committed baseline.
  // Save/Cancel only appear when this is true.
  const savedAddrDirty = JSON.stringify(editedSavedAddress) !== JSON.stringify(originalSavedAddress);

  // Sync delivery charge input from pincode-based charge whenever it changes,
  // unless we just restored it from an existing order (skipDeliveryChargeSyncRef).
  useEffect(() => {
    if (skipDeliveryChargeSyncRef.current) {
      skipDeliveryChargeSyncRef.current = false;
      return;
    }
    setDeliveryChargeInput(pincodeDeliveryCharge > 0 ? String(pincodeDeliveryCharge) : "");
  }, [pincodeDeliveryCharge]);

  const effectiveDeliveryCharge = useMemo(() => {
    if (orderDeliveryType !== "delivery") return 0;
    const v = Number(deliveryChargeInput);
    return isNaN(v) || v < 0 ? 0 : v;
  }, [deliveryChargeInput, orderDeliveryType]);

  const extraDiscountAmount = useMemo(() => {
    const v = Number(extraDiscount);
    if (isNaN(v) || v < 0) return 0;
    if (extraDiscountType === "percentage") {
      const pct = Math.min(100, v);
      const base = Math.max(0, itemsSubtotal - couponDiscount);
      return Math.floor(base * pct / 100);
    }
    return Math.floor(v);
  }, [extraDiscount, extraDiscountType, itemsSubtotal, couponDiscount]);

  const newOrderTotal = useMemo(
    () => Math.max(0, itemsSubtotal - couponDiscount - extraDiscountAmount + slotExtraCharge + effectiveDeliveryCharge),
    [itemsSubtotal, couponDiscount, extraDiscountAmount, slotExtraCharge, effectiveDeliveryCharge]
  );

  const customerDisplayPayload = useMemo(() => {
    const items = [
      ...orderItems
        .filter((it) => it.name && Number(it.quantity) > 0)
        .map((it) => ({ name: it.name, quantity: Number(it.quantity) || 0, price: Number(it.price) || 0, unit: it.unit || undefined })),
      ...selectedProducts.map((p) => {
        const weighed = getWeightPricing(p.unit).isWeightBased;
        return weighed
          ? { name: `${p.name} (${formatOrderWeight(p.quantity)})`, quantity: 1, price: orderProductAmount(p, p.quantity) }
          : { name: p.name, quantity: Number(p.quantity) || 0, price: Number(p.price) || 0 };
      }),
    ];
    const offers = activeCoupons.filter((c) => c.visibleOnWebsite !== false).slice(0, 3).map((c) => {
        const min = Number(c.minOrderAmount) || 0;
        const title = String(c.title || c.code || "Offer");
        const discountValue = Number(c.discountValue) || 0;
        const discount = c.type === "percentage" ? `${discountValue}% off` : `\u20B9${discountValue} off`;
        const adminDescription = String(c.description || "").trim();
      const minOrder = min > 0 ? `Minimum order \u20B9${Math.ceil(min)}` : "On eligible orders";
      const couponCode = c.code ? `Code ${String(c.code).trim()}` : "";
      const detail = [discount, minOrder, couponCode, adminDescription].filter(Boolean).join(" \u00b7 ");
        return { title, detail };
      });
    const inCart = new Set(selectedProducts.map((p) => String(p.productId)));
    const suggestions = subHubProducts
      .filter((p) => !inCart.has(String(p._id)) && Number(p.price) > 0 && stockOf(String(p._id)) > 0)
      .slice(0, 4)
      .map((p) => ({ name: String(p.name), price: Number(p.price), unit: p.unit || undefined, imageUrl: p.imageUrl || undefined }));
    const customer = {
      name: String(chosenCustomer?.name || newCustomer.name || "").trim(),
      phone: String(chosenCustomer?.phone || newCustomer.phone || "").trim(),
    };
    const walletBalance = Number(chosenCustomer?.walletBalance) || 0;
    const walletApplied = useWallet ? Math.min(walletBalance, newOrderTotal) : 0;
    const usesUpi = orderDeliveryType === "takeaway" && mainPaymentMode === "upi" && !takeawayUnpaid;
    const amountDue = usesUpi ? Math.max(0, newOrderTotal - walletApplied) : newOrderTotal;
    return { customer, subHubId: selectedSubHubId, items, subtotal: itemsSubtotal, total: newOrderTotal, amountDue, offers, suggestions };
  }, [selectedSubHubId, orderItems, selectedProducts, activeCoupons, itemsSubtotal, newOrderTotal, subHubProducts, stockOf, chosenCustomer, newCustomer.name, newCustomer.phone, useWallet, orderDeliveryType, mainPaymentMode, takeawayUnpaid]);
  // Only the active new-order POS page owns the counter display. The Orders
  // list shares this component and has an empty form state; pushing from there
  // would incorrectly clear the live customer screen during navigation.
  const customerDisplay = useCustomerDisplay(customerDisplayPayload, isCreatePage && !isEditPage && !editingOrderId);
  useEffect(() => {
    if (customerDisplay.payment.status === "pending" && (mainPaymentMode !== "upi" || takeawayUnpaid)) void customerDisplay.cancelQr();
  }, [mainPaymentMode, takeawayUnpaid, customerDisplay.payment.status]);
  // Selecting UPI shows the payment QR on the customer screen automatically.
  const autoQrWanted = !editingOrderId && orderDeliveryType === "takeaway" && mainPaymentMode === "upi" && !takeawayUnpaid && customerDisplayPayload.amountDue >= 1 && customerDisplay.payment.status === "none" && !customerDisplay.error;
  useEffect(() => {
    if (!autoQrWanted || customerDisplay.busy) return;
    const t = setTimeout(() => { void customerDisplay.requestQr(); }, 200);
    return () => clearTimeout(t);
  }, [autoQrWanted, newOrderTotal, customerDisplay.busy, customerDisplay.error]);

  const paidTotal = useMemo(
    () => paymentEntries.reduce((s, p) => s + (Number(p.amount) || 0), 0),
    [paymentEntries]
  );
  const dueAmount = Math.max(0, newOrderTotal - paidTotal);

  const PAYMENT_MODES = [
    { value: "cash", label: "Cash", Icon: Banknote },
    { value: "upi", label: "UPI", Icon: Smartphone },
    { value: "card", label: "Card", Icon: CreditCard },
    { value: "bank_transfer", label: "Bank Transfer", Icon: Landmark },
    { value: "other", label: "Other", Icon: Tag },
  ];

  // Recompute paymentStatus + paymentEntries whenever the user changes main mode, wallet toggle, or total
  useEffect(() => {
    // Skip once when we've just loaded an existing order — its saved entries take priority.
    if (skipPaymentRecomputeRef.current) {
      skipPaymentRecomputeRef.current = false;
      return;
    }
    // In edit mode, add back the wallet amount already used by this order
    // because the customer's balance was already debited when the order was placed.
    const rawWalletBal = Number(chosenCustomer?.walletBalance) || 0;
    const sameCustomerAsOrder = editingOrderId && editingOrderCustomerId && String(chosenCustomer?.id) === editingOrderCustomerId;
    const walletBal = rawWalletBal + (sameCustomerAsOrder ? editingOrderWalletUsed : 0);
    const walletApplied = useWallet && walletBal > 0 ? Math.min(walletBal, newOrderTotal) : 0;
    const remaining = Math.max(0, newOrderTotal - walletApplied);

    if (walletApplied > 0 && remaining > 0) {
      // Wallet covers part + remaining via main mode.
      if (mainPaymentMode === "upi" || mainPaymentMode === "card") {
        // UPI is an immediate payment — wallet + UPI together cover the full total now → "paid".
        setPaymentStatus("paid");
        setPaymentEntries([
          { mode: "wallet", amount: String(walletApplied), reference: "" },
          { mode: "upi", amount: String(remaining), reference: "" },
        ]);
      } else {
        // Cash/COD: wallet is deducted now but cash is collected at delivery → "partial".
        // Only record the wallet entry as paid; the cash portion remains due.
        setPaymentStatus("partial");
        setPaymentEntries([
          { mode: "wallet", amount: String(walletApplied), reference: "" },
        ]);
      }
    } else if (walletApplied >= newOrderTotal && newOrderTotal > 0) {
      // Wallet covers everything
      setPaymentStatus("paid");
      setPaymentEntries([{ mode: "wallet", amount: String(walletApplied), reference: "" }]);
    } else if (mainPaymentMode === "upi" || mainPaymentMode === "card") {
      setPaymentStatus("paid");
      setPaymentEntries([{ mode: "upi", amount: String(newOrderTotal || 0), reference: "" }]);
    } else {
      // Cash / COD
      setPaymentStatus("unpaid");
      setPaymentEntries([{ mode: "cash", amount: "0", reference: "" }]);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainPaymentMode, useWallet, newOrderTotal, chosenCustomer?.walletBalance, editingOrderId, editingOrderWalletUsed]);

  // Takeaway "Unpaid" + wallet: if the wallet balance fully covers the total while
  // "Unpaid" is still selected, the order is no longer actually unpaid — it stays on
  // the Unpaid selector (grey/disabled in the UI) but is recorded as fully paid via
  // wallet in the payload builder below, instead of silently switching to Cash.

  const toggleCoupon = (id: string) => {
    setAppliedCouponIds((ids) => (ids.includes(id) ? [] : [id]));
    setCouponError("");
  };

  const applyCouponByCode = () => {
    const code = couponCode.trim().toUpperCase();
    if (!code) { setCouponError("Enter a coupon code"); return; }
    const match = activeCoupons.find((c) => String(c.code).toUpperCase() === code);
    if (!match) { setCouponError("Invalid or inactive coupon"); return; }
    if (!isCouponApplicable(match)) { setCouponError("Coupon not valid for the items in this order"); return; }
    const min = Number(match.minOrderAmount) || 0;
    if (itemsSubtotal < min) { setCouponError(`Min order ₹${min} required`); return; }
    const id = String(match._id);
    if (appliedCouponIds.includes(id)) { setCouponError("Coupon already applied"); return; }
    setAppliedCouponIds([id]);
    setCouponCode("");
    setCouponError("");
  };

  const handleCreateOrder = async () => {
    // Validate customer
    let customerName = "";
    let phone = "";
    let email = "";
    let customerId: string | undefined;

    const enteredName = newCustomer.name.trim();
    const enteredPhone = newCustomer.phone.trim();
    const hasValidPhone = /^\d{10}$/.test(enteredPhone);
    const hasManualCustomer = !chosenCustomer && Boolean(enteredName && hasValidPhone);
    if (chosenCustomer) {
      customerName = chosenCustomer.name?.trim() || "";
      // If customer account has no name, fall back to the name stored on its address.
      if (!customerName) {
        if (orderAddressMode === "saved" && selectedAddressIdx !== null) {
          const a = (chosenCustomer.addresses ?? [])[selectedAddressIdx] as any;
          customerName = (a?.name || a?.contactName || "").trim();
        } else if (orderAddressMode === "new") {
          customerName = newAddress.name?.trim() || "";
        }
      }
      phone = chosenCustomer.phone;
      email = chosenCustomer.email;
      customerId = chosenCustomer.id;
    } else if (orderDeliveryType === "takeaway") {
      if (enteredPhone && !hasValidPhone) {
        toast({ title: "Invalid phone", description: "If entered, the phone number must contain 10 digits.", variant: "destructive" });
        return;
      }
      customerName = enteredName;
      phone = enteredPhone;
      email = newCustomer.email.trim();
    } else if (customerMode === "existing" && !isNewCustomerEntry && !hasManualCustomer) {
      if (!chosenCustomer) {
        toast({ title: "Select a customer", description: "Pick an existing customer or switch to 'New Customer'.", variant: "destructive" });
        return;
      }
    } else {
      if (!enteredName) {
        toast({ title: "Customer name required", variant: "destructive" });
        return;
      }
      if (!enteredPhone) {
        toast({ title: "Phone number required", description: "Phone is required for new customers.", variant: "destructive" });
        return;
      }
      if (!hasValidPhone) {
        toast({ title: "Invalid phone", description: "Phone must be a 10-digit number.", variant: "destructive" });
        return;
      }
      customerName = enteredName;
      phone = enteredPhone;
      email = newCustomer.email.trim();
    }
    const createCustomerIfMissing =
      !customerId &&
      Boolean(customerName.trim() && hasValidPhone) &&
      (customerMode === "new" || isNewCustomerEntry || hasManualCustomer);

    // Validate hub
    if (!selectedSuperHubId || !selectedSubHubId) {
      toast({ title: "Select a hub", description: "Choose both super-hub and sub-hub to fulfil this order.", variant: "destructive" });
      return;
    }

    // Validate items (products + custom)
    const productItems = selectedProducts
      .filter((p) => p.quantity > 0)
      .map((p) => ({
        productId: p.productId,
        ...(p.batchId ? { batchId: p.batchId } : {}),
        ...(p.partName ? { parentProductId: p.productId, partName: p.partName } : {}),
        ...(p.partNote?.trim()
          ? {
            partNote: p.partNote.trim().slice(0, 100),
            ...(!p.partName && isSurmaiPartName(p.partNote.trim()) ? { partName: p.partNote.trim() } : {}),
          }
          : {}),
        name: p.name,
        price: p.partName ? Number(p.price) || 0 : orderProductPriceForApi(p),
        quantity: p.quantity,
        unit: isWeightBasedProduct(p) ? "per kg" : p.unit,
      }));
    const customItems = orderItems
      .map((it) => ({
        name: it.name.trim(),
        price: Number(it.price) || 0,
        quantity: Number(it.quantity) || 0,
        unit: it.unit.trim(),
      }))
      .filter((it) => it.name && it.quantity > 0);
    const cleanItems = [...productItems, ...customItems];
    if (cleanItems.length === 0) {
      toast({ title: "Add at least one item", description: "Pick a product from the sub-hub catalog or add a custom item.", variant: "destructive" });
      return;
    }

    // Resolve address for delivery
    let address = "";
    let deliveryArea = "";
    let deliveryAddressDetail: any = undefined;
    if (orderDeliveryType === "delivery") {
      if (chosenCustomer && orderAddressMode === "saved" && selectedAddressIdx !== null) {
        const f = editedSavedAddress;
        if (!f.building.trim()) {
          toast({ title: "Building / Flat No required", description: "Enter the building or flat number for the delivery address.", variant: "destructive" });
          return;
        }
        if (!f.pincode || !/^\d{6}$/.test(f.pincode)) {
          toast({ title: "Pincode required", description: "Enter a valid 6-digit pincode for the delivery address.", variant: "destructive" });
          return;
        }
        address = [f.building, f.street, f.area, f.landmark, f.city, f.state, f.pincode].filter(Boolean).join(", ");
        deliveryArea = f.area || f.city || "";
        deliveryAddressDetail = { label: f.label, name: f.name, phone: f.phone, building: f.building, street: f.street, area: f.area, landmark: f.landmark, pincode: f.pincode, city: f.city, state: f.state };
      } else {
        const f = newAddress;
        if (!f.name.trim()) {
          toast({ title: "Recipient name required", description: "Enter the full name for the delivery address.", variant: "destructive" });
          return;
        }
        if (!f.phone || !/^\d{10}$/.test(f.phone)) {
          toast({ title: "Phone required", description: "Enter a valid 10-digit phone for the delivery address.", variant: "destructive" });
          return;
        }
        if (!f.building.trim()) {
          toast({ title: "Building / Flat No required", description: "Enter the building or flat number for the delivery address.", variant: "destructive" });
          return;
        }
        if (!f.area.trim()) {
          toast({ title: "Area / Suburb required", description: "Enter the area or suburb for the delivery address.", variant: "destructive" });
          return;
        }
        if (!f.pincode || !/^\d{6}$/.test(f.pincode)) {
          toast({ title: "Pincode required", description: "Enter a valid 6-digit pincode for the delivery address.", variant: "destructive" });
          return;
        }
        address = formatAddressOneLine(f);
        deliveryArea = f.area || "";
        deliveryAddressDetail = {
          label: f.label,
          type: (f.label || "Home").toLowerCase(),
          name: f.name.trim(),
          phone: f.phone.trim(),
          building: f.building.trim(),
          street: f.street.trim(),
          area: f.area.trim(),
          pincode: f.pincode.trim(),
        };
      }
      if (!address) {
        toast({ title: "Delivery address required", variant: "destructive" });
        return;
      }
      if (isOutstationNeeded && !isOutstationDelivery) {
        toast({ title: "Pincode not serviceable", description: `Pincode ${deliveryPincode} is outside our service area. Enable "Outstation Delivery" in the address section to proceed.`, variant: "destructive" });
        return;
      }
    } else if (orderDeliveryType === "takeaway") {
      // Address is optional for takeaway — only resolve if something was filled in
      if (chosenCustomer && orderAddressMode === "saved" && selectedAddressIdx !== null) {
        const f = editedSavedAddress;
        if (f.building.trim()) {
          address = [f.building, f.street, f.area, f.landmark, f.city, f.state, f.pincode].filter(Boolean).join(", ");
          deliveryArea = f.area || f.city || "";
          deliveryAddressDetail = { label: f.label, name: f.name, phone: f.phone, building: f.building, street: f.street, area: f.area, landmark: f.landmark, pincode: f.pincode, city: f.city, state: f.state };
        }
      } else if (newAddress.building.trim()) {
        address = formatAddressOneLine(newAddress);
        deliveryArea = newAddress.area || "";
        deliveryAddressDetail = { label: newAddress.label, type: (newAddress.label || "Home").toLowerCase(), name: newAddress.name.trim(), phone: newAddress.phone.trim(), building: newAddress.building.trim(), street: newAddress.street.trim(), area: newAddress.area.trim(), pincode: newAddress.pincode.trim() };
      }
    }

    const superHub = superHubs.find((h) => h.id === selectedSuperHubId);
    const subHub = subHubs.find((h) => h.id === selectedSubHubId);

    // Normal POS sales are immediate takeaways. POS preorders still use the
    // selected future date and hub timeslot, even though they are takeaways.
    const isPreorderSale = posProductMode === "preorder";
    if (isPreorderSale || orderDeliveryType === "delivery") {
      if (isPreorderSale && !orderDate) {
        toast({ title: "Pick a preorder date", variant: "destructive" });
        return;
      }
      if (!isExpressOrder && orderScheduleType === "slot" && timeslots.length > 0) {
        if (activeTimeslots.length === 0) {
          toast({ title: "No common pickup slot", description: "The selected preorder products do not share an available timeslot for this date.", variant: "destructive" });
          return;
        }
        if (!selectedTimeslotId || !activeTimeslots.some((slot) => String(slot._id) === selectedTimeslotId)) {
          toast({ title: "Pick a pickup slot", description: "Please select a time slot available for every preorder product in this order.", variant: "destructive" });
          return;
        }
      }
      if (orderDeliveryType === "delivery" && !orderDate) {
        toast({ title: "Pick a delivery date", variant: "destructive" });
        return;
      }
    }

    // Validate payment (takeaway orders are always paid at pickup — skip validation)
    // A fully discounted order has no payable amount, so stale payment
    // entries from the original order must not block saving the edit.
    if (newOrderTotal > 0 && orderDeliveryType !== "takeaway" && paymentStatus !== "unpaid") {
      const validEntries = paymentEntries.filter((p) => p.mode && Number(p.amount) > 0);
      if (validEntries.length === 0) {
        toast({ title: "Add payment details", description: "Enter at least one payment with mode and amount.", variant: "destructive" });
        return;
      }
      if (paymentStatus === "paid" && paidTotal !== newOrderTotal) {
        toast({ title: "Payment mismatch", description: `Total paid (${formatRupees(paidTotal)}) must equal order total (${formatRupees(newOrderTotal)}).`, variant: "destructive" });
        return;
      }
      if (paymentStatus === "partial" && (paidTotal <= 0 || paidTotal >= newOrderTotal)) {
        toast({ title: "Invalid partial payment", description: `Paid amount must be between ₹0 and ${formatRupees(newOrderTotal)}.`, variant: "destructive" });
        return;
      }
    }

    setCreatingSaving(true);
    try {
      const takeawayWalletEntry = paymentEntries.find((p) => p.mode === "wallet");
      const takeawayWalletAmount = Math.min(Number(takeawayWalletEntry?.amount) || 0, newOrderTotal);
      const takeawayRemaining = Math.max(0, newOrderTotal - takeawayWalletAmount);
      const payload: any = {
        customerId,
        customerName, phone, email,
        items: cleanItems,
        orderType: posProductMode === "preorder" ? "preorder" : "normal",
        deliveryType: orderDeliveryType,
        address,
        deliveryArea,
        deliveryAddressDetail,
        superHubId: selectedSuperHubId,
        superHubName: superHub?.name ?? "",
        subHubId: selectedSubHubId,
        subHubName: subHub?.name ?? "",
        notes: orderNotes.trim(),
        // On edits, omit status entirely so the backend keeps the existing stage.
        // On new orders, set the initial POS status.
        ...(!editingOrderId && { status: isPreorderSale ? "created" : "takeaway" }),
        createCustomerIfMissing,
        newCustomerExtras: createCustomerIfMissing ? {
          dateOfBirth: newCustomer.dateOfBirth.trim(),
        } : undefined,
        // Pricing breakdown
        subtotal: itemsSubtotal,
        discount: couponDiscount + extraDiscountAmount,
        extraDiscount: extraDiscountAmount,
        extraDiscountValue: Number(extraDiscount) || 0,
        extraDiscountType: extraDiscountType,
        slotCharge: slotExtraCharge,
        deliveryCharge: effectiveDeliveryCharge,
        total: newOrderTotal,
        // Coupons (multi)
        couponId: appliedCoupons[0] ? String(appliedCoupons[0]._id) : undefined,
        couponCode: appliedCoupons[0]?.code,
        couponTitle: appliedCoupons[0]?.title,
        couponIds: appliedCoupons.map((c) => String(c._id)),
        couponCodes: appliedCoupons.map((c) => c.code),
        coupons: appliedCoupons.map((c) => ({
          id: String(c._id),
          code: c.code,
          title: c.title,
          type: c.type,
          discountValue: Number(c.discountValue) || 0,
          minOrderAmount: Number(c.minOrderAmount) || 0,
        })),
        // Payment — takeaway orders default to fully collected at pickup, so we force
        // "paid" and cover the whole total. Any wallet amount already allocated by the
        // payment-entries effect (based on the "Use FishTokri Wallet" toggle) is honored
        // first, and only the remainder is charged to the main payment mode — the wallet
        // portion must never be silently dropped in favor of cash/UPI for the full amount.
        // If the cashier explicitly marks the takeaway order as unpaid, nothing is charged
        // to cash/UPI — only a wallet amount already applied is collected (if any), and the
        // rest is left due. If the wallet balance happens to fully cover the total while
        // Unpaid is still selected, the order is recorded as fully paid via wallet instead
        // (the Unpaid button is greyed out in the UI in that case, but the cashier may not
        // have switched off it yet, so the payload still reflects the true payment state).
        paymentStatus: orderDeliveryType === "takeaway"
          ? (takeawayUnpaid
              ? (takeawayWalletAmount >= newOrderTotal && newOrderTotal > 0 ? "paid" : takeawayWalletAmount > 0 ? "partial" : "unpaid")
              : mainPaymentMode === "upi" && customerDisplayPayload.amountDue > 0
                ? "paid"
                : "paid")
          : paymentStatus,
        paidAmount: orderDeliveryType === "takeaway"
          ? (takeawayUnpaid
              ? takeawayWalletAmount
              : newOrderTotal)
          : paidTotal,
        dueAmount: orderDeliveryType === "takeaway"
          ? (takeawayUnpaid
              ? Math.max(0, newOrderTotal - takeawayWalletAmount)
              : 0)
          : undefined,
        paymentMode: orderDeliveryType === "takeaway"
          ? (takeawayUnpaid
              ? (takeawayWalletAmount > 0 ? "wallet" : (mainPaymentMode || "cash"))
              : (takeawayWalletAmount >= newOrderTotal && newOrderTotal > 0 ? "wallet" : (mainPaymentMode || "cash")))
          : paymentEntries[0]?.mode,
        payments: orderDeliveryType === "takeaway"
          ? (takeawayUnpaid
              ? (takeawayWalletAmount > 0 ? [{ mode: "wallet", amount: takeawayWalletAmount, reference: "" }] : [])
              : [
                  ...(takeawayWalletAmount > 0 ? [{ mode: "wallet", amount: takeawayWalletAmount, reference: "" }] : []),
                  ...(takeawayRemaining > 0 ? [{ mode: mainPaymentMode || "cash", amount: takeawayRemaining, reference: "" }] : []),
                ])
          : paymentEntries
              .filter((p) => p.mode && Number(p.amount) > 0)
              .map((p) => ({
                mode: p.mode,
                amount: Number(p.amount) || 0,
                reference: p.reference?.trim() || "",
              })),
        // Normal takeaway sales are instant; preorders retain their future
        // date and pickup slot while remaining takeaway orders.
        isExpress: isExpressOrder,
        scheduleType: isPreorderSale ? "slot" : orderDeliveryType === "takeaway" ? "instant" : isExpressOrder ? "express" : orderScheduleType,
        deliveryDate: isPreorderSale ? orderDate : orderDeliveryType === "takeaway" ? getTodayIST() : orderDate,
        timeslotId: (isPreorderSale || (orderDeliveryType !== "takeaway" && !isExpressOrder))
          ? (selectedTimeslot ? String(selectedTimeslot._id) : undefined)
          : undefined,
        timeslotLabel: isPreorderSale ? selectedTimeslot?.label : orderDeliveryType === "takeaway" ? undefined : isExpressOrder ? "Express order by Porter" : selectedTimeslot?.label,
        timeslotStart: isPreorderSale ? selectedTimeslot?.startTime : (orderDeliveryType === "takeaway" || isExpressOrder) ? undefined : selectedTimeslot?.startTime,
        timeslotEnd: isPreorderSale ? selectedTimeslot?.endTime : (orderDeliveryType === "takeaway" || isExpressOrder) ? undefined : selectedTimeslot?.endTime,
      };
      // The edit route is authoritative while the order/customer data is
      // loading. Fall back to its URL id so an edit can never become a new
      // order if React state has not finished settling.
      const activeEditingOrderId = editingOrderId || editIdFromUrl;
      const url = activeEditingOrderId ? `/api/orders/${activeEditingOrderId}` : "/api/orders";
      const method = activeEditingOrderId ? "PUT" : "POST";
      await apiFetch(url, { method, body: stringifyRequestBody(payload) });
      if (!activeEditingOrderId) {
        const upiPaidAtCheckout = orderDeliveryType === "takeaway"
          && mainPaymentMode === "upi"
          && !takeawayUnpaid
          && customerDisplayPayload.amountDue > 0;
        await customerDisplay.announce({
          name: customerName,
          phone,
        }, upiPaidAtCheckout ? { amount: newOrderTotal } : undefined);
      }

      // If a saved address was used and may have been edited, sync it back to the customer record
      if (customerId && orderDeliveryType === "delivery" && orderAddressMode === "saved" && selectedAddressIdx !== null && chosenCustomer) {
        try {
          const currentAddresses = Array.isArray(chosenCustomer.addresses) ? [...chosenCustomer.addresses] : [];
          const f = editedSavedAddress;
          const updatedAddr = {
            ...(currentAddresses[selectedAddressIdx] ?? {}),
            label: f.label,
            name: f.name,
            phone: f.phone,
            building: f.building,
            street: f.street,
            area: f.area,
            landmark: f.landmark,
            pincode: f.pincode,
            city: f.city,
            state: f.state,
          };
          currentAddresses[selectedAddressIdx] = updatedAddr;
          await apiFetch(`/api/customers/${customerId}`, {
            method: "PUT",
            body: JSON.stringify({ addresses: currentAddresses }),
          });
        } catch {
          // Non-fatal — address sync failure doesn't block the order
        }
      }

      toast({ title: editingOrderId ? "Order updated" : "Order created", description: `${customerName} · ${formatRupees(cleanItems.reduce((s, i) => s + i.price * i.quantity, 0))}` });
      // Play the order alert bell for manually created orders (POS),
      // the same way it fires for orders arriving via polling.
      if (!editingOrderId) playOrderAlertOnce();
      resetCreateForm();
      setLocation("/orders");
      load();
      loadStats();
    } catch (err: any) {
      toast({ title: editingOrderId || editIdFromUrl ? "Failed to update order" : "Failed to create order", description: err.message, variant: "destructive" });
    } finally {
      setCreatingSaving(false);
    }
  };

  useEffect(() => {
    apiFetch("/api/users?role=delivery_person&limit=100")
      .then((d) => setDeliveryPersons(d.users ?? []))
      .catch(() => {});
  }, []);

  // Load UPI variants + payment types on mount
  useEffect(() => {
    apiFetch("/api/upi-variants")
      .then((d) => setUpiVariants(d.variants ?? []))
      .catch(() => {});
    apiFetch("/api/payment-types")
      .then((d) => setCustomPaymentTypes(d.types ?? []))
      .catch(() => {});
  }, []);

  // UPI variant and payment type management functions
  const addUpiVariant = async () => {
    const name = upiVariantInput.trim();
    if (!name) return;
    try {
      const d = await apiFetch("/api/upi-variants", { method: "POST", body: JSON.stringify({ name }) });
      setUpiVariants(d.variants ?? []);
      setUpiVariantInput("");
    } catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
  };

  const renameUpiVariant = async (oldName: string) => {
    const newName = editVariantValue.trim();
    if (!newName) return;
    try {
      const d = await apiFetch(`/api/upi-variants/${encodeURIComponent(oldName)}`, { method: "PUT", body: JSON.stringify({ newName }) });
      setUpiVariants(d.variants ?? []);
      setEditingVariant(null);
      setEditVariantValue("");
    } catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
  };

  const deleteUpiVariant = async (name: string) => {
    try {
      const d = await apiFetch(`/api/upi-variants/${encodeURIComponent(name)}`, { method: "DELETE" });
      setUpiVariants(d.variants ?? []);
    } catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
  };

  // Payment Types management functions
  const addPaymentType = async () => {
    const name = paymentTypeInput.trim();
    if (!name) return;
    try {
      const d = await apiFetch("/api/payment-types", { method: "POST", body: JSON.stringify({ name }) });
      setCustomPaymentTypes(d.types ?? []);
      setPaymentTypeInput("");
    } catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
  };

  const renamePaymentType = async (oldName: string) => {
    const newName = editPayTypeValue.trim();
    if (!newName) return;
    try {
      const d = await apiFetch(`/api/payment-types/${encodeURIComponent(oldName)}`, { method: "PUT", body: JSON.stringify({ newName }) });
      setCustomPaymentTypes(d.types ?? []);
      setEditingPayType(null);
      setEditPayTypeValue("");
    } catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
  };

  const deletePaymentType = async (name: string) => {
    try {
      const d = await apiFetch(`/api/payment-types/${encodeURIComponent(name)}`, { method: "DELETE" });
      setCustomPaymentTypes(d.types ?? []);
    } catch (err: any) { toast({ title: "Error", description: err.message, variant: "destructive" }); }
  };

  // Client-side paid filter on top of loaded orders
  const displayedOrders = useMemo(() => {
    let list = orders;
    if (payFilter) {
      list = list.filter((o) => o.paymentStatus === "paid");
      if (payModeFilter) {
        list = list.filter((o) => {
          const mode = String(o.paymentMode || "").toLowerCase();
          return mode === payModeFilter;
        });
      }
    }
    return list;
  }, [orders, payFilter, payModeFilter]);

  // Persons to show in the modal (hub-filtered or all)
  const modalPersons = useMemo(() => {
    if (!selectedOrder) return deliveryPersons;
    const { persons, filtered } = getDeliveryPersonsForOrder(selectedOrder, deliveryPersons);
    if (showAllPersons || !filtered) return deliveryPersons;
    return persons;
  }, [selectedOrder, deliveryPersons, showAllPersons]);

  const modalFiltered = useMemo(() => {
    if (!selectedOrder) return false;
    const { filtered } = getDeliveryPersonsForOrder(selectedOrder, deliveryPersons);
    return filtered;
  }, [selectedOrder, deliveryPersons]);

  const modalFilteredCount = useMemo(() => {
    if (!selectedOrder) return deliveryPersons.length;
    const { persons } = getDeliveryPersonsForOrder(selectedOrder, deliveryPersons);
    return persons.length;
  }, [selectedOrder, deliveryPersons]);

  const effectiveStatus = useMemo(() => {
    if (activeTab === "deleted") return "";
    if (statusFilter) return statusFilter;
    if (activeTab === "current") return ACTIVE_STATUSES.join(",");
    if (activeTab === "history") return HISTORY_STATUSES.join(",");
    if (activeTab === "invoices") return HISTORY_STATUSES.join(",");
    return "";
  }, [activeTab, statusFilter]);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const params = new URLSearchParams({
        q: search,
        sort: sortField,
        order: sortDir,
        page: String(page),
        limit: String(LIMIT),
      });
      if (activeTab === "deleted") {
        params.set("tab", "deleted");
      } else if (activeTab === "preorder") {
        params.set("orderType", "preorder");
      } else if (activeTab === "current" || activeTab === "history" || activeTab === "invoices") {
        params.set("tab",
          activeTab === "invoices" ? "history" :
          activeTab
        );
      }
      if (activeTab === "current") params.set("deliveryDateFilter", "today");
      if (statusFilter && activeTab !== "deleted") {
        params.set("status", statusFilter);
      }
      if (deliveryTypeFilter) params.set("deliveryType", deliveryTypeFilter);
      // Only send date-range params when on the All Orders tab.
      if (activeTab === "all" && dateFrom) params.set("from", dateFrom);
      if (activeTab === "all" && dateTo) params.set("to", dateTo);

      const data = await apiFetch(`/api/orders?${params}`);
      orderLoadErrorShownRef.current = false;
      const loadedOrders = data.orders ?? [];
      setOrders(loadedOrders);
      setTotal(data.total ?? 0);
      setPages(data.pages ?? 1);

      // Auto-apply UPI mode for storefront orders (orderId starts with "FT" but
      // not "FTS" which is admin-generated). Covers FTW, FTN, and any future FT* prefixes.
      // Skip cancelled/paid orders. ftwInFlightRef guards against concurrent duplicate calls
      // for the same order; it is cleared on completion so every poll re-verifies the DB value.
      const ftwToFix: any[] = loadedOrders.filter((o: any) => {
        // Strip leading '#' — orderId may be stored as "#FTW..." or "FTW..."
        const oid = String(o.orderId ?? "").replace(/^#+/, "");
        if (!oid.startsWith("FT") || oid.startsWith("FTS")) return false;
        if (ftwInFlightRef.current.has(String(o._id))) return false;
        // Only touch brand-new pending orders — leave delivered, confirmed, cancelled,
        // paid and any other historical orders completely untouched.
        if (String(o.status ?? "").toLowerCase() !== "pending") return false;
        if (String(o.paymentStatus ?? "").toLowerCase() === "paid") return false;
        const effectiveMode = orderPaymentModeKey(o);
        const alreadyUpi = effectiveMode === "upi";
        return !alreadyUpi;
      });
      for (const o of ftwToFix) {
        ftwInFlightRef.current.add(String(o._id));
        const total = Number(o.total) || 0;
        (async () => {
          try {
            const effectiveMode = orderPaymentModeKey(o);
            const alreadyUpi = effectiveMode === "upi";
            if (!alreadyUpi) {
              await apiFetch(`/api/orders/${String(o._id)}`, {
                method: "PUT",
                body: JSON.stringify({
                  paymentMode: "upi",
                  payments: [{ mode: "upi", amount: total, reference: "" }],
                }),
              });
              setOrders((prev) =>
                prev.map((ord) =>
                  String(ord._id) === String(o._id)
                    ? { ...ord, paymentMode: "upi", payments: [{ mode: "upi", amount: total, reference: "" }] }
                    : ord
                )
              );
            }
          } catch {
            // Non-fatal — will retry on next poll
          } finally {
            // Always clear in-flight flag so the next poll re-checks the DB value
            ftwInFlightRef.current.delete(String(o._id));
          }
        })();
      }

    } catch (err: any) {
      if (!orderLoadErrorShownRef.current) {
        orderLoadErrorShownRef.current = true;
        toast({ title: "Error loading orders", description: err.message, variant: "destructive" });
      }
    } finally { setLoading(false); }
  }, [search, sortField, sortDir, page, activeTab, statusFilter, deliveryTypeFilter, dateFrom, dateTo, toast]);

  const loadStats = useCallback(async () => {
    try {
      const data = await apiFetch("/api/orders/stats");
      setStatsData(data.stats ?? {});
      setStatsTotals({
        total: data.total,
        currentTotal: data.currentTotal,
        historyTotal: data.historyTotal,
        todayTotal: data.todayTotal,
        preorderTotal: data.preorderTotal ?? 0,
        deletedTotal: data.deletedTotal ?? 0,
      });
    } catch { }
  }, []);

  useEffect(() => {
    if (isCreatePage) return;
    loadStats();
  }, [loadStats, isCreatePage]);
  useEffect(() => {
    if (activeTab === "current" || activeTab === "history") setActiveTab("all");
  }, [activeTab]);
  useEffect(() => { setPage(1); }, [activeTab, search, statusFilter, deliveryTypeFilter, dateFrom, dateTo, sortField, sortDir]);
  useEffect(() => {
    if (isCreatePage) return;
    load();
  }, [load, isCreatePage]);

  // Clear the delivery-date range filter when leaving the "All Orders" tab —
  // it only applies there, so stale values shouldn't bleed into other tabs.
  useEffect(() => {
    if (activeTab !== "all") {
      setDateFrom("");
      setDateTo("");
    }
  }, [activeTab]);

  useEffect(() => {
    if (isCreatePage) return;
    const id = setInterval(() => { load(true); loadStats(); }, 5000);
    return () => clearInterval(id);
  }, [load, loadStats, isCreatePage]);

  const handleStatusUpdate = async () => {
    if (!selectedOrder || !editStatus) return;

    // When cancelling via the status dropdown, open the reason dialog instead of
    // submitting directly — cancellation reason is required for the WhatsApp message.
    if (editStatus === "cancelled") {
      setRejectingOrder(selectedOrder);
      setRejectReason("");
      return;
    }

    // When marking as delivered, prompt for payment collection unless already fully paid.
    if (editStatus === "delivered" && selectedOrder.paymentStatus !== "paid") {
      const total = Number(selectedOrder.total) > 0
        ? Number(selectedOrder.total)
        : orderTotal(selectedOrder.items);
      const alreadyPaid = Number(selectedOrder.paidAmount) || 0;
      const due = Math.max(0, total - alreadyPaid);
      setDeliverPayStatus("paid");
      setDeliverPayEntries([
        { mode: "cash", amount: String(due), reference: "" },
      ]);
      setDeliverPayOpen(true);
      return;
    }

    setSavingStatus(true);
    try {
      await apiFetch(`/api/orders/${selectedOrder._id}`, { method: "PUT", body: JSON.stringify({ status: editStatus }) });
      const movedOutOfDelivered =
        selectedOrder.status === "delivered" &&
        editStatus !== "delivered" &&
        editStatus !== "cancelled";
      toast({
        title: "Order status updated",
        description: movedOutOfDelivered
          ? "Previous payment info was cleared. Re-record payment when delivered again."
          : undefined,
      });
      setSelectedOrder((o: any) => {
        const next: any = { ...o, status: editStatus };
        if (movedOutOfDelivered) {
          const totalAmt = Number(o?.total) > 0 ? Number(o.total) : orderTotal(o?.items);
          next.payments = [];
          next.paymentStatus = "unpaid";
          next.paidAmount = 0;
          next.paymentMode = "";
          next.dueAmount = totalAmt;
        }
        return next;
      });
      load();
      loadStats();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally { setSavingStatus(false); }
  };

  const deliverPayPaidTotal = useMemo(
    () => deliverPayEntries.reduce((s, p) => s + (Number(p.amount) || 0), 0),
    [deliverPayEntries]
  );

  const handleDeliverWithPayment = async () => {
    if (!selectedOrder) return;
    const orderTotalAmount = Number(selectedOrder.total) > 0
      ? Number(selectedOrder.total)
      : orderTotal(selectedOrder.items);
    const existingPaid = Number(selectedOrder.paidAmount) || 0;
    const existingPayments: any[] = Array.isArray(selectedOrder.payments) ? selectedOrder.payments : [];
    const remainingDue = Math.max(0, orderTotalAmount - existingPaid);

    // This order is already fully settled — don't allow collecting (and duplicating) another payment.
    if (remainingDue <= 0 && deliverPayStatus !== "unpaid") {
      setSavingStatus(true);
      try {
        await apiFetch(`/api/orders/${selectedOrder._id}`, { method: "PUT", body: JSON.stringify({ status: "delivered" }) });
        toast({ title: "Marked as delivered", description: "Order was already fully paid — no new payment recorded." });
        setSelectedOrder((o: any) => ({ ...o, status: "delivered" }));
        setDeliverPayOpen(false);
        load();
        loadStats();
      } catch (err: any) {
        toast({ title: "Error", description: err.message, variant: "destructive" });
      } finally {
        setSavingStatus(false);
      }
      return;
    }

    if (deliverPayStatus !== "unpaid") {
      const validEntries = deliverPayEntries.filter((p) => p.mode && Number(p.amount) > 0);
      if (validEntries.length === 0) {
        toast({ title: "Add payment details", description: "Enter at least one payment with mode and amount.", variant: "destructive" });
        return;
      }
    }

    const newEntries = deliverPayStatus === "unpaid"
      ? []
      : deliverPayEntries.filter((p) => p.mode && Number(p.amount) > 0).map((p) => ({
          mode: p.mode,
          amount: Number(p.amount) || 0,
          reference: p.reference?.trim() || "",
        }));
    const mergedPayments = [...existingPayments, ...newEntries];

    // Wallet adjustment: difference between what was collected and what was outstanding.
    // Positive = credit customer wallet (overpaid). Negative = debit customer wallet (underpaid).
    const walletAdjustment = deliverPayStatus === "unpaid" ? 0 : (deliverPayPaidTotal - remainingDue);

    setSavingStatus(true);
    try {
      const payload: any = {
        status: "delivered",
        paymentStatus: deliverPayStatus === "unpaid" ? "unpaid" : "paid",
        paidAmount: deliverPayStatus === "unpaid" ? existingPaid : orderTotalAmount,
        paymentMode: mergedPayments[0]?.mode,
        payments: mergedPayments,
        ...(walletAdjustment !== 0 ? { walletAdjustment } : {}),
      };
      await apiFetch(`/api/orders/${selectedOrder._id}`, { method: "PUT", body: JSON.stringify(payload) });
      const walletMsg = walletAdjustment > 0
        ? ` ₹${walletAdjustment.toFixed(0)} credited to customer wallet.`
        : walletAdjustment < 0
        ? ` ₹${Math.abs(walletAdjustment).toFixed(0)} debited from customer wallet.`
        : "";
      toast({ title: "Marked as delivered", description: deliverPayStatus === "paid" ? `Payment recorded.${walletMsg}` : "No payment recorded." });
      setSelectedOrder((o: any) => ({
        ...o,
        status: "delivered",
        paymentStatus: deliverPayStatus === "unpaid" ? "unpaid" : "paid",
        paidAmount: deliverPayStatus === "unpaid" ? existingPaid : orderTotalAmount,
        dueAmount: deliverPayStatus === "unpaid" ? remainingDue : 0,
        payments: mergedPayments,
      }));
      setDeliverPayOpen(false);
      load();
      loadStats();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setSavingStatus(false);
    }
  };

  const acceptOrder = async (order: any, overrideSubHubId?: string, overrideSubHubName?: string) => {
    // If the order has no sub-hub yet, pause and show the sub-hub picker.
    const resolvedSubHubId = overrideSubHubId ?? order.subHubId ?? "";
    if (!resolvedSubHubId) {
      // Fetch available sub-hubs so the picker has options.
      setLoadingAcceptSubHubs(true);
      setPendingAcceptOrder(order);
      setAcceptPickSubHubId("");
      setAcceptPickSubHubs([]);
      try {
        // Use sub-hubs already loaded for the new-order form if available, otherwise fetch all.
        if (subHubs.length > 0) {
          setAcceptPickSubHubs(subHubs.map((h: any) => ({ id: String(h.id ?? h._id), name: h.name ?? "" })));
        } else {
          const superRes = await apiFetch("/api/super-hubs");
          const allSubs: { id: string; name: string }[] = [];
          for (const sh of superRes.superHubs ?? []) {
            const subRes = await apiFetch(`/api/super-hubs/${sh._id ?? sh.id}/sub-hubs`);
            for (const sub of subRes.subHubs ?? []) {
              allSubs.push({ id: String(sub.id ?? sub._id), name: sub.name ?? "" });
            }
          }
          setAcceptPickSubHubs(allSubs);
        }
      } catch {
        // If fetch fails, still show dialog — admin can't pick but we surface the issue.
      } finally {
        setLoadingAcceptSubHubs(false);
      }
      return;
    }

    const orderId = String(order._id);
    setAcceptingId(orderId);
    try {
      const isPorter = !!order.isExpress || order.scheduleType === "express";
      const payload: Record<string, any> = { status: "confirmed" };
      if (isPorter) {
        payload.assignedDeliveryPersonId = "porter_delivery";
        payload.assignedDeliveryPersonName = "Porter Delivery";
      }
      if (overrideSubHubId) {
        payload.subHubId = overrideSubHubId;
        payload.subHubName = overrideSubHubName ?? "";
      }
      await apiFetch(`/api/orders/${orderId}`, { method: "PUT", body: JSON.stringify(payload) });
      toast({
        title: "Order accepted",
        description: isPorter ? "Status set to Confirmed and assigned to Porter Delivery." : "Status set to Confirmed.",
      });
      setOrders((prev) => prev.map((o) => String(o._id) === orderId ? { ...o, ...payload } : o));
      loadStats();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setAcceptingId(null);
    }
  };

  const submitReject = async () => {
    if (!rejectingOrder) return;
    const reason = rejectReason.trim();
    if (!reason) {
      toast({ title: "Reason required", description: "Please enter a reason for cancellation.", variant: "destructive" });
      return;
    }
    const orderId = String(rejectingOrder._id);
    setConfirmingReject(true);
    try {
      await apiFetch(`/api/orders/${orderId}`, {
        method: "PUT",
        body: JSON.stringify({ status: "cancelled", cancellationReason: reason }),
      });
      toast({ title: "Order cancelled", description: "Order has been cancelled." });
      setOrders((prev) => prev.map((o) => String(o._id) === orderId ? { ...o, status: "cancelled", cancellationReason: reason } : o));
      setPreorderStatusDrafts((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      // Keep the detail panel in sync if this order is currently open.
      setSelectedOrder((o: any) => o && String(o._id) === orderId ? { ...o, status: "cancelled", cancellationReason: reason } : o);
      setEditStatus("cancelled");
      setRejectingOrder(null);
      setRejectReason("");
      load();
      loadStats();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setConfirmingReject(false);
    }
  };

  const updatePreorderStatus = async (order: any) => {
    const orderId = String(order?._id ?? "");
    const nextStatus = preorderStatusDrafts[orderId] ?? getStatusActionValue(order);
    if (!orderId || nextStatus === getStatusActionValue(order)) return;

    if (nextStatus === "cancelled") {
      setRejectingOrder(order);
      setRejectReason("");
      return;
    }

    setSavingPreorderStatusId(orderId);
    try {
      const result = await apiFetch(`/api/orders/${orderId}`, {
        method: "PUT",
        body: JSON.stringify({ status: nextStatus }),
      });
      const savedOrder = result?.order ?? { status: nextStatus };
      setOrders((prev) => prev.map((o) =>
        String(o._id) === orderId ? { ...o, ...savedOrder, status: savedOrder.status ?? nextStatus } : o
      ));
      setSelectedOrder((current: any) =>
        current && String(current._id) === orderId
          ? { ...current, ...savedOrder, status: savedOrder.status ?? nextStatus }
          : current
      );
      setPreorderStatusDrafts((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      toast({
        title: "Preorder status updated",
        description: nextStatus === "handed_over" ? "Preorder marked as handed over." : undefined,
      });
      load();
      loadStats();
    } catch (err: any) {
      setPreorderStatusDrafts((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setSavingPreorderStatusId(null);
    }
  };

  const inlineAssign = async (orderId: string, personId: string) => {
    setInlineAssigningId(orderId);
    try {
      const person = deliveryPersons.find((p) => p.id === personId);
      const payload = personId
        ? { assignedDeliveryPersonId: personId, assignedDeliveryPersonName: person?.name ?? "" }
        : { assignedDeliveryPersonId: "", assignedDeliveryPersonName: "" };
      const result = await apiFetch(`/api/orders/${orderId}`, { method: "PUT", body: JSON.stringify(payload) });
      const savedOrder = result?.order ?? {};
      toast({ title: personId ? `Assigned to ${person?.name}` : "Assignment removed" });
      setOrders((prev) => prev.map((o) => String(o._id) === orderId ? { ...o, ...payload, ...savedOrder } : o));
      if (selectedOrder && String(selectedOrder._id) === orderId) setSelectedOrder((o: any) => ({ ...o, ...payload, ...savedOrder }));
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally { setInlineAssigningId(null); }
  };

  const handleAssignDelivery = async () => {
    if (!selectedOrder) return;
    setAssigningDelivery(true);
    const resolvedId = selectedDeliveryPersonId === "__none__" ? "" : selectedDeliveryPersonId;
    try {
      const person = deliveryPersons.find((p) => p.id === resolvedId);
      const payload = resolvedId
        ? { assignedDeliveryPersonId: resolvedId, assignedDeliveryPersonName: person?.name ?? "" }
        : { assignedDeliveryPersonId: "", assignedDeliveryPersonName: "" };
      const result = await apiFetch(`/api/orders/${selectedOrder._id}`, { method: "PUT", body: JSON.stringify(payload) });
      const savedOrder = result?.order ?? {};
      toast({ title: resolvedId ? `Assigned to ${person?.name}` : "Assignment removed" });
      setSelectedOrder((o: any) => ({ ...o, ...payload, ...savedOrder }));
      setOrders((prev) => prev.map((o) => String(o._id) === String(selectedOrder._id) ? { ...o, ...payload, ...savedOrder } : o));
      setSelectedDeliveryPersonId("");
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally { setAssigningDelivery(false); }
  };

  const populateCreateFormFromOrder = useCallback((o: any) => {
    setEditingOrderId(String(o._id));
    // Restore the order mode before populating the shared POS form. The
    // default is "normal", which previously caused preorder edits to be saved
    // back as normal orders.
    setPosProductMode(String(o.orderType ?? "").toLowerCase() === "preorder" ? "preorder" : "normal");
    // Customer — if the order has a customerId, treat it as existing even if the
    // full customer list hasn't loaded yet (we'll re-resolve when it does).
    if (o.customerId) {
      const existing = (allCustomers ?? []).find((c) => String(c.id) === String(o.customerId));
      setCustomerMode("existing");
      setChosenCustomer(existing ?? {
        id: String(o.customerId),
        name: o.customerName ?? "",
        phone: o.phone ?? "",
        email: o.email ?? "",
        addresses: Array.isArray(o.customerAddresses) ? o.customerAddresses : [],
      });
      // Always fetch fresh customer data so the wallet balance shown in the edit
      // form reflects the current balance (e.g. after a prior wallet refund).
      apiFetch(`/api/customers/${o.customerId}`)
        .then((d) => { if (d?.customer) setChosenCustomer(d.customer); })
        .catch(() => {});
    } else {
      setCustomerMode("new");
      setNewCustomer({
        name: o.customerName ?? "",
        phone: o.phone ?? "",
        email: o.email ?? "",
        dateOfBirth: "",
      });
    }
    // Hub — flag the effects to preserve our pre-populated sub-hub / products / coupons.
    skipSubHubResetRef.current = true;
    skipMenuResetRef.current = true;
    // Seed the sub-hubs list with the order's sub-hub so the Select can render its label
    // immediately, before the async fetch returns the full list.
    if (o.subHubId) {
      setSubHubs((prev) => {
        if (prev.some((h: any) => String(h.id) === String(o.subHubId))) return prev;
        return [{ id: String(o.subHubId), name: o.subHubName ?? "Selected sub-hub", location: "" }, ...prev];
      });
    }
    setSelectedSuperHubId(o.superHubId ?? "");
    setSelectedSubHubId(o.subHubId ?? "");
    // Items
    const products = (o.items ?? [])
      .filter((it: any) => it && it.productId)
      .map((it: any) => ({
        productId: String(it.productId),
        name: it.name ?? "",
        price: Number(it.price) || 0,
        unit: it.unit ?? "",
        quantity: Number(it.quantity) || 0,
        ...((typeof it.partNote === "string" && it.partNote.trim()) || isSurmaiPartName(String(it.partName ?? ""))
          ? { partNote: typeof it.partNote === "string" && it.partNote.trim() ? it.partNote.trim() : String(it.partName) }
          : {}),
      }));
    const customs = (o.items ?? [])
      .filter((it: any) => it && !it.productId)
      .map((it: any) => ({
        name: it.name ?? "",
        price: String(it.price ?? ""),
        quantity: String(it.quantity ?? "1"),
        unit: it.unit ?? "",
      }));
    setSelectedProducts(products);
    setOrderItems(customs);
    // This shared POS editor is takeaway-only. Legacy delivery orders are
    // still visible in the Orders list, but are not edited through this POS.
    const dt = "takeaway" as const;
    setOrderDeliveryType(dt);
    setOrderAddressMode("saved");
    setSelectedAddressIdx(null);
    setOrderNotes(o.notes ?? "");
    // Coupons
    const couponIds = Array.isArray(o.couponIds) && o.couponIds.length
      ? o.couponIds.map((x: any) => String(x))
      : (Array.isArray(o.coupons) ? o.coupons.map((c: any) => String(c.id ?? c._id ?? "")).filter(Boolean) : []);
    setAppliedCouponIds(couponIds);
    // Payment
    const ps = ["paid", "partial", "unpaid"].includes(o.paymentStatus) ? o.paymentStatus : "unpaid";
    setPaymentStatus(ps);
    const pays = Array.isArray(o.payments) ? o.payments : [];
    setPaymentEntries(pays.map((p: any) => ({
      mode: p.mode ?? "",
      amount: String(p.amount ?? ""),
      reference: p.reference ?? "",
    })));
    // Restore wallet toggle + main payment mode from saved payments
    const walletEntry = pays.find((p: any) => String(p.mode || "").toLowerCase() === "wallet");
    const nonWalletEntry = pays.find((p: any) => String(p.mode || "").toLowerCase() !== "wallet");
    const hadWallet = !!walletEntry;
    if (hadWallet) {
      const nonWalletMode = nonWalletEntry ? String(nonWalletEntry.mode || "").toLowerCase() : "cash";
      setMainPaymentMode((nonWalletMode === "upi" || nonWalletMode === "card" ? nonWalletMode : "cash") as "upi" | "cash" | "card");
    }
    // Remember the wallet amount from the original order. The customer's balance
    // is already deducted, so we add this back when computing the effective
    // balance for the edit UI so the wallet checkbox stays visible.
    // Also record the original customer ID — the credit is only valid while the
    // same customer is selected; switching customers resets the effective balance.
    setEditingOrderWalletUsed(Number(o.walletUsed) || (walletEntry ? Number(walletEntry.amount) || 0 : 0));
    setEditingOrderCustomerId(o.customerId ? String(o.customerId) : "");
    // Set the skip-ref BEFORE setUseWallet so the effect that fires won't overwrite entries
    skipPaymentRecomputeRef.current = true;
    setUseWallet(hadWallet);
    setTakeawayUnpaid(dt === "takeaway" && ps === "unpaid");
    // Schedule
    setOrderScheduleType("slot");
    setIsExpressOrder(!!o.isExpress || o.scheduleType === "express");
    if (o.deliveryDate) setOrderDate(String(o.deliveryDate).slice(0, 10));
    if (o.timeslotId) setSelectedTimeslotId(String(o.timeslotId));
    // Restore delivery charge override + extra discount from saved order.
    // Set the skip ref so the pincodeDeliveryCharge sync effect doesn't overwrite it.
    skipDeliveryChargeSyncRef.current = true;
    const savedDeliveryCharge = Number(o.deliveryCharge);
    setDeliveryChargeInput(savedDeliveryCharge > 0 ? String(savedDeliveryCharge) : "");
    const savedExtraDiscount = Number(o.extraDiscount);
    const savedExtraDiscountType = o.extraDiscountType === "percentage" ? "percentage" : "flat";
    setExtraDiscountType(savedExtraDiscountType);
    const savedExtraDiscountValue = Number(o.extraDiscountValue);
    if (Number.isFinite(savedExtraDiscountValue) && savedExtraDiscountValue > 0) {
      // Newer orders keep the original whole-number input, so editing does
      // not need to reverse-engineer a percentage from the rounded rupee amount.
      const value = savedExtraDiscountType === "percentage"
        ? Math.min(100, Math.floor(savedExtraDiscountValue))
        : Math.max(0, Math.floor(savedExtraDiscountValue));
      setExtraDiscount(value > 0 ? String(value) : "");
    } else if (savedExtraDiscount > 0 && savedExtraDiscountType === "percentage") {
      // The API stores the calculated discount amount, while the edit control
      // expects the original whole-number percentage. Reconstruct the closest
      // whole number for legacy orders that predate extraDiscountValue.
      const savedSubtotal = Number(o.subtotal) || (o.items ?? []).reduce(
        (sum: number, item: any) => sum + (Number(item?.price) || 0) * (Number(item?.quantity) || 1),
        0,
      );
      const savedCouponDiscount = Math.max(0, (Number(o.discount) || 0) - savedExtraDiscount);
      const percentageBase = Math.max(0, savedSubtotal - savedCouponDiscount);
      const savedPercentage = percentageBase > 0
        ? Math.round((savedExtraDiscount / percentageBase) * 100)
        : 0;
      setExtraDiscount(savedPercentage > 0 ? String(savedPercentage) : "");
    } else {
      setExtraDiscount(savedExtraDiscount > 0 ? String(Math.floor(savedExtraDiscount)) : "");
    }
  }, [allCustomers]);

  const openEditOrder = (o: any) => {
    populateCreateFormFromOrder(o);
    setLocation(`/orders/edit/${o._id}`);
  };

  // When the customers list finishes loading after we've already pre-populated
  // a synthetic customer for an order being edited, swap in the real record so
  // saved addresses, etc. become available.
  useEffect(() => {
    if (!editingOrderId) return;
    if (!chosenCustomer?.id) return;
    if (Array.isArray(chosenCustomer.addresses) && chosenCustomer.addresses.length > 0) return;
    const real = (allCustomers ?? []).find((c) => String(c.id) === String(chosenCustomer.id));
    if (real && real !== chosenCustomer) {
      setChosenCustomer(real);
    }
  }, [allCustomers, editingOrderId, chosenCustomer]);

  // If user lands directly on /orders/edit/:id (e.g. via refresh), fetch and populate.
  useEffect(() => {
    if (!isEditPage || !editIdFromUrl) return;
    if (editingOrderId === editIdFromUrl) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await apiFetch(`/api/orders/${editIdFromUrl}`);
        const o = data?.order ?? data;
         if (!cancelled && o && o._id) populateCreateFormFromOrder(o);
      } catch {
        if (!cancelled) {
          toast({ title: "Order not found", variant: "destructive" });
          setLocation("/orders");
        }
      }
    })();
    return () => { cancelled = true; };
  }, [isEditPage, editIdFromUrl, editingOrderId, populateCreateFormFromOrder, setLocation, toast]);

  const handleSaveEdit = async () => {
    if (!editingOrder) return;
    setSavingEdit(true);
    try {
      await apiFetch(`/api/orders/${editingOrder._id}`, { method: "PUT", body: JSON.stringify(editForm) });
      toast({ title: "Order updated successfully" });
      setOrders((prev) => prev.map((o) => String(o._id) === String(editingOrder._id) ? { ...o, ...editForm } : o));
      if (selectedOrder && String(selectedOrder._id) === String(editingOrder._id)) {
        setSelectedOrder((o: any) => ({ ...o, ...editForm }));
      }
      setEditingOrder(null);
      loadStats();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally { setSavingEdit(false); }
  };

  const handleDeleteOrder = async () => {
    if (!deletingOrder) return;
    setConfirmingDelete(true);
    try {
      await apiFetch(`/api/orders/${deletingOrder._id}`, { method: "DELETE" });
      toast({ title: "Order moved to Deleted", description: "You can restore it from the Deleted tab." });
      setOrders((prev) => prev.filter((o) => String(o._id) !== String(deletingOrder._id)));
      setTotal((t) => t - 1);
      if (selectedOrder && String(selectedOrder._id) === String(deletingOrder._id)) setSelectedOrder(null);
      setDeletingOrder(null);
      loadStats();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally { setConfirmingDelete(false); }
  };

  const handleRestoreOrder = async (order: any) => {
    setRestoringOrderId(String(order._id));
    try {
      await apiFetch(`/api/orders/${order._id}/restore`, { method: "POST" });
      toast({ title: "Order restored", description: "Inventory and wallet have been adjusted accordingly." });
      setOrders((prev) => prev.filter((o) => String(o._id) !== String(order._id)));
      setTotal((t) => Math.max(0, t - 1));
      loadStats();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally { setRestoringOrderId(null); }
  };

  const handlePermanentDeleteOrder = async () => {
    if (!permanentlyDeletingOrder) return;
    setConfirmingPermanentDelete(true);
    try {
      await apiFetch(`/api/orders/${permanentlyDeletingOrder._id}/permanent`, { method: "DELETE" });
      toast({ title: "Order permanently deleted", description: "It has been removed from Deleted orders and cannot be restored." });
      setOrders((prev) => prev.filter((order) => String(order._id) !== String(permanentlyDeletingOrder._id)));
      setPermanentlyDeletingOrder(null);
      load(true);
      loadStats();
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setConfirmingPermanentDelete(false);
    }
  };

  const clearFilters = () => {
    setSearch(""); setStatusFilter(""); setDeliveryTypeFilter("");
    setDateFrom(""); setDateTo(""); setSortField("createdAt"); setSortDir("desc");
    setPayFilter(false); setPayModeFilter("");
  };

  const hasFilters = !!(search || statusFilter || deliveryTypeFilter || dateFrom || dateTo || payFilter);

  const totalAll = (statsTotals.total ?? 0) || (
    ACTIVE_STATUSES.reduce((s, k) => s + (statsData[k] ?? 0), 0) +
    HISTORY_STATUSES.reduce((s, k) => s + (statsData[k] ?? 0), 0) +
    (statsData.takeaway ?? 0)
  );
  const invoiceCount =
    (statsData["delivered"] ?? 0) +
    (statsData["takeaway"] ?? 0) +
    (statsData["handed_over"] ?? 0);
  const totalPreorder = statsTotals.preorderTotal ?? 0;
  const totalDeleted = statsTotals.deletedTotal ?? 0;
  const posHubName =
    subHubs.find((h: any) => String(h.id) === String(selectedSubHubId))?.name ||
    superHubs.find((h: any) => String(h.id) === String(selectedSuperHubId))?.name ||
    "Thane Hub";
  const TABS = [
    { key: "all" as const, label: "All Orders", count: totalAll, icon: ClipboardList, color: "text-gray-600" },
    { key: "invoices" as const, label: "Order Invoices", count: invoiceCount, icon: FileText, color: "text-violet-600" },
    { key: "preorder" as const, label: "Preorders", count: totalPreorder, icon: Calendar, color: "text-orange-600" },
    { key: "deleted" as const, label: "Deleted", count: totalDeleted, icon: Trash2, color: "text-red-600" },
  ];

  // Inject title + subtitle + Refresh into the global top bar via a portal.
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (isCreatePage) { setHeaderSlot(null); return; }
    setHeaderSlot(document.getElementById("page-header-slot"));
  }, [isCreatePage]);

  return (
    <div className="w-full bg-white">
      {headerSlot && createPortal(
        <>
          <h1 className="text-lg font-bold text-white truncate flex-shrink-0">Orders</h1>
          <div className="flex items-center flex-nowrap gap-0 border-b border-transparent flex-1 min-w-0 overflow-visible">
            {TABS.map(({ key, label, count }) => (
              <button
                key={key}
                onClick={() => { setActiveTab(key); setStatusFilter(""); }}
                className={`flex min-w-0 flex-1 items-center justify-center gap-1 px-2 py-2 text-xs font-semibold border-b-2 transition-colors ${
                  activeTab === key
                    ? "border-[#F05B4E] text-white"
                    : "border-transparent text-white/85 hover:text-white"
                }`}
              >
                <span className="truncate">{label}</span>
                <span className={`text-xs font-bold px-1.5 py-0.5 rounded-full ${activeTab === key ? "bg-[#F05B4E] text-white" : "bg-white/20 text-white"}`}>{count}</span>
              </button>
            ))}
          </div>
          <button
            onClick={() => { load(); loadStats(); }}
            className="flex-shrink-0 p-1.5 rounded hover:bg-gray-100 transition-colors"
            title="Refresh"
          >
            <span
              className="block w-5 h-5"
              style={{
                backgroundColor: "#FFFFFF",
                WebkitMaskImage: `url(${recycleIcon})`,
                maskImage: `url(${recycleIcon})`,
                WebkitMaskRepeat: "no-repeat",
                maskRepeat: "no-repeat",
                WebkitMaskPosition: "center",
                maskPosition: "center",
                WebkitMaskSize: "contain",
                maskSize: "contain",
              }}
            />
          </button>
        </>,
        headerSlot
      )}

      {!isCreatePage && (<>

      {/* Full-width content area (no card wrapper) */}
      <div className="bg-white">

        {/* Payment mode sub-filter — shown when Paid pill is active */}
        {payFilter && (
          <div className="flex items-center gap-1.5 flex-wrap py-1.5">
            <span className="text-xs text-gray-500 font-semibold mr-1">Mode:</span>
            {(["", "cash", "upi", "card", "bank_transfer", "other"] as const).map((val) => {
              const label = val === "" ? "All" : val === "bank_transfer" ? "Bank Transfer" : val.charAt(0).toUpperCase() + val.slice(1);
              return (
                <button
                  key={val}
                  onClick={() => setPayModeFilter(val)}
                  className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${payModeFilter === val ? "bg-green-600 text-white border-green-600" : "bg-white text-gray-700 border-gray-200 hover:border-green-400"}`}
                >
                  {label}
                </button>
              );
            })}
            <button
              onClick={() => setManagingUpiVariants(true)}
              className="ml-2 flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border border-gray-200 text-gray-500 hover:border-blue-400 hover:text-blue-600 transition-colors"
              title="Manage UPI type labels"
            >
              ⚙ UPI Types
            </button>
            <button
              onClick={() => setManagingPaymentTypes(true)}
              className="ml-1 flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold border border-gray-200 text-gray-500 hover:border-purple-400 hover:text-purple-600 transition-colors"
              title="Manage payment types"
            >
              ⚙ Payment Types
            </button>
          </div>
        )}

        {/* Toolbar */}
        <div className="py-2 flex flex-wrap gap-2 items-center bg-white">
          {/* Search — pill, reduced width */}
          <div className="relative w-52">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-black pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search..."
              className="pl-8 h-9 text-sm text-black placeholder:text-black/60 rounded-full"
            />
            {search && <button onClick={() => setSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-black hover:text-red-500"><X className="w-3.5 h-3.5" /></button>}
          </div>

          {/* Status filter dropdown */}
          <Select value={statusFilter || "_all"} onValueChange={(v) => { setStatusFilter(v === "_all" ? "" : v); }}>
            <SelectTrigger className="h-9 w-36 text-sm text-black rounded-full border-gray-200">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="_all">All Statuses</SelectItem>
              {ORDER_STATUS_FILTERS.map((s) => (
                <SelectItem key={s} value={s}>{STATUS_CONFIG[s].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Date range picker — only shown on the All Orders tab */}
          {activeTab === "all" && (
            <Popover open={showDatePicker} onOpenChange={setShowDatePicker}>
              <PopoverTrigger asChild>
                <button className={`flex-shrink-0 flex items-center gap-2 h-9 px-4 rounded-full border text-sm font-medium transition-colors ${dateFrom || dateTo ? "border-[#1A56DB] bg-blue-50 text-[#1A56DB]" : "border-gray-200 text-black hover:border-gray-300"}`}>
                  <Calendar className="w-3.5 h-3.5" />
                  {dateFrom && dateTo
                    ? `${dateFrom} – ${dateTo}`
                    : dateFrom
                    ? dateFrom
                    : "Delivery Date"}
                </button>
              </PopoverTrigger>
              <PopoverContent className="p-3 w-auto" align="start">
                <p className="text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wide">Filter by Delivery Date</p>
                <DayPicker
                  mode="range"
                  selected={{
                    from: dateFrom ? new Date(dateFrom + "T00:00:00") : undefined,
                    to: dateTo ? new Date(dateTo + "T00:00:00") : undefined,
                  }}
                  onSelect={(range) => {
                    setDateFrom(range?.from ? format(range.from, "yyyy-MM-dd") : "");
                    setDateTo(range?.to ? format(range.to, "yyyy-MM-dd") : "");
                    if (range?.to) setShowDatePicker(false);
                  }}
                />
                {(dateFrom || dateTo) && (
                  <button
                    onClick={() => { setDateFrom(""); setDateTo(""); setShowDatePicker(false); }}
                    className="mt-1 w-full text-xs text-red-500 hover:text-red-600 font-medium py-1 rounded hover:bg-red-50 transition-colors"
                  >
                    Clear dates
                  </button>
                )}
              </PopoverContent>
            </Popover>
          )}

          {/* Clear all filters */}
          {hasFilters && (
            <button onClick={clearFilters} className="flex items-center gap-1 h-9 px-3 rounded-full border border-gray-200 text-sm text-black hover:border-red-300 hover:text-red-500 transition-colors">
              <X className="w-3.5 h-3.5" /> Clear
            </button>
          )}

          <button
            onClick={openNewOrder}
            className="ml-auto flex-shrink-0 flex items-center gap-1.5 h-9 px-4 rounded-full text-sm font-semibold bg-[#1A56DB] hover:bg-[#1447B4] text-white shadow-sm transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> New Order
          </button>
        </div>

        {/* Results Count */}
        <div className="py-2 text-xs text-black">
          {loading ? "Loading..." : activeTab === "invoices"
            ? `${orders.filter(o => o.status !== "cancelled").length} invoice${orders.filter(o => o.status !== "cancelled").length !== 1 ? "s" : ""}`
            : payFilter
              ? `${displayedOrders.length} paid order${displayedOrders.length !== 1 ? "s" : ""}${payModeFilter ? ` · ${payModeFilter === "bank_transfer" ? "Bank Transfer" : payModeFilter.charAt(0).toUpperCase() + payModeFilter.slice(1)}` : ""} (from ${total} loaded)`
              : `${total} order${total !== 1 ? "s" : ""} found`}
          {statusFilter && activeTab !== "invoices" && !payFilter && <span className="ml-1">· filtered by <strong>{STATUS_CONFIG[statusFilter]?.label}</strong></span>}
        </div>

        {/* Orders Table / Invoices List */}
        {activeTab === "invoices" ? (
          loading ? (
            <div className="p-4 space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
          ) : orders.filter(o => o.status !== "cancelled").length === 0 ? (
            <div className="py-20 text-center">
              <FileText className="w-12 h-12 text-gray-200 mx-auto mb-3" />
              <p className="text-gray-400 font-medium">No completed orders to invoice</p>
              <p className="text-xs text-gray-300 mt-1">Delivered and takeaway orders will appear here</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-gray-50/80 border-b border-gray-100 text-xs font-semibold text-gray-400 uppercase tracking-wide">
                    <th className="px-4 py-3 text-left">Invoice #</th>
                    <th className="px-4 py-3 text-left">Customer</th>
                    <th className="px-4 py-3 text-left">Items</th>
                    <th className="px-4 py-3 text-left">Total</th>
                    <th className="px-4 py-3 text-left">Hub</th>
                    <th className="px-4 py-3 text-left">Status</th>
                    <th className="px-4 py-3 text-left">Date</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {orders.filter(o => o.status !== "cancelled").map((o, idx) => {
                    const tot = effectiveOrderTotal(o);
                    const invNo = displayOrderId(o.orderId, o, dailySeqMap.get(String(o._id)));
                    return (
                      <tr key={String(o._id)} className="hover:bg-violet-50/30 transition-colors">
                        <td className="px-4 py-3">
                          <span className="font-mono text-xs font-semibold text-violet-700 bg-violet-50 border border-violet-100 px-2 py-1 rounded-lg">{invNo}</span>
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-[#162B4D] text-sm">{o.customerName}</p>
                          <p className="text-xs text-gray-400">{o.phone}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-[#162B4D] font-medium text-sm">{(o.items ?? []).length} item{(o.items ?? []).length !== 1 ? "s" : ""}</p>
                           <p className="text-xs text-gray-400 truncate max-w-[180px]">{(o.items ?? []).map((i: any) => `${i.name}${i.partNote || i.partName ? ` · Note: ${i.partNote || i.partName}` : ""} · ${orderLineSummary(i)}`).join(", ")}</p>
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-bold text-[#162B4D]">{formatRupees(tot)}</span>
                          {o.paymentStatus && (
                            <p className={`text-[10px] font-semibold mt-0.5 ${o.paymentStatus === "paid" ? "text-green-600" : o.paymentStatus === "partial" ? "text-amber-600" : "text-red-500"}`}>
                              {o.paymentStatus === "paid" ? "Fully Paid" : o.paymentStatus === "partial" ? "Partial" : "Unpaid"}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {o.subHubName
                            ? <span className="text-xs text-gray-500">{o.subHubName}</span>
                            : <span className="text-gray-300 text-xs">—</span>}
                        </td>
                        <td className="px-4 py-3"><StatusBadge status={o.status} deliveryType={o.deliveryType} orderType={o.orderType} /></td>
                        <td className="px-4 py-3 text-xs text-gray-400 whitespace-nowrap">{formatDate(o.createdAt)}</td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            size="sm"
                            onClick={() => setInvoiceOrder(o)}
                            className="h-8 gap-1.5 text-xs bg-violet-600 hover:bg-violet-700 text-white"
                          >
                            <FileText className="w-3.5 h-3.5" /> Invoice
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : (<>
        {loading ? (
          <div className="p-4 space-y-2">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-14 rounded-xl" />)}</div>
        ) : orders.length === 0 ? (
          <div className="py-20 text-center">
            <ClipboardList className="w-12 h-12 text-gray-200 mx-auto mb-3" />
            <p className="text-gray-400 font-medium">No orders found</p>
            {hasFilters && <button onClick={clearFilters} className="mt-2 text-sm text-[#1A56DB] hover:underline font-semibold">Clear filters</button>}
          </div>
        ) : (
          <div className="overflow-x-auto">
             <table className="w-full table-fixed text-sm">
               <colgroup>
                  <col className="w-[25%]" />
                  <col className="w-[27%]" />
                  <col className="w-[13%]" />
                  <col className="w-[18%]" />
                  <col className="w-[17%]" />
               </colgroup>
              <thead>
                <tr className="bg-white border-b border-gray-200 text-xs font-semibold text-black uppercase tracking-wide">
                   <th className="px-3 py-4 text-left">Customer</th>
                   <th className="px-3 py-4 text-left">Items</th>
                   <th className="px-3 py-4 text-left">Total</th>
                   <th className="px-3 py-4 text-left">Status</th>
                  <th className="px-3 py-4 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 bg-white">
                {displayedOrders.map((o) => {
                  const total = effectiveOrderTotal(o);
                  const items: any[] = Array.isArray(o.items) ? o.items : [];
                  return (
                    <tr key={String(o._id)} className="hover:bg-gray-50 transition-colors">
                       <td className="px-3 py-4 align-top">
                        <p className="font-semibold text-black text-sm">{o.customerName}</p>
                        <p className="text-xs text-black">{o.phone}</p>
                        <p className="text-xs text-black mt-1 whitespace-nowrap">Placed: {formatDate(o.createdAt)}</p>
                        {o.deliveryDate && (
                          <p className="text-xs text-[#364F9F] font-semibold whitespace-nowrap">Delivery: {formatDeliveryDate(o.deliveryDate)}</p>
                        )}
                        {o.orderId && (
                          <p className="text-[10px] font-mono font-bold text-[#364F9F] mt-0.5">{displayOrderId(o.orderId, o, dailySeqMap.get(String(o._id)))}</p>
                        )}
                      </td>
                       <td className="px-3 py-4 align-top">
                        {items.length === 0 ? (
                          <span className="text-sm text-black">—</span>
                        ) : (
                          <div className="space-y-0.5 max-w-[220px]">
                            {items.map((it: any, i: number) => (
                               <p key={i} className="text-sm text-black truncate">
                                  <span className="font-medium">{it.name}</span>
                                  {(it.partNote || it.partName) && <span className="text-xs text-gray-500"> · Note: {it.partNote || it.partName}</span>}
                                 <span> · {orderLineSummary(it)}</span>
                              </p>
                            ))}
                          </div>
                        )}
                      </td>
                       <td className="px-3 py-4 align-top">
                        <span className="font-bold text-black text-sm">{formatRupees(total)}</span>
                        {(Number(o.slotCharge) > 0) && <p className="text-xs text-orange-600">+{formatRupees(Number(o.slotCharge))} delivery</p>}
                        {(Number(o.deliveryCharge) > 0) && <p className="text-xs text-orange-600">+{formatRupees(Number(o.deliveryCharge))} {o.isExpress ? "porter" : "delivery"}</p>}
                        {(Number(o.instantDeliveryCharge) > 0) && <p className="text-xs text-orange-600">+{formatRupees(Number(o.instantDeliveryCharge))} instant</p>}
                        {(() => {
                          const pays: any[] = Array.isArray(o.payments) ? o.payments : [];
                          const walletEntry = pays.find((p: any) => String(p?.mode || "").toLowerCase() === "wallet");
                          const walletAmt = walletEntry ? Number(walletEntry.amount) || 0 : 0;
                          return walletAmt > 0 ? <p className="text-xs text-[#364F9F] font-medium">−{formatRupees(walletAmt)} wallet</p> : null;
                        })()}
                      </td>
                        <td className="px-3 py-4 align-top">
                          <SolidStatusBadge status={o.status} deliveryType={o.deliveryType} orderType={o.orderType} />
                          {activeTab === "preorder" && String(o.orderType ?? "").toLowerCase() === "preorder" && (
                            <div className="mt-2 max-w-[150px] space-y-1.5">
                              <select
                                aria-label={`Preorder status for ${o.customerName || "customer"}`}
                                data-testid={`select-preorder-status-${String(o._id)}`}
                                value={preorderStatusDrafts[String(o._id)] ?? getStatusActionValue(o)}
                                disabled={savingPreorderStatusId === String(o._id)}
                                onChange={(event) => setPreorderStatusDrafts((prev) => ({
                                  ...prev,
                                  [String(o._id)]: event.target.value,
                                }))}
                                className="w-full rounded-md border border-gray-300 bg-white px-2 py-1.5 text-[11px] font-medium text-gray-700 disabled:opacity-60"
                              >
                                <option value="created">Created</option>
                                <option value="handed_over">Handed Over</option>
                                <option value="cancelled">Cancelled</option>
                              </select>
                              <button
                                type="button"
                                data-testid={`button-update-preorder-status-${String(o._id)}`}
                                disabled={
                                  savingPreorderStatusId === String(o._id) ||
                                  (preorderStatusDrafts[String(o._id)] ?? getStatusActionValue(o)) === getStatusActionValue(o)
                                }
                                onClick={() => updatePreorderStatus(o)}
                                className="w-full rounded-md bg-[#364F9F] px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-[#2C418A] disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                {savingPreorderStatusId === String(o._id) ? "Saving..." : "Update"}
                              </button>
                            </div>
                          )}
                        </td>
                       <td className="px-3 py-4 align-top text-center">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            title="View"
                            onClick={() => {
                              setSelectedOrder(o);
                              setEditStatus(getStatusActionValue(o));
                              setSelectedDeliveryPersonId(o.assignedDeliveryPersonId ?? "");
                              setShowAllPersons(false);
                              setShowPorterFallback(false);
                            }}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-md hover:bg-blue-50 transition-colors"
                          >
                            <MaskIcon src={iconView} color="#1A56DB" className="w-[18px] h-[18px]" />
                          </button>
                          {activeTab === "deleted" ? (
                            <>
                              <button
                                title="Restore Order"
                                data-testid={`button-restore-order-${String(o._id)}`}
                                onClick={() => handleRestoreOrder(o)}
                                disabled={restoringOrderId === String(o._id)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md hover:bg-emerald-50 transition-colors disabled:opacity-50"
                              >
                                <RotateCcw className="w-[18px] h-[18px] text-emerald-600" />
                              </button>
                              <button
                                title="Permanently delete order"
                                aria-label={`Permanently delete order for ${o.customerName || "customer"}`}
                                data-testid={`button-permanently-delete-order-${String(o._id)}`}
                                onClick={() => setPermanentlyDeletingOrder(o)}
                                disabled={confirmingPermanentDelete}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md hover:bg-red-50 transition-colors disabled:opacity-50"
                              >
                                <Trash2 className="w-[18px] h-[18px] text-red-600" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                title="Edit"
                                onClick={() => openEditOrder(o)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md hover:bg-blue-50 transition-colors"
                              >
                                <MaskIcon src={iconEdit} color="#1A56DB" className="w-[18px] h-[18px]" />
                              </button>
                              <button
                                title="Invoice"
                                onClick={() => setInvoiceOrder(o)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md hover:bg-violet-50 transition-colors"
                              >
                                <FileText className="w-[18px] h-[18px] text-violet-600" />
                              </button>
                              <button
                                title="Move to Deleted"
                                onClick={() => setDeletingOrder(o)}
                                className="inline-flex items-center justify-center w-8 h-8 rounded-md hover:bg-red-50 transition-colors"
                              >
                                <MaskIcon src={iconDelete} color="#1A56DB" className="w-[18px] h-[18px]" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        </>)}

        {/* Pagination */}
        {pages > 1 && (
          <div className="flex items-center justify-between py-3 border-t border-gray-100 bg-white">
            <p className="text-xs text-black">Page {page} of {pages} · {total} total</p>
            <div className="flex items-center gap-1">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(p => p - 1)} className="h-7 w-7 p-0">
                <ChevronLeft className="w-3.5 h-3.5" />
              </Button>
              {Array.from({ length: Math.min(pages, 7) }).map((_, i) => {
                const pg = i + 1;
                return (
                  <Button
                    key={pg}
                    variant={pg === page ? "default" : "outline"}
                    size="sm"
                    onClick={() => setPage(pg)}
                    className={`h-7 w-7 p-0 text-xs ${pg === page ? "bg-[#1A56DB] border-[#1A56DB]" : ""}`}
                  >
                    {pg}
                  </Button>
                );
              })}
              <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)} className="h-7 w-7 p-0">
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>
      </>)}

      {/* Invoice Modal */}
      {invoiceOrder && <InvoiceModal order={invoiceOrder} onClose={() => setInvoiceOrder(null)} />}

      {/* Edit Order Modal */}
      <Dialog open={!!editingOrder} onOpenChange={(o) => { if (!o) setEditingOrder(null); }}>
        <DialogContent className="sm:max-w-[480px]">
          {editingOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="text-[#162B4D] flex items-center gap-2">
                  <Pencil className="w-4 h-4" />
                  Edit Order
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-4 pt-1">
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-gray-500">Customer Name</Label>
                    <Input
                      value={editForm.customerName}
                      onChange={(e) => setEditForm((f) => ({ ...f, customerName: e.target.value }))}
                      className="h-9 text-sm"
                      placeholder="Customer name"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold text-gray-500">Phone</Label>
                    <Input
                      value={editForm.phone}
                      onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))}
                      className="h-9 text-sm"
                      placeholder="Phone number"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-gray-500">Delivery Address</Label>
                  <Input
                    value={editForm.address}
                    onChange={(e) => setEditForm((f) => ({ ...f, address: e.target.value }))}
                    className="h-9 text-sm"
                    placeholder="Full address"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-gray-500">Delivery Area</Label>
                  <Input
                    value={editForm.deliveryArea}
                    onChange={(e) => setEditForm((f) => ({ ...f, deliveryArea: e.target.value }))}
                    className="h-9 text-sm"
                    placeholder="Area / locality"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-gray-500">Status</Label>
                  <Select value={editForm.status} onValueChange={(v) => setEditForm((f) => ({ ...f, status: v }))}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {ALL_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>{STATUS_CONFIG[s].label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-gray-500">Notes</Label>
                  <Input
                    value={editForm.notes}
                    onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                    className="h-9 text-sm"
                    placeholder="Order notes"
                  />
                </div>
              </div>
              <DialogFooter className="gap-2 pt-2">
                <Button variant="outline" onClick={() => setEditingOrder(null)} className="h-9">Cancel</Button>
                <Button
                  onClick={handleSaveEdit}
                  disabled={savingEdit}
                  className="bg-emerald-600 hover:bg-emerald-700 h-9 text-white"
                >
                  {savingEdit ? "Saving..." : "Save Changes"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog (soft-delete → Deleted tab) */}
      <Dialog open={!!deletingOrder} onOpenChange={(o) => { if (!o && !confirmingDelete) setDeletingOrder(null); }}>
        <DialogContent className="sm:max-w-[400px]">
          {deletingOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="text-red-600 flex items-center gap-2">
                  <Trash2 className="w-4 h-4" />
                  Move to Deleted
                </DialogTitle>
              </DialogHeader>
              <div className="py-2 space-y-3">
                <p className="text-sm text-gray-600">
                  Move this order for{" "}
                  <span className="font-semibold text-[#162B4D]">{deletingOrder.customerName}</span>{" "}
                  to the Deleted section?
                </p>
                <div className="bg-amber-50 border border-amber-100 rounded-xl p-3 space-y-1">
                  <p className="text-xs text-amber-700 font-medium flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5" />
                    Inventory and wallet will be released. You can restore it later from the Deleted tab.
                  </p>
                  <p className="text-xs text-gray-500">
                    {Array.isArray(deletingOrder.items) ? deletingOrder.items.length : 0} item(s) ·{" "}
                    {formatRupees(effectiveOrderTotal(deletingOrder))} ·{" "}
                    <StatusBadge status={deletingOrder.status} deliveryType={deletingOrder.deliveryType} orderType={deletingOrder.orderType} />
                  </p>
                </div>
              </div>
              <DialogFooter className="gap-2">
                <Button variant="outline" onClick={() => setDeletingOrder(null)} disabled={confirmingDelete} className="h-9">Cancel</Button>
                <Button
                  onClick={handleDeleteOrder}
                  disabled={confirmingDelete}
                  className="bg-red-600 hover:bg-red-700 h-9 text-white"
                >
                  {confirmingDelete ? "Moving..." : "Move to Deleted"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Permanent Delete Confirmation Dialog */}
      <Dialog
        open={!!permanentlyDeletingOrder}
        onOpenChange={(open) => {
          if (!open && !confirmingPermanentDelete) setPermanentlyDeletingOrder(null);
        }}
      >
        <DialogContent className="sm:max-w-[420px]">
          {permanentlyDeletingOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="text-red-600 flex items-center gap-2">
                  <Trash2 className="w-4 h-4" />
                  Permanently Delete Order
                </DialogTitle>
              </DialogHeader>
              <div className="py-2 space-y-3">
                <p className="text-sm text-gray-700">
                  Permanently remove the deleted order for{" "}
                  <span className="font-semibold text-[#162B4D]">
                    {permanentlyDeletingOrder.customerName || "this customer"}
                  </span>
                  ?
                </p>
                <div className="bg-red-50 border border-red-100 rounded-xl p-3">
                  <p className="text-xs text-red-700 font-medium flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                    This cannot be undone. The order will no longer be available to restore.
                  </p>
                </div>
              </div>
              <DialogFooter className="gap-2">
                <Button
                  variant="outline"
                  onClick={() => setPermanentlyDeletingOrder(null)}
                  disabled={confirmingPermanentDelete}
                  className="h-9"
                >
                  Cancel
                </Button>
                <Button
                  onClick={handlePermanentDeleteOrder}
                  disabled={confirmingPermanentDelete}
                  className="bg-red-600 hover:bg-red-700 h-9 text-white"
                  data-testid="button-confirm-permanent-order-delete"
                >
                  {confirmingPermanentDelete ? "Deleting..." : "Permanently Delete"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Accept Order — Sub Hub Picker (shown when pending order has no subHubId) */}
      <Dialog open={!!pendingAcceptOrder} onOpenChange={(o) => { if (!o) { setPendingAcceptOrder(null); setAcceptPickSubHubId(""); setAcceptPickSubHubs([]); } }}>
        <DialogContent className="sm:max-w-[420px]">
          {pendingAcceptOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="text-[#162B4D] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-green-600" />
                  Assign Sub Hub to Accept Order
                </DialogTitle>
              </DialogHeader>
              <div className="py-2 space-y-3">
                <p className="text-sm text-gray-700">
                  Order for <span className="font-semibold text-[#162B4D]">{pendingAcceptOrder.customerName}</span> has no sub hub assigned.
                  Select a sub hub to confirm and deduct inventory correctly.
                </p>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-black">Sub Hub <span className="text-red-500">*</span></Label>
                  {loadingAcceptSubHubs ? (
                    <p className="text-xs text-gray-400 py-2">Loading sub hubs…</p>
                  ) : acceptPickSubHubs.length === 0 ? (
                    <p className="text-xs text-red-500 py-2">No sub hubs found. Please assign a sub hub manually from the order detail panel first.</p>
                  ) : (
                    <select
                      value={acceptPickSubHubId}
                      onChange={(e) => setAcceptPickSubHubId(e.target.value)}
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#162B4D]/20"
                    >
                      <option value="">— Select sub hub —</option>
                      {acceptPickSubHubs.map((h) => (
                        <option key={h.id} value={h.id}>{h.name}</option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="bg-amber-50 border border-amber-100 rounded-xl p-3">
                  <p className="text-xs text-amber-700 font-medium flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                    Without a sub hub, inventory will not be deducted when this order is confirmed.
                  </p>
                </div>
              </div>
              <DialogFooter className="gap-2">
                <Button
                  variant="outline"
                  onClick={() => { setPendingAcceptOrder(null); setAcceptPickSubHubId(""); setAcceptPickSubHubs([]); }}
                  className="h-9"
                >
                  Cancel
                </Button>
                <Button
                  disabled={!acceptPickSubHubId}
                  onClick={() => {
                    const sub = acceptPickSubHubs.find((h) => h.id === acceptPickSubHubId);
                    const order = pendingAcceptOrder;
                    setPendingAcceptOrder(null);
                    setAcceptPickSubHubId("");
                    setAcceptPickSubHubs([]);
                    acceptOrder(order, acceptPickSubHubId, sub?.name ?? "");
                  }}
                  className="bg-green-600 hover:bg-green-700 h-9 text-white gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Assign &amp; Accept
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Reject Order Dialog — captures cancellation reason */}
      <Dialog open={!!rejectingOrder} onOpenChange={(o) => { if (!o && !confirmingReject) {
        const orderId = rejectingOrder ? String(rejectingOrder._id) : "";
        if (orderId) {
          setPreorderStatusDrafts((prev) => {
            const next = { ...prev };
            delete next[orderId];
            return next;
          });
        }
        setRejectingOrder(null);
        setRejectReason("");
      } }}>
        <DialogContent className="sm:max-w-[440px]">
          {rejectingOrder && (
            <>
              <DialogHeader>
                <DialogTitle className="text-red-600 flex items-center gap-2">
                  <XCircle className="w-4 h-4" />
                  Reject Order
                </DialogTitle>
              </DialogHeader>
              <div className="py-2 space-y-3">
                <p className="text-sm text-black">
                  Reject the order for{" "}
                  <span className="font-semibold">{rejectingOrder.customerName}</span>?
                  This will mark the order as <span className="font-semibold">Cancelled</span>.
                </p>
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-black">Reason for cancellation <span className="text-red-500">*</span></Label>
                  <Textarea
                    value={rejectReason}
                    onChange={(e) => setRejectReason(e.target.value)}
                    placeholder="e.g. Item out of stock, customer requested cancellation, address unreachable..."
                    className="text-sm min-h-[90px]"
                    autoFocus
                  />
                  <p className="text-[11px] text-black">This reason will be saved with the order.</p>
                </div>
              </div>
              <DialogFooter className="gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    const orderId = rejectingOrder ? String(rejectingOrder._id) : "";
                    if (orderId) {
                      setPreorderStatusDrafts((prev) => {
                        const next = { ...prev };
                        delete next[orderId];
                        return next;
                      });
                    }
                    setRejectingOrder(null);
                    setRejectReason("");
                  }}
                  disabled={confirmingReject}
                  className="h-9"
                >
                  Cancel
                </Button>
                <Button
                  onClick={submitReject}
                  disabled={confirmingReject || !rejectReason.trim()}
                  className="bg-red-600 hover:bg-red-700 h-9 text-white gap-1.5"
                >
                  <XCircle className="w-4 h-4" />
                  {confirmingReject ? "Rejecting..." : "Reject Order"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* UPI Variants Management Modal */}
      <Dialog open={managingUpiVariants} onOpenChange={(o) => { if (!o) { setManagingUpiVariants(false); setEditingVariant(null); setUpiVariantInput(""); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Manage UPI Types</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            {/* Existing variants list */}
            {upiVariants.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-3">No UPI types yet. Add one below.</p>
            ) : (
              <ul className="space-y-1.5">
                {upiVariants.map((v) => (
                  <li key={v} className="flex items-center gap-2">
                    {editingVariant === v ? (
                      <>
                        <input
                          autoFocus
                          value={editVariantValue}
                          onChange={(e) => setEditVariantValue(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") renameUpiVariant(v); if (e.key === "Escape") { setEditingVariant(null); setEditVariantValue(""); } }}
                          className="flex-1 border border-blue-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
                        />
                        <button onClick={() => renameUpiVariant(v)} className="text-xs font-semibold text-blue-600 hover:text-blue-800 px-2 py-1 rounded hover:bg-blue-50">Save</button>
                        <button onClick={() => { setEditingVariant(null); setEditVariantValue(""); }} className="text-xs text-gray-400 hover:text-gray-600 px-1 py-1">✕</button>
                      </>
                    ) : (
                      <>
                        <span className="flex-1 text-sm font-medium text-gray-800">{v}</span>
                        <button
                          onClick={() => { setEditingVariant(v); setEditVariantValue(v); }}
                          className="text-xs text-gray-400 hover:text-blue-600 px-2 py-1 rounded hover:bg-blue-50 transition-colors"
                        >Edit</button>
                        <button
                          onClick={() => deleteUpiVariant(v)}
                          className="text-xs text-gray-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50 transition-colors"
                        >Delete</button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {/* Add new variant */}
            <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
              <input
                value={upiVariantInput}
                onChange={(e) => setUpiVariantInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addUpiVariant(); }}
                placeholder="e.g. Paytm, GPay, PhonePe…"
                className="flex-1 border border-gray-200 rounded px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
              <button
                onClick={addUpiVariant}
                disabled={!upiVariantInput.trim()}
                className="px-3 py-1.5 rounded text-sm font-semibold bg-[#1A56DB] text-white hover:bg-[#1447B4] disabled:opacity-50 transition-colors"
              >Add</button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setManagingUpiVariants(false); setEditingVariant(null); setUpiVariantInput(""); }} className="h-9">Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Payment Types Dialog */}
      <Dialog open={managingPaymentTypes} onOpenChange={(o) => { if (!o) { setManagingPaymentTypes(false); setEditingPayType(null); setPaymentTypeInput(""); } }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base font-bold">Manage Payment Types</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <p className="text-xs text-gray-400">Default types (COD, UPI, Wallet, Card, Wallet+COD, Wallet+UPI, Wallet+Card) are always available. Add custom types below.</p>
            {customPaymentTypes.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-3">No custom payment types yet. Add one below.</p>
            ) : (
              <ul className="space-y-1.5">
                {customPaymentTypes.map((t) => (
                  <li key={t} className="flex items-center gap-2">
                    {editingPayType === t ? (
                      <>
                        <input
                          autoFocus
                          value={editPayTypeValue}
                          onChange={(e) => setEditPayTypeValue(e.target.value)}
                          onKeyDown={(e) => { if (e.key === "Enter") renamePaymentType(t); if (e.key === "Escape") { setEditingPayType(null); setEditPayTypeValue(""); } }}
                          className="flex-1 border border-purple-300 rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-purple-400"
                        />
                        <button onClick={() => renamePaymentType(t)} className="text-xs font-semibold text-purple-600 hover:text-purple-800 px-2 py-1 rounded hover:bg-purple-50">Save</button>
                        <button onClick={() => { setEditingPayType(null); setEditPayTypeValue(""); }} className="text-xs text-gray-400 hover:text-gray-600 px-1 py-1">✕</button>
                      </>
                    ) : (
                      <>
                        <span className="flex-1 text-sm font-medium text-gray-800">{t}</span>
                        <button onClick={() => { setEditingPayType(t); setEditPayTypeValue(t); }} className="text-xs text-gray-400 hover:text-purple-600 px-2 py-1 rounded hover:bg-purple-50 transition-colors">Edit</button>
                        <button onClick={() => deletePaymentType(t)} className="text-xs text-gray-400 hover:text-red-600 px-2 py-1 rounded hover:bg-red-50 transition-colors">Delete</button>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex items-center gap-2 pt-1 border-t border-gray-100">
              <input
                value={paymentTypeInput}
                onChange={(e) => setPaymentTypeInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addPaymentType(); }}
                placeholder="e.g. Cheque, Gift Card…"
                className="flex-1 border border-gray-200 rounded px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-purple-400"
              />
              <button
                onClick={addPaymentType}
                disabled={!paymentTypeInput.trim()}
                className="px-3 py-1.5 rounded text-sm font-semibold bg-purple-600 text-white hover:bg-purple-700 disabled:opacity-50 transition-colors"
              >Add</button>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setManagingPaymentTypes(false); setEditingPayType(null); setPaymentTypeInput(""); }} className="h-9">Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create Order Page — Full-screen POS (portal bypasses layout header+sidebar) */}
      {isCreatePage && createPortal(
       <div className="fixed inset-0 z-50 flex flex-col bg-white overflow-hidden" style={{ fontFamily: "'Poppins', sans-serif" }}>

        {/* ══ TOP HEADER ══ */}
        <div className="flex-shrink-0 bg-[#364F9F] flex items-center gap-3 px-4 h-14">
          <button
            onClick={() => { if (!creatingSaving) setLocation("/orders"); }}
            disabled={creatingSaving}
            className="flex items-center gap-1.5 text-white transition-colors flex-shrink-0"
            data-testid="button-leave-pos"
          >
            <ChevronLeft className="w-5 h-5" />
            <span className="text-sm font-medium hidden sm:inline">Orders</span>
          </button>
          <div className="w-px h-5 bg-white/20 flex-shrink-0" />
          <h1 className="text-base font-bold text-white flex-shrink-0">
            {editingOrderId ? "Edit Order" : "New Order"}
          </h1>
          {/* The POS is configured for one active hub. Keep the internal
              super/sub-hub IDs for API ownership, but show the hub once. */}
          <div className="flex items-center gap-2 flex-1 min-w-0 ml-2">
            <span className="inline-flex items-center h-8 rounded-full bg-[#F05B4E] px-3 text-xs font-semibold text-white shadow-sm truncate max-w-[180px]">
              {posHubName}
            </span>
          </div>
          {/* Delivery / Takeaway pill toggle */}
          <div className="flex items-center gap-1 flex-shrink-0 bg-white/10 rounded-full p-0.5">
            <button
              type="button"
              onClick={() => {
                setPosProductMode("normal");
                setSelectedProducts([]);
                setScaleEntries([]);
                setPickerCategory(null);
                setProductSearch("");
                setSelectedTimeslotId("");
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${posProductMode === "normal" ? "bg-white text-[#364F9F] shadow-sm" : "text-white hover:bg-white/10"}`}
            >
              Normal
            </button>
            <button
              type="button"
              onClick={() => {
                setPosProductMode("preorder");
                setOrderDeliveryType("takeaway");
                setOrderDate(getTomorrowIST());
                setSelectedProducts([]);
                setScaleEntries([]);
                setPickerCategory(null);
                setProductSearch("");
                setSelectedTimeslotId("");
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-all ${posProductMode === "preorder" ? "bg-[#F05B4E] text-white shadow-sm" : "text-white hover:bg-white/10"}`}
            >
              Preorder
            </button>
          </div>
          <div className="w-px h-6 bg-white/20 flex-shrink-0" />
          <span className="flex items-center rounded-full bg-[#F05B4E] px-4 py-1.5 text-sm font-semibold text-white shadow-sm">
            Takeaway
          </span>
        </div>

         {/* ══ MAIN BODY — product workspace + order panel ══ */}
        <div className="flex flex-1 min-h-0 overflow-hidden">

           {/* ── CATEGORY RAIL ── */}
           <aside className="w-[184px] flex-shrink-0 bg-[#364F9F] text-white flex flex-col overflow-hidden">
             <div className="px-4 pt-4 pb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-white/60">
               Categories
             </div>
             <div className="flex-1 overflow-y-auto pb-2">
               <button
                 type="button"
                 onClick={() => setPickerCategory(null)}
                  className={`w-full min-h-11 px-3 flex items-center justify-between gap-2 border-l-[3px] text-left text-sm font-semibold transition-colors ${
                   !pickerCategory
                     ? "border-[#F05B4E] bg-[#F05B4E] text-white"
                      : "border-transparent text-white hover:bg-white/10"
                 }`}
               >
                 <span className="truncate">All Items</span>
                    <span className={`min-w-6 px-1.5 py-1 rounded-full text-center text-[11px] leading-none ${
                    !pickerCategory ? "bg-[#162B4D] text-white" : "bg-[#F05B4E] text-white"
                 }`}>
                   {productsForMode.length}
                 </span>
               </button>
               {loadingProducts ? (
                 <p className="px-3 py-3 text-[10px] text-white/60">Loading…</p>
                 ) : filteredCategories.map((cat) => (
                 <button
                   key={cat.name}
                   type="button"
                   onClick={() => setPickerCategory(cat.name)}
                      className={`w-full min-h-11 px-3 flex items-center justify-between gap-2 border-l-[3px] text-left text-sm font-semibold capitalize transition-colors ${
                     pickerCategory === cat.name
                        ? "border-[#F05B4E] bg-[#F05B4E] text-white"
                        : "border-transparent text-white hover:bg-white/10"
                   }`}
                 >
                   <span className="truncate">{cat.name}</span>
                    <span className={`min-w-6 px-1.5 py-1 rounded-full text-center text-[11px] leading-none text-white ${
                      pickerCategory === cat.name ? "bg-[#162B4D]" : "bg-[#F05B4E]"
                    }`}>
                     {cat.count}
                   </span>
                 </button>
               ))}
               {!loadingProducts && productCategories.length === 0 && selectedSubHubId && (
                 <p className="px-3 py-3 text-[10px] text-white/60">No categories</p>
               )}
             </div>
           </aside>

           {/* ── PRODUCTS WORKSPACE ── */}
           <div className="flex-1 flex flex-col min-w-0 min-h-0 overflow-hidden bg-gray-50">
            {/* Search bar */}
            <div className="px-4 py-3 border-b border-gray-200 bg-white flex-shrink-0 flex items-center gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <Input
                  value={productSearch}
                  onChange={(e) => setProductSearch(e.target.value)}
                  placeholder={pickerCategory ? `Search in ${pickerCategory}...` : "Search menu items..."}
                  className="pl-9 h-9 text-sm bg-gray-50 border-gray-200 focus:bg-white"
                />
                {productSearch && (
                  <button onClick={() => setProductSearch("")} className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              <span className="text-xs text-gray-400 flex-shrink-0 whitespace-nowrap font-medium">
                {filteredProducts.length} item{filteredProducts.length !== 1 ? "s" : ""}
                {pickerCategory ? ` in ${pickerCategory}` : ""}
              </span>
            </div>

            {/* Product grid */}
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {!selectedSubHubId ? (
                <div className="flex flex-col items-center justify-center h-full text-center">
                  <div className="w-16 h-16 rounded-2xl bg-[#162B4D]/10 flex items-center justify-center mb-4">
                    <Building2 className="w-7 h-7 text-[#162B4D]/40" />
                  </div>
                  <p className="text-base font-semibold text-gray-600">Select a hub to view menu</p>
                  <p className="text-sm text-gray-400 mt-1">Use the hub dropdowns in the top bar</p>
                </div>
              ) : loadingProducts ? (
                 <div className="grid grid-cols-2 min-[640px]:grid-cols-3 min-[1000px]:grid-cols-4 min-[1440px]:grid-cols-5 gap-2">
                  {Array.from({ length: 8 }).map((_, i) => (
                    <Skeleton key={i} className="h-36 rounded-xl" />
                  ))}
                </div>
              ) : filteredProducts.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-40 text-center">
                  <Package className="w-10 h-10 text-gray-200 mb-3" />
                  <p className="text-sm font-medium text-gray-500">
                    {posProductMode === "preorder" ? "No preorder products available" : "No products found"}
                  </p>
                  {posProductMode === "preorder" && (
                    <p className="text-xs text-gray-400 mt-1 max-w-xs">
                      Check the product’s preorder mode and availability for the selected delivery date.
                    </p>
                  )}
                </div>
              ) : (
                  <div className="grid grid-cols-2 min-[640px]:grid-cols-3 min-[1000px]:grid-cols-4 min-[1440px]:grid-cols-5 gap-2">
                  {productsWithPartCards.map((p: any) => {
                    const pid = String(p._id);
                    const cardPartName = p.posPartName as string | undefined;
                    const cartItems = selectedProducts.filter((sp) => sp.productId === pid && (sp.partName ?? "") === (cardPartName ?? ""));
                    const cartItem = cartItems[0];
                    const cartWeight = cartItems.reduce((total, item) => total + Math.max(0, Number(item.quantity) || 0), 0);
                    const isInWeighQueue = scaleEntries.some((entry) => entry.productId === pid && (entry.partName ?? "") === (cardPartName ?? ""));
                    const isBigFishSelector = Boolean(p.isDemoBigFishSelector);
                    const selectedForCard = cartItems.length > 0 || isInWeighQueue;
                    const weightBased = isWeightBasedProduct(p);
                    const machineRequired = weightBased && weighingMode === "automated";
                    const stock = Number(p.quantity) || 0;
                     const rawUnit = String(p.unit || "kg").trim() || "kg";
                     const stockUnit = /kg/i.test(rawUnit) ? "kg" : rawUnit;
                     const outOfStock = stock <= 0;
                    const lowStock = stock > 0 && stock <= 5;
                     const atMax = cartWeight >= stock;
                    return (
                      <div
                        key={p.posCardKey}
                        className={`relative rounded-xl border-2 transition-all select-none flex flex-col ${
                          outOfStock
                            ? "border-gray-100 bg-gray-50 opacity-40 cursor-not-allowed"
                            : machineRequired
                              ? "border-amber-200 bg-amber-50/40 cursor-not-allowed"
                            : selectedForCard
                              ? "border-[#1A56DB] bg-blue-50/60 shadow-md shadow-blue-100 cursor-pointer"
                              : "border-gray-200 bg-white hover:border-[#1A56DB]/60 hover:shadow-md cursor-pointer"
                        }`}
                        onClick={() => {
                          if (outOfStock) { toast({ title: "Out of stock", description: `${p.name} is unavailable.`, variant: "destructive" }); return; }
                          if (weightBased) {
                            if (weighingMode === "automated") {
                              toast({
                                title: "Connect weighing machine",
                                description: "Automated weighing is selected, but no machine is connected yet. Connect a machine or switch to Manual weight entry in Hub Settings.",
                                variant: "destructive",
                              });
                              return;
                            }
                            const existingFishLine = selectedProducts.find((item) => item.productId === pid && (item.partName ?? "") === (cardPartName ?? ""));
                            setScaleEntries((current) => current.some((entry) => entry.productId === pid && (entry.partName ?? "") === (cardPartName ?? ""))
                              ? current.filter((entry) => !(entry.productId === pid && (entry.partName ?? "") === (cardPartName ?? "")))
                              : [...current, {
                                id: crypto.randomUUID(),
                                productId: pid,
                                kg: "",
                                grams: "",
                                partNote: p.isDemoBigFishSelector ? existingFishLine?.partNote ?? "" : "",
                                batchId: "",
                                partName: cardPartName ?? "",
                                price: Number(p.price) || 0,
                              }]);
                            return;
                          }
                          if (atMax) { toast({ title: "Stock limit reached", description: `Only ${stock} available.`, variant: "destructive" }); return; }
                          setSelectedProducts((prev) => {
                            const exists = prev.find((sp) => sp.productId === pid);
                            if (exists) return prev.map((sp) => sp.productId === pid ? { ...sp, quantity: sp.quantity + 1 } : sp);
                            return [...prev, {
                              productId: pid,
                              name: p.name,
                              price: Number(p.price) || 0,
                              unit: p.unit ?? "",
                              quantity: 1,
                              isCombo: Boolean(p.isCombo),
                            }];
                          });
                        }}
                      >
                        {p.imageUrl && (
                          <img src={p.imageUrl} alt="" className="w-full h-20 object-cover rounded-t-[10px]" />
                        )}
                        <div className="p-2.5 flex flex-col flex-1">
                            <p className="text-sm font-medium text-[#162B4D] leading-snug line-clamp-2 min-h-[2.5rem]">{p.posPartName ? p.name : p.displayName ?? p.name}</p>
                          <p className="text-xs text-gray-400 uppercase tracking-wide truncate h-4">{p.category || "\u00A0"}</p>
                          <div className="flex items-center justify-between mt-auto pt-1.5 gap-1">
                            <div className="min-w-0 flex-1">
                                {isBigFishSelector ? (
                                 <>
                                    <p className="text-sm font-semibold text-[#1A56DB]">₹{Number(p.price).toLocaleString("en-IN")}/{stockUnit}</p>
                                    <p className={`mt-1 text-[10px] font-semibold leading-none ${stock > 0 ? "text-amber-600" : "text-red-500"}`}>
                                      {stock.toLocaleString("en-IN", { maximumFractionDigits: 2 })} {stockUnit} {p.posPartName ? "total stock" : "left"}
                                    </p>
                                 </>
                               ) : (
                                 <>
                                   <p className="text-sm font-semibold text-[#1A56DB]">₹{Number(p.price).toLocaleString("en-IN")}/{stockUnit}</p>
                                    {!outOfStock && (
                                     <p className={`text-[10px] font-medium leading-none ${lowStock ? "text-amber-600" : "text-[#364F9F]"}`}>
                                        {stock.toLocaleString("en-IN", { maximumFractionDigits: 2 })} {stockUnit} {p.posPartName ? "total stock" : "left"}
                                     </p>
                                   )}
                                    {outOfStock && <p className="text-[10px] font-bold text-red-500 leading-none">Out of stock</p>}
                                 </>
                               )}
                            </div>
                              {cartItems.length > 0 && weightBased ? (
                               <span className="rounded-lg bg-[#1A56DB] px-2 py-1 text-[10px] font-bold text-white">
                                  {formatOrderWeight(cartWeight)}
                               </span>
                              ) : isInWeighQueue && weightBased ? (
                                <span title="Added to weighing list" className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#1A56DB] text-white shadow-sm">
                                  <Check className="h-3.5 w-3.5" />
                                </span>
                             ) : cartItem ? (
                              <div className="flex items-center bg-[#1A56DB] rounded-lg overflow-hidden shadow-sm flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                                <button
                                  className="w-6 h-6 flex items-center justify-center text-white hover:bg-[#1447B4] font-bold text-sm"
                                  onClick={(e) => { e.stopPropagation(); setSelectedProducts((arr) => cartItem.quantity <= 1 ? arr.filter((x) => x.productId !== pid) : arr.map((x) => x.productId === pid ? { ...x, quantity: x.quantity - 1 } : x)); }}
                                >−</button>
                                <span className="text-xs font-bold text-white min-w-[16px] text-center">{cartItem.quantity}</span>
                                <button
                                  className="w-6 h-6 flex items-center justify-center text-white hover:bg-[#1447B4] font-bold text-sm disabled:opacity-40"
                                  disabled={atMax}
                                  onClick={(e) => { e.stopPropagation(); if (!atMax) setSelectedProducts((arr) => arr.map((x) => x.productId === pid ? { ...x, quantity: x.quantity + 1 } : x)); }}
                                >+</button>
                              </div>
                            ) : !outOfStock && (
                              <div className="w-6 h-6 rounded-full bg-[#1A56DB] flex items-center justify-center shadow-sm flex-shrink-0" onClick={(e) => e.stopPropagation()}>
                                <Plus className="w-3.5 h-3.5 text-white" />
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
            {selectedSubHubId && (weighingMode === "manual" ? (
              <section className="mx-4 mb-4 shrink-0 rounded-xl border border-dashed border-[#F1A59D] bg-[#FFF8F6] p-3" data-testid="section-test-weighing-scale">
                <div className="flex items-start gap-2">
                  <div className="flex h-10 w-12 shrink-0 items-center justify-center rounded-md border-2 border-black bg-white p-1">
                    <img src={foodScaleIcon} alt="" className="h-full w-full object-contain" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold leading-6 text-black">Weigh products</h3>
                    <p className="text-sm leading-5 text-black">Parts are price choices only; every weighed sale reduces the same main cleaned stock.</p>
                  </div>
                </div>
                {scaleEntries.length === 0 ? (
                  <div className="mt-3 rounded-lg border border-[#F2D4D0] bg-white/80 px-3 py-2 text-base text-black">
                    Choose weight-based products from the grid. Each one will appear here with its own weight fields.
                  </div>
                ) : (
                  <div className="mt-3 space-y-2">
                    {scaleEntries.map((entry) => {
                      const product = productsForMode.find((candidate) => String(candidate._id) === entry.productId);
                      if (!product) return null;
                      const weightKg = weightForScaleEntry(entry);
                      const maxWeight = maxScaleEntryWeight(entry);
                      const isOverLimit = weightKg > maxWeight + 1e-9;
                      const amount = scaleEntryPrice(product, entry) * weightKg;
                      return (
                        <div key={entry.id} className="rounded-lg border border-[#F2D4D0] bg-white p-2">
                          <div className="grid grid-cols-[minmax(96px,1fr)_58px_58px_28px] items-center gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-base font-bold leading-5 text-black">{entry.partName ? `${product.name} - ${entry.partName}` : product.displayName ?? product.name}</p>
                              <p className="flex flex-wrap gap-x-1 text-sm leading-5 text-black">
                                <span>₹{scaleEntryPrice(product, entry).toLocaleString("en-IN")}/kg</span>
                                <span>· {formatOrderWeight(Math.max(0, Number(product.quantity) || 0))} {entry.partName ? "total stock" : "left"}</span>
                                <span>· {formatRupees(amount)}</span>
                              </p>
                            </div>
                            <label className="block">
                              <span className="mb-1 block text-sm font-semibold text-black">Kg</span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                max={Math.floor(maxWeight)}
                                step="1"
                                value={entry.kg}
                                onKeyDown={(event) => { if (event.key.length === 1 && /[eE+\-.,]/.test(event.key)) event.preventDefault(); }}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  if (!/^\d*$/.test(value)) return;
                                  const normalizedValue = value.replace(/^0+(?=\d)/, "");
                                  if (weightForScaleEntry({ ...entry, kg: normalizedValue }) > maxWeight + 1e-9) return;
                                  setScaleEntries((current) => current.map((candidate) =>
                                    candidate.id === entry.id ? { ...candidate, kg: normalizedValue } : candidate
                                  ));
                                }}
                                placeholder="0"
                                className="h-9 w-full appearance-none rounded-md border border-[#E9B8B1] bg-white px-2 text-base font-bold text-black placeholder:text-black [appearance:textfield] outline-none focus:border-[#F05B4E] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                aria-label={`${product.name} kilograms`}
                                data-testid={`input-test-scale-kg-${entry.productId}`}
                              />
                            </label>
                            <label className="block">
                              <span className="mb-1 block text-sm font-semibold text-black">Grams</span>
                              <input
                                type="number"
                                inputMode="numeric"
                                min="0"
                                max={Math.max(0, Math.min(999, Math.floor((maxWeight - (Number(entry.kg) || 0)) * 1000)))}
                                step="1"
                                value={entry.grams}
                                onKeyDown={(event) => { if (event.key.length === 1 && /[eE+\-.,]/.test(event.key)) event.preventDefault(); }}
                                onChange={(event) => {
                                  const value = event.target.value;
                                  if (!/^\d*$/.test(value)) return;
                                  const normalizedValue = value.replace(/^0+(?=\d)/, "");
                                  if (normalizedValue !== "" && Number(normalizedValue) > 999) return;
                                  if (weightForScaleEntry({ ...entry, grams: normalizedValue }) > maxWeight + 1e-9) return;
                                  setScaleEntries((current) => current.map((candidate) =>
                                   candidate.id === entry.id ? { ...candidate, grams: normalizedValue } : candidate
                                  ));
                                }}
                                placeholder="0"
                                className="h-9 w-full appearance-none rounded-md border border-[#E9B8B1] bg-white px-2 text-base font-bold text-black placeholder:text-black [appearance:textfield] outline-none focus:border-[#F05B4E] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                aria-label={`${product.name} grams`}
                                data-testid={`input-test-scale-grams-${entry.productId}`}
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setScaleEntries((current) => current.filter((candidate) => candidate.id !== entry.id))}
                              className="flex h-8 w-8 items-center justify-center rounded-md text-[#8D3D36] hover:bg-[#FDE5E1]"
                              aria-label={`Remove ${product.name} from weighing list`}
                              title="Remove from weighing list"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          <p
                            className={`mt-1 text-xs ${isOverLimit ? "font-semibold text-red-700" : "text-black"}`}
                            role={isOverLimit ? "alert" : undefined}
                            data-testid={`text-weigh-limit-${entry.id}`}
                          >
                            {isOverLimit
                              ? `This weight is over the limit. Maximum additional weight: ${formatOrderWeight(maxWeight)}.`
                              : `Maximum additional weight: ${formatOrderWeight(maxWeight)}.`}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
                {scaleEntries.length > 0 && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-sm text-black">
                      {scaleEntries.length} item{scaleEntries.length === 1 ? "" : "s"} · {formatOrderWeight(scaleQueueTotals.weightKg)} · Total {formatRupees(scaleQueueTotals.amount)}
                    </div>
                    <button
                      type="button"
                      onClick={addScaleWeightsToOrder}
                      disabled={hasOverLimitScaleEntry}
                      className="h-9 rounded-lg bg-[#F05B4E] px-3 text-xs font-bold text-white hover:bg-[#D94A3D] disabled:cursor-not-allowed disabled:opacity-50"
                      data-testid="button-apply-test-scale"
                    >
                      Add {scaleEntries.length} weighed item{scaleEntries.length === 1 ? "" : "s"}
                    </button>
                  </div>
                )}
              </section>
            ) : (
              <section className="mx-4 mb-4 shrink-0 rounded-xl border border-dashed border-[#F1A59D] bg-[#FFF8F6] p-3" data-testid="section-automated-weighing">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-12 shrink-0 items-center justify-center rounded-md border-2 border-black bg-white p-1">
                    <img src={foodScaleIcon} alt="" className="h-full w-full object-contain" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-lg font-bold leading-6 text-black">Automated weighing selected</h3>
                    <p className="text-sm leading-5 text-black">Connect machine to capture product weights automatically.</p>
                  </div>
                </div>
                <div className="mt-3 rounded-lg border border-amber-300 bg-white px-3 py-2 text-sm text-black">
                  <span className="font-bold">Connect machine:</span> no weighing machine is connected yet, so weight-based products cannot be added in automated mode.
                </div>
              </section>
            ))}
          </div>

          {/* ── RIGHT: ORDER PANEL — split: customer/schedule | cart ── */}
          <div className="pos-customer-order-panels w-[42vw] min-w-[380px] max-w-[560px] flex-shrink-0 border-l border-gray-200 bg-white flex flex-row overflow-hidden">

            {/* ── Left half: Customer + Address + Schedule ── */}
            <div className="w-[40%] min-w-[170px] max-w-[225px] flex-shrink-0 border-r border-gray-200 flex flex-col overflow-hidden">
            <div className="flex-1 overflow-y-auto">

              {/* Customer — simple POS entry with optional existing-customer search */}
              <div className="px-4 pt-3 pb-3 border-b border-gray-100">
                <div className="flex items-center justify-between gap-2 mb-2">
                  <p className="text-sm font-semibold text-[#162B4D] flex items-center gap-1.5">
                    <img src="/icon-customer.png" className="w-4 h-4 object-contain" alt="" />
                    Customer
                  </p>
                  {!chosenCustomer && (
                    <span className={`text-[10px] font-semibold uppercase tracking-wide ${orderDeliveryType === "takeaway" ? "text-gray-400" : "text-[#F05B4E]"}`}>
                      {orderDeliveryType === "takeaway" ? "Optional" : "Enter details"}
                    </span>
                  )}
                </div>

                {/* ── State A: customer already selected ── */}
                {chosenCustomer ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-emerald-200 bg-emerald-50">
                      <div className="w-8 h-8 rounded-full bg-[#162B4D] flex items-center justify-center text-white text-sm font-bold flex-shrink-0">{chosenCustomer.name?.charAt(0).toUpperCase() || "?"}</div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-[#162B4D] truncate">{chosenCustomer.name}</p>
                        <p className="text-xs text-gray-400">{chosenCustomer.phone}</p>
                      </div>
                      <button onClick={() => { setChosenCustomer(null); setSelectedAddressIdx(null); setCustomerSearch(""); setNewCustomer({ name: "", phone: "", email: "", dateOfBirth: "" }); }} className="text-gray-300 hover:text-red-400 flex-shrink-0 p-0.5"><X className="w-3.5 h-3.5" /></button>
                    </div>
                    {(() => {
                      const effBal = (Number(chosenCustomer.walletBalance) || 0) + (editingOrderId && editingOrderCustomerId && String(chosenCustomer.id) === editingOrderCustomerId ? editingOrderWalletUsed : 0);
                      // If wallet is negative, that debt is also owed — fold it into pending due
                      const walletDebt = effBal < 0 ? Math.abs(effBal) : 0;
                      const totalDue = (Number(chosenCustomer.totalDue) || 0) + walletDebt;
                      return (
                        <>
                          {effBal > 0 && (
                            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-blue-100 bg-blue-50">
                              <Wallet className="w-3 h-3 text-blue-500 flex-shrink-0" />
                              <span className="text-xs font-semibold text-blue-700">FishKaata Wallet: ₹{effBal.toLocaleString("en-IN")}</span>
                            </div>
                          )}
                          {totalDue > 0 && (
                            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-red-200 bg-red-50">
                              <svg className="w-3 h-3 text-red-500 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}><path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z" /></svg>
                              <span className="text-xs font-semibold text-red-700">Pending dues: ₹{totalDue.toLocaleString("en-IN")}</span>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>

                ) : (() => {
                  const searchTrimmed = customerSearch.trim();
                  const isPhoneOnly = /^\d+$/.test(searchTrimmed);
                  const digits = searchTrimmed.replace(/\D/g, "").slice(0, 10);
                  const phoneMatches = isPhoneOnly && digits.length > 0
                    ? allCustomers.filter((c: any) => (c.phone || "").replace(/\D/g, "").includes(digits))
                    : [];
                  const nameMatches = !isPhoneOnly && searchTrimmed.length > 1
                    ? allCustomers.filter((c: any) => (c.name || "").toLowerCase().includes(searchTrimmed.toLowerCase()))
                    : [];
                  const allMatches = isPhoneOnly ? phoneMatches : nameMatches;
                  const isComplete = isPhoneOnly && digits.length === 10;
                  const noMatch = isComplete && phoneMatches.length === 0;

                  return (
                    <>
                      {/* Phone / Name search input */}
                      <div className="relative">
                        <Phone className="absolute left-0 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" />
                        <Input
                          value={customerSearch}
                          onChange={(e) => {
                            let val = e.target.value;
                            const isAllDigits = /^\d*$/.test(val);
                            if (isAllDigits) {
                              val = val.slice(0, 10);
                              const completePhone = val.length === 10 ? val : "";
                              setNewCustomer((n) => ({ ...n, phone: completePhone }));
                              setNewAddress((a) => ({ ...a, phone: completePhone }));
                            }
                            setCustomerSearch(val);
                          }}
                            placeholder={orderDeliveryType === "takeaway" ? "Find customer…" : "Find existing customer…"}
                          className="pl-6 h-8 text-sm border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                        />
                        {customerSearch.length > 0 && (
                          <button onClick={() => { setCustomerSearch(""); setNewCustomer({ name: "", phone: "", email: "", dateOfBirth: "" }); }} className="absolute right-0 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500"><X className="w-3.5 h-3.5" /></button>
                        )}
                      </div>

                      {/* Matching existing customers */}
                      {!noMatch && allMatches.length > 0 && (
                        <div className="mt-1.5 border border-gray-200 rounded-lg overflow-hidden">
                          {allMatches.slice(0, 4).map((c: any) => (
                            <button key={c.id} type="button"
                              onClick={() => handleSelectCustomer(c)}
                              className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-blue-50 transition-colors text-left border-b border-gray-100 last:border-0"
                            >
                              <div className="w-7 h-7 rounded-full bg-gray-100 flex items-center justify-center text-xs font-bold text-gray-600 flex-shrink-0">{c.name?.charAt(0).toUpperCase() || "?"}</div>
                              <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-[#162B4D] truncate">{c.name}</p>
                                <p className="text-xs text-gray-400">{c.phone}</p>
                              </div>
                              <Check className="w-3.5 h-3.5 text-gray-300 flex-shrink-0" />
                            </button>
                          ))}
                        </div>
                      )}

                      {/* Quick customer capture — the same simple name + phone flow
                          used by the former POS screen. Existing matches can still
                          be selected from the search results above. */}
                      <div className="mt-2 space-y-1.5">
                        <Input
                          value={newCustomer.name}
                          onChange={(e) => {
                            const value = e.target.value;
                            setNewCustomer((n) => ({ ...n, name: value }));
                            setNewAddress((a) => ({ ...a, name: value }));
                          }}
                            placeholder={orderDeliveryType === "takeaway" ? "Customer name" : "Customer name *"}
                          className="h-9 text-sm border-gray-200 rounded-lg bg-white shadow-none focus-visible:ring-1 focus-visible:ring-[#1A56DB]"
                        />
                        <Input
                          value={newCustomer.phone}
                          onChange={(e) => {
                            const value = e.target.value.replace(/\D/g, "").slice(0, 10);
                            setNewCustomer((n) => ({ ...n, phone: value }));
                            setNewAddress((a) => ({ ...a, phone: value }));
                          }}
                            placeholder={orderDeliveryType === "takeaway" ? "Phone number" : "Phone number *"}
                          inputMode="numeric"
                          className="h-9 text-sm border-gray-200 rounded-lg bg-white shadow-none focus-visible:ring-1 focus-visible:ring-[#1A56DB]"
                        />
                        {noMatch && newCustomer.name.trim() && (
                          <p className="text-[11px] text-[#1A56DB]">A customer profile will be created with this order.</p>
                        )}
                        {orderDeliveryType === "takeaway" && (
                          <p className="text-[10px] leading-4 text-gray-400">
                            Enter both to save a customer profile.
                          </p>
                        )}
                      </div>
                    </>
                  );
                })()}
              </div>

              {/* Delivery Address */}
              {orderDeliveryType === "delivery" && (
                <div className="px-4 pt-3 pb-3 border-b border-gray-100">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-normal text-gray-900 flex items-center gap-1.5"><img src="/icon-address.png" className="w-4 h-4 object-contain" alt="" />Address</p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!isOutstationNeeded}
                        onClick={() => setIsOutstationDelivery((v) => !v)}
                        className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border transition-all select-none ${!isOutstationNeeded ? "opacity-35 cursor-not-allowed border-gray-200 text-gray-400 bg-white" : isOutstationDelivery ? "bg-orange-500 border-orange-500 text-white cursor-pointer" : "bg-white border-gray-300 text-gray-500 cursor-pointer hover:border-orange-400"}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${isOutstationDelivery ? "bg-white" : "bg-gray-400"}`} />
                        Outstation
                      </button>
                      {chosenCustomer && Array.isArray(chosenCustomer.addresses) && chosenCustomer.addresses.length > 0 && (
                        <div className="flex items-center gap-0.5 bg-gray-100 rounded-full p-0.5">
                          <button onClick={() => setOrderAddressMode("saved")} className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${orderAddressMode === "saved" ? "bg-[#1A56DB] text-white shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>Saved</button>
                          <button onClick={() => setOrderAddressMode("new")} className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${orderAddressMode === "new" ? "bg-[#1A56DB] text-white shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>New</button>
                        </div>
                      )}
                    </div>
                  </div>
                  {chosenCustomer && orderAddressMode === "saved" && Array.isArray(chosenCustomer.addresses) && chosenCustomer.addresses.length > 0 ? (
                    <div className="space-y-2">
                      {/* Address selector tabs — always shown for saved addresses */}
                      <div className="flex gap-1.5 flex-wrap">
                        {(() => {
                          const displayLabels = buildDisplayLabels(chosenCustomer.addresses);
                          return chosenCustomer.addresses.map((a: any, i: number) => (
                            <button key={i} type="button" onClick={() => setSelectedAddressIdx(i)}
                              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${selectedAddressIdx === i ? "bg-[#1A56DB] text-white border-[#1A56DB]" : "border-gray-200 text-gray-500 bg-white hover:bg-gray-50"}`}>
                              {displayLabels[i]}
                            </button>
                          ));
                        })()}
                      </div>
                      {/* Prompt to select address when none chosen yet */}
                      {selectedAddressIdx === null ? (
                        <div className="flex items-center gap-2 px-3 py-2.5 rounded-lg border border-amber-200 bg-amber-50">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                          <span className="text-xs font-medium text-amber-700">Select an address above to continue</span>
                        </div>
                      ) : (
                        /* Full editable form for the selected address */
                        <div className="space-y-0">
                          <div className="grid grid-cols-2 gap-x-2 gap-y-0">
                            <Input value={editedSavedAddress.name} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, name: e.target.value }))} placeholder="Recipient name" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                            <Input value={editedSavedAddress.phone} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, phone: e.target.value.replace(/\D/g, "").slice(0, 10) }))} placeholder="Phone" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" inputMode="numeric" />
                            <Input value={editedSavedAddress.building} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, building: e.target.value }))} placeholder="Building / Flat *" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                            <Input value={editedSavedAddress.street} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, street: e.target.value }))} placeholder="Street / Landmark" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                            <Input value={editedSavedAddress.area} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, area: e.target.value }))} placeholder="Area *" className="h-8 text-sm border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                            <Input value={editedSavedAddress.pincode} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) }))} placeholder="Pincode *" className="h-8 text-sm border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" inputMode="numeric" />
                          </div>
                          {/* Save / Cancel — only shown when user has changed something vs the original */}
                          {savedAddrDirty && (
                            <div className="flex gap-2 pt-2">
                              <button
                                type="button"
                                disabled={savingAddress}
                                onClick={async () => {
                                  if (!chosenCustomer?.id) return;
                                  setSavingAddress(true);
                                  try {
                                    const currentAddresses = Array.isArray(chosenCustomer.addresses) ? [...chosenCustomer.addresses] : [];
                                    const f = editedSavedAddress;
                                    currentAddresses[selectedAddressIdx] = { ...(currentAddresses[selectedAddressIdx] ?? {}), label: f.label, name: f.name, phone: f.phone, building: f.building, street: f.street, area: f.area, landmark: f.landmark, pincode: f.pincode, city: f.city, state: f.state };
                                    await apiFetch(`/api/customers/${chosenCustomer.id}`, { method: "PUT", body: JSON.stringify({ addresses: currentAddresses }) });
                                    // Update baseline — makes dirty = false, buttons hide immediately
                                    setOriginalSavedAddress({ ...editedSavedAddress });
                                    setChosenCustomer((c: any) => ({ ...c, addresses: currentAddresses }));
                                    toast({ title: "Address saved" });
                                  } catch {
                                    toast({ title: "Failed to save address", variant: "destructive" });
                                  } finally {
                                    setSavingAddress(false);
                                  }
                                }}
                                className="flex-1 h-7 rounded-lg bg-[#1A56DB] text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
                              >
                                {savingAddress ? "Saving…" : "Save Address"}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  // Revert to the baseline — makes dirty = false, buttons hide
                                  setEditedSavedAddress({ ...originalSavedAddress });
                                }}
                                className="flex-1 h-7 rounded-lg border border-gray-200 text-gray-500 text-xs font-semibold hover:bg-gray-50 transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex gap-1.5">
                        {["Home", "Work", "Other"].map((lbl) => (
                          <button key={lbl} type="button" onClick={() => setNewAddress((a) => ({ ...a, label: lbl }))} className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${newAddress.label === lbl ? "bg-[#1A56DB] text-white border-[#1A56DB]" : "border-gray-200 text-gray-500 bg-white hover:bg-gray-50"}`}>{lbl}</button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-0">
                        <Input value={newAddress.name} onChange={(e) => setNewAddress((a) => ({ ...a, name: e.target.value }))} placeholder="Recipient name *" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                        <Input value={newAddress.phone} onChange={(e) => setNewAddress((a) => ({ ...a, phone: e.target.value.replace(/\D/g, "").slice(0, 10) }))} placeholder="Phone *" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" inputMode="numeric" />
                        <Input value={newAddress.building} onChange={(e) => setNewAddress((a) => ({ ...a, building: e.target.value }))} placeholder="Building / Flat *" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                        <Input value={newAddress.street} onChange={(e) => setNewAddress((a) => ({ ...a, street: e.target.value }))} placeholder="Street / Landmark" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                        <Input value={newAddress.area} onChange={(e) => setNewAddress((a) => ({ ...a, area: e.target.value }))} placeholder="Area *" className="h-8 text-sm border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                        <Input value={newAddress.pincode} onChange={(e) => setNewAddress((a) => ({ ...a, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) }))} placeholder="Pincode *" className="h-8 text-sm border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" inputMode="numeric" />
                      </div>
                      {/* Save to Profile / Clear buttons for new address — Save hides once saved, reappears on edit */}
                      <div className="flex gap-2 pt-1">
                        {chosenCustomer?.id ? (
                          newAddressSaved ? (
                            <p className="flex-1 text-xs font-semibold text-emerald-600 text-center py-1">✓ Saved to profile</p>
                          ) : (
                            <button
                              type="button"
                              disabled={savingAddress || !newAddress.building.trim() || !newAddress.area.trim() || !newAddress.pincode.trim()}
                              onClick={async () => {
                                if (!chosenCustomer?.id) return;
                                setSavingAddress(true);
                                try {
                                  const currentAddresses = Array.isArray(chosenCustomer.addresses) ? [...chosenCustomer.addresses] : [];
                                  const resolvedLabel = resolveAddressLabel(newAddress.label || "Home", currentAddresses);
                                  const entry = { label: resolvedLabel, name: newAddress.name, phone: newAddress.phone, building: newAddress.building, street: newAddress.street, area: newAddress.area, pincode: newAddress.pincode };
                                  const updated = [...currentAddresses, entry];
                                  await apiFetch(`/api/customers/${chosenCustomer.id}`, { method: "PUT", body: JSON.stringify({ addresses: updated }) });
                                  setChosenCustomer((c: any) => ({ ...c, addresses: updated }));
                                  setNewAddressSaved(true);
                                  toast({ title: "Address saved to profile" });
                                } catch {
                                  toast({ title: "Failed to save address", variant: "destructive" });
                                } finally {
                                  setSavingAddress(false);
                                }
                              }}
                              className="flex-1 h-7 rounded-lg bg-[#1A56DB] text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
                            >
                              {savingAddress ? "Saving…" : "Save to Profile"}
                            </button>
                          )
                        ) : isNewCustomerEntry && (
                          newAddressSaved ? (
                            <p className="flex-1 text-xs font-semibold text-emerald-600 text-center py-1">✓ Address added to order</p>
                          ) : (
                            <button
                              type="button"
                              disabled={!newAddress.building.trim()}
                              onClick={() => setNewAddressSaved(true)}
                              className="flex-1 h-7 rounded-lg bg-[#1A56DB] text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
                            >
                              Save
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={() => { setNewAddress({ label: "Home", name: "", phone: "", building: "", street: "", area: "", pincode: "" }); setNewAddressSaved(false); }}
                          className="flex-1 h-7 rounded-lg border border-gray-200 text-gray-500 text-xs font-semibold hover:bg-gray-50 transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                  {isOutstationNeeded && (
                    <div className={`mt-2 flex items-start gap-2 px-3 py-2 rounded-lg border text-xs font-medium ${isOutstationDelivery ? "bg-orange-50 border-orange-200 text-orange-700" : "bg-red-50 border-red-200 text-red-600"}`}>
                      <AlertCircle className="w-3.5 h-3.5 mt-0.5 flex-shrink-0" />
                      <span>
                        Pincode <strong>{deliveryPincode}</strong> is not in the service area.
                        {isOutstationDelivery ? " Outstation delivery enabled — order can be placed." : " Enable \"Outstation Delivery\" above to proceed."}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* POS takeaway orders do not collect delivery addresses. */}
              {orderDeliveryType === "delivery" && (chosenCustomer || customerMode === "new" || isNewCustomerEntry) && (
                <div className="px-4 pt-3 pb-3 border-b border-gray-100">
                  <div className="flex items-center justify-between mb-2">
                    <p className="text-sm font-normal text-gray-900 flex items-center gap-1.5">
                      <img src="/icon-address.png" className="w-4 h-4 object-contain" alt="" />
                      Address <span className="text-xs text-gray-400 font-normal ml-1">(optional)</span>
                    </p>
                    {chosenCustomer && Array.isArray(chosenCustomer.addresses) && chosenCustomer.addresses.length > 0 && (
                      <div className="flex items-center gap-0.5 bg-gray-100 rounded-full p-0.5">
                        <button onClick={() => setOrderAddressMode("saved")} className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${orderAddressMode === "saved" ? "bg-[#1A56DB] text-white shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>Saved</button>
                        <button onClick={() => setOrderAddressMode("new")} className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${orderAddressMode === "new" ? "bg-[#1A56DB] text-white shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>New</button>
                      </div>
                    )}
                  </div>
                  {chosenCustomer && orderAddressMode === "saved" && Array.isArray(chosenCustomer.addresses) && chosenCustomer.addresses.length > 0 ? (
                    <div className="space-y-2">
                      <div className="flex gap-1.5 flex-wrap">
                        {(() => {
                          const displayLabels = buildDisplayLabels(chosenCustomer.addresses);
                          return chosenCustomer.addresses.map((a: any, i: number) => (
                            <button key={i} type="button" onClick={() => setSelectedAddressIdx(i)}
                              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${selectedAddressIdx === i ? "bg-[#1A56DB] text-white border-[#1A56DB]" : "border-gray-200 text-gray-500 bg-white hover:bg-gray-50"}`}>
                              {displayLabels[i]}
                            </button>
                          ));
                        })()}
                      </div>
                      {selectedAddressIdx !== null && (
                        <div className="space-y-0">
                          <div className="grid grid-cols-2 gap-x-2 gap-y-0">
                            <Input value={editedSavedAddress.name} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, name: e.target.value }))} placeholder="Recipient name" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                            <Input value={editedSavedAddress.phone} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, phone: e.target.value.replace(/\D/g, "").slice(0, 10) }))} placeholder="Phone" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" inputMode="numeric" />
                            <Input value={editedSavedAddress.building} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, building: e.target.value }))} placeholder="Building / Flat" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                            <Input value={editedSavedAddress.street} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, street: e.target.value }))} placeholder="Street / Landmark" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                            <Input value={editedSavedAddress.area} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, area: e.target.value }))} placeholder="Area" className="h-8 text-sm border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                            <Input value={editedSavedAddress.pincode} onChange={(e) => setEditedSavedAddress((a) => ({ ...a, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) }))} placeholder="Pincode" className="h-8 text-sm border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" inputMode="numeric" />
                          </div>
                          {savedAddrDirty && (
                            <div className="flex gap-2 pt-2">
                              <button
                                type="button"
                                disabled={savingAddress}
                                onClick={async () => {
                                  if (!chosenCustomer?.id) return;
                                  setSavingAddress(true);
                                  try {
                                    const currentAddresses = Array.isArray(chosenCustomer.addresses) ? [...chosenCustomer.addresses] : [];
                                    const f = editedSavedAddress;
                                    currentAddresses[selectedAddressIdx] = { ...(currentAddresses[selectedAddressIdx] ?? {}), label: f.label, name: f.name, phone: f.phone, building: f.building, street: f.street, area: f.area, landmark: f.landmark, pincode: f.pincode, city: f.city, state: f.state };
                                    await apiFetch(`/api/customers/${chosenCustomer.id}`, { method: "PUT", body: JSON.stringify({ addresses: currentAddresses }) });
                                    setOriginalSavedAddress({ ...editedSavedAddress });
                                    setChosenCustomer((c: any) => ({ ...c, addresses: currentAddresses }));
                                    toast({ title: "Address saved" });
                                  } catch {
                                    toast({ title: "Failed to save address", variant: "destructive" });
                                  } finally {
                                    setSavingAddress(false);
                                  }
                                }}
                                className="flex-1 h-7 rounded-lg bg-[#1A56DB] text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
                              >
                                {savingAddress ? "Saving…" : "Save Address"}
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditedSavedAddress({ ...originalSavedAddress })}
                                className="flex-1 h-7 rounded-lg border border-gray-200 text-gray-500 text-xs font-semibold hover:bg-gray-50 transition-colors"
                              >
                                Cancel
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex gap-1.5">
                        {["Home", "Work", "Other"].map((lbl) => (
                          <button key={lbl} type="button" onClick={() => setNewAddress((a) => ({ ...a, label: lbl }))} className={`px-3 py-1 rounded-full text-xs font-semibold border transition-all ${newAddress.label === lbl ? "bg-[#1A56DB] text-white border-[#1A56DB]" : "border-gray-200 text-gray-500 bg-white hover:bg-gray-50"}`}>{lbl}</button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-x-2 gap-y-0">
                        <Input value={newAddress.name} onChange={(e) => setNewAddress((a) => ({ ...a, name: e.target.value }))} placeholder="Recipient name" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                        <Input value={newAddress.phone} onChange={(e) => setNewAddress((a) => ({ ...a, phone: e.target.value.replace(/\D/g, "").slice(0, 10) }))} placeholder="Phone" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" inputMode="numeric" />
                        <Input value={newAddress.building} onChange={(e) => setNewAddress((a) => ({ ...a, building: e.target.value }))} placeholder="Building / Flat" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                        <Input value={newAddress.street} onChange={(e) => setNewAddress((a) => ({ ...a, street: e.target.value }))} placeholder="Street / Landmark" className="h-8 text-sm col-span-2 border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                        <Input value={newAddress.area} onChange={(e) => setNewAddress((a) => ({ ...a, area: e.target.value }))} placeholder="Area" className="h-8 text-sm border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" />
                        <Input value={newAddress.pincode} onChange={(e) => setNewAddress((a) => ({ ...a, pincode: e.target.value.replace(/\D/g, "").slice(0, 6) }))} placeholder="Pincode" className="h-8 text-sm border-0 border-b border-gray-300 rounded-none bg-transparent shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 px-0" inputMode="numeric" />
                      </div>
                      <div className="flex gap-2 pt-1">
                        {chosenCustomer?.id ? (
                          newAddressSaved ? (
                            <p className="flex-1 text-xs font-semibold text-emerald-600 text-center py-1">✓ Saved to profile</p>
                          ) : (
                            <button
                              type="button"
                              disabled={savingAddress || !newAddress.building.trim()}
                              onClick={async () => {
                                if (!chosenCustomer?.id) return;
                                setSavingAddress(true);
                                try {
                                  const currentAddresses = Array.isArray(chosenCustomer.addresses) ? [...chosenCustomer.addresses] : [];
                                  const resolvedLabel = resolveAddressLabel(newAddress.label || "Home", currentAddresses);
                                  const entry = { label: resolvedLabel, name: newAddress.name, phone: newAddress.phone, building: newAddress.building, street: newAddress.street, area: newAddress.area, pincode: newAddress.pincode };
                                  const updated = [...currentAddresses, entry];
                                  await apiFetch(`/api/customers/${chosenCustomer.id}`, { method: "PUT", body: JSON.stringify({ addresses: updated }) });
                                  setChosenCustomer((c: any) => ({ ...c, addresses: updated }));
                                  setNewAddressSaved(true);
                                  toast({ title: "Address saved to profile" });
                                } catch {
                                  toast({ title: "Failed to save address", variant: "destructive" });
                                } finally {
                                  setSavingAddress(false);
                                }
                              }}
                              className="flex-1 h-7 rounded-lg bg-[#1A56DB] text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
                            >
                              {savingAddress ? "Saving…" : "Save to Profile"}
                            </button>
                          )
                        ) : isNewCustomerEntry && (
                          newAddressSaved ? (
                            <p className="flex-1 text-xs font-semibold text-emerald-600 text-center py-1">✓ Address added to order</p>
                          ) : (
                            <button
                              type="button"
                              disabled={!newAddress.building.trim()}
                              onClick={() => setNewAddressSaved(true)}
                              className="flex-1 h-7 rounded-lg bg-[#1A56DB] text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors"
                            >
                              Save
                            </button>
                          )
                        )}
                        <button
                          type="button"
                          onClick={() => { setNewAddress({ label: "Home", name: "", phone: "", building: "", street: "", area: "", pincode: "" }); setNewAddressSaved(false); }}
                          className="flex-1 h-7 rounded-lg border border-gray-200 text-gray-500 text-xs font-semibold hover:bg-gray-50 transition-colors"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* POS Schedule: future preorder pickup slot */}
              {(orderDeliveryType === "delivery" || posProductMode === "preorder") && (
                <div className="min-w-0 px-3 pt-3 pb-3">
                  <p className="text-sm font-semibold text-[#162B4D] flex items-center gap-1.5 mb-2">
                    <img src="/icon-schedule.png" className="w-4 h-4 object-contain" alt="" />
                    Pickup schedule
                  </p>
                  <>
                    {posProductMode === "preorder" ? (
                        <div className="w-full min-w-0 rounded-lg border border-orange-200 bg-orange-50 p-2.5">
                          <label className="block text-xs font-semibold text-orange-800 mb-1.5">
                            Future pickup date
                          </label>
                          <Popover open={showPreorderDatePicker} onOpenChange={setShowPreorderDatePicker}>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                className="w-full h-9 rounded-lg border border-orange-200 bg-white px-3 text-left text-sm text-black hover:bg-orange-50 focus:outline-none focus:ring-2 focus:ring-orange-300"
                              >
                                {formatDeliveryDate(orderDate)}
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-2" align="start">
                              <DayPicker
                                mode="single"
                                selected={orderDate ? new Date(`${orderDate}T00:00:00`) : undefined}
                                defaultMonth={orderDate ? new Date(`${orderDate}T00:00:00`) : new Date(`${getTomorrowIST()}T00:00:00`)}
                                disabled={preorderDisabledDays}
                                onSelect={(date) => {
                                  if (!date) return;
                                  setOrderDate(dateToISODate(date));
                                  setSelectedTimeslotId("");
                                  setShowPreorderDatePicker(false);
                                }}
                              />
                            </PopoverContent>
                          </Popover>
                          <p className="text-[11px] text-orange-700 mt-1.5">
                            Choose a pickup slot available for the selected date.
                          </p>
                        </div>
                    ) : (
                      /* Today / Tomorrow selector — only these two days are bookable */
                      <div className="flex gap-2 mb-2">
                        {[
                          { label: "Today", value: getTodayIST() },
                          { label: "Tomorrow", value: getTomorrowIST() },
                        ].map(({ label, value }) => {
                          const isSelected = orderDate === value;
                          return (
                            <button
                              key={value}
                              type="button"
                              onClick={() => { setOrderDate(value); setSelectedTimeslotId(""); }}
                              className={`flex-1 h-9 rounded-lg border text-sm font-semibold transition-all ${
                                isSelected
                                  ? "border-[#1A56DB] bg-blue-50 text-[#1A56DB]"
                                  : "border-gray-200 bg-white text-[#162B4D] hover:border-gray-300"
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {orderScheduleType === "slot" && (
                      loadingTimeslots ? <p className="text-xs text-black">Loading slots...</p>
                      : activeTimeslots.length === 0 ? <p className="text-xs text-orange-700 flex items-center gap-1"><Zap className="w-3 h-3" />No slots available for this date</p>
                      : (
                        <div className="grid grid-cols-1 gap-1.5">
                          {activeTimeslots.map((t) => {
                            const id = String(t._id);
                            const isSelected = selectedTimeslotId === id;
                            const extra = Number(t.extraCharge) || 0;
                            const displayStart = t.startTime ?? "";
                            const displayEnd = addMinutesToTimeStr(t.endTime, pincodeTimeDelay);
                            return (
                              <button key={id} type="button" onClick={() => setSelectedTimeslotId(id)}
                                className={`flex w-full min-w-0 items-center justify-between px-3 py-2 rounded-lg border text-left transition-all ${isSelected ? "border-[#1A56DB] bg-blue-50" : "border-gray-200 bg-white hover:border-gray-300"}`}
                              >
                                <span className={`text-xs font-semibold ${isSelected ? "text-[#1A56DB]" : "text-[#162B4D]"}`}>
                                  {displayStart}–{displayEnd}{extra > 0 ? ` +₹${extra}` : ""}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )
                    )}
                  </>
                </div>
              )}
            </div>
            </div>{/* end left half */}

            {/* ── Right half: Punched Orders / Cart ── */}
            <div className="flex-1 flex flex-col overflow-hidden bg-white">
              <div className="px-3 pt-3 pb-2 border-b border-gray-100 flex-shrink-0 flex items-center justify-between">
                <p className="flex items-center gap-1.5 text-sm font-semibold text-black"><img src="/icon-order.png" className="w-4 h-4 object-contain" alt="" />Order</p>
                {selectedProducts.length > 0 && (
                  <span className="text-[11px] font-bold text-[#F05B4E]">{totalItemCount} item{totalItemCount !== 1 ? "s" : ""}</span>
                )}
              </div>
              <div className="flex-1 overflow-y-auto">
                {selectedProducts.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-full text-center px-4">
                    <div className="w-12 h-12 rounded-2xl bg-gray-200 flex items-center justify-center mb-2">
                      <ShoppingBag className="w-5 h-5 text-gray-400" />
                    </div>
                    <p className="text-sm font-semibold text-black">Cart is empty</p>
                    <p className="mt-0.5 text-xs text-black">Tap products to add</p>
                  </div>
                ) : (
        <div className="px-3 py-2 space-y-0">
                    {selectedProducts.map((p) => {
                      const weightBased = isWeightBasedProduct(p);
                      const productDetails = productsForMode.find((candidate) => String(candidate._id) === p.productId);
                      const selectedBatch = (productDetails?.batches ?? []).find((batch: any) => String(batch._id ?? batch.id) === p.batchId);
                      const stock = Number(selectedBatch?.quantity ?? stockOf(p.productId));
                      const atMax = p.quantity >= stock;
                      const editDraft = editingWeighedItem && orderLineKey(editingWeighedItem) === orderLineKey(p) ? editingWeighedItem : null;
                      const editedWeight = editDraft ? weightForScaleEntry(editDraft) : p.quantity;
                      return (
                        <div key={orderLineKey(p)} className="flex flex-wrap items-center gap-2 py-2 border-b border-gray-100 last:border-0">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold leading-tight text-black">{p.name}</p>
                            {p.partNote && <p className="truncate text-xs text-black">Note: {p.partNote}</p>}
                            <p className="text-xs text-black">{formatRupees(Number(p.price))}{p.unit ? ` / ${p.unit}` : ""}</p>
                          </div>
                          {weightBased ? (
                            <span className="shrink-0 text-sm font-bold text-black" aria-label={`${p.name} weight`}>
                              {formatOrderWeight(p.quantity)}
                            </span>
                          ) : (
                            <div className="flex shrink-0 items-center overflow-hidden rounded-md border border-gray-200 bg-white">
                              <button type="button" onClick={() => setSelectedProducts((arr) => p.quantity <= 1 ? arr.filter((x) => x.productId !== p.productId) : arr.map((x) => x.productId === p.productId ? { ...x, quantity: x.quantity - 1 } : x))} className="flex h-7 w-7 items-center justify-center font-bold text-black hover:bg-gray-100">−</button>
                              <span className="min-w-[20px] text-center text-sm font-bold text-black">{p.quantity}</span>
                              <button type="button" disabled={atMax} onClick={() => { if (!atMax) setSelectedProducts((arr) => arr.map((x) => x.productId === p.productId ? { ...x, quantity: x.quantity + 1 } : x)); }} className="flex h-7 w-7 items-center justify-center font-bold text-black hover:bg-gray-100 disabled:opacity-30">+</button>
                            </div>
                          )}
                          <span className="w-14 shrink-0 text-right text-sm font-bold text-black">{formatRupees(orderProductAmount(p, p.quantity))}</span>
                          <div className="flex shrink-0 items-center gap-1">
                            {weightBased && (
                              <button
                                type="button"
                                aria-label={`Edit weight${p.partNote ? " and part note" : ""} for ${p.name}`}
                                title="Edit weighed item"
                                onClick={() => beginEditingWeighedItem(p)}
                                className="flex h-7 w-7 items-center justify-center rounded text-black hover:bg-blue-50"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              aria-label={`Remove ${p.name} from order`}
                              title="Delete item"
                              onClick={() => removeSelectedProduct(p)}
                              className="flex h-7 w-7 items-center justify-center rounded text-black hover:bg-red-50 hover:text-red-700"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                          {weightBased && editDraft && (
                            <Dialog
                              open
                              onOpenChange={(open) => { if (!open) setEditingWeighedItem(null); }}
                            >
                              <DialogContent className="sm:max-w-[380px]">
                                <DialogHeader>
                                  <DialogTitle>Edit weighed item</DialogTitle>
                                  <p className="text-sm text-black">{p.name} · ₹{Number(p.price || 0).toLocaleString("en-IN")}/kg</p>
                                </DialogHeader>
                                <div className="grid grid-cols-2 gap-3">
                                  <label className="block">
                                    <span className="mb-1 block text-sm font-semibold text-black">Kilograms</span>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min="0"
                                      step="1"
                                      value={editDraft.kg}
                                      onKeyDown={(event) => { if (event.key.length === 1 && /[eE+\-.,]/.test(event.key)) event.preventDefault(); }}
                                      onChange={(event) => {
                                        const value = event.target.value;
                                        if (!/^\d*$/.test(value)) return;
                                        setEditingWeighedItem((current) =>
                                          current ? { ...current, kg: value } : current
                                        );
                                      }}
                                      className="h-10 w-full appearance-none rounded-md border border-gray-300 bg-white px-3 text-base font-semibold text-black placeholder:text-black [appearance:textfield] outline-none focus:border-[#1A56DB] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                      aria-label={`${p.name} kilograms in order`}
                                    />
                                  </label>
                                  <label className="block">
                                    <span className="mb-1 block text-sm font-semibold text-black">Grams</span>
                                    <input
                                      type="number"
                                      inputMode="numeric"
                                      min="0"
                                      max="999"
                                      step="1"
                                      value={editDraft.grams}
                                      onKeyDown={(event) => { if (event.key.length === 1 && /[eE+\-.,]/.test(event.key)) event.preventDefault(); }}
                                      onChange={(event) => {
                                        const value = event.target.value;
                                        if (!/^\d*$/.test(value) || (value !== "" && Number(value) > 999)) return;
                                        setEditingWeighedItem((current) =>
                                          current ? { ...current, grams: value } : current
                                        );
                                      }}
                                      className="h-10 w-full appearance-none rounded-md border border-gray-300 bg-white px-3 text-base font-semibold text-black placeholder:text-black [appearance:textfield] outline-none focus:border-[#1A56DB] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                      aria-label={`${p.name} grams in order`}
                                    />
                                  </label>
                                  {productDetails?.isDemoBigFishSelector && (
                                    <label className="col-span-2 block">
                                      <span className="mb-1 block text-sm font-semibold text-black">Part note</span>
                                      <div className="relative">
                                        <input
                                          type="text"
                                          list={`cart-edit-part-notes-${p.productId}`}
                                          value={editDraft.partNote}
                                          onChange={(event) => setEditingWeighedItem((current) =>
                                            current ? { ...current, partNote: event.target.value.slice(0, 100) } : current
                                          )}
                                          placeholder="Type or select"
                                          className="h-10 w-full rounded-md border border-gray-300 bg-white px-3 pr-10 text-base text-black placeholder:text-black outline-none focus:border-[#1A56DB]"
                                          aria-label={`${p.name} part note in order`}
                                        />
                                        {editDraft.partNote && (
                                          <button
                                            type="button"
                                            onClick={() => setEditingWeighedItem((current) =>
                                              current ? { ...current, partNote: "" } : current
                                            )}
                                            className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-black hover:bg-red-50 hover:text-red-700"
                                            aria-label={`Clear ${p.name} part note`}
                                            title="Clear part note"
                                          >
                                            <X className="h-4 w-4" />
                                          </button>
                                        )}
                                      </div>
                                      <datalist id={`cart-edit-part-notes-${p.productId}`}>
                                        {SURMAI_PART_NAMES.map((partName) => <option key={partName} value={partName} />)}
                                      </datalist>
                                    </label>
                                  )}
                                </div>
                                <p className="text-sm font-semibold text-black">
                                  New line total: {formatRupees(orderProductAmount(p, editedWeight))}
                                </p>
                                <DialogFooter className="gap-2">
                                  <Button type="button" variant="outline" onClick={() => setEditingWeighedItem(null)}>
                                    Cancel
                                  </Button>
                                  <Button type="button" onClick={saveWeighedItemEdit}>
                                    Save changes
                                  </Button>
                                </DialogFooter>
                              </DialogContent>
                            </Dialog>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ── Coupon section ── */}
              <div className="flex-shrink-0 border-t border-gray-100 px-3 py-3">
                <p className="text-sm font-normal text-gray-900 flex items-center gap-1.5 mb-1.5"><img src="/icon-coupon.png" className="w-4 h-4 object-contain" alt="" />Coupon</p>
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Tag className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3 h-3 text-gray-400" />
                    <Input value={couponCode} onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponError(""); }} placeholder="Enter code" className="pl-7 h-7 text-xs" />
                  </div>
                  <Button type="button" variant="outline" onClick={applyCouponByCode} disabled={!couponCode.trim()} className="h-7 text-xs px-2.5">Apply</Button>
                </div>
                {couponError && <p className="text-[11px] text-red-500 mt-1">{couponError}</p>}
                {totalItemCount > 0 && !loadingCoupons && activeCoupons.length > 0 && (
                  <div className="mt-1.5 divide-y divide-gray-100 border border-gray-100 rounded-lg overflow-hidden">
                    {activeCoupons.slice(0, 5).map((c) => {
                      const cid = String(c._id);
                      const isApplied = appliedCouponIds.includes(cid);
                      const min = Number(c.minOrderAmount) || 0;
                      const meetsMin = itemsSubtotal >= min;
                      const canApply = isCouponApplicable(c) && meetsMin;
                      const label = c.type === "percentage" ? `${Number(c.discountValue)}% OFF` : `₹${Number(c.discountValue)} OFF`;
                      return (
                        <div key={cid} className="flex items-center justify-between px-2.5 py-1.5">
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-[#162B4D]">{c.code}</span>
                            <span className="text-[11px] text-gray-400 ml-1.5">{label}</span>
                            {min > 0 && !meetsMin && <p className="text-[10px] text-gray-400">Min ₹{min}</p>}
                          </div>
                          {isApplied ? (
                            <button onClick={() => setAppliedCouponIds((ids) => ids.filter((id) => id !== cid))} className="text-[11px] font-semibold text-red-500 hover:text-red-600 flex-shrink-0 ml-2">Remove</button>
                          ) : (
                            <button onClick={() => canApply && toggleCoupon(cid)} disabled={!canApply} className={`text-[11px] font-semibold flex-shrink-0 ml-2 transition-colors ${canApply ? "text-emerald-600 hover:text-emerald-700" : "text-gray-300 cursor-not-allowed"}`}>Apply</button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* ── Payment ── */}
              <div className="flex-shrink-0 border-t border-gray-100 px-3 py-2">
                <p className="text-sm font-normal text-gray-900 flex items-center gap-1.5 mb-2"><img src="/icon-payment.png" className="w-4 h-4 object-contain" alt="" />Payment</p>
                {/* Main mode: Cash, UPI, or Card (+ Unpaid for takeaway) */}
                <div className="flex items-center gap-1 mb-2">
                  <button type="button"
                    onClick={() => { setMainPaymentMode("upi"); setTakeawayUnpaid(false); }}
                    className={`flex min-w-0 flex-1 items-center justify-center gap-0.5 whitespace-nowrap rounded-none border-2 px-0.5 py-2 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] focus-visible:ring-offset-1 ${mainPaymentMode === "upi" && !takeawayUnpaid ? "border-[#1A56DB] bg-[#1A56DB] text-white shadow-sm" : "border-black bg-white text-black hover:bg-gray-50"}`}
                  >
                    <Smartphone className="h-3 w-3 shrink-0" />
                    UPI
                  </button>
                  <button type="button"
                    onClick={() => { setMainPaymentMode("cash"); setTakeawayUnpaid(false); }}
                    className={`flex min-w-0 flex-1 items-center justify-center gap-0.5 whitespace-nowrap rounded-none border-2 px-0.5 py-2 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] focus-visible:ring-offset-1 ${mainPaymentMode === "cash" && !takeawayUnpaid ? "border-[#15803D] bg-[#15803D] text-white shadow-sm" : "border-black bg-white text-black hover:bg-gray-50"}`}
                  >
                    <Banknote className="h-3 w-3 shrink-0" />
                    Cash
                  </button>
                  <button type="button"
                    onClick={() => { setMainPaymentMode("card"); setTakeawayUnpaid(false); }}
                    className={`flex min-w-0 flex-1 items-center justify-center gap-0.5 whitespace-nowrap rounded-none border-2 px-0.5 py-2 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] focus-visible:ring-offset-1 ${mainPaymentMode === "card" && !takeawayUnpaid ? "border-[#334155] bg-[#334155] text-white shadow-sm" : "border-black bg-white text-black hover:bg-gray-50"}`}
                  >
                    <CreditCard className="h-3 w-3 shrink-0" />
                    Card
                  </button>
                  {orderDeliveryType === "takeaway" && (() => {
                    const sameCustomer = editingOrderId && editingOrderCustomerId && String(chosenCustomer?.id) === editingOrderCustomerId;
                    const walletBal = (Number(chosenCustomer?.walletBalance) || 0) + (sameCustomer ? editingOrderWalletUsed : 0);
                    const walletApplied = useWallet ? Math.min(walletBal, newOrderTotal) : 0;
                    const walletFullyCovers = newOrderTotal > 0 && walletApplied >= newOrderTotal;
                    return (
                      <button type="button"
                        disabled={walletFullyCovers}
                        onClick={() => setTakeawayUnpaid(true)}
                        title={walletFullyCovers ? "Wallet balance covers the full order — this order is fully paid" : undefined}
                        className={`flex min-w-0 flex-1 items-center justify-center whitespace-nowrap rounded-none border-2 px-0.5 py-2 text-[11px] font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#111827] focus-visible:ring-offset-1 ${takeawayUnpaid && !walletFullyCovers ? "border-[#B42318] bg-[#B42318] text-white shadow-sm" : "border-black bg-white text-black hover:bg-gray-50"} ${walletFullyCovers ? "cursor-not-allowed opacity-50" : ""}`}
                      >
                        Unpaid
                      </button>
                    );
                  })()}
                </div>
                {orderDeliveryType === "takeaway" && (
                  <div className="mt-2 space-y-1.5" data-testid="panel-customer-screen">
                    <button type="button" onClick={() => window.open(customerDisplay.screenUrl, "fishkaata-customer-screen")}
                      className="w-full border-2 border-black bg-white px-2 py-1.5 text-[11px] font-semibold hover:bg-gray-50" data-testid="button-open-customer-screen">
                      Open customer screen
                    </button>
                    {mainPaymentMode === "upi" && !takeawayUnpaid && newOrderTotal >= 1 && customerDisplay.payment.status === "none" && (
                      <button type="button" disabled={customerDisplay.busy} onClick={customerDisplay.requestQr}
                        className="w-full bg-[#1A56DB] px-2 py-1.5 text-[11px] font-semibold text-white disabled:opacity-60" data-testid="button-show-qr">
                        {customerDisplay.busy ? "Creating QR..." : "Show payment QR on customer screen"}
                      </button>
                    )}
                    {customerDisplay.payment.status === "pending" && (
                      <div className="space-y-1.5 border border-amber-300 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800" data-testid="status-qr-pending">
                        <span className="block">Ask the customer to scan and complete payment. Verify it in your UPI app, then place the order.</span>
                        <div className="flex items-center justify-between gap-2">
                          <button type="button" className="font-semibold underline" onClick={customerDisplay.cancelQr}>Cancel</button>
                        </div>
                      </div>
                    )}
                    {customerDisplay.error && <p className="text-[11px] text-red-600">{customerDisplay.error}</p>}
                  </div>
                )}
                {takeawayUnpaid && orderDeliveryType === "takeaway" && (() => {
                  const sameCustomer = editingOrderId && editingOrderCustomerId && String(chosenCustomer?.id) === editingOrderCustomerId;
                  const walletBal = (Number(chosenCustomer?.walletBalance) || 0) + (sameCustomer ? editingOrderWalletUsed : 0);
                  const walletApplied = useWallet ? Math.min(walletBal, newOrderTotal) : 0;
                  const remaining = Math.max(0, newOrderTotal - walletApplied);
                  const walletFullyCovers = newOrderTotal > 0 && walletApplied >= newOrderTotal;
                  return (
                    <p className={`text-[11px] mb-2 ${walletFullyCovers ? "text-emerald-600 font-medium" : "text-red-500"}`}>
                      {walletFullyCovers
                        ? `₹${walletApplied.toLocaleString("en-IN")} from wallet · This order will count as fully paid via wallet.`
                        : walletApplied > 0
                          ? `₹${walletApplied.toLocaleString("en-IN")} from wallet · ₹${remaining.toLocaleString("en-IN")} stays due until collected.`
                          : "Order will be recorded as unpaid — full amount stays due until collected."}
                    </p>
                  );
                })()}
                {/* Wallet checkbox — shown when customer has balance OR edit mode already used wallet (same customer) */}
                {(() => {
                  const sameCustomer = editingOrderId && editingOrderCustomerId && String(chosenCustomer?.id) === editingOrderCustomerId;
                  const effBal = (Number(chosenCustomer?.walletBalance) || 0) + (sameCustomer ? editingOrderWalletUsed : 0);
                  return effBal > 0;
                })() && (() => {
                  const sameCustomer = editingOrderId && editingOrderCustomerId && String(chosenCustomer?.id) === editingOrderCustomerId;
                  const walletBal = (Number(chosenCustomer?.walletBalance) || 0) + (sameCustomer ? editingOrderWalletUsed : 0);
                  const walletApplied = Math.min(walletBal, newOrderTotal);
                  const remaining = Math.max(0, newOrderTotal - walletApplied);
                  const isTakeawayUnpaid = orderDeliveryType === "takeaway" && takeawayUnpaid;
                  return (
                    <label className={`flex items-start gap-2.5 px-3 py-2 rounded-xl border-2 cursor-pointer transition-all ${useWallet ? "border-[#364F9F] bg-blue-50" : "border-gray-200 hover:border-blue-300 hover:bg-blue-50/40"}`}>
                      <input
                        type="checkbox"
                        checked={useWallet}
                        onChange={(e) => setUseWallet(e.target.checked)}
                        className="mt-0.5 w-4 h-4 accent-[#364F9F] cursor-pointer flex-shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className={`text-sm font-semibold ${useWallet ? "text-[#364F9F]" : "text-gray-700"}`}>Use FishKaata Wallet</span>
                          <span className={`text-xs font-bold tabular-nums ${useWallet ? "text-[#364F9F]" : "text-gray-500"}`}>₹{walletBal.toLocaleString("en-IN")}</span>
                        </div>
                        {useWallet && (
                          <p className="text-[11px] text-[#364F9F]/70 mt-0.5">
                            {walletApplied >= newOrderTotal
                              ? `₹${walletApplied.toLocaleString("en-IN")} from wallet · Order fully covered`
                              : isTakeawayUnpaid
                                ? `₹${walletApplied.toLocaleString("en-IN")} from wallet · ₹${remaining.toLocaleString("en-IN")} due at pickup`
                                 : `₹${walletApplied.toLocaleString("en-IN")} from wallet · ₹${remaining.toLocaleString("en-IN")} via ${mainPaymentMode === "upi" ? "UPI" : mainPaymentMode === "card" ? "Card" : "Cash"}`}
                          </p>
                        )}
                      </div>
                    </label>
                  );
                })()}
              </div>

              {/* ── Notes ── */}
              <div className="flex-shrink-0 border-t border-gray-100 px-3 py-2">
                <Textarea value={orderNotes} onChange={(e) => setOrderNotes(e.target.value)} placeholder="Order notes (optional)..." className="text-xs min-h-[28px] max-h-[32px] resize-none bg-gray-50 border-gray-200 w-full" rows={1} />
              </div>

              {/* ── Totals + CTA ── */}
              <div className="flex-shrink-0 border-t border-gray-100 px-3 py-2 space-y-1">
                <div className="flex justify-between text-xs text-gray-400">
                  <span>Subtotal</span>
                  <span>₹{itemsSubtotal.toLocaleString("en-IN")}</span>
                </div>
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-xs text-emerald-600 font-medium">
                    <span>Coupon discount</span>
                    <span>−₹{couponDiscount.toLocaleString("en-IN")}</span>
                  </div>
                )}
                {/* Extra discount input */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs text-emerald-600 font-medium whitespace-nowrap">Extra discount</span>
                    <div className="flex rounded overflow-hidden border border-emerald-200 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => { setExtraDiscountType("percentage"); setExtraDiscount(""); }}
                        className={`px-1.5 py-0.5 transition-colors ${extraDiscountType === "percentage" ? "bg-emerald-500 text-white" : "bg-white text-emerald-600 hover:bg-emerald-50"}`}
                      >%</button>
                      <button
                        type="button"
                        onClick={() => { setExtraDiscountType("flat"); setExtraDiscount(""); }}
                        className={`px-1.5 py-0.5 transition-colors ${extraDiscountType === "flat" ? "bg-emerald-500 text-white" : "bg-white text-emerald-600 hover:bg-emerald-50"}`}
                      >₹</button>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5">
                    <span className="text-xs text-emerald-600 font-medium">−</span>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={extraDiscount}
                      placeholder="0"
                      onChange={(e) => {
                        const val = e.target.value.replace(/[^0-9]/g, "");
                        const num = Number(val);
                        if (extraDiscountType === "percentage") {
                          if (num > 100) return;
                        } else {
                          const maxDiscount = Math.max(0, itemsSubtotal - couponDiscount + slotExtraCharge + effectiveDeliveryCharge);
                          if (num > maxDiscount) return;
                        }
                        setExtraDiscount(val);
                      }}
                      className="w-12 text-right text-xs font-semibold text-emerald-600 border-0 border-b border-emerald-300 bg-transparent outline-none focus:border-emerald-500 py-0.5 px-0"
                    />
                    <span className="text-xs text-emerald-600 font-medium">{extraDiscountType === "percentage" ? "%" : "₹"}</span>
                  </div>
                </div>
                {extraDiscount !== "" && extraDiscountType === "percentage" && extraDiscountAmount > 0 && (
                  <div className="flex justify-end">
                    <span className="text-[10px] text-emerald-500">= −₹{extraDiscountAmount.toLocaleString("en-IN")}</span>
                  </div>
                )}
                {slotExtraCharge > 0 && (
                  <div className="flex justify-between text-xs text-[#1A56DB] font-medium">
                    <span>Delivery charge</span>
                    <span>+₹{slotExtraCharge.toLocaleString("en-IN")}</span>
                  </div>
                )}
                {/* Editable delivery charge */}
                {orderDeliveryType === "delivery" && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-orange-600 font-medium whitespace-nowrap">
                      {isExpressOrder ? "Porter charge" : `Delivery charge${deliveryPincode ? ` (${deliveryPincode})` : ""}`}
                    </span>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-orange-600 font-medium">+₹</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={deliveryChargeInput}
                        placeholder="0"
                        onChange={(e) => {
                          const val = e.target.value.replace(/[^0-9]/g, "");
                          setDeliveryChargeInput(val);
                        }}
                        className="w-16 text-right text-xs font-semibold text-orange-600 border-0 border-b border-orange-300 bg-transparent outline-none focus:border-orange-500 py-0.5 px-0"
                      />
                    </div>
                  </div>
                )}
                {useWallet && (() => { const sc = editingOrderId && editingOrderCustomerId && String(chosenCustomer?.id) === editingOrderCustomerId; return (Number(chosenCustomer?.walletBalance) || 0) + (sc ? editingOrderWalletUsed : 0); })() > 0 && (() => {
                  const sameCustomer = editingOrderId && editingOrderCustomerId && String(chosenCustomer?.id) === editingOrderCustomerId;
                  const effBal = (Number(chosenCustomer?.walletBalance) || 0) + (sameCustomer ? editingOrderWalletUsed : 0);
                  const walletApplied = Math.min(effBal, newOrderTotal);
                  return (
                    <div className="flex justify-between text-xs text-[#364F9F] font-medium">
                      <span>Wallet applied</span>
                      <span>−₹{walletApplied.toLocaleString("en-IN")}</span>
                    </div>
                  );
                })()}
                <div className="flex justify-between items-center pt-1 border-t border-gray-100">
                  <span className="text-sm font-bold text-[#162B4D]">Total</span>
                  {useWallet && (() => { const sc = editingOrderId && editingOrderCustomerId && String(chosenCustomer?.id) === editingOrderCustomerId; return (Number(chosenCustomer?.walletBalance) || 0) + (sc ? editingOrderWalletUsed : 0); })() > 0 ? (() => {
                    const sameCustomer = editingOrderId && editingOrderCustomerId && String(chosenCustomer?.id) === editingOrderCustomerId;
                    const effBal = (Number(chosenCustomer?.walletBalance) || 0) + (sameCustomer ? editingOrderWalletUsed : 0);
                    const walletApplied = Math.min(effBal, newOrderTotal);
                    const finalAmt = Math.max(0, newOrderTotal - walletApplied);
                    return (
                      <div className="text-right">
                        <span className="text-xl font-extrabold text-[#162B4D]">₹{finalAmt.toLocaleString("en-IN")}</span>
                        <span className="block text-[10px] text-gray-400 font-normal">+₹{walletApplied.toLocaleString("en-IN")} via wallet</span>
                      </div>
                    );
                  })() : (
                    <span className="text-xl font-extrabold text-[#162B4D]">₹{newOrderTotal.toLocaleString("en-IN")}</span>
                  )}
                </div>
                <Button
                  onClick={handleCreateOrder}
                  disabled={
                    creatingSaving ||
                    totalItemCount === 0 ||
                    (orderDeliveryType === "takeaway" &&
                      mainPaymentMode === "upi" &&
                      !takeawayUnpaid &&
                      customerDisplayPayload.amountDue >= 1 &&
                      (autoQrWanted || customerDisplay.busy))
                  }
                  className="w-full h-9 bg-[#F05B4E] hover:bg-[#d94a3e] text-white font-bold text-sm rounded-xl gap-2 disabled:opacity-50"
                >
                  {(() => {
                    if (creatingSaving) return editingOrderId ? "Saving..." : "Creating...";
                    if (editingOrderId) return <><Pencil className="w-4 h-4" />Save Changes</>;
                    if (orderDeliveryType === "takeaway" && takeawayUnpaid) {
                      const sameCustomer = editingOrderId && editingOrderCustomerId && String(chosenCustomer?.id) === editingOrderCustomerId;
                      const effBal = (Number(chosenCustomer?.walletBalance) || 0) + (sameCustomer ? editingOrderWalletUsed : 0);
                      const walletApplied = useWallet ? Math.min(effBal, newOrderTotal) : 0;
                      const dueAmt = Math.max(0, newOrderTotal - walletApplied);
                      if (newOrderTotal > 0 && walletApplied >= newOrderTotal) {
                        return <><Zap className="w-4 h-4" />Checkout (Wallet — Fully Paid)</>;
                      }
                      return walletApplied > 0
                        ? <><ShoppingBag className="w-4 h-4" />Place Order · ₹{dueAmt.toLocaleString("en-IN")} due</>
                        : <><ShoppingBag className="w-4 h-4" />Place Order (Unpaid)</>;
                    }
                    const walletApplied = useWallet ? Math.min(Number(chosenCustomer?.walletBalance) || 0, newOrderTotal) : 0;
                    const nonWalletAmt = Math.max(0, newOrderTotal - walletApplied);
                    if (paymentStatus === "paid") {
                      return nonWalletAmt > 0
                        ? <><Zap className="w-4 h-4" />Checkout · ₹{nonWalletAmt.toLocaleString("en-IN")}</>
                        : <><Zap className="w-4 h-4" />Checkout (Wallet)</>;
                    }
                    if (paymentStatus === "partial") {
                      return <><ShoppingBag className="w-4 h-4" />Place Order · ₹{nonWalletAmt.toLocaleString("en-IN")} due</>;
                    }
                    return <><ShoppingBag className="w-4 h-4" />Place Order ({mainPaymentMode === "upi" ? "UPI" : mainPaymentMode === "card" ? "Card" : "Cash"})</>;
                  })()}
                </Button>
              </div>

            </div>{/* end right half */}

          </div>{/* end right panel */}

        </div>{/* end 3-col body */}
      </div>,
      document.body
      )}

      {/* Order Detail Sheet — slides in from the right */}
      <Sheet open={!!selectedOrder} onOpenChange={(o) => { if (!o) { setSelectedOrder(null); setShowAllPersons(false); } }}>
        <SheetContent
          side="right"
          className="w-full sm:max-w-[560px] p-0 flex flex-col gap-0 bg-white"
          style={{ fontFamily: "'Poppins', sans-serif" }}
          onPointerDownOutside={(event) => {
            if (event.target instanceof Element && event.target.closest("[data-order-notification]")) {
              event.preventDefault();
            }
          }}
        >
          {selectedOrder && (
            <>
              {/* ── Header ── */}
              <SheetHeader className="px-6 pt-6 pb-5 bg-white border-b border-gray-100">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <SheetTitle className="text-[10px] font-semibold text-black uppercase tracking-widest mb-1.5">
                      Order Details
                    </SheetTitle>
                    <p className="text-2xl font-extrabold text-[#364F9F] tracking-tight leading-none">
                      {displayOrderId(selectedOrder.orderId, selectedOrder, dailySeqMap.get(String(selectedOrder._id)))}
                    </p>
                    <p className="text-sm font-medium text-black mt-2">Placed: {formatDate(selectedOrder.createdAt)}</p>
                  </div>
                  <div className="flex flex-col items-end gap-2 flex-shrink-0">
                    <SolidStatusBadge
                      status={selectedOrder.status}
                      deliveryType={selectedOrder.deliveryType}
                      orderType={selectedOrder.orderType}
                    />
                    <span className="text-xl font-extrabold text-[#F05B4E]">
                      {formatRupees((() => {
                        const _s = Number(selectedOrder.subtotal) > 0 ? Number(selectedOrder.subtotal) : orderTotal(selectedOrder.items);
                        const _g = Math.max(0,
                          _s
                          - (Number(selectedOrder.discount) || 0)
                          + (Number(selectedOrder.slotCharge) || 0)
                          + (Number(selectedOrder.instantDeliveryCharge) || 0)
                          + (Number(selectedOrder.deliveryCharge) || 0)
                        );
                        return _g > 0 ? _g : _s;
                      })())}
                    </span>
                  </div>
                </div>
              </SheetHeader>

              {/* ── Scrollable body ── */}
              <div className="flex-1 overflow-y-auto divide-y divide-gray-100">

                {/* ── 1. CUSTOMER ── */}
                <div className="px-6 py-6">
                  <div className="flex items-center gap-2.5 mb-5">
                    <MaskIcon src={iconUser} color="#364F9F" className="w-[20px] h-[20px]" />
                    <span className="text-xs font-bold text-[#364F9F] uppercase tracking-widest">Customer</span>
                  </div>
                  <div className="flex items-start gap-4">
                    <div className="w-14 h-14 rounded-full bg-[#EEF1F9] flex items-center justify-center flex-shrink-0 border-2 border-[#364F9F]/25">
                      <span className="text-lg font-extrabold text-[#364F9F]">
                        {(selectedOrder.customerName || "?").trim().charAt(0).toUpperCase()}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0 space-y-2.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="font-extrabold text-black text-[18px] leading-tight">{selectedOrder.customerName}</p>
                        {selectedOrder.orderId && (
                          <span className="font-mono text-[11px] font-bold text-[#364F9F] bg-[#EEF1F9] px-2 py-0.5 rounded-md">{displayOrderId(selectedOrder.orderId, selectedOrder, dailySeqMap.get(String(selectedOrder._id)))}</span>
                        )}
                      </div>
                      {selectedOrder.phone && (
                        <a href={`tel:${selectedOrder.phone}`} className="flex items-center gap-2.5 text-sm font-semibold text-black hover:text-[#364F9F] transition-colors">
                          <MaskIcon src={iconPhoneCall} color="#364F9F" className="w-[18px] h-[18px] flex-shrink-0" />
                          <span>{selectedOrder.phone}</span>
                        </a>
                      )}
                      {selectedOrder.address && (
                        <div className="flex items-start gap-2.5 text-sm font-semibold text-black">
                          <MaskIcon src={iconPin} color="#F05B4E" className="w-[18px] h-[18px] flex-shrink-0 mt-0.5" />
                          <span className="leading-snug">
                            {selectedOrder.address}
                            {selectedOrder.deliveryArea && (
                              <span className="block text-sm font-medium text-black mt-0.5">{selectedOrder.deliveryArea}</span>
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* ── 2. ORDER ITEMS ── */}
                <div className="px-6 py-6">
                  <div className="flex items-center justify-between mb-5">
                    <div className="flex items-center gap-2.5">
                      <MaskIcon src={iconGrocery} color="#364F9F" className="w-[20px] h-[20px]" />
                      <span className="text-xs font-bold text-[#364F9F] uppercase tracking-widest">Order Items</span>
                    </div>
                    <span className="text-sm font-bold text-black">
                      {(selectedOrder.items ?? []).length} item{(selectedOrder.items ?? []).length !== 1 ? "s" : ""}
                    </span>
                  </div>
                  <ul className="space-y-4">
                    {(selectedOrder.items ?? []).map((item: any, i: number) => {
                      const lineTotal = orderLineAmount(item);
                      return (
                        <li key={i} className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="font-bold text-black text-base">{item.name}</p>
                            {(item.partNote || item.partName) && <p className="text-xs font-medium text-gray-500 mt-0.5">Note: {item.partNote || item.partName}</p>}
                            <p className="text-sm font-medium text-black mt-0.5">{orderLineSummary(item)}</p>
                          </div>
                          <span className="font-extrabold text-black text-base whitespace-nowrap">{formatRupees(lineTotal)}</span>
                        </li>
                      );
                    })}
                  </ul>
                  {(() => {
                    const subtotal = Number(selectedOrder.subtotal) > 0 ? Number(selectedOrder.subtotal) : orderTotal(selectedOrder.items);
                    const totalDiscount = Number(selectedOrder.discount) || 0;
                    const extraDiscountAmt = Number(selectedOrder.extraDiscount) || 0;
                    const couponOnlyDiscount = Math.max(0, totalDiscount - extraDiscountAmt);
                    const slot = Number(selectedOrder.slotCharge) || 0;
                    const instant = Number(selectedOrder.instantDeliveryCharge) || 0;
                    // Always compute grand total from line-item components rather than
                    // the stored `total` field, which consumer-placed orders sometimes
                    // store as subtotal+slot (omitting coupon discount), causing a phantom
                    // delivery charge equal to the coupon amount to appear via the old
                    // gap-inference logic. Trust only what is explicitly stored.
                    const storedDelivery = Number(selectedOrder.deliveryCharge) || 0;
                    const delivery = storedDelivery; // absent or 0 = free; never infer
                    const grand = Math.max(0, subtotal - totalDiscount + slot + instant + delivery);
                    const pays: any[] = Array.isArray(selectedOrder.payments) ? selectedOrder.payments : [];
                    const walletPay = pays.find((p: any) => String(p?.mode || "").toLowerCase() === "wallet");
                    // Prefer wallet payment entry; fall back to the top-level walletUsed field
                    // (set at order creation) so orders that store wallet in the field rather
                    // than a payments[] entry still show the correct "Amount due (cash/UPI)".
                    const walletUsed = walletPay ? Number(walletPay.amount) || 0 : (Number(selectedOrder.walletUsed) || 0);
                    return (
                      <div className="mt-5 pt-4 border-t border-gray-100 space-y-2.5">
                        <div className="flex justify-between text-sm font-semibold text-black">
                          <span>Subtotal</span>
                          <span>{formatRupees(subtotal)}</span>
                        </div>
                        {couponOnlyDiscount > 0 && (
                          <div className="flex justify-between text-sm font-semibold">
                            <span className="text-emerald-600">Coupon{selectedOrder.couponCode ? ` (${selectedOrder.couponCode})` : ""}</span>
                            <span className="text-emerald-600">− {formatRupees(couponOnlyDiscount)}</span>
                          </div>
                        )}
                        {extraDiscountAmt > 0 && (
                          <div className="flex justify-between text-sm font-semibold">
                            <span className="text-emerald-600">
                              Extra discount{selectedOrder.extraDiscountType === "percentage" ? " (%)" : ""}
                            </span>
                            <span className="text-emerald-600">− {formatRupees(extraDiscountAmt)}</span>
                          </div>
                        )}
                        {slot > 0 && (
                          <div className="flex justify-between text-sm font-semibold text-black">
                            <span>Delivery charge</span>
                            <span>+ {formatRupees(slot)}</span>
                          </div>
                        )}
                        {delivery > 0 && (
                          <div className="flex justify-between text-sm font-semibold text-orange-600">
                            <span>{selectedOrder.isExpress ? "Porter charge" : "Delivery charge"}</span>
                            <span>+ {formatRupees(delivery)}</span>
                          </div>
                        )}
                        {instant > 0 && (
                          <div className="flex justify-between text-sm font-semibold text-orange-600">
                            <span>Instant delivery</span>
                            <span>+ {formatRupees(instant)}</span>
                          </div>
                        )}
                        <div className="flex justify-between items-center pt-3 border-t border-gray-100">
                          <span className="font-extrabold text-black text-base">Grand Total</span>
                          <span className="font-extrabold text-[#F05B4E] text-xl">{formatRupees(grand)}</span>
                        </div>
                        {walletUsed > 0 && (
                          <div className="flex justify-between text-sm font-semibold text-[#364F9F]">
                            <span>Wallet applied</span>
                            <span>− {formatRupees(walletUsed)}</span>
                          </div>
                        )}
                        {walletUsed > 0 && (
                          <div className="flex justify-between items-center pt-2 border-t border-dashed border-gray-200">
                            <span className="text-sm font-bold text-black">Amount due (cash/UPI)</span>
                            <span className="text-sm font-extrabold text-black">{formatRupees(Math.max(0, grand - walletUsed))}</span>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* ── 3. PAYMENT ── */}
                {(() => {
                  const pays: any[] = Array.isArray(selectedOrder.payments) ? selectedOrder.payments : [];
                  const status = String(selectedOrder.paymentStatus || "").toLowerCase();
                  // Recompute grand total from components (same formula as the breakdown
                  // block above) so both sections agree and neither trusts the stored
                  // `total` field, which consumer orders sometimes save incorrectly.
                  const _sub = Number(selectedOrder.subtotal) > 0 ? Number(selectedOrder.subtotal) : orderTotal(selectedOrder.items);
                  const _grand = Math.max(0,
                    _sub
                    - (Number(selectedOrder.discount) || 0)
                    + (Number(selectedOrder.slotCharge) || 0)
                    + (Number(selectedOrder.instantDeliveryCharge) || 0)
                    + (Number(selectedOrder.deliveryCharge) || 0)
                  );
                  // For unpaid orders, never fall back to summing the payments[] array —
                  // those entries represent the intended payment method, not collected cash.
                   const paid = _grand === 0
                     ? 0
                     : status === "unpaid"
                       ? (Number(selectedOrder.paidAmount) || 0)
                       : (Number(selectedOrder.paidAmount) || pays.reduce((s, p) => s + (Number(p?.amount) || 0), 0));
                   const due = _grand === 0
                     ? 0
                     : status === "paid" ? 0 : (Number(selectedOrder.dueAmount) || Math.max(0, _grand - paid));
                  if (!pays.length && !status && !paid) return null;
                  const statusStyle = status === "paid" ? "bg-emerald-50 text-emerald-700 border-emerald-200" : status === "partial" ? "bg-amber-50 text-amber-700 border-amber-200" : "bg-red-50 text-red-600 border-red-200";
                  const statusLabel = status === "paid" ? "Fully Paid" : status === "partial" ? "Partial" : "Unpaid";
                  return (
                    <div className="px-6 py-6">
                      <div className="flex items-center justify-between mb-5">
                        <div className="flex items-center gap-2.5">
                          <MaskIcon src={iconWallet} color="#364F9F" className="w-[20px] h-[20px]" />
                          <span className="text-xs font-bold text-[#364F9F] uppercase tracking-widest">Payment</span>
                        </div>
                        <span className={`text-xs font-bold px-3 py-1 rounded-full border ${statusStyle}`}>{statusLabel}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 mb-4">
                        <div className="bg-[#EEF1F9] rounded-xl px-4 py-3">
                          <p className="text-xs font-bold tracking-wider text-black mb-1">PAID</p>
                          <p className="text-lg font-extrabold text-black">{formatRupees(paid)}</p>
                        </div>
                        <div className="bg-[#EEF1F9] rounded-xl px-4 py-3">
                          <p className="text-xs font-bold tracking-wider text-black mb-1">DUE</p>
                          <p className={`text-lg font-extrabold ${due > 0 ? "text-[#F05B4E]" : "text-emerald-600"}`}>{formatRupees(due)}</p>
                        </div>
                      </div>
                      {pays.length > 0 && (
                        <div className="space-y-2">
                          {pays.map((p, i) => {
                            const modeStr = String(p?.mode || "").toLowerCase();
                            const meta = PAYMENT_MODES.find((m) => m.value === modeStr);
                            const label = (modeStr === "upi" && selectedOrder?.upiVariant)
                              ? String(selectedOrder.upiVariant).trim()
                              : meta?.label || (p?.mode ? String(p.mode) : "Payment");
                            return (
                              <div key={i} className="flex items-center justify-between py-2.5 border-t border-gray-100">
                                <span className="text-sm font-semibold text-black">{label}</span>
                                <span className="text-sm font-bold text-black">{formatRupees(Number(p?.amount) || 0)}</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {selectedOrder.upiTransactionId && (
                        <div className="mt-3 pt-3 border-t border-gray-100">
                          <p className="text-xs font-bold tracking-wider text-[#364F9F] mb-1">UPI TRANSACTION ID</p>
                          <p className="text-sm font-mono font-semibold text-black break-all">{selectedOrder.upiTransactionId}</p>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {selectedOrder.notes && (
                  <div className="border-t border-gray-100 px-6 py-4">
                    <p className="text-xs font-bold tracking-wider text-black mb-1">CUSTOMER NOTES</p>
                    <p className="text-sm font-medium text-black italic">"{selectedOrder.notes}"</p>
                  </div>
                )}

                {/* ── 5. POS TIMELINE / DELIVERY TIMELINE ── */}
                {selectedOrder.deliveryType === "takeaway" ? (
                  <div className="px-6 py-6">
                    <div className="flex items-center gap-2.5 mb-5">
                      <Clock className="w-5 h-5 text-[#364F9F]" />
                      <span className="text-xs font-bold text-[#364F9F] uppercase tracking-widest">POS Timeline</span>
                    </div>
                    <div className={`grid grid-cols-1 gap-3 ${showPreorderHandoverAt ? "sm:grid-cols-2" : ""}`}>
                      {[
                        { label: "ORDERED AT", value: selectedOrder.createdAt, color: "text-[#364F9F]", bg: "bg-[#EEF1F9]" },
                        ...(showPreorderHandoverAt
                          ? [{ label: "HANDED OVER AT", value: selectedOrder.posHandedOverAt, color: "text-emerald-700", bg: "bg-emerald-50" }]
                          : []),
                      ].map((event) => (
                        <div key={event.label} className={`rounded-xl px-3 py-3 ${event.bg}`}>
                          <p className="text-[10px] font-bold tracking-wider text-black/50 mb-1">{event.label}</p>
                          <p className={`text-sm font-bold ${event.value ? event.color : "text-black/30"}`}>
                            {formatLifecycleTime(event.value)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="px-6 py-6">
                    <div className="flex items-center gap-2.5 mb-5">
                      <Clock className="w-5 h-5 text-[#364F9F]" />
                      <span className="text-xs font-bold text-[#364F9F] uppercase tracking-widest">Delivery Timeline</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {[
                        { label: "ASSIGNED AT", value: selectedOrder.deliveryAssignedAt, color: "text-[#364F9F]", bg: "bg-[#EEF1F9]" },
                        { label: "PICKED UP AT", value: selectedOrder.deliveryPickedUpAt, color: "text-indigo-700", bg: "bg-indigo-50" },
                        { label: "DELIVERED AT", value: selectedOrder.deliveryDeliveredAt, color: "text-emerald-700", bg: "bg-emerald-50" },
                      ].map((event) => (
                        <div key={event.label} className={`rounded-xl px-3 py-3 ${event.bg}`}>
                          <p className="text-[10px] font-bold tracking-wider text-black/50 mb-1">{event.label}</p>
                          <p className={`text-sm font-bold ${event.value ? event.color : "text-black/30"}`}>
                            {formatLifecycleTime(event.value)}
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ── 6. DELIVERY PARTNER ── */}
                {selectedOrder.deliveryType === "takeaway" ? (
                  <div className="px-6 py-6">
                    <div className="flex items-center gap-2.5 mb-5">
                      <ShoppingBag className="w-5 h-5 text-[#364F9F]" />
                      <span className="text-xs font-bold text-[#364F9F] uppercase tracking-widest">Pickup Details</span>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="w-12 h-12 rounded-full bg-emerald-50 flex items-center justify-center flex-shrink-0">
                        <ShoppingBag className="w-5 h-5 text-emerald-600" />
                      </div>
                      <div>
                        <p className="text-base font-bold text-black">Hub pickup order</p>
                        <p className="text-sm font-medium text-black mt-0.5">Customer picks up from {selectedOrder.pickupLocation || selectedOrder.subHubName || "the store"}.</p>
                      </div>
                    </div>
                  </div>
                ) : selectedOrder.isExpress ? (
                  <div className="px-6 py-6">
                    <div className="flex items-center gap-2.5 mb-5">
                      <MaskIcon src={iconGroup} color="#364F9F" className="w-[20px] h-[20px]" />
                      <span className="text-xs font-bold text-[#364F9F] uppercase tracking-widest">Delivery Partner</span>
                    </div>
                    <div className="space-y-3">
                      {/* ── Case A: a real (non-Porter) team member is already assigned as fallback ── */}
                      {selectedOrder.assignedDeliveryPersonId && selectedOrder.assignedDeliveryPersonId !== "porter_delivery" ? (
                        <>
                          <div className="flex items-center gap-3 px-4 py-3 bg-[#EEF1F9] rounded-xl">
                            <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center flex-shrink-0 border border-[#364F9F]/20">
                              <MaskIcon src={iconMotorbike} color="#364F9F" className="w-[18px] h-[18px]" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-extrabold text-black truncate">{selectedOrder.assignedDeliveryPersonName}</p>
                              <p className="text-xs font-semibold text-black mt-0.5">Assigned (express fallback)</p>
                            </div>
                            <button
                              onClick={() => { setSelectedDeliveryPersonId("__none__"); setTimeout(() => handleAssignDelivery(), 0); }}
                              disabled={assigningDelivery}
                              className="text-xs font-bold text-red-600 hover:bg-red-600 hover:text-white border border-red-200 bg-white px-3 py-1.5 rounded-lg transition-colors"
                            >
                              Remove
                            </button>
                          </div>
                          <Button
                            onClick={async () => {
                              setAssigningDelivery(true);
                              try {
                                const payload = { assignedDeliveryPersonId: "porter_delivery", assignedDeliveryPersonName: "Porter Delivery" };
                                await apiFetch(`/api/orders/${selectedOrder._id}`, { method: "PUT", body: JSON.stringify(payload) });
                                toast({ title: "Switched to Porter Delivery" });
                                setSelectedOrder((o: any) => ({ ...o, ...payload }));
                                setOrders((prev) => prev.map((o) => String(o._id) === String(selectedOrder._id) ? { ...o, ...payload } : o));
                                setShowPorterFallback(false);
                              } catch (err: any) {
                                toast({ title: "Error", description: err.message, variant: "destructive" });
                              } finally { setAssigningDelivery(false); }
                            }}
                            disabled={assigningDelivery}
                            variant="outline"
                            className="w-full h-10 text-orange-700 border-orange-300 font-semibold rounded-xl"
                          >
                            Switch back to Porter Delivery
                          </Button>
                        </>
                      ) : (
                        <>
                          {/* ── Porter badge ── */}
                          <div className="flex items-center gap-3 px-4 py-3 bg-orange-50 border border-orange-200 rounded-xl">
                            <div className="w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center flex-shrink-0">
                              <MaskIcon src={iconMotorbike} color="#EA580C" className="w-[18px] h-[18px]" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-extrabold text-orange-800">Porter Delivery</p>
                              <p className="text-xs font-semibold text-orange-600 mt-0.5">Express order — handled by Porter</p>
                            </div>
                          </div>

                          {!showPorterFallback ? (
                            <>
                              {selectedOrder.assignedDeliveryPersonId !== "porter_delivery" && (
                                <Button
                                  onClick={async () => {
                                    setAssigningDelivery(true);
                                    try {
                                      const payload = { assignedDeliveryPersonId: "porter_delivery", assignedDeliveryPersonName: "Porter Delivery" };
                                      await apiFetch(`/api/orders/${selectedOrder._id}`, { method: "PUT", body: JSON.stringify(payload) });
                                      toast({ title: "Assigned to Porter Delivery" });
                                      setSelectedOrder((o: any) => ({ ...o, ...payload }));
                                      setOrders((prev) => prev.map((o) => String(o._id) === String(selectedOrder._id) ? { ...o, ...payload } : o));
                                    } catch (err: any) {
                                      toast({ title: "Error", description: err.message, variant: "destructive" });
                                    } finally { setAssigningDelivery(false); }
                                  }}
                                  disabled={assigningDelivery}
                                  className="w-full bg-orange-500 hover:bg-orange-600 h-11 text-white font-bold rounded-xl"
                                >
                                  {assigningDelivery ? "Saving..." : "Confirm Porter Delivery"}
                                </Button>
                              )}
                              {selectedOrder.assignedDeliveryPersonId === "porter_delivery" && (
                                <p className="text-xs font-semibold text-orange-600 text-center">✓ Assigned to Porter Delivery</p>
                              )}
                              {/* Fallback trigger */}
                              <button
                                onClick={() => { setShowPorterFallback(true); setSelectedDeliveryPersonId(""); }}
                                className="w-full text-xs font-semibold text-gray-500 hover:text-gray-800 underline underline-offset-2 text-center py-1 transition-colors"
                              >
                                Porter not available? Assign from your team instead
                              </button>
                            </>
                          ) : (
                            <>
                              {/* ── Fallback: assign a registered delivery person ── */}
                              <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-100 rounded-xl">
                                <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                                <p className="text-sm font-semibold text-black">Assigning a team member will replace Porter for this express order.</p>
                              </div>
                              {modalFiltered && (
                                <div className="flex items-center justify-between">
                                  <p className="text-sm font-semibold text-black">
                                    Showing <strong>{showAllPersons ? deliveryPersons.length : modalFilteredCount}</strong> partner{(showAllPersons ? deliveryPersons.length : modalFilteredCount) !== 1 ? "s" : ""}{!showAllPersons ? " from this hub" : ""}.
                                  </p>
                                  <button onClick={() => setShowAllPersons((v) => !v)} className="text-xs font-bold text-[#F05B4E] hover:underline">
                                    {showAllPersons ? "Show hub-only" : "Show all"}
                                  </button>
                                </div>
                              )}
                              <div className="flex gap-2">
                                <Select value={selectedDeliveryPersonId} onValueChange={setSelectedDeliveryPersonId}>
                                  <SelectTrigger className="h-11 flex-1 text-sm rounded-xl font-semibold">
                                    <SelectValue placeholder="Select delivery partner..." />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {modalPersons.length === 0 && (
                                      <div className="py-4 text-center text-sm font-semibold text-black">No delivery partners {modalFiltered && !showAllPersons ? "for this hub" : "available"}</div>
                                    )}
                                    {modalPersons.map((p) => {
                                      const hubs = [
                                        ...(p.superHubNames ?? (p.superHubName ? [p.superHubName] : [])),
                                        ...(p.subHubNames ?? (p.subHubName ? [p.subHubName] : [])),
                                      ].filter(Boolean);
                                      return (
                                        <SelectItem key={p.id} value={p.id}>
                                          <div className="flex flex-col">
                                            <span className="font-bold text-black">{p.name}</span>
                                            <div className="flex items-center gap-2 text-xs font-semibold text-black">
                                              {p.phone && <span>{p.phone}</span>}
                                              {hubs.length > 0 && <span>· {hubs.slice(0, 2).join(", ")}{hubs.length > 2 ? ` +${hubs.length - 2}` : ""}</span>}
                                            </div>
                                          </div>
                                        </SelectItem>
                                      );
                                    })}
                                  </SelectContent>
                                </Select>
                                <Button
                                  onClick={async () => { await handleAssignDelivery(); setShowPorterFallback(false); }}
                                  disabled={assigningDelivery || !selectedDeliveryPersonId}
                                  className="bg-[#364F9F] hover:bg-[#2C418A] h-11 px-5 text-white font-bold rounded-xl"
                                >
                                  {assigningDelivery ? "Saving..." : "Assign"}
                                </Button>
                              </div>
                              <button
                                onClick={() => { setShowPorterFallback(false); setSelectedDeliveryPersonId(""); setShowAllPersons(false); }}
                                className="w-full text-xs font-semibold text-gray-400 hover:text-gray-700 underline underline-offset-2 text-center py-1 transition-colors"
                              >
                                Cancel — keep Porter
                              </button>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="px-6 py-6">
                    <div className="flex items-center justify-between mb-5">
                      <div className="flex items-center gap-2.5">
                        <MaskIcon src={iconGroup} color="#364F9F" className="w-[20px] h-[20px]" />
                        <span className="text-xs font-bold text-[#364F9F] uppercase tracking-widest">Delivery Partner</span>
                      </div>
                      {modalFiltered && (
                        <button onClick={() => setShowAllPersons((v) => !v)} className="text-xs font-bold text-[#F05B4E] hover:underline">
                          {showAllPersons ? "Show hub-only" : "Show all"}
                        </button>
                      )}
                    </div>
                    <div className="space-y-3">
                      {selectedOrder.assignedDeliveryPersonName && (
                        <div className="flex items-center gap-3 px-4 py-3 bg-[#EEF1F9] rounded-xl">
                          <div className="w-10 h-10 rounded-full bg-white flex items-center justify-center flex-shrink-0 border border-[#364F9F]/20">
                            <MaskIcon src={iconMotorbike} color="#364F9F" className="w-[18px] h-[18px]" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-extrabold text-black truncate">{selectedOrder.assignedDeliveryPersonName}</p>
                            <p className="text-xs font-semibold text-black mt-0.5">Currently assigned</p>
                          </div>
                          <button
                            onClick={() => { setSelectedDeliveryPersonId("__none__"); setTimeout(() => handleAssignDelivery(), 0); }}
                            disabled={assigningDelivery}
                            className="text-xs font-bold text-red-600 hover:bg-red-600 hover:text-white border border-red-200 bg-white px-3 py-1.5 rounded-lg transition-colors"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                      {modalFiltered && !showAllPersons && (
                        <p className="text-sm font-semibold text-black">
                          Showing <strong>{modalFilteredCount}</strong> partner{modalFilteredCount !== 1 ? "s" : ""} from this order's hub.
                        </p>
                      )}
                      {showAllPersons && (
                        <div className="flex items-start gap-2 px-3 py-2.5 bg-amber-50 border border-amber-100 rounded-xl">
                          <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
                          <p className="text-sm font-semibold text-black">Showing all partners. For best practice, assign hub-specific partners only.</p>
                        </div>
                      )}
                      <div className="flex gap-2">
                        <Select value={selectedDeliveryPersonId} onValueChange={setSelectedDeliveryPersonId}>
                          <SelectTrigger className="h-11 flex-1 text-sm rounded-xl font-semibold">
                            <SelectValue placeholder="Select delivery partner..." />
                          </SelectTrigger>
                          <SelectContent>
                            {modalPersons.length === 0 && (
                              <div className="py-4 text-center text-sm font-semibold text-black">No delivery partners {modalFiltered && !showAllPersons ? "for this hub" : "available"}</div>
                            )}
                            {modalPersons.map((p) => {
                              const hubs = [
                                ...(p.superHubNames ?? (p.superHubName ? [p.superHubName] : [])),
                                ...(p.subHubNames ?? (p.subHubName ? [p.subHubName] : [])),
                              ].filter(Boolean);
                              return (
                                <SelectItem key={p.id} value={p.id}>
                                  <div className="flex flex-col">
                                    <span className="font-bold text-black">{p.name}</span>
                                    <div className="flex items-center gap-2 text-xs font-semibold text-black">
                                      {p.phone && <span>{p.phone}</span>}
                                      {hubs.length > 0 && <span>· {hubs.slice(0, 2).join(", ")}{hubs.length > 2 ? ` +${hubs.length - 2}` : ""}</span>}
                                    </div>
                                  </div>
                                </SelectItem>
                              );
                            })}
                          </SelectContent>
                        </Select>
                        <Button
                          onClick={handleAssignDelivery}
                          disabled={assigningDelivery || !selectedDeliveryPersonId}
                          className="bg-[#364F9F] hover:bg-[#2C418A] h-11 px-5 text-white font-bold rounded-xl"
                        >
                          {assigningDelivery ? "Saving..." : "Assign"}
                        </Button>
                      </div>
                      {deliveryPersons.length === 0 && (
                        <p className="text-sm font-semibold text-black italic">No delivery persons found. Add them via hub access management.</p>
                      )}
                    </div>
                  </div>
                )}

                {/* ── 6. UPDATE STATUS ── */}
                <div className="px-6 py-6">
                  <div className="flex items-center justify-between mb-5">
                    <div className="flex items-center gap-2.5">
                      <MaskIcon src={iconClipboardCheck} color="#364F9F" className="w-[20px] h-[20px]" />
                      <span className="text-xs font-bold text-[#364F9F] uppercase tracking-widest">Update Status</span>
                    </div>
                      <SolidStatusBadge
                        status={selectedOrder.status}
                        deliveryType={selectedOrder.deliveryType}
                        orderType={selectedOrder.orderType}
                      />
                  </div>
                  <div className="space-y-3">
                    {(() => {
                       const isPreorder = String(selectedOrder.orderType ?? "").toLowerCase() === "preorder";
                       const statusOptions = isPreorder
                         ? ["created", "handed_over", "cancelled"]
                         : ["takeaway", "cancelled"];
                       const currentViewStatus = getStatusActionValue(selectedOrder);
                      return (
                        <>
                          <div className="flex gap-2">
                            <Select value={editStatus} onValueChange={setEditStatus}>
                              <SelectTrigger className="h-11 flex-1 text-sm rounded-xl font-semibold"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {statusOptions.map((s) => {
                                  return (
                                      <SelectItem key={s} value={s}>
                                      <span className="flex items-center gap-2 font-semibold">
                                        {STATUS_CONFIG[s].label}
                                      </span>
                                    </SelectItem>
                                  );
                                })}
                              </SelectContent>
                            </Select>
                            <Button
                              onClick={handleStatusUpdate}
                               disabled={savingStatus || editStatus === currentViewStatus}
                              className="bg-[#F05B4E] hover:bg-[#D94A3D] h-11 px-5 text-white font-bold rounded-xl"
                            >
                              {savingStatus ? "Saving..." : "Update"}
                            </Button>
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>

              </div>

              {/* ── Footer ── */}
              <SheetFooter className="px-6 py-4 bg-white border-t border-gray-100 flex-row sm:justify-end gap-2">
                <Button
                  variant="outline"
                  onClick={() => { setSelectedOrder(null); setShowAllPersons(false); }}
                  className="h-10 px-6 rounded-xl border-gray-200 text-black font-bold hover:bg-gray-50"
                >
                  Close
                </Button>
              </SheetFooter>
            </>
          )}
        </SheetContent>
      </Sheet>

      {/* Payment-on-deliver dialog */}
      <Dialog open={deliverPayOpen} onOpenChange={(open) => { if (!savingStatus) setDeliverPayOpen(open); }}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              Mark as Delivered
            </DialogTitle>
          </DialogHeader>

          {selectedOrder && (() => {
            const orderTotalValue = Number(selectedOrder.total) > 0
              ? Number(selectedOrder.total)
              : orderTotal(selectedOrder.items);
            const existingPaid = Number(selectedOrder.paidAmount) || 0;
            const remainingDue = Math.max(0, orderTotalValue - existingPaid);
            const newPaidTotal = existingPaid + (deliverPayStatus === "unpaid" ? 0 : deliverPayPaidTotal);
            const newDue = Math.max(0, orderTotalValue - newPaidTotal);

            return (
              <div className="space-y-4">
                <div className="px-3 py-2 bg-gray-50 rounded-xl space-y-1">
                  <div className="flex items-center justify-between text-[12px] text-gray-500">
                    <span>Order Total</span>
                    <span className="font-semibold text-gray-700">{formatRupees(orderTotalValue)}</span>
                  </div>
                  {existingPaid > 0 && (
                    <div className="flex items-center justify-between text-[12px] text-emerald-600">
                      <span>Already Paid</span>
                      <span>{formatRupees(existingPaid)}</span>
                    </div>
                  )}
                  <div className="flex items-center justify-between text-[12px] text-amber-600">
                    <span>Outstanding</span>
                    <span className="font-semibold">{formatRupees(remainingDue)}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Payment Status</p>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { v: "unpaid", label: "Unpaid", color: "amber" },
                      { v: "paid", label: "Fully Paid", color: "emerald" },
                    ] as const).map((opt) => {
                      const active = deliverPayStatus === opt.v;
                      const colorMap: Record<string, string> = {
                        amber: active ? "border-amber-300 bg-amber-50 text-amber-800" : "border-gray-200 text-gray-500 hover:bg-gray-50",
                        emerald: active ? "border-emerald-300 bg-emerald-50 text-emerald-700" : "border-gray-200 text-gray-500 hover:bg-gray-50",
                      };
                      return (
                        <button
                          key={opt.v}
                          type="button"
                          onClick={() => {
                            setDeliverPayStatus(opt.v);
                            if (opt.v === "unpaid") {
                              setDeliverPayEntries([]);
                            } else if (deliverPayEntries.length === 0) {
                              setDeliverPayEntries([
                                { mode: "cash", amount: String(remainingDue), reference: "" },
                              ]);
                            } else if (opt.v === "paid") {
                              setDeliverPayEntries((arr) =>
                                arr.length === 1 ? [{ ...arr[0], amount: String(remainingDue) }] : arr
                              );
                            }
                          }}
                          className={`h-9 rounded-xl border text-xs font-semibold transition-colors ${colorMap[opt.color]}`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {deliverPayStatus !== "unpaid" && (
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Collected Payment</p>
                    {deliverPayEntries.map((entry, idx) => {
                      const ModeIcon = (PAYMENT_MODES.find((m) => m.value === entry.mode)?.Icon) || Tag;
                      return (
                        <div
                          key={idx}
                          className="grid grid-cols-12 gap-2 items-center p-2 rounded-xl border border-gray-100 bg-gray-50/40"
                        >
                          <div className="col-span-5 relative">
                            <ModeIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                            <select
                              value={entry.mode}
                              onChange={(e) =>
                                setDeliverPayEntries((arr) =>
                                  arr.map((p, i) => (i === idx ? { ...p, mode: e.target.value } : p))
                                )
                              }
                              className="w-full h-9 pl-8 pr-2 text-sm border border-gray-200 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#1A56DB]/30"
                            >
                              {PAYMENT_MODES.map((m) => (
                                <option key={m.value} value={m.value}>{m.label}</option>
                              ))}
                            </select>
                          </div>
                          <div className="col-span-6 relative">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">₹</span>
                            <Input
                              type="number"
                              inputMode="decimal"
                              min={0}
                              value={entry.amount}
                              onChange={(e) =>
                                setDeliverPayEntries((arr) =>
                                  arr.map((p, i) => (i === idx ? { ...p, amount: e.target.value } : p))
                                )
                              }
                              placeholder="Amount"
                              className="pl-6 h-9 text-sm"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => setDeliverPayEntries((arr) => arr.filter((_, i) => i !== idx))}
                            disabled={deliverPayEntries.length === 1}
                            className="col-span-1 h-9 flex items-center justify-center text-gray-400 hover:text-red-500 disabled:opacity-30 disabled:cursor-not-allowed"
                            aria-label="Remove payment"
                          >
                            <Trash className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}

                    <div className="flex items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          setDeliverPayEntries((arr) => [
                            ...arr,
                            {
                              mode: "cash",
                              amount: "",
                              reference: "",
                            },
                          ])
                        }
                        className="h-8 text-xs gap-1"
                      >
                        <Plus className="w-3 h-3" /> Add payment
                      </Button>
                      <div className="text-[11px] text-gray-500 flex items-center gap-3">
                        <span>Collecting: <span className="font-semibold text-gray-700">{formatRupees(deliverPayPaidTotal)}</span></span>
                        <span>New due: <span className="font-semibold text-emerald-600">{formatRupees(0)}</span></span>
                      </div>
                    </div>
                    {(() => {
                      const adj = deliverPayPaidTotal - remainingDue;
                      if (adj === 0) return null;
                      return (
                        <div className={`mt-2 px-3 py-2 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 ${adj > 0 ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                          <span>{adj > 0 ? "+" : "−"}</span>
                          <span>₹{Math.abs(adj).toFixed(0)}</span>
                          <span className="font-normal">{adj > 0 ? "will be credited to customer wallet" : "will be debited from customer wallet"}</span>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            );
          })()}

          <DialogFooter>
            <Button variant="outline" onClick={() => setDeliverPayOpen(false)} disabled={savingStatus} className="h-9">
              Cancel
            </Button>
            <Button
              onClick={handleDeliverWithPayment}
              disabled={savingStatus}
              className="bg-emerald-600 hover:bg-emerald-700 text-white h-9"
            >
              {savingStatus ? "Saving..." : "Mark as Delivered"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
