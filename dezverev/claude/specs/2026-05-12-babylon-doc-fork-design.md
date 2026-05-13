# Babylon.js Doc-Fork Prune — Design

**Date:** 2026-05-12
**Status:** Draft, pending user review

## Purpose

This repo is a fork of `BabylonJS/Babylon.js` repurposed as a **reference mirror**:
it is kept up-to-date with upstream Babylon source so AI agents (Claude, Codex,
Copilot) can read Babylon's source while helping build *other* projects that
consume Babylon. It is **not** used to develop or build Babylon itself.

To minimize noise the agents have to wade through, we physically remove files
that exist only to serve Babylon's own dev/build/test/CI pipelines. The
deletions are codified so they re-apply automatically after every upstream
sync — new noise can't sneak back in.

## Architecture

Three artifacts under `dezverev/claude/prune/`:

| File | Role |
|------|------|
| `manifest.txt` | Line-oriented source of truth: each line is a path or glob to delete. `#` starts a comment. Grouped into commented sections so a future reader knows *why* each group is gone. |
| `prune.mjs` | Node script that reads the manifest and runs `git rm -rf` on matching paths. Idempotent — silent on paths that don't exist. Supports `--dry-run`. |
| `README.md` | Documents the fork's purpose and the sync workflow below. |

Append a paragraph to the existing root `AGENTS.md` (already the agent-facing
entry point in this repo) declaring: *"This fork is a reference mirror, not a
dev workspace. Do not run npm/lint/test/build here. See
`dezverev/claude/prune/README.md` for sync workflow."* No new top-level
purpose file needed.

After the initial nuke removes `.github/`, Copilot will lose any `.github/copilot-instructions.md`. If Copilot routing for this fork matters, create a slim replacement at `.github/copilot-instructions.md` with the same fork-purpose paragraph (treated as a kept file going forward). This is optional and can be handled in a follow-up.

## Sync Workflow

After the initial migration, keeping the fork current is four commands:

```sh
git fetch upstream
git merge upstream/master              # resolve rare conflicts on kept paths
node dezverev/claude/prune/prune.mjs   # re-applies the prune; idempotent
git add -A && git commit -m "chore: sync upstream + re-prune"
```

The script's idempotency is the recovery mechanism: anything new that upstream
added inside a pruned directory gets re-deleted on the next run.

## Initial Migration

One commit that applies the full manifest against the current tree. Big
diff (many deletions) but a single logical change, easy to revert if the
manifest turns out wrong.

Prerequisite: add `upstream` remote pointing at `BabylonJS/Babylon.js` (if
not already configured).

## Prune Manifest — What Gets Deleted

Grouped by intent. Concrete paths/globs go in `manifest.txt`.

### Root-level dev/build/CI infrastructure
- `.azure-pipelines/` — Babylon's Azure CI
- `.github/` (partial) — nuke `workflows/`, `scripts/`, `ISSUE_TEMPLATE/`, `ISSUE_TEMPLATE.md`, `aw/`, `skills/`, `agents/`. **Keep** `architecture/` (17 per-package architecture docs), `instructions/` (~20 coding/convention docs), `copilot-instructions.md`, `product-inventory.md` — all high-value reference content for agents
- `.githooks/` — git hooks used during Babylon dev
- `.vscode/` — IDE settings for Babylon developers
- `scripts/` — release/changelog/version/lint scripts
- `eslint.config.mjs`, `.prettierrc`, `.prettierignore`, `.editorconfig`, `.hintrc`, `.npmrc` — lint/format/registry configs
- `lerna.json`, `nx.json` — monorepo orchestrators
- `package-lock.json` — 903 KB of lock data; not needed without npm install
- `playwright.config.ts`, `playwright.browserstack.config.ts`, `playwright.devhost.config.ts`
- `vitest.config.mts`, `vitest.setup.ts`
- `tsconfig.build.json`, `tsconfig.test.json`, `tsconfig.devpackages.json`, `tsconfig.smartFilters.json`
- `tsdoc.json`
- `CNAME`, `CNAME.txt` — GitHub Pages domain
- `.gitattributes` — line-ending rules for contributors
- `CHANGELOG.md` — 792 KB; can be re-added later if API change history becomes useful
- `CODE_OF_CONDUCT.md`, `contributing.md` — not contributing back upstream from this fork

### Whole packages that are pure dev/build infra
- `packages/dev/buildTools/` — Babylon's build CLI
- `packages/tools/tests/` — Playwright test harness for Babylon itself
- `packages/tools/testsMemoryLeaks/`
- `packages/tools/testTools/`
- `packages/tools/eslintBabylonPlugin/` — custom lint rules for Babylon dev
- `packages/tools/devHost/` — dev hosting
- `packages/tools/babylonServer/` — Vite dev server for the playground/sandbox
- `packages/tools/snippetLoader/` — playground snippet plumbing

### Use-cases not in scope (not selected by user)
- `packages/dev/lottiePlayer/` — experimental Lottie animation player

### Public package build helpers (root-level files inside `packages/public/`)
- `packages/public/rollupUMDHelper.mjs`
- `packages/public/rollupUtils.mjs`
- `packages/public/viteToolsHelper.mjs`

### Per-package noise (globs)
- `packages/**/tsconfig.build.json`
- `packages/**/tsconfig.test.json`
- `packages/**/tsconfig.es6-smoke.json`

(Per-package `tsconfig.json` is **kept** because some agents lean on path mappings
to resolve imports.)

## What Explicitly Stays

- All `packages/dev/*/src/` directories — the runtime API surface
- All `packages/dev/*/test/` directories — kept as usage-pattern reference
- All `packages/dev/*/readme.md` and `package.json` — package context for agents
- All editor and authoring tools: `packages/dev/inspector/`, `inspector-v2/`,
  `sharedUiComponents/`, and the tool-side editors (`flowGraphEditor/`,
  `guiEditor/`, `nodeEditor/`, `nodeGeometryEditor/`, `nodeParticleEditor/`,
  `nodeRenderGraphEditor/`, `viewer-configurator/`)
- Demo/reference apps: `packages/tools/playground/`, `sandbox/`, `viewer/`,
  `vsm/` (Visual State Manager — alpha but worth keeping as reference)
- Runtime helpers: `packages/tools/accessibility/`, `ktx2Decoder/`, `reflector/`
- Smart Filters (user-confirmed keep): `packages/dev/smartFilters/`,
  `smartFilterBlocks/`, `packages/tools/smartFiltersDebugger/`,
  `smartFiltersEditor/`, `smartFiltersEditorControl/`
- Public published packages: `packages/public/@babylonjs/`, `create-babylonjs/`,
  `glTF2Interface/`, `umd/`
- Root: `tsconfig.json`, `package.json`, `readme.md`, `readme-es6.md`,
  `license.md`, `NOTICE.md`, `.gitignore`
- Our own work area: `dezverev/`, `AGENTS.md`

## prune.mjs Behavior

- Reads `dezverev/claude/prune/manifest.txt` (path relative to repo root).
- Lines: blank or starting with `#` are skipped. Otherwise treated as a path
  or glob (matched against working-tree paths, repo-relative).
- For each match that exists, runs `git rm -rf -- <path>`. Errors on non-git
  state or staged conflicts; otherwise silent on already-gone paths.
- `--dry-run`: prints what would be removed without modifying anything.
- Exits non-zero only on genuine errors (e.g. `git rm` failure). A manifest
  entry matching nothing logs a notice but does not fail.

## Edge Cases

- **Upstream renames a kept path** — surfaces as a normal git merge conflict on
  the merge step; user resolves manually before running the prune script.
- **Upstream adds a new top-level package or directory** — shows up in the
  working tree after merge. User reviews and decides whether to add it to the
  manifest.
- **Manifest entry no longer matches anything** (upstream removed it on their
  side) — script logs `notice: no matches for <pattern>` and continues.
- **Glob matches a kept path** — manifest review catches this before commit;
  `--dry-run` is the safety net.

## Testing

- **Dry-run smoke test:** `node prune.mjs --dry-run` on a fresh clone prints
  the expected deletion set. Eyeball it against the manifest.
- **Idempotency test:** run `prune.mjs` twice in a row; second run prints
  "no matches" notices, doesn't modify any files, exits 0.
- **Post-prune sanity:** after the initial migration, verify the tree still
  contains `packages/dev/core/src/`, no longer contains `.azure-pipelines/` or
  `package-lock.json`, and `git status` is clean.

## Non-goals

- Forwarding patches to upstream. This fork is a sink, not a source.
- Building or running Babylon from this tree. Anyone trying to `npm install`
  or `npm run build` here is using the wrong checkout.
- Pruning anything inside a `*/src/` directory of a kept package — source is
  always preserved as-is.
