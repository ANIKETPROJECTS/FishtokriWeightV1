import { useEffect, useState } from "react";
import CustomerDisplay, { type CustomerDisplayState } from "@/components/customer-display";

const EMPTY: CustomerDisplayState = {
  items: [], subtotal: 0, total: 0, offers: [], suggestions: [], payment: { status: "idle" }, connected: true,
};
const STATE_POLL_MS = 1_000;
const API_FAILURE_GRACE_MS = 15_000;
const API_REQUEST_TIMEOUT_MS = 5_000;

export default function CustomerDisplayLive({ token }: { token: string }) {
  const [state, setState] = useState<CustomerDisplayState>(EMPTY);

  useEffect(() => {
    let stop = false;
    let inFlight = false;
    let failureStartedAt: number | null = null;
    const base = (import.meta.env.BASE_URL?.replace(/\/$/, "") || "") + "/api/customer-display";
    const tick = async () => {
      if (stop || inFlight) return;
      inFlight = true;
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), API_REQUEST_TIMEOUT_MS);
      try {
        const r = await fetch(`${base}/${encodeURIComponent(token)}/state`, { cache: "no-store", signal: controller.signal });
        if (!r.ok) throw new Error();
        const d = await r.json();
        if (stop) return;
        failureStartedAt = null;
        setState({
          items: d.items ?? [], subtotal: d.subtotal ?? 0, total: d.total ?? 0, amountDue: d.amountDue,
          offers: d.offers ?? [], suggestions: d.suggestions ?? [],
          payment: {
            status: d.payment?.status === "none" ? "idle" : d.payment?.status,
            kind: d.payment?.kind,
            qrUrl: d.payment?.qrUrl
              ? `${import.meta.env.BASE_URL?.replace(/\/$/, "") || ""}${String(d.payment.qrUrl).startsWith("/") ? d.payment.qrUrl : `/${d.payment.qrUrl}`}`
              : undefined,
            cropZoom: d.payment?.cropZoom,
            cropPositionY: d.payment?.cropPositionY,
            amount: d.payment?.amount,
            message: d.payment?.message,
          } as any,
          // A successful state response means the customer display can reach
          // its sync service. The POS heartbeat can be throttled in a hidden
          // browser tab, so it must not be treated as a broken display link.
          connected: true,
          customer: d.customer,
        });
      } catch {
        if (failureStartedAt === null) failureStartedAt = Date.now();
        if (!stop && Date.now() - failureStartedAt >= API_FAILURE_GRACE_MS) {
          setState((s) => ({ ...s, connected: false }));
        }
      } finally {
        clearTimeout(timeout);
        inFlight = false;
      }
    };
    tick();
    const i = setInterval(tick, STATE_POLL_MS);
    return () => { stop = true; clearInterval(i); };
  }, [token]);
  return <CustomerDisplay state={state} />;
}
