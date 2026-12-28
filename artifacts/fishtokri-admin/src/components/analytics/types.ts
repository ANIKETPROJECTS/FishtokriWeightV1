export type DetailTarget =
  | { type: "customer"; key: string; name: string }
  | { type: "product"; key: string; name: string; image?: string; category?: string }
  | { type: "category"; name: string };

export type TabId = "overview" | "channels" | "timing" | "products" | "categories" | "customers" | "delivery";
export type Channel = "ALL" | "FTS" | "FTW";

/** The analytics payload is large and loosely typed on purpose; see api-server/src/lib/analytics-engine.mjs. */
export type AnalyticsData = any;

export interface TabProps {
  data: AnalyticsData;
  channel: Channel;
  open: (target: DetailTarget) => void;
  goTab: (tab: TabId) => void;
}

export const STATUS_COLORS: Record<string, string> = {
  delivered: "#10B981",
  pending: "#F59E0B",
  confirmed: "#2563EB",
  out_for_delivery: "#8B5CF6",
  takeaway: "#14B8A6",
  cancelled: "#EF4444",
};

export const SEGMENT_COLORS: Record<string, string> = {
  champions: "#10B981",
  loyal: "#2563EB",
  new: "#14B8A6",
  active: "#0EA5E9",
  atRisk: "#F59E0B",
  lost: "#EF4444",
};
