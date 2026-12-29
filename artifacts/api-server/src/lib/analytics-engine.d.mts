export function round(n: number): number;
export function channelOf(order: any): "FTS" | "FTW";
export function isStorefrontOrder(order: any): boolean;
export const storefrontOrderIdRegex: RegExp;
export function istParts(date: Date | string | number): { day: string; month: string; weekday: number; hour: number };
export function dayPartOf(hour: number): number;
export function customerKeyOf(order: any): string;
export function isCountableOrder(order: any): boolean;
export function normalizePayMode(order: any): string;
export function cancelReasonBucket(text: unknown): string;
export function computeAnalytics(input: {
  orders: any[];
  prevOrders?: any[];
  filters?: { category?: string; product?: string; customerKey?: string };
  ctx: any;
}): any;
