---
name: pnpm workspace manifest rewrites
description: pnpm dependency changes can normalize unrelated workspace configuration.
---

After adding or removing a package, inspect `pnpm-workspace.yaml` and `pnpm-lock.yaml` for unrelated rewrites. Restore existing release-age safeguards, comments, and catalog ranges when pnpm changes them incidentally.

**Why:** A routine package change rewrote this workspace's documented supply-chain settings and changed a catalog range to an exact version, although neither change was needed for the new dependencies.

**How to apply:** Review the workspace manifest diff after each pnpm dependency operation, preserve pre-existing safeguards, and confirm the lockfile catalog specifier still matches before finishing.
