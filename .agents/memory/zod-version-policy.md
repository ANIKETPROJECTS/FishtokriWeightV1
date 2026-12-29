---
name: Zod version policy
description: The project's decision to remain on Zod 3 and retain request limits.
---

Keep the project on Zod 3 for now. Retain the request-size, array-count, and nesting-depth limits that mitigate the oversized-collection risk. Do not migrate to Zod 4 without explicit approval. The current Zod 3 release still has a high-severity memory-exhaustion advisory, so report that residual risk accurately.

**Why:** The user chose to avoid the major validation-library upgrade.

**How to apply:** Preserve the existing request limits, mention the remaining audit finding, and ask before attempting a Zod major-version migration.
