import CustomerDisplay from "@/components/customer-display";

export default function CustomerDisplayPreview() {
  return (
    <>
    <div role="status" style={{ background: "#fff4d5", color: "#573a00", padding: "12px 20px", textAlign: "center", fontWeight: 700 }}>
      Preview only — POS connection and payment are not yet available.
    </div>
    <CustomerDisplay
      state={{
        items: [],
        subtotal: 0,
        total: 0,
        offers: [],
        suggestions: [],
        payment: { status: "idle" },
        connected: false,
      }}
    />
    </>
  );
}
