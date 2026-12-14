import "./customer-display.css";

export type CustomerDisplayItem = { name: string; quantity: number; price: number; unit?: string };
export type CustomerDisplayOffer = { title: string; detail: string };
export type CustomerDisplaySuggestion = { name: string; price: number; unit?: string; imageUrl?: string };
export type CustomerDisplayPayment = { status: string; qrUrl?: string; message?: string };
export type CustomerDisplayState = {
  items: CustomerDisplayItem[];
  subtotal: number;
  total: number;
  offers: CustomerDisplayOffer[];
  suggestions: CustomerDisplaySuggestion[];
  payment: CustomerDisplayPayment;
  connected: boolean;
};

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
        <span className={`cd-conn ${connected ? "on" : "off"}`} data-testid="status-connection">
          <i />{connected ? "Live" : "Reconnecting"}
        </span>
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
                <p className="cd-pay-amt">{inr(total)}</p>
                {payment.qrUrl ? (
                  <img className="cd-qr" src={payment.qrUrl} alt="Payment QR code" data-testid="img-payment-qr" />
                ) : (
                  <div className="cd-qr cd-qr-wait"><span className="cd-pulse" />Preparing QR</div>
                )}
                <p className="cd-sub">{payment.message || "Open any UPI app and scan the code above."}</p>
              </div>
            ) : (
              <>
                {offers.length > 0 && (
                  <div className="cd-block">
                    <p className="cd-kicker">Today at the counter</p>
                    {offers.map((o, i) => (
                      <div key={i} className="cd-offer" data-testid={`card-offer-${i}`}>
                        <strong>{o.title}</strong><span>{o.detail}</span>
                      </div>
                    ))}
                  </div>
                )}
                {suggestions.length > 0 && (
                  <div className="cd-block">
                    <p className="cd-kicker">Fresh picks</p>
                    <div className="cd-sugs">
                      {suggestions.map((s, i) => (
                        <div key={i} className="cd-sug" data-testid={`card-suggestion-${i}`}>
                          {s.imageUrl ? <img src={s.imageUrl} alt={s.name} /> : <div className="cd-sug-ph">{s.name.slice(0, 1)}</div>}
                          <div><p className="cd-sug-n">{s.name}</p><p className="cd-sug-p">{inr(s.price)}{s.unit ? ` / ${s.unit}` : ""}</p></div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {offers.length === 0 && suggestions.length === 0 && (
                  <div className="cd-block cd-quiet">
                    <p className="cd-kicker">FishKaata</p>
                    <p className="cd-quiet-t">Cleaned and cut fresh, right in front of you.</p>
                    {payment.message && <p className="cd-sub">{payment.message}</p>}
                  </div>
                )}
              </>
            )}
          </aside>
        </main>
      )}
    </div>
  );
}
