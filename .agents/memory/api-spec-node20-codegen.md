---
name: API code generation on Node 20
description: Runtime and schema-version constraints for generating API clients and Zod validators.
---

Recent Orval Zod generation uses `Map.groupBy`, which is not available in the workspace's Node 20 runtime. The generator also needs to target Zod 3 and TanStack Query 5 to match the workspace packages.

**Why:** A plain generation run failed on `Map.groupBy`, and default output targeted incompatible Zod/query versions.

**How to apply:** Run generation with Node 22+ or a temporary `Map.groupBy` compatibility shim, and keep the Orval Zod and query versions explicit.
