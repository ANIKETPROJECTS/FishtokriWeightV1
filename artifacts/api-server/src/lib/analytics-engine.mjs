// Pure analytics engine. It receives already-loaded orders plus a small
// context (product catalog, customer history) and returns the complete
// payload used by the Business Analytics screen. No database access here so
// it can be unit-tested with synthetic orders.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 86_400_000;
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAYPARTS = ["Morning", "Afternoon", "Evening", "Night"];

export const round = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pct = (cur, prev) => (prev > 0 ? round(((cur - prev) / prev) * 100) : cur > 0 ? 100 : 0);
const zeros = (n) => new Array(n).fill(0);
const argmax = (arr) => {
  let best = 0;
  for (let i = 1; i < arr.length; i++) if (arr[i] > arr[best]) best = i;
  return arr[best] > 0 ? best : -1;
};
const bump = (map, key, make) => {
  let v = map.get(key);
  if (!v) {
    v = make();
    map.set(key, v);
  }
  return v;
};

/** FTW = storefront (website/app) orders; everything else is FTS (admin / phone / store). */
export function channelOf(order) {
  return /^#*FTW/i.test(String(order?.orderId ?? "")) ? "FTW" : "FTS";
}

export function istParts(date) {
  const shifted = new Date(new Date(date).getTime() + IST_OFFSET_MS);
  const iso = shifted.toISOString();
  return { day: iso.slice(0, 10), month: iso.slice(0, 7), weekday: shifted.getUTCDay(), hour: shifted.getUTCHours() };
}

export function dayPartOf(hour) {
  if (hour >= 5 && hour < 11) return 0;
  if (hour >= 11 && hour < 16) return 1;
  if (hour >= 16 && hour < 21) return 2;
  return 3;
}

export function customerKeyOf(order) {
  if (order?.customerId) return `id:${order.customerId}`;
  if (order?.phone) return `ph:${String(order.phone).replace(/\D/g, "").slice(-10)}`;
  return `nm:${order?.customerName || "unknown"}`;
}

/** Orders that count as sales: not cancelled and not a failed online payment. */
export function isCountableOrder(order) {
  if (order?.status === "cancelled") return false;
  if (String(order?.paymentStatus) === "failed") return false;
  return true;
}

export function normalizePayMode(order) {
  const payments = Array.isArray(order?.payments) ? order.payments : [];
  const raw = payments.length ? String(payments[0]?.mode || "") : String(order?.paymentMode || "");
  const m = raw.replace(/^custom_/i, "").toLowerCase().replace(/[\s_-]+/g, "");
  if (!m) return "Not recorded";
  if (m.includes("+")) return "Split payment";
  if (m.includes("wallet")) return "Wallet";
  if (m.includes("cod") || m.includes("cash")) return "Cash / COD";
  if (m.includes("card")) return "Card";
  if (["upi", "gpay", "paytm", "phonepe", "bhim", "rzpay", "razorpay"].some((a) => m.includes(a))) return "UPI / Online";
  return "Other";
}

export function cancelReasonBucket(text) {
  const t = String(text ?? "").toLowerCase().trim();
  if (!t || t === "." || t.length < 2) return "No reason given";
  if (/test/.test(t)) return "Test order";
  if (/address|location|area/.test(t)) return "Address change";
  if (/stock|unavailable|not available|out of/.test(t)) return "Out of stock";
  if (/pay|refund/.test(t)) return "Payment issue";
  if (/pick ?up|self/.test(t)) return "Self pickup";
  if (/addition|add |chang|updat|modif|edit|replace/.test(t)) return "Order changed / re-placed";
  if (/customer|request|cancel|not required|no need|don'?t want/.test(t)) return "Customer requested";
  return "Other";
}

function eachDay(fromKey, toKey) {
  const out = [];
  const end = Date.parse(`${toKey}T00:00:00Z`);
  for (let t = Date.parse(`${fromKey}T00:00:00Z`); t <= end; t += DAY_MS) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

function eachMonth(fromKey, toKey) {
  const out = [];
  let [y, m] = fromKey.split("-").map(Number);
  const [ey, em] = toKey.split("-").map(Number);
  while (y < ey || (y === ey && m <= em)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

// Uses the delivery report's eligible statuses and pairwise timing rules.
function deliveryAnalytics(orders) {
  const buckets = () => ({ assignmentToPickup: [], pickupToDelivered: [], assignmentToDelivered: [] });
  const times = buckets();
  const people = new Map();
  const areas = new Map();
  const months = new Map();
  const result = { orders: 0, delivered: 0, outForDelivery: 0, takeaway: 0, unassigned: 0, sales: 0, collected: 0, due: 0, fts: 0, ftw: 0 };
  const timestamp = (v) => {
    if (!v) return null;
    const t = new Date(v).getTime();
    return Number.isFinite(t) ? t : null;
  };
  const addTimes = (target, o) => {
    const a = timestamp(o.deliveryAssignedAt), p = timestamp(o.deliveryPickedUpAt), d = timestamp(o.deliveryDeliveredAt);
    for (const [key, start, end] of [["assignmentToPickup", a, p], ["pickupToDelivered", p, d], ["assignmentToDelivered", a, d]]) {
      if (start !== null && end !== null && end >= start) target[key].push(Math.max(1, (end - start) / 60000));
    }
  };
  const finishTimes = (t) => Object.fromEntries(Object.entries(t).map(([key, values]) => [key, {
    count: values.length,
    averageMinutes: values.length ? round(values.reduce((a, b) => a + b, 0) / values.length) : null,
    minMinutes: values.length ? round(Math.min(...values)) : null,
    maxMinutes: values.length ? round(Math.max(...values)) : null,
  }]));
  for (const o of orders) {
    const takeaway = o.deliveryType === "takeaway" || o.status === "takeaway";
    if (o.status === "cancelled" || (!takeaway && !["delivered", "out_for_delivery"].includes(o.status))) continue;
    const rawId = String(o.assignedDeliveryPersonId || "");
    const personId = takeaway ? "takeaway" : rawId && rawId !== "unassigned" ? rawId : "unassigned";
    const name = personId === "takeaway" ? "Takeaway (Counter)" : personId === "unassigned" ? "Unassigned" : personId === "porter_delivery" ? "Porter Delivery" : (o.assignedDeliveryPersonName || "Unknown");
    const person = bump(people, personId, () => ({ id: personId, name, orders: 0, sales: 0, collected: 0, due: 0, fts: 0, ftw: 0, times: buckets() }));
    const payments = Array.isArray(o.payments) ? o.payments : [];
    const walletPaid = payments.filter((p) => String(p.mode || "").toLowerCase() === "wallet").reduce((s, p) => s + num(p.amount), 0);
    const legacyMode = String(o.paymentMode || "").toLowerCase();
    const collected = payments.length
      ? payments.filter((p) => String(p.mode || "").toLowerCase() !== "wallet").reduce((s, p) => s + num(p.amount), 0)
      : String(o.paymentStatus || "").toLowerCase() !== "unpaid" && ["cash", "cod", "upi", "card"].includes(legacyMode)
        ? (o.paidAmount != null && Number.isFinite(Number(o.paidAmount)) ? num(o.paidAmount) : Math.max(0, num(o.total) - (walletPaid || num(o.walletUsed))))
        : 0;
    const ch = channelOf(o) === "FTW" ? "ftw" : "fts";
    for (const target of [result, person]) {
      target.orders++; target.sales += num(o.total); target.collected += collected; target.due += num(o.dueAmount); target[ch]++;
    }
    if (takeaway) result.takeaway++;
    else if (o.status === "delivered") result.delivered++;
    else result.outForDelivery++;
    if (personId === "unassigned") result.unassigned++;
    if (personId !== "unassigned" && personId !== "takeaway") { addTimes(times, o); addTimes(person.times, o); }
    const area = o.deliveryArea || "Not recorded";
    areas.set(area, (areas.get(area) || 0) + 1);
    const month = istParts(o.createdAt).month;
    months.set(month, (months.get(month) || 0) + 1);
  }
  return {
    ...result, sales: round(result.sales), collected: round(result.collected), due: round(result.due),
    timing: finishTimes(times),
    people: [...people.values()].map((p) => ({ ...p, sales: round(p.sales), collected: round(p.collected), due: round(p.due), timing: finishTimes(p.times), times: undefined })).sort((a, b) => b.orders - a.orders),
    areas: [...areas].map(([name, orders]) => ({ name, orders })).sort((a, b) => b.orders - a.orders),
    months: [...months].map(([month, orders]) => ({ month, orders })).sort((a, b) => a.month.localeCompare(b.month)),
  };
}

/**
 * @param {object} input
 * @param {any[]} input.orders       Orders inside the selected period (already filtered by hub/status/channel/customer).
 * @param {any[]} [input.prevOrders] Orders of the previous period (explicit ranges only).
 * @param {object} [input.filters]   { category?, product?, customerKey? } — item-level filters applied here.
 * @param {object} input.ctx
 */
export function computeAnalytics({ orders, prevOrders = [], filters = {}, ctx }) {
  const catalog = ctx.catalog ?? new Map();
  const now = ctx.now ?? new Date();
  const hasItemFilter = !!(filters.category || filters.product);

  const catOf = (it) => (it.productId && catalog.get(String(it.productId))?.category) || "Uncategorised";
  const productKey = (it) => String(it.productId || it.name);
  const lineOk = (it) =>
    (!filters.product || productKey(it) === filters.product) && (!filters.category || catOf(it) === filters.category);
  const matchedLines = (o) => {
    const items = Array.isArray(o.items) ? o.items : [];
    return hasItemFilter ? items.filter(lineOk) : items;
  };
  const lineValue = (it) => num(it.price) * num(it.quantity);
  const orderValue = (o, lines) => (hasItemFilter ? lines.reduce((s, it) => s + lineValue(it), 0) : num(o.total));

  // ── Summaries (total + per channel) ──────────────────────────────────
  const emptySummary = () => ({
    sales: 0, orders: 0, items: 0, discount: 0, delivery: 0,
    cancelledOrders: 0, cancelledValue: 0, cancelledPaid: 0, customers: new Set(),
  });
  const finishSummary = (s) => ({
    sales: round(s.sales),
    orders: s.orders,
    itemsSold: round(s.items),
    aov: s.orders ? round(s.sales / s.orders) : 0,
    avgItemsPerOrder: s.orders ? round(s.items / s.orders) : 0,
    discount: round(s.discount),
    deliveryCharges: round(s.delivery),
    cancelledOrders: s.cancelledOrders,
    cancelledValue: round(s.cancelledValue),
    cancelledPaid: round(s.cancelledPaid),
    cancelRate: s.orders + s.cancelledOrders ? round((s.cancelledOrders / (s.orders + s.cancelledOrders)) * 100) : 0,
    customers: s.customers.size,
  });
  function summarize(list) {
    const all = emptySummary();
    const by = { FTS: emptySummary(), FTW: emptySummary() };
    for (const o of list) {
      const lines = matchedLines(o);
      if (hasItemFilter && lines.length === 0) continue;
      const targets = [all, by[channelOf(o)]];
      if (o.status === "cancelled") {
        for (const t of targets) {
          t.cancelledOrders++;
          t.cancelledValue += orderValue(o, lines);
          t.cancelledPaid += num(o.paidAmount);
        }
        continue;
      }
      if (!isCountableOrder(o)) continue;
      const value = orderValue(o, lines);
      const qty = lines.reduce((s, it) => s + num(it.quantity), 0);
      const ck = customerKeyOf(o);
      for (const t of targets) {
        t.orders++;
        t.sales += value;
        t.items += qty;
        t.customers.add(ck);
        if (!hasItemFilter) {
          t.discount += num(o.discount);
          t.delivery += num(o.deliveryCharge) + num(o.slotCharge);
        }
      }
    }
    return { all: finishSummary(all), FTS: finishSummary(by.FTS), FTW: finishSummary(by.FTW) };
  }

  const cur = summarize(orders);
  const prev = ctx.hasCompare ? summarize(prevOrders) : null;

  // ── Time scaffolding ─────────────────────────────────────────────────
  const rangeStart = ctx.rangeStart;
  const rangeEnd = ctx.rangeEnd;
  const dayKeys = eachDay(istParts(rangeStart).day, istParts(rangeEnd).day);
  const monthKeys = eachMonth(istParts(rangeStart).month, istParts(rangeEnd).month);
  const monthIndex = new Map(monthKeys.map((m, i) => [m, i]));
  const mkMonthZeros = () => zeros(monthKeys.length);

  const daily = new Map(dayKeys.map((d) => [d, { date: d, sales: 0, orders: 0, ftsSales: 0, ftwSales: 0, ftsOrders: 0, ftwOrders: 0, cancelled: 0 }]));
  const monthly = new Map(monthKeys.map((m) => [m, {
    month: m, sales: 0, orders: 0, ftsSales: 0, ftwSales: 0, ftsOrders: 0, ftwOrders: 0, cancelled: 0,
    customers: new Set(), newCustomers: 0, newFts: 0, newFtw: 0,
  }]));
  const getDaily = (k) => bump(daily, k, () => ({ date: k, sales: 0, orders: 0, ftsSales: 0, ftwSales: 0, ftsOrders: 0, ftwOrders: 0, cancelled: 0 }));
  const getMonthly = (k) => bump(monthly, k, () => ({
    month: k, sales: 0, orders: 0, ftsSales: 0, ftwSales: 0, ftsOrders: 0, ftwOrders: 0, cancelled: 0,
    customers: new Set(), newCustomers: 0, newFts: 0, newFtw: 0,
  }));

  const weekday = WEEKDAYS.map((day) => ({ day, orders: 0, sales: 0, fts: 0, ftw: 0, ftsSales: 0, ftwSales: 0 }));
  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0, sales: 0, fts: 0, ftw: 0 }));
  const heat = Array.from({ length: 7 }, () => zeros(24));
  const heatSales = Array.from({ length: 7 }, () => zeros(24));
  const timeslots = new Map();
  const deliveryTypes = new Map();
  const payModes = new Map();
  const statuses = new Map();
  const subHubs = new Map();
  const products = new Map();
  const categories = new Map();
  const customers = new Map();
  const pairs = new Map();
  const cancelReasons = new Map();
  const cancelByChannel = { FTS: { count: 0, value: 0 }, FTW: { count: 0, value: 0 } };
  const channelCustomers = { FTS: new Set(), FTW: new Set() };

  // ── Main pass over the selected period ───────────────────────────────
  for (const o of orders) {
    const lines = matchedLines(o);
    if (hasItemFilter && lines.length === 0) continue;
    const ch = channelOf(o);
    const p = istParts(o.createdAt);
    statuses.set(o.status, (statuses.get(o.status) || 0) + 1);

    if (o.status === "cancelled") {
      getDaily(p.day).cancelled++;
      getMonthly(p.month).cancelled++;
      const bucket = cancelReasonBucket(o.cancellationReason ?? o.cancelReason);
      const cr = bump(cancelReasons, bucket, () => ({ reason: bucket, count: 0, value: 0 }));
      cr.count++;
      cr.value += orderValue(o, lines);
      cancelByChannel[ch].count++;
      cancelByChannel[ch].value += orderValue(o, lines);
      continue;
    }
    if (!isCountableOrder(o)) continue;

    const value = orderValue(o, lines);
    const ck = customerKeyOf(o);
    const isFtw = ch === "FTW";

    const d = getDaily(p.day);
    d.sales += value; d.orders++;
    if (isFtw) { d.ftwSales += value; d.ftwOrders++; } else { d.ftsSales += value; d.ftsOrders++; }
    const m = getMonthly(p.month);
    m.sales += value; m.orders++; m.customers.add(ck);
    if (isFtw) { m.ftwSales += value; m.ftwOrders++; } else { m.ftsSales += value; m.ftsOrders++; }

    const w = weekday[p.weekday];
    w.orders++; w.sales += value;
    if (isFtw) { w.ftw++; w.ftwSales += value; } else { w.fts++; w.ftsSales += value; }
    const h = hourly[p.hour];
    h.orders++; h.sales += value;
    if (isFtw) h.ftw++; else h.fts++;
    heat[p.weekday][p.hour]++;
    heatSales[p.weekday][p.hour] += value;

    const slot = o.timeslotLabel || (o.deliveryType === "takeaway" ? "Takeaway / instant" : "No slot");
    const ts = bump(timeslots, slot, () => ({ label: slot, orders: 0, sales: 0 }));
    ts.orders++; ts.sales += value;
    const dt = o.deliveryType === "takeaway" ? "Takeaway" : o.scheduleType === "express" || o.isExpress ? "Express delivery" : "Scheduled delivery";
    const dty = bump(deliveryTypes, dt, () => ({ type: dt, orders: 0, sales: 0 }));
    dty.orders++; dty.sales += value;

    const pm = normalizePayMode(o);
    const pay = bump(payModes, pm, () => ({ mode: pm, orders: 0, amount: 0, fts: 0, ftw: 0 }));
    pay.orders++; pay.amount += value;
    if (isFtw) pay.ftw++; else pay.fts++;

    const shName = o.subHubName || "Unassigned";
    const sh = bump(subHubs, shName, () => ({ name: shName, orders: 0, sales: 0, cancelled: 0 }));
    sh.orders++; sh.sales += value;

    channelCustomers[ch].add(ck);

    // customer accumulator
    const cu = bump(customers, ck, () => ({
      key: ck, id: o.customerId ? String(o.customerId) : null, name: o.customerName || "Guest", phone: o.phone || "",
      orders: 0, spend: 0, items: 0, fts: 0, ftw: 0, first: o.createdAt, last: o.createdAt,
      weekday: zeros(7), dayparts: zeros(4), dates: [], products: new Map(), cats: new Map(),
    }));
    cu.orders++; cu.spend += value;
    if (isFtw) cu.ftw++; else cu.fts++;
    if (new Date(o.createdAt) < new Date(cu.first)) cu.first = o.createdAt;
    if (new Date(o.createdAt) > new Date(cu.last)) { cu.last = o.createdAt; if (o.customerName) cu.name = o.customerName; }
    cu.weekday[p.weekday]++;
    cu.dayparts[dayPartOf(p.hour)]++;
    cu.dates.push(new Date(o.createdAt).getTime());

    const catsInOrder = new Set();
    const productsInOrder = new Set();
    const names = new Set();
    for (const it of lines) {
      const qty = num(it.quantity);
      const rev = lineValue(it);
      const key = productKey(it);
      const cat = catOf(it);
      cu.items += qty;

      // The catalog photo is the current one; order lines only carry a photo on some (mostly newer) orders.
      const catalogImage = (it.productId && catalog.get(String(it.productId))?.imageUrl) || "";
      const pr = bump(products, key, () => ({
        key, productId: it.productId ? String(it.productId) : null, name: it.name, unit: it.unit || "",
        imageUrl: catalogImage || it.imageUrl || "", category: cat, qty: 0, sales: 0, orders: 0,
        ftsQty: 0, ftwQty: 0, ftsSales: 0, ftwSales: 0,
        weekday: zeros(7), dayparts: zeros(4), monthly: new Map(), customers: new Set(),
      }));
      if (!pr.imageUrl && it.imageUrl) pr.imageUrl = it.imageUrl;
      pr.qty += qty; pr.sales += rev;
      if (isFtw) { pr.ftwQty += qty; pr.ftwSales += rev; } else { pr.ftsQty += qty; pr.ftsSales += rev; }
      pr.weekday[p.weekday] += qty;
      pr.dayparts[dayPartOf(p.hour)] += qty;
      pr.monthly.set(p.month, (pr.monthly.get(p.month) || 0) + qty);
      pr.customers.add(ck);
      if (!productsInOrder.has(key)) { productsInOrder.add(key); pr.orders++; }

      const ca = bump(categories, cat, () => ({
        category: cat, qty: 0, sales: 0, orders: 0, ftsSales: 0, ftwSales: 0, ftsOrders: 0, ftwOrders: 0,
        weekday: zeros(7), weekdaySales: zeros(7), dayparts: zeros(4), monthlySales: new Map(),
        products: new Set(), customers: new Set(),
      }));
      ca.qty += qty; ca.sales += rev;
      if (isFtw) ca.ftwSales += rev; else ca.ftsSales += rev;
      ca.weekdaySales[p.weekday] += rev;
      ca.monthlySales.set(p.month, (ca.monthlySales.get(p.month) || 0) + rev);
      ca.products.add(key);
      ca.customers.add(ck);
      if (!catsInOrder.has(cat)) {
        catsInOrder.add(cat);
        ca.orders++;
        ca.weekday[p.weekday]++;
        ca.dayparts[dayPartOf(p.hour)]++;
        if (isFtw) ca.ftwOrders++; else ca.ftsOrders++;
      }

      cu.products.set(it.name, (cu.products.get(it.name) || 0) + qty);
      cu.cats.set(cat, (cu.cats.get(cat) || 0) + rev);
      names.add(it.name);
    }
    const nameList = [...names].sort();
    if (nameList.length > 1 && nameList.length <= 12) {
      for (let i = 0; i < nameList.length; i++) {
        for (let j = i + 1; j < nameList.length; j++) {
          const k = `${nameList[i]}||${nameList[j]}`;
          bump(pairs, k, () => ({ a: nameList[i], b: nameList[j], count: 0 })).count++;
        }
      }
    }
  }
  for (const o of orders) {
    if (o.status !== "cancelled") continue;
    if (hasItemFilter && matchedLines(o).length === 0) continue;
    const s = subHubs.get(o.subHubName || "Unassigned");
    if (s) s.cancelled++;
  }

  // ── Demand trend (product level) ─────────────────────────────────────
  const trend = ctx.trend; // { label, curStart, curEnd, prevStart, prevEnd }
  const trendQty = (from, to) => {
    const map = new Map();
    for (const o of [...orders, ...prevOrders]) {
      const t = new Date(o.createdAt).getTime();
      if (t < from.getTime() || t > to.getTime() || !isCountableOrder(o)) continue;
      for (const it of matchedLines(o)) map.set(productKey(it), (map.get(productKey(it)) || 0) + num(it.quantity));
    }
    return map;
  };
  const curTrend = trend ? trendQty(trend.curStart, trend.curEnd) : new Map();
  const prevTrend = trend ? trendQty(trend.prevStart, trend.prevEnd) : new Map();

  const alignMonthly = (map) => {
    const arr = mkMonthZeros();
    for (const [mk, v] of map) if (monthIndex.has(mk)) arr[monthIndex.get(mk)] = round(v);
    return arr;
  };

  const productRows = [...products.values()].map((p) => {
    const c = curTrend.get(p.key) || 0;
    const pv = prevTrend.get(p.key) || 0;
    return {
      key: p.key, productId: p.productId, name: p.name, unit: p.unit, imageUrl: p.imageUrl, category: p.category,
      qty: round(p.qty), sales: round(p.sales), orders: p.orders, customers: p.customers.size,
      avgPrice: p.qty ? round(p.sales / p.qty) : 0,
      avgQtyPerOrder: p.orders ? round(p.qty / p.orders) : 0,
      ftsQty: round(p.ftsQty), ftwQty: round(p.ftwQty), ftsSales: round(p.ftsSales), ftwSales: round(p.ftwSales),
      weekday: p.weekday.map(round), dayparts: p.dayparts.map(round),
      monthly: alignMonthly(p.monthly),
      trendCur: round(c), trendPrev: round(pv), trendChange: pv > 0 ? pct(c, pv) : c > 0 ? null : 0,
      bestDay: argmax(p.weekday),
    };
  });
  const byRevenue = [...productRows].sort((a, b) => b.sales - a.sales);

  // ── Categories ───────────────────────────────────────────────────────
  const categoryRows = [...categories.values()].map((c) => ({
    category: c.category, qty: round(c.qty), sales: round(c.sales), orders: c.orders,
    products: c.products.size, customers: c.customers.size,
    ftsSales: round(c.ftsSales), ftwSales: round(c.ftwSales), ftsOrders: c.ftsOrders, ftwOrders: c.ftwOrders,
    weekday: c.weekday, weekdaySales: c.weekdaySales.map(round), dayparts: c.dayparts,
    monthlySales: alignMonthly(c.monthlySales),
    bestDay: argmax(c.weekday),
  })).sort((a, b) => b.sales - a.sales);

  // ── Customers (period) ───────────────────────────────────────────────
  const history = ctx.customerHistory ?? [];
  const firstSeen = new Map(history.map((h) => [h.key, h]));
  const periodStartMs = ctx.explicitStart ? rangeStart.getTime() : null;

  const customerRows = [...customers.values()].map((c) => {
    const sorted = [...new Set(c.dates)].sort((a, b) => a - b);
    const avgGap = sorted.length > 1 ? (sorted[sorted.length - 1] - sorted[0]) / DAY_MS / (sorted.length - 1) : null;
    const topProd = [...c.products.entries()].sort((a, b) => b[1] - a[1])[0];
    const topCat = [...c.cats.entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      key: c.key, id: c.id, name: c.name, phone: c.phone, orders: c.orders, spend: round(c.spend),
      aov: c.orders ? round(c.spend / c.orders) : 0, items: round(c.items), fts: c.fts, ftw: c.ftw,
      firstOrder: c.first, lastOrder: c.last, avgGapDays: avgGap == null ? null : round(avgGap),
      weekday: c.weekday, favDay: argmax(c.weekday), favDaypart: argmax(c.dayparts),
      topProduct: topProd?.[0] ?? null, topCategory: topCat?.[0] ?? null,
    };
  }).sort((a, b) => b.spend - a.spend);

  let newInPeriod = 0;
  let returningInPeriod = 0;
  for (const c of customerRows) {
    const fs = firstSeen.get(c.key);
    if (periodStartMs != null && fs && new Date(fs.first).getTime() < periodStartMs) returningInPeriod++;
    else newInPeriod++;
  }
  const repeatCustomers = customerRows.filter((c) => c.orders >= 2).length;
  const totalSpend = customerRows.reduce((s, c) => s + c.spend, 0);
  const topTenCount = Math.max(1, Math.ceil(customerRows.length * 0.1));
  const topTenShare = totalSpend ? round((customerRows.slice(0, topTenCount).reduce((s, c) => s + c.spend, 0) / totalSpend) * 100) : 0;

  const frequencyBuckets = [
    { label: "1 order", min: 1, max: 1, customers: 0 },
    { label: "2 orders", min: 2, max: 2, customers: 0 },
    { label: "3 orders", min: 3, max: 3, customers: 0 },
    { label: "4–5 orders", min: 4, max: 5, customers: 0 },
    { label: "6–10 orders", min: 6, max: 10, customers: 0 },
    { label: "11+ orders", min: 11, max: Infinity, customers: 0 },
  ];
  for (const c of customerRows) {
    const b = frequencyBuckets.find((x) => c.orders >= x.min && c.orders <= x.max);
    if (b) b.customers++;
  }
  const favDayDistribution = zeros(7);
  for (const c of customerRows) if (c.orders >= 3 && c.favDay >= 0) favDayDistribution[c.favDay]++;

  // Lifecycle / segments from the all-time history rows
  const segmentDefs = [
    { id: "champions", label: "Champions", hint: "5+ orders, ordered in the last 30 days" },
    { id: "loyal", label: "Loyal", hint: "3+ orders, ordered in the last 60 days" },
    { id: "new", label: "New", hint: "First order in the last 30 days" },
    { id: "active", label: "Active", hint: "Ordered in the last 30 days" },
    { id: "atRisk", label: "At risk", hint: "Last order 31–90 days ago" },
    { id: "lost", label: "Lost", hint: "No order for 90+ days" },
  ];
  const segments = new Map(segmentDefs.map((s) => [s.id, { ...s, customers: 0, spend: 0 }]));
  const likely = [];
  const nowMs = now.getTime();
  for (const h of history) {
    const days = (nowMs - new Date(h.last).getTime()) / DAY_MS;
    let id;
    if (h.count >= 5 && days <= 30) id = "champions";
    else if (h.count >= 3 && days <= 60) id = "loyal";
    else if (h.count === 1 && days <= 30) id = "new";
    else if (days <= 30) id = "active";
    else if (days <= 90) id = "atRisk";
    else id = "lost";
    const seg = segments.get(id);
    seg.customers++;
    seg.spend += num(h.spend);
    if (h.count >= 2) {
      const gap = (new Date(h.last).getTime() - new Date(h.first).getTime()) / DAY_MS / (h.count - 1);
      if (gap > 0 && days >= gap * 0.8 && days <= gap * 2.5) {
        likely.push({
          key: h.key, name: h.name || "Guest", phone: h.phone || "", orders: h.count, avgGapDays: round(gap),
          daysSinceLast: Math.round(days), overdueByDays: Math.round(days - gap), lastOrder: h.last, spend: round(h.spend || 0),
        });
      }
    }
  }
  likely.sort((a, b) => b.spend - a.spend);

  const acquisition = new Map(monthKeys.map((m) => [m, { month: m, FTS: 0, FTW: 0 }]));
  for (const h of history) {
    const mk = istParts(h.first).month;
    const row = acquisition.get(mk);
    if (!row) continue;
    row[channelOf({ orderId: h.firstOrderId })]++;
  }

  // ── Assemble ─────────────────────────────────────────────────────────
  const dailyArr = [...daily.values()].sort((a, b) => a.date.localeCompare(b.date))
    .map((d) => ({ ...d, sales: round(d.sales), ftsSales: round(d.ftsSales), ftwSales: round(d.ftwSales) }));
  const monthlyArr = [...monthly.values()].sort((a, b) => a.month.localeCompare(b.month)).map((m) => ({
    month: m.month, sales: round(m.sales), orders: m.orders, ftsSales: round(m.ftsSales), ftwSales: round(m.ftwSales),
    ftsOrders: m.ftsOrders, ftwOrders: m.ftwOrders, cancelled: m.cancelled, customers: m.customers.size,
    aov: m.orders ? round(m.sales / m.orders) : 0,
    newFts: acquisition.get(m.month)?.FTS ?? 0, newFtw: acquisition.get(m.month)?.FTW ?? 0,
  }));

  const bothChannels = [...channelCustomers.FTS].filter((k) => channelCustomers.FTW.has(k)).length;
  const channelBlock = (ch) => ({
    ...cur[ch],
    topProducts: [...productRows]
      .map((p) => ({ key: p.key, name: p.name, imageUrl: p.imageUrl, unit: p.unit, sales: ch === "FTS" ? p.ftsSales : p.ftwSales, qty: ch === "FTS" ? p.ftsQty : p.ftwQty }))
      .filter((p) => p.sales > 0)
      .sort((a, b) => b.sales - a.sales)
      .slice(0, 8),
  });

  const result = {
    kpis: {
      current: cur.all,
      previous: prev ? prev.all : null,
      change: prev
        ? {
            sales: pct(cur.all.sales, prev.all.sales), orders: pct(cur.all.orders, prev.all.orders),
            aov: pct(cur.all.aov, prev.all.aov), itemsSold: pct(cur.all.itemsSold, prev.all.itemsSold),
            customers: pct(cur.all.customers, prev.all.customers),
          }
        : null,
    },
    channels: {
      FTS: channelBlock("FTS"),
      FTW: channelBlock("FTW"),
      customerOverlap: {
        onlyFts: channelCustomers.FTS.size - bothChannels,
        onlyFtw: channelCustomers.FTW.size - bothChannels,
        both: bothChannels,
      },
      ftwFunnel: ctx.ftwFunnel ?? null,
    },
    daily: dailyArr,
    monthly: monthlyArr,
    months: monthKeys,
    weekday: weekday.map((w) => ({ ...w, sales: round(w.sales), ftsSales: round(w.ftsSales), ftwSales: round(w.ftwSales) })),
    hourly: hourly.map((h) => ({ ...h, sales: round(h.sales) })),
    heat,
    heatSales: heatSales.map((r) => r.map(round)),
    timeslots: [...timeslots.values()].map((t) => ({ ...t, sales: round(t.sales) })).sort((a, b) => b.orders - a.orders).slice(0, 14),
    deliveryTypes: [...deliveryTypes.values()].map((t) => ({ ...t, sales: round(t.sales) })).sort((a, b) => b.orders - a.orders),
    paymentModes: [...payModes.values()].map((p) => ({ ...p, amount: round(p.amount) })).sort((a, b) => b.amount - a.amount),
    statuses: [...statuses.entries()].map(([status, count]) => ({ status, count })).sort((a, b) => b.count - a.count),
    subHubs: [...subHubs.values()].map((s) => ({ ...s, sales: round(s.sales), aov: s.orders ? round(s.sales / s.orders) : 0 })).sort((a, b) => b.sales - a.sales),
    cancellations: {
      count: cur.all.cancelledOrders, value: cur.all.cancelledValue, paid: cur.all.cancelledPaid, rate: cur.all.cancelRate,
      byChannel: { FTS: { count: cancelByChannel.FTS.count, value: round(cancelByChannel.FTS.value) }, FTW: { count: cancelByChannel.FTW.count, value: round(cancelByChannel.FTW.value) } },
      reasons: [...cancelReasons.values()].map((r) => ({ ...r, value: round(r.value) })).sort((a, b) => b.count - a.count),
    },
    delivery: deliveryAnalytics(orders.filter((o) => !hasItemFilter || matchedLines(o).length > 0)),
    products: {
      total: productRows.length,
      trendLabel: trend?.label ?? "",
      list: byRevenue.slice(0, 80),
      gaining: productRows.filter((p) => p.trendChange != null && p.trendPrev > 0 && p.trendChange > 0).sort((a, b) => b.trendChange - a.trendChange).slice(0, 8)
        .map((p) => ({ key: p.key, name: p.name, imageUrl: p.imageUrl, change: p.trendChange, cur: p.trendCur, prev: p.trendPrev, unit: p.unit })),
      losing: productRows.filter((p) => p.trendPrev > 0 && p.trendChange != null && p.trendChange < 0).sort((a, b) => a.trendChange - b.trendChange).slice(0, 8)
        .map((p) => ({ key: p.key, name: p.name, imageUrl: p.imageUrl, change: p.trendChange, cur: p.trendCur, prev: p.trendPrev, unit: p.unit })),
      newlySelling: productRows.filter((p) => p.trendPrev === 0 && p.trendCur > 0).sort((a, b) => b.trendCur - a.trendCur).slice(0, 8)
        .map((p) => ({ key: p.key, name: p.name, imageUrl: p.imageUrl, cur: p.trendCur, unit: p.unit })),
      boughtTogether: [...pairs.values()].sort((a, b) => b.count - a.count).slice(0, 10),
    },
    categories: categoryRows,
    customers: {
      activeInPeriod: customerRows.length,
      newInPeriod: periodStartMs != null ? newInPeriod : null,
      returningInPeriod: periodStartMs != null ? returningInPeriod : null,
      repeatCustomers,
      repeatRate: customerRows.length ? round((repeatCustomers / customerRows.length) * 100) : 0,
      avgOrdersPerCustomer: customerRows.length ? round(cur.all.orders / customerRows.length) : 0,
      avgSpendPerCustomer: customerRows.length ? round(cur.all.sales / customerRows.length) : 0,
      topTenSharePct: topTenShare,
      frequency: frequencyBuckets.map(({ label, customers: n }) => ({ label, customers: n })),
      favDayDistribution,
      segments: [...segments.values()].map((s) => ({ ...s, spend: round(s.spend) })),
      totalKnown: history.length,
      top: customerRows.slice(0, 40),
      mostFrequent: [...customerRows].sort((a, b) => b.orders - a.orders || b.spend - a.spend).slice(0, 15),
      likelyToBuyAgain: likely.slice(0, 30),
      likelyTotal: likely.length,
    },
    wallet: ctx.wallet ?? null,
  };

  if (filters.customerKey) {
    const recent = [...orders]
      .filter((o) => !hasItemFilter || matchedLines(o).length > 0)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .slice(0, 30)
      .map((o) => ({
        orderId: o.orderId, createdAt: o.createdAt, channel: channelOf(o), status: o.status,
        total: num(o.total), paymentMode: normalizePayMode(o), paymentStatus: o.paymentStatus,
        items: (o.items || []).slice(0, 4).map((i) => `${i.name} × ${num(i.quantity)}`),
        itemCount: (o.items || []).length,
      }));
    result.customerDetail = { recentOrders: recent, row: customerRows[0] ?? null };
  }

  return result;
}
