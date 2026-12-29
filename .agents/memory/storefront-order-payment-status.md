---
name: Storefront order paymentStatus on arrival
description: FTN/FTW storefront orders can have inconsistent payment fields while reconciliation is pending.
---

## Rule
When scanning for storefront (FT*) orders that need auto-fix, do **not** filter by `paymentStatus: { $ne: "paid" }`. Some FTW records can have a payment transaction ID while still carrying `paymentStatus: "unpaid"`, empty `payments`, and a full `dueAmount`.

**Why:** Storefront orders (FTN, FTW) are expected to arrive as paid while still in `status: "pending"`, but some records have a payment transaction ID without the corresponding paid fields.

**How to apply:** The `autoFixStorefrontPaymentMode` background job filters active orders by status and deletion state — never by paymentStatus. Preserve the verified payment outcome when reconciling storefront orders.
