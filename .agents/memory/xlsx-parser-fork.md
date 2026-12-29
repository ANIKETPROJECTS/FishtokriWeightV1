---
name: Spreadsheet parser security
description: The maintained SheetJS fork and compatibility requirements for spreadsheet imports and exports.
---

The original `xlsx` npm package has no safe patched release in its registry history. The project uses the maintained `@e965/xlsx` fork behind the existing `xlsx` import name.

**Why:** The original package has prototype-pollution and regular-expression denial-of-service advisories, while the fork preserves the current SheetJS API.

**How to apply:** Keep the package alias and smoke-test both workbook export and parsing before changing spreadsheet dependencies.
