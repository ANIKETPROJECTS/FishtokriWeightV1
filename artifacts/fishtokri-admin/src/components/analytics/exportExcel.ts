import * as XLSX from "xlsx";
import { WEEKDAY_LONG, DAYPARTS, WEEK_ORDER, WEEKDAY_SHORT, hourLabel } from "./format";

/** Builds a multi-sheet workbook from the analytics payload (what the screen is showing). */
export function exportAnalyticsExcel(data: any, fileLabel: string) {
  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: any[]) => {
    if (rows?.length) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), name.slice(0, 31));
  };

  const total = data.kpis.current;
  const fts = data.channels.FTS;
  const ftw = data.channels.FTW;
  const line = (metric: string, pick: (s: any) => number) => ({ Metric: metric, Total: pick(total), FTS: pick(fts), FTW: pick(ftw) });
  add("Summary", [
    { Metric: "Period", Total: data.meta.allTime ? `All time (${data.meta.from} to ${data.meta.to})` : `${data.meta.from} to ${data.meta.to}`, FTS: "", FTW: "" },
    line("Revenue (₹)", (s) => s.sales),
    line("Orders", (s) => s.orders),
    line("Customers", (s) => s.customers),
    line("Average order value (₹)", (s) => s.aov),
    line("Items sold", (s) => s.itemsSold),
    line("Discounts (₹)", (s) => s.discount),
    line("Delivery / slot charges (₹)", (s) => s.deliveryCharges),
    line("Cancelled orders", (s) => s.cancelledOrders),
    line("Cancel rate (%)", (s) => s.cancelRate),
  ]);

  add("Monthly", data.monthly.map((m: any) => ({
    Month: m.month, "Revenue (₹)": m.sales, Orders: m.orders, "FTS revenue (₹)": m.ftsSales, "FTW revenue (₹)": m.ftwSales,
    "FTS orders": m.ftsOrders, "FTW orders": m.ftwOrders, Cancelled: m.cancelled, Customers: m.customers, "Avg order (₹)": m.aov,
    "New customers via FTS": m.newFts, "New customers via FTW": m.newFtw,
  })));
  add("Daily", data.daily.map((d: any) => ({
    Date: d.date, "Revenue (₹)": d.sales, Orders: d.orders, "FTS revenue (₹)": d.ftsSales, "FTW revenue (₹)": d.ftwSales,
    "FTS orders": d.ftsOrders, "FTW orders": d.ftwOrders, Cancelled: d.cancelled,
  })));
  add("Weekday", WEEK_ORDER.map((i) => ({
    Weekday: WEEKDAY_LONG[i], Orders: data.weekday[i].orders, "Revenue (₹)": data.weekday[i].sales,
    "FTS orders": data.weekday[i].fts, "FTW orders": data.weekday[i].ftw,
  })));
  add("Weekday x Hour (orders)", WEEK_ORDER.map((i) => {
    const row: Record<string, any> = { Weekday: WEEKDAY_LONG[i] };
    data.heat[i].forEach((v: number, h: number) => { row[hourLabel(h)] = v; });
    return row;
  }));

  add("Products", data.products.list.map((p: any) => {
    const row: Record<string, any> = {
      Product: p.name, Category: p.category, Unit: p.unit, "Quantity sold": p.qty, "Revenue (₹)": p.sales, Orders: p.orders,
      Customers: p.customers, "Avg price (₹)": p.avgPrice, "FTS revenue (₹)": p.ftsSales, "FTW revenue (₹)": p.ftwSales,
      "Best weekday": p.bestDay >= 0 ? WEEKDAY_LONG[p.bestDay] : "",
    };
    WEEK_ORDER.forEach((i) => { row[`Qty ${WEEKDAY_SHORT[i]}`] = p.weekday[i]; });
    return row;
  }));
  add("Categories", data.categories.map((c: any) => ({
    Category: c.category, "Revenue (₹)": c.sales, "Quantity": c.qty, Orders: c.orders, Products: c.products, Customers: c.customers,
    "FTS revenue (₹)": c.ftsSales, "FTW revenue (₹)": c.ftwSales, "Best weekday": c.bestDay >= 0 ? WEEKDAY_LONG[c.bestDay] : "",
  })));

  add("Top customers", data.customers.top.map((c: any) => ({
    Customer: c.name, Phone: c.phone, Orders: c.orders, "Spend (₹)": c.spend, "Avg order (₹)": c.aov, "FTS orders": c.fts, "FTW orders": c.ftw,
    "Orders most on": c.favDay >= 0 ? WEEKDAY_LONG[c.favDay] : "", "Usually orders in": c.favDaypart >= 0 ? DAYPARTS[c.favDaypart] : "",
    "Favourite product": c.topProduct, "Favourite category": c.topCategory, "First order": c.firstOrder, "Last order": c.lastOrder,
  })));
  add("Likely to reorder", data.customers.likelyToBuyAgain.map((c: any) => ({
    Customer: c.name, Phone: c.phone, Orders: c.orders, "Usual gap (days)": c.avgGapDays, "Days since last order": c.daysSinceLast,
    "Overdue by (days)": c.overdueByDays, "Lifetime spend (₹)": c.spend,
  })));
  add("Payment modes", data.paymentModes.map((p: any) => ({ Mode: p.mode, Orders: p.orders, "Amount (₹)": p.amount, FTS: p.fts, FTW: p.ftw })));
  add("Cancellations", data.cancellations.reasons.map((r: any) => ({ Reason: r.reason, Orders: r.count, "Order value (₹)": r.value })));

  XLSX.writeFile(wb, `fishtokri-analytics-${fileLabel}.xlsx`);
}
