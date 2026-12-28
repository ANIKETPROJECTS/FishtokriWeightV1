import test from "node:test";
import assert from "node:assert/strict";
import {
  computeAnalytics,
  channelOf,
  istParts,
  cancelReasonBucket,
  normalizePayMode,
  isCountableOrder,
} from "../src/lib/analytics-engine.mjs";

// 1 Mar 2026 is a Sunday, so 2 Mar is a Monday. All timestamps below are UTC; the
// engine buckets them in India time (UTC+5:30).
const catalog = new Map([
  ["p1", { category: "Fish", name: "Rohu", imageUrl: "https://img.example/rohu.png" }],
  ["p2", { category: "Prawns", name: "Tiger prawns", imageUrl: "" }],
]);

const line = (productId, name, price, quantity) => ({ productId, name, price, quantity, unit: "kg", imageUrl: "" });

const A = { orderId: "#FTS1001", customerId: "c1", customerName: "Asha", phone: "9000000001", status: "delivered", paymentStatus: "paid",
  createdAt: new Date("2026-03-02T05:30:00Z"), total: 500, items: [line("p1", "Rohu", 250, 2)], subHubName: "Hub A" }; // Mon 11:00 IST
const B = { orderId: "#FTW1002", customerId: "c1", customerName: "Asha", phone: "9000000001", status: "confirmed", paymentStatus: "paid",
  createdAt: new Date("2026-03-08T13:00:00Z"), total: 300, items: [line("p2", "Tiger prawns", 300, 1)], subHubName: "Hub A" }; // Sun 18:30 IST
const C = { orderId: "#FTW1003", customerId: "c2", customerName: "Bala", phone: "9000000002", status: "cancelled", paymentStatus: "paid",
  createdAt: new Date("2026-03-09T04:00:00Z"), total: 200, paidAmount: 200, cancellationReason: "customer asked to cancel",
  items: [line("p2", "Tiger prawns", 200, 1)], subHubName: "Hub A" };
const D = { orderId: "#FTW1004", customerId: "c2", customerName: "Bala", phone: "9000000002", status: "pending", paymentStatus: "failed",
  createdAt: new Date("2026-03-09T04:10:00Z"), total: 900, items: [line("p1", "Rohu", 250, 2)], subHubName: "Hub A" };
const E = { orderId: "#FTS1005", customerId: "c2", customerName: "Bala", phone: "9000000002", status: "delivered", paymentStatus: "paid",
  createdAt: new Date("2026-03-09T04:30:00Z"), total: 700, items: [line("p1", "Rohu", 250, 2), line("p2", "Tiger prawns", 200, 1)], subHubName: "Hub B" }; // Mon 10:00 IST
const F = { orderId: "#FTS1006", customerId: "c1", customerName: "Asha", phone: "9000000001", status: "delivered", paymentStatus: "paid",
  createdAt: new Date("2026-03-14T19:00:00Z"), total: 250, items: [line("p1", "Rohu", 250, 1)], subHubName: "Hub A" }; // Sun 00:30 IST on 15 Mar

const ALL = [A, B, C, D, E, F];

const history = [
  { key: "id:c1", name: "Asha", phone: "9000000001", first: new Date("2026-01-01T05:00:00Z"), last: new Date("2026-03-14T19:00:00Z"), count: 6, spend: 6000, firstOrderId: "#FTS0001" },
  { key: "id:c2", name: "Bala", phone: "9000000002", first: new Date("2025-10-01T05:00:00Z"), last: new Date("2026-03-09T04:30:00Z"), count: 2, spend: 1500, firstOrderId: "#FTS0002" },
  { key: "id:c3", name: "Charu", phone: "9000000003", first: new Date("2025-12-01T05:00:00Z"), last: new Date("2026-02-05T05:00:00Z"), count: 3, spend: 2400, firstOrderId: "#FTS0003" },
  { key: "id:c4", name: "Deepa", phone: "9000000004", first: new Date("2026-03-03T05:00:00Z"), last: new Date("2026-03-03T05:00:00Z"), count: 1, spend: 400, firstOrderId: "#FTW0099" },
  { key: "id:c5", name: "Esha", phone: "9000000005", first: new Date("2025-08-01T05:00:00Z"), last: new Date("2025-08-01T05:00:00Z"), count: 1, spend: 300, firstOrderId: "#FTS0005" },
];

const baseCtx = (extra = {}) => ({
  catalog,
  now: new Date("2026-03-20T06:30:00Z"),
  rangeStart: new Date("2026-02-28T18:30:00Z"), // 1 Mar 00:00 IST
  rangeEnd: new Date("2026-03-20T18:29:59Z"), // 20 Mar 23:59 IST
  allTime: true,
  explicitStart: false,
  hasCompare: false,
  trend: null,
  customerHistory: history,
  ftwFunnel: null,
  wallet: null,
  ...extra,
});

test("channel is decided by the order id prefix", () => {
  assert.equal(channelOf({ orderId: "#FTW1002" }), "FTW");
  assert.equal(channelOf({ orderId: "FTW9" }), "FTW");
  assert.equal(channelOf({ orderId: "#FTS1001" }), "FTS");
  assert.equal(channelOf({ orderId: "#ADM77" }), "FTS");
  assert.equal(channelOf({}), "FTS");
});

test("India-time bucketing moves late-evening UTC orders to the next day", () => {
  assert.deepEqual(istParts(new Date("2026-03-14T19:00:00Z")), { day: "2026-03-15", month: "2026-03", weekday: 0, hour: 0 });
  assert.deepEqual(istParts(new Date("2026-03-02T05:30:00Z")), { day: "2026-03-02", month: "2026-03", weekday: 1, hour: 11 });
});

test("cancelled and failed-payment orders are not sales", () => {
  assert.equal(isCountableOrder(C), false);
  assert.equal(isCountableOrder(D), false);
  assert.equal(isCountableOrder(A), true);
});

test("totals, channel split and cancellations", () => {
  const r = computeAnalytics({ orders: ALL, filters: {}, ctx: baseCtx() });
  assert.equal(r.kpis.current.orders, 4);
  assert.equal(r.kpis.current.sales, 1750);
  assert.equal(r.kpis.current.aov, 437.5);
  assert.equal(r.kpis.current.customers, 2);
  assert.equal(r.channels.FTS.orders, 3);
  assert.equal(r.channels.FTS.sales, 1450);
  assert.equal(r.channels.FTW.orders, 1);
  assert.equal(r.channels.FTW.sales, 300);
  assert.equal(r.kpis.change, null, "all-time has no previous period");

  assert.equal(r.cancellations.count, 1);
  assert.equal(r.cancellations.value, 200);
  assert.equal(r.cancellations.paid, 200);
  assert.equal(r.cancellations.byChannel.FTW.count, 1);
  assert.equal(r.cancellations.byChannel.FTS.count, 0);
  assert.equal(r.cancellations.reasons[0].reason, "Customer requested");
});

test("daily and monthly series add up to the headline numbers", () => {
  const r = computeAnalytics({ orders: ALL, filters: {}, ctx: baseCtx() });
  assert.equal(r.daily.length, 20);
  assert.equal(r.daily.reduce((s, d) => s + d.sales, 0), 1750);
  assert.equal(r.daily.reduce((s, d) => s + d.orders, 0), 4);
  assert.equal(r.monthly.length, 1);
  assert.equal(r.monthly[0].sales, 1750);
  assert.equal(r.monthly[0].orders, 4);
  assert.equal(r.monthly[0].ftsSales + r.monthly[0].ftwSales, 1750);
  assert.equal(r.monthly[0].customers, 2);
  assert.equal(r.monthly[0].cancelled, 1);
  assert.equal(r.monthly[0].newFtw, 1, "customer whose first order was FTW counts as an FTW acquisition");
  assert.equal(r.monthly[0].newFts, 0);
});

test("weekday and hour heat map use India time", () => {
  const r = computeAnalytics({ orders: ALL, filters: {}, ctx: baseCtx() });
  assert.equal(r.weekday[1].orders, 2, "two Monday orders");
  assert.equal(r.weekday[0].orders, 2, "two Sunday orders (one lands after IST midnight)");
  assert.equal(r.heat[1][11], 1);
  assert.equal(r.heat[1][10], 1);
  assert.equal(r.heat[0][18], 1);
  assert.equal(r.heat[0][0], 1);
  assert.equal(r.heatSales[1][11], 500);
  const heatTotal = r.heat.flat().reduce((s, v) => s + v, 0);
  assert.equal(heatTotal, 4);
  assert.equal(r.hourly[18].orders, 1);
});

test("category and product filters restrict revenue to matching lines", () => {
  const fish = computeAnalytics({ orders: ALL, filters: { category: "Fish" }, ctx: baseCtx() });
  assert.equal(fish.kpis.current.orders, 3);
  assert.equal(fish.kpis.current.sales, 1250);
  assert.equal(fish.categories.length, 1);
  assert.equal(fish.categories[0].category, "Fish");
  assert.equal(fish.categories[0].weekday[1], 2);

  const prawns = computeAnalytics({ orders: ALL, filters: { product: "p2" }, ctx: baseCtx() });
  assert.equal(prawns.kpis.current.orders, 2);
  assert.equal(prawns.kpis.current.sales, 500);
  assert.equal(prawns.products.list.length, 1);
  assert.equal(prawns.products.list[0].weekday[0], 1);
  assert.equal(prawns.products.list[0].weekday[1], 1);
  assert.equal(prawns.products.list[0].bestDay >= 0, true);
});

test("product list carries FTS/FTW split and weekday quantities", () => {
  const r = computeAnalytics({ orders: ALL, filters: {}, ctx: baseCtx() });
  const rohu = r.products.list.find((p) => p.key === "p1");
  assert.equal(rohu.qty, 5);
  assert.equal(rohu.sales, 1250);
  assert.equal(rohu.ftsSales, 1250);
  assert.equal(rohu.ftwSales, 0);
  assert.equal(rohu.weekday[1], 4);
  assert.equal(rohu.weekday[0], 1);
  assert.equal(rohu.customers, 2);
  const prawns = r.products.list.find((p) => p.key === "p2");
  assert.equal(prawns.ftwSales, 300);
  assert.equal(prawns.ftsSales, 200);
  assert.equal(r.products.boughtTogether[0].count, 1);
});

test("product photo comes from the catalog first, then from order lines", () => {
  const r = computeAnalytics({ orders: ALL, filters: {}, ctx: baseCtx() });
  assert.equal(r.products.list.find((p) => p.key === "p1").imageUrl, "https://img.example/rohu.png");
  assert.equal(r.products.list.find((p) => p.key === "p2").imageUrl, "");

  const withLinePhoto = { ...A, items: [{ ...line("p2", "Tiger prawns", 300, 1), imageUrl: "https://img.example/line.png" }] };
  const r2 = computeAnalytics({ orders: [withLinePhoto], filters: {}, ctx: baseCtx() });
  assert.equal(r2.products.list.find((p) => p.key === "p2").imageUrl, "https://img.example/line.png");
});

test("a single customer's detail shows their favourite weekday and product-by-weekday split", () => {
  const mine = ALL.filter((o) => o.customerId === "c1");
  const r = computeAnalytics({ orders: mine, filters: { customerKey: "id:c1" }, ctx: baseCtx() });
  const row = r.customerDetail.row;
  assert.equal(row.orders, 3);
  assert.equal(row.favDay, 0, "Sunday is the customer's most frequent weekday (2 of 3)");
  assert.equal(row.weekday[0], 2);
  assert.equal(row.weekday[1], 1);
  assert.equal(row.fts, 2);
  assert.equal(row.ftw, 1);
  assert.equal(r.customerDetail.recentOrders.length, 3);
  assert.equal(r.customerDetail.recentOrders[0].orderId, "#FTS1006", "most recent first");
  const rohu = r.products.list.find((p) => p.key === "p1");
  assert.equal(rohu.weekday[1], 2, "Rohu bought on Monday");
  assert.equal(rohu.weekday[0], 1, "Rohu bought on Sunday");
});

test("customer segments and likely-to-reorder come from the all-time history", () => {
  const r = computeAnalytics({ orders: ALL, filters: {}, ctx: baseCtx() });
  const seg = Object.fromEntries(r.customers.segments.map((s) => [s.id, s.customers]));
  assert.deepEqual(seg, { champions: 1, loyal: 1, new: 1, active: 1, atRisk: 0, lost: 1 });
  assert.equal(r.customers.totalKnown, 5);
  assert.equal(r.customers.likelyTotal, 1);
  assert.equal(r.customers.likelyToBuyAgain[0].key, "id:c3");
  assert.equal(r.customers.newInPeriod, null, "no new/returning split without an explicit range");
});

test("explicit ranges split new and returning customers and compare with the previous period", () => {
  const prev = [{ ...A, orderId: "#FTS0900", createdAt: new Date("2026-02-10T05:30:00Z"), total: 250, items: [line("p1", "Rohu", 250, 1)] }];
  const ctx = baseCtx({
    explicitStart: true, hasCompare: true, allTime: false,
    trend: {
      label: "vs the previous period",
      curStart: new Date("2026-03-08T00:00:00Z"), curEnd: new Date("2026-03-20T18:29:59Z"),
      prevStart: new Date("2026-03-01T00:00:00Z"), prevEnd: new Date("2026-03-07T23:59:59Z"),
    },
  });
  const r = computeAnalytics({ orders: ALL, prevOrders: prev, filters: {}, ctx });
  assert.equal(r.kpis.previous.sales, 250);
  assert.equal(r.kpis.change.sales, 600);
  assert.equal(r.customers.returningInPeriod, 2);
  assert.equal(r.customers.newInPeriod, 0);
  assert.equal(r.products.gaining[0]?.key, "p1");
  assert.equal(r.products.gaining[0]?.change, 50);
  assert.equal(r.products.newlySelling[0]?.key, "p2");
});

test("category assignment falls back to Uncategorised for unknown products", () => {
  const order = { ...A, items: [line("missing", "Mystery", 100, 1)], total: 100 };
  const r = computeAnalytics({ orders: [order], filters: {}, ctx: baseCtx() });
  assert.equal(r.categories[0].category, "Uncategorised");
});

test("delivery analytics use report statuses and complete lifecycle timestamp pairs", () => {
  const delivered = { ...A, deliveryArea: "North", assignedDeliveryPersonId: "r1", assignedDeliveryPersonName: "Rider",
    deliveryAssignedAt: "2026-03-02T05:00:00Z", deliveryPickedUpAt: "2026-03-02T05:00:00Z", deliveryDeliveredAt: "2026-03-02T05:30:00Z",
    payments: [{ mode: "cash", amount: 300 }, { mode: "wallet", amount: 200 }], dueAmount: 0 };
  const partial = { ...B, status: "out_for_delivery", assignedDeliveryPersonId: "r1", assignedDeliveryPersonName: "Rider",
    deliveryAssignedAt: "2026-03-08T12:00:00Z", dueAmount: 100 };
  const takeaway = { ...E, status: "takeaway", deliveryType: "takeaway", assignedDeliveryPersonId: "r1" };
  const r = computeAnalytics({ orders: [delivered, partial, takeaway, C, D], filters: {}, ctx: baseCtx() });
  assert.equal(r.delivery.orders, 3);
  assert.equal(r.delivery.delivered, 1);
  assert.equal(r.delivery.outForDelivery, 1);
  assert.equal(r.delivery.takeaway, 1);
  assert.equal(r.delivery.collected, 300);
  assert.equal(r.delivery.due, 100);
  assert.equal(r.delivery.timing.assignmentToPickup.count, 1);
  assert.equal(r.delivery.timing.assignmentToPickup.averageMinutes, 1);
  assert.equal(r.delivery.timing.pickupToDelivered.averageMinutes, 30);
  assert.equal(r.delivery.people.find((p) => p.id === "r1").orders, 2);
  assert.equal(r.delivery.people.find((p) => p.id === "takeaway").timing.assignmentToDelivered.count, 0);
  assert.equal(r.delivery.fts, 2);
  assert.equal(r.delivery.ftw, 1);
  const filtered = computeAnalytics({ orders: [delivered, partial, takeaway], filters: { product: "p2" }, ctx: baseCtx() });
  assert.equal(filtered.delivery.orders, 2);
});

test("small helpers", () => {
  assert.equal(cancelReasonBucket(""), "No reason given");
  assert.equal(cancelReasonBucket("test order"), "Test order");
  assert.equal(cancelReasonBucket("out of stock"), "Out of stock");
  assert.equal(normalizePayMode({ paymentMode: "COD" }), "Cash / COD");
  assert.equal(normalizePayMode({ payments: [{ mode: "razorpay" }] }), "UPI / Online");
  assert.equal(normalizePayMode({ paymentMode: "wallet" }), "Wallet");
  assert.equal(normalizePayMode({}), "Not recorded");
});
