import { useCallback, useEffect, useRef, useState } from "react";

export type CdCustomer = { name: string; phone: string };
export type CdPayload = {
  customer?: CdCustomer;
  subHubId?: string;
  items: { name: string; quantity: number; price: number; unit?: string }[];
  subtotal: number;
  total: number;
  amountDue?: number;
  offers: { title: string; detail: string }[];
  suggestions: { name: string; price: number; unit?: string; imageUrl?: string }[];
};
export type CdPayment = {
  status: string;
  kind?: string;
  qrUrl?: string;
  cropZoom?: number;
  cropPositionY?: number;
  amount?: number;
  paymentId?: string;
  message?: string;
};
export type CdCheckoutPayment = { amount: number };

const KEY = "fishkaata_counter_token";
const base = () => (import.meta.env.BASE_URL?.replace(/\/$/, "") || "") + "/api/customer-display";
const auth = () => ({ "Content-Type": "application/json" });
const resolveImageUrl = (url?: string) => {
  if (!url || /^https?:\/\//.test(url)) return url;
  const basePath = import.meta.env.BASE_URL?.replace(/\/$/, "") || "";
  return `${basePath}${url.startsWith("/") ? url : `/${url}`}`;
};
const normalizePayment = (payment: any): CdPayment => ({
  ...payment,
  qrUrl: resolveImageUrl(payment?.qrUrl),
});

function getCounterToken(): string {
  let t = localStorage.getItem(KEY);
  if (!t || !/^[A-Za-z0-9_-]{16,64}$/.test(t)) {
    const b = new Uint8Array(18);
    crypto.getRandomValues(b);
    t = btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    localStorage.setItem(KEY, t);
  }
  return t;
}

export function useCustomerDisplay(payload: CdPayload, active: boolean) {
  const [token] = useState(getCounterToken);
  const paymentOperationQueue = useRef<Promise<unknown>>(Promise.resolve());
  const serializePaymentOperation = useCallback(<T,>(operation: () => Promise<T>) => {
    const next = paymentOperationQueue.current.then(operation, operation);
    paymentOperationQueue.current = next.then(() => undefined, () => undefined);
    return next;
  }, []);
  const [payment, setPayment] = useState<CdPayment>({ status: "none" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [placed, setPlaced] = useState<{ customer: CdCustomer; until: number } | null>(null);
  const merged: CdPayload = placed && Date.now() < placed.until && payload.items.length === 0 ? { ...payload, customer: placed.customer } : payload;
  const latest = useRef(merged);
  latest.current = merged;
  const announce = useCallback(async (customer: CdCustomer, checkoutPayment?: CdCheckoutPayment) => {
    setPlaced({ customer, until: Date.now() + 20000 });
    const clearedCart: CdPayload = {
      ...latest.current,
      customer,
      items: [],
      subtotal: 0,
      total: 0,
      amountDue: 0,
    };
    latest.current = clearedCart;
    try {
      await serializePaymentOperation(async () => {
        const completion = {
          ...clearedCart,
          ...(checkoutPayment
            ? { checkoutComplete: true, paidAmount: checkoutPayment.amount }
            : { clearDisplay: true }),
        };
        for (let attempt = 0; attempt < 3; attempt += 1) {
          try {
            const response = await fetch(`${base()}/${token}/push`, {
              method: "POST",
              headers: auth(),
              body: JSON.stringify(completion),
            });
            if (!response.ok) throw new Error("Could not update the customer display");
            setPayment(normalizePayment((await response.json()).payment ?? { status: "none" }));
            return;
          } catch {
            if (attempt === 2) return;
            await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
          }
        }
      });
    } catch {
      // A saved order must still complete if the display is offline.
    }
  }, [serializePaymentOperation, token]);

  const push = useCallback(async () => {
    try {
      const r = await fetch(`${base()}/${token}/push`, { method: "POST", headers: auth(), body: JSON.stringify(latest.current) });
      if (r.ok) setPayment(normalizePayment((await r.json()).payment ?? { status: "none" }));
    } catch { /* next heartbeat retries */ }
  }, [token]);

  const flushCartOnLeave = useCallback(() => {
    void fetch(`${base()}/${token}/push`, {
      method: "POST",
      headers: auth(),
      body: JSON.stringify(latest.current),
      keepalive: true,
    }).catch(() => {});
  }, [token]);

  useEffect(() => {
    if (!active) return;
    return flushCartOnLeave;
  }, [active, flushCartOnLeave]);

  const sig = JSON.stringify(merged);
  useEffect(() => {
    if (!active) return;
    const t = setTimeout(push, 250);
    return () => clearTimeout(t);
  }, [sig, active, push]);

  useEffect(() => {
    if (!active) return;
    const i = setInterval(push, 3000);
    return () => clearInterval(i);
  }, [active, push]);

  useEffect(() => {
    if (!active) return;
    const syncWhenVisible = () => {
      if (document.visibilityState === "visible") void push();
    };
    document.addEventListener("visibilitychange", syncWhenVisible);
    window.addEventListener("focus", syncWhenVisible);
    window.addEventListener("pageshow", syncWhenVisible);
    return () => {
      document.removeEventListener("visibilitychange", syncWhenVisible);
      window.removeEventListener("focus", syncWhenVisible);
      window.removeEventListener("pageshow", syncWhenVisible);
    };
  }, [active, push]);

  // While a QR is pending, poll the server-verified state.
  useEffect(() => {
    if (payment.status !== "pending") return;
    const i = setInterval(async () => {
      try {
        const r = await fetch(`${base()}/${token}/state`, { cache: "no-store" });
        if (r.ok) { const d = await r.json(); setPayment(normalizePayment(d.payment ?? { status: "none" })); }
      } catch { /* retry */ }
    }, 2000);
    return () => clearInterval(i);
  }, [payment.status, token]);

  const requestQr = useCallback(async () => {
    setBusy(true); setError("");
    try {
      await serializePaymentOperation(async () => {
        await push();
        const r = await fetch(`${base()}/${token}/qr`, { method: "POST", headers: auth(), body: "{}" });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.message || "Could not create the payment QR");
        setPayment(normalizePayment(d));
      });
    } catch (e: any) { setError(e.message || "Could not create the payment QR"); }
    finally { setBusy(false); }
  }, [push, serializePaymentOperation, token]);

  const cancelQr = useCallback(async () => {
    setError("");
    await serializePaymentOperation(async () => {
      await fetch(`${base()}/${token}/cancel`, { method: "POST", headers: auth(), body: "{}" }).catch(() => {});
      setPayment({ status: "none" });
    });
  }, [serializePaymentOperation, token]);

  const screenUrl = `${window.location.origin}${import.meta.env.BASE_URL?.replace(/\/$/, "") || ""}/customer-display/${token}`;
  return { announce, token, payment, error, busy, requestQr, cancelQr, screenUrl };
}
