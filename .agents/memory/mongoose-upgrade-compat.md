---
name: Mongoose upgrade compatibility
description: Compatibility constraint observed when upgrading the API's Mongoose 9 dependency.
---

The API uses Mongoose 9.12.2 to resolve upstream security advisories. Runtime-selected model factories need an explicit loose return boundary because cached and newly-created models have incompatible inferred overloads in this Mongoose line.

**Why:** Mongoose 9.3.3 had multiple serious advisories. Newer 9.x signatures initially broke route type-checking; isolating the model-factory boundary restored clean API checks without broad route-level casts.

**How to apply:** Keep the loose type boundary limited to dynamic model factories, use concrete model types where one schema is fixed, and run API type-check plus build after Mongoose changes.
