---
name: Keep changes tightly scoped
description: The user's standing scope instruction for FishKaata Admin changes.
---

Change only the FishKaata behavior the user requested. Do not make unrelated Admin UI, module-navigation, payment, or pagination changes, and do not scan the whole project for unrelated issues.

**Why:** The user explicitly said unwanted Admin changes and broad scans are not acceptable.

**How to apply:** Trace the named flow, make the smallest change that fixes it, and verify only the affected app/build path. Explain any unavoidable adjacent behavior change before expanding scope.
