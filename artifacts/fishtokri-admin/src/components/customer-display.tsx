import "./customer-display.css";

export type CustomerDisplayItem = { name: string; quantity: number; price: number; unit?: string };
export type CustomerDisplayOffer = { title: string; detail: string };
export type CustomerDisplaySuggestion = { name: string; price: number; unit?: string; imageUrl?: string };
export type CustomerDisplayPayment = {
  status: string;
  kind?: string;
  qrUrl?: string;
  cropZoom?: number;
  cropPositionY?: number;
  amount?: number;
  message?: string;
};
export type CustomerDisplayState = {
  items: CustomerDisplayItem[];
  subtotal: number;
  total: number;
  amountDue?: number;
  offers: CustomerDisplayOffer[];
  suggestions: CustomerDisplaySuggestion[];
  payment: CustomerDisplayPayment;
  connected: boolean;
  customer?: { name: string; phone: string; orderId: string };
};

const SAMPLE_OFFERS: CustomerDisplayOffer[] = [
  { title: "Spend \u20B91,500, save \u20B9150", detail: "Instant discount on bills above \u20B91,500." },
  { title: "Buy 1 kg Pomfret", detail: "Get 500 g cleaned Prawns FREE." },
  { title: "Spend \u20B93,000, save \u20B9400", detail: "Our biggest saving of the day." },
];
const SAMPLE_PRODUCTS: (CustomerDisplaySuggestion & { was?: number; emoji: string })[] = [
  { imageUrl: `${import.meta.env.BASE_URL}display/pomfret.jpg`, name: "Fresh Pomfret", price: 899, was: 999, unit: "kg", emoji: "\uD83D\uDC1F" },
  { imageUrl: `${import.meta.env.BASE_URL}display/prawns.jpg`, name: "Tiger Prawns", price: 749, was: 849, unit: "kg", emoji: "\uD83E\uDD90" },
  { imageUrl: `${import.meta.env.BASE_URL}display/surmai.jpg`, name: "Surmai Steaks", price: 999, was: 1099, unit: "kg", emoji: "\uD83C\uDF63" },
  { imageUrl: `${import.meta.env.BASE_URL}display/chicken.jpg`, name: "Boneless Chicken", price: 349, was: 399, unit: "kg", emoji: "\uD83C\uDF57" },
];

const inr = (n: number) =>
  "\u20B9" + (Number.isFinite(n) ? n : 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const qty = (q: number, unit?: string) => `${Number.isInteger(q) ? q : q.toFixed(2)}${unit ? " " + unit : ""}`;

function isPaid(s: string) {
  return ["paid", "success", "confirmed", "completed", "complete"].includes(s.toLowerCase());
}
function isPending(s: string) {
  return ["pending", "awaiting", "waiting", "qr", "processing", "initiated"].includes(s.toLowerCase());
}

export default function CustomerDisplay({ state }: { state: CustomerDisplayState }) {
  const { items, subtotal, total, offers, suggestions, payment, connected } = state;
  const paid = isPaid(payment.status);
  const pending = !paid && (isPending(payment.status) || !!payment.qrUrl);
  const savings = Math.max(0, subtotal - total);

  return (
    <div className="cd-root" data-testid="customer-display">
      <div className="cd-wave" aria-hidden />
      <header className="cd-top">
        <div className="cd-brand">
          <span className="cd-mark" aria-hidden>
            <svg viewBox="0 0 40 24" width="34" height="20"><path d="M2 12c6-9 18-11 27-3l9-7v20l-9-7C20 23 8 21 2 12z" fill="currentColor" /><circle cx="11" cy="10" r="1.8" fill="#fff8f2" /></svg>
          </span>
          <span className="cd-name">FishKaata</span>
        </div>
        {(state.customer?.name || state.customer?.phone || state.customer?.orderId) && (
          <div className="cd-cust" data-testid="panel-customer">
            {state.customer?.name && <strong data-testid="text-customer-name">{state.customer.name}</strong>}
            {state.customer?.phone && <span data-testid="text-customer-phone">{state.customer.phone}</span>}
            {state.customer?.orderId && <em data-testid="text-order-id">Order {state.customer.orderId}</em>}
          </div>
        )}
      </header>

      {!connected && (
        <div className="cd-banner" data-testid="status-disconnected">
          Counter connection lost. Your bill will reappear here shortly.
        </div>
      )}

      {paid ? (
        <section className="cd-success" data-testid="status-payment-success">
          <div className="cd-check" aria-hidden>
            <svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="24" /><path d="M15 27l7 7 15-16" /></svg>
          </div>
          <h1>Payment received</h1>
          <p className="cd-success-amt" data-testid="text-paid-total">{inr(total)}</p>
          <p className="cd-sub">{payment.message || "Thank you for shopping at FishKaata. See you at the counter again."}</p>
        </section>
      ) : (
        <main className="cd-grid">
          <section className="cd-bill">
            <div className="cd-bill-head">
              <h2>Your bill</h2>
              <span>{items.length} {items.length === 1 ? "item" : "items"}</span>
            </div>
            {items.length === 0 ? (
              <div className="cd-empty" data-testid="status-empty">
                <svg viewBox="0 0 120 60" aria-hidden><path d="M8 30c18-24 52-28 78-8l22-16v48L86 38C60 58 26 54 8 30z" /></svg>
                <p className="cd-empty-t">Welcome</p>
                <p className="cd-sub">Items will appear here as they are weighed and added.</p>
              </div>
            ) : (
              <ul className="cd-items">
                {items.map((it, i) => (
                  <li key={`${it.name}-${i}`} className="cd-item" data-testid={`row-item-${i}`}>
                    <div className="cd-item-main">
                      <span className="cd-item-name">{it.name}</span>
                      <span className="cd-item-meta">{qty(it.quantity, it.unit)} x {inr(it.price)}</span>
                    </div>
                    <span className="cd-item-amt">{inr(it.quantity * it.price)}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="cd-totals">
              <div className="cd-row"><span>Subtotal</span><span data-testid="text-subtotal">{inr(subtotal)}</span></div>
              {savings > 0 && <div className="cd-row save"><span>You save</span><span>{inr(savings)}</span></div>}
              <div className="cd-total"><span>Total</span><strong data-testid="text-total">{inr(total)}</strong></div>
            </div>
          </section>

          <aside className="cd-side">
            {pending ? (
              <div className="cd-pay" data-testid="status-payment-pending">
                <p className="cd-kicker">Scan to pay</p>
                <p className="cd-pay-title">Pay to FishTokri</p>
                <p className="cd-pay-amt">{inr(Number(payment.amount) || Number(state.amountDue) || total)}</p>
                {payment.qrUrl ? (
                  <div
                    className="cd-qr cd-qr-image"
                    role="img"
                    aria-label="FishTokri UPI payment QR code"
                    style={{
                      backgroundImage: `url("${payment.qrUrl}")`,
                      backgroundSize: `${Math.min(2.5, Math.max(1, Number(payment.cropZoom) || 1)) * 100}% auto`,
                      backgroundPosition: `center ${Math.min(100, Math.max(0, Number.isFinite(Number(payment.cropPositionY)) ? Number(payment.cropPositionY) : 50))}%`,
                    }}
                    data-testid="img-payment-qr"
                  />
                ) : (
                  <div className="cd-qr cd-qr-wait"><span className="cd-pulse" />Preparing QR</div>
                )}
                <p className="cd-sub">{payment.message || "Open any UPI app and scan the code above."}</p>
              </div>
            ) : (
              <>
                <div className="cd-block">
                  <p className="cd-kicker">Fresh picks for you</p>
                  <div className="cd-cards">
                    {(suggestions.length > 0 ? suggestions.slice(0, 4).map((x) => ({ ...x, was: undefined as number | undefined, emoji: "\uD83D\uDC1F" })) : SAMPLE_PRODUCTS).map((x, i) => (
                      <div key={i} className="cd-card" data-testid={`card-suggestion-${i}`}>
                        {x.imageUrl ? <img src={x.imageUrl} alt={x.name} /> : <div className="cd-card-ph" aria-hidden>{x.emoji}</div>}
                        <p className="cd-sug-n">{x.name}</p>
                        <p className="cd-sug-p">
                          <b>{inr(x.price)}</b>{x.unit ? ` / ${x.unit}` : ""}
                          {x.was ? <s>{inr(x.was)}</s> : null}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="cd-block">
                  <p className="cd-kicker">Offers today</p>
                  {(offers.length > 0 ? offers : SAMPLE_OFFERS).slice(0, 2).map((o, i) => (
                    <div key={i} className="cd-offer" data-testid={`card-offer-${i}`}>
                      <strong>{o.title}</strong><span>{o.detail}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </aside>
        </main>
      )}
    </div>
  );
}
