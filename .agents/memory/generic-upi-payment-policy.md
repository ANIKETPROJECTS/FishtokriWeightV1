---
name: Generic UPI payment policy
description: Provider-neutral UPI handling for FishKaata order and payment flows.
---

Use generic UPI payment mode only. Do not add provider-specific UPI markers, payment-link code, or provider credentials to the FishKaata app.

**Why:** The user asked to remove provider-specific payment references and keep order handling provider-neutral.

**How to apply:** Keep payment status and verified payment outcomes intact; use `upi` for storefront mode normalization and retain historical order data unless the user explicitly requests a data migration.
