export function queryText(value: unknown, maxLength = 100): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

export function queryPage(value: unknown, fallback = 1): number {
  if (typeof value !== "string" || !/^\d+$/.test(value)) return fallback;
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 ? Math.min(page, 1_000_000) : fallback;
}

export function queryLimit(value: unknown, fallback = 20, maximum = 100): number {
  return Math.min(maximum, queryPage(value, fallback));
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
