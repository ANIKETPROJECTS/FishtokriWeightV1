---
name: Mongoose upgrade compatibility
description: Compatibility constraint observed when upgrading the API's Mongoose 9 dependency.
---

Do not upgrade Mongoose to a newer 9.x release as a routine package-only change. Mongoose 9.9.2 and 9.13.7 caused widespread TypeScript errors across existing API model/query usage; keep the current compatible release until a coordinated model-typing migration is ready.

**Why:** Type-checking passed on the prior version but failed with more than a hundred route-level type errors after newer releases changed model and query type signatures.

**How to apply:** Before raising the pinned Mongoose version, run the API type-check and plan model typing changes as part of the same work. Do not ship a dependency bump with those checks failing.
