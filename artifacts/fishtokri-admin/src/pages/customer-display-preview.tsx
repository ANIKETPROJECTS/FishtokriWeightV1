import CustomerDisplay from "@/components/customer-display";

// Shown when /customer-display is opened without a counter link.
export default function CustomerDisplayPreview() {
  return (
    <CustomerDisplay
      state={{
        items: [], subtotal: 0, total: 0, offers: [], suggestions: [],
        payment: { status: "idle", message: "Open this screen from the POS (Orders > New order > Open customer screen)." },
        connected: false,
      }}
    />
  );
}
