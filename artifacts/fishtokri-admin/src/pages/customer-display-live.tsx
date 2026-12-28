import { useEffect, useState } from "react";
import QRCode from "qrcode";
import CustomerDisplay, { type CustomerDisplayState } from "@/components/customer-display";

const EMPTY: CustomerDisplayState = {
  items: [], subtotal: 0, total: 0, offers: [], suggestions: [], payment: { status: "idle" }, connected: false,
};

export default function CustomerDisplayLive({ token }: { token: string }) {
  const [state, setState] = useState<CustomerDisplayState>(EMPTY);
  const [linkQr, setLinkQr] = useState<{ link: string; url: string } | null>(null);

  useEffect(() => {
    let stop = false;
    const base = (import.meta.env.BASE_URL?.replace(/\/$/, "") || "") + "/api/customer-display";
    const tick = async () => {
      try {
        const r = await fetch(`${base}/${encodeURIComponent(token)}/state`, { cache: "no-store" });
        if (!r.ok) throw new Error();
        const d = await r.json();
        if (stop) return;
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
            ...(d.payment?.qrLink ? { qrLink: d.payment.qrLink } : {}),
          } as any,
          connected: !!d.connected,
          customer: d.customer,
        });
      } catch {
        if (!stop) setState((s) => ({ ...s, connected: false }));
      }
    };
    tick();
    const i = setInterval(tick, 1000);
    return () => { stop = true; clearInterval(i); };
  }, [token]);

  const link = (state.payment as any).qrLink as string | undefined;
  useEffect(() => {
    if (!link || linkQr?.link === link) return;
    QRCode.toDataURL(link, { width: 480, margin: 1 }).then((url) => setLinkQr({ link, url })).catch(() => {});
  }, [link, linkQr?.link]);

  const payment = link && linkQr?.link === link ? { ...state.payment, qrUrl: linkQr.url } : state.payment;
  return <CustomerDisplay state={{ ...state, payment }} />;
}
