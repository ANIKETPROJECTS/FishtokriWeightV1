import { useEffect, useState } from "react";
import CustomerDisplay, { type CustomerDisplayState } from "@/components/customer-display";

const EMPTY: CustomerDisplayState = {
  items: [], subtotal: 0, total: 0, offers: [], suggestions: [], payment: { status: "idle" }, connected: true,
};

export default function CustomerDisplayLive({ token }: { token: string }) {
  const [state, setState] = useState<CustomerDisplayState>(EMPTY);

  useEffect(() => {
    let stop = false;
    let inFlight = false;
    let consecutiveFailures = 0;
    const base = (import.meta.env.BASE_URL?.replace(/\/$/, "") || "") + "/api/customer-display";
    const tick = async () => {
      if (stop || inFlight) return;
      inFlight = true;
      try {
        const r = await fetch(`${base}/${encodeURIComponent(token)}/state`, { cache: "no-store" });
        if (!r.ok) throw new Error();
        const d = await r.json();
        if (stop) return;
        consecutiveFailures = 0;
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
        consecutiveFailures += 1;
        if (!stop && consecutiveFailures >= 3) {
          setState((s) => ({ ...s, connected: false }));
        }
      } finally {
        inFlight = false;
      }
    };
    tick();
    const i = setInterval(tick, 500);
    return () => { stop = true; clearInterval(i); };
  }, [token]);
  return <CustomerDisplay state={state} />;
}
