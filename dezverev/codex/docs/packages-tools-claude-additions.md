# Packages Tools Claude Additions

## Purpose

The existing package-tools docs already cover package roles, commands, ports, source anchors, and common gotchas. This page captures high-signal details from Claude's `33-tools-and-editors` docs that were either absent or only lightly covered.

## Editor Common Pattern

- NME, NGE, NPE, and NRGE share a similar public `Show(options)` surface, singleton/module-level editor state, popup host detachment, Vite dev shim, and ready `CustomEvent` capture.
- Only one active editor instance per page/tab is a realistic assumption for these graph editors because current state is module/static scoped.
- `popupHelper.ts` from shared UI infrastructure is used by GUI editor, graph editors, and Smart Filters tools when no host element is supplied.
- Dynamic imports in `src/main.ts` are part of the CDN/global bootstrap path. They let `window.BABYLON` exist before externalized imports evaluate.
- Save/load paths often cross the snippet server, custom callbacks, and editor-specific serialization tools. Review all three before changing persistence.

## Flow Graph Editor Differences

Flow Graph Editor is not just another node editor clone:

- It supports coordinator and multi-graph state.
- Deserialization and preview setup can be async.
- It owns execution/debug state, breakpoints, variables, and graph controls.
- It has scene preview and glTF interactivity round-trip concerns.
- Manual/help content has to stay aligned with embedded help source.

Treat FGE changes as runtime-tooling work plus visual editor work.

## Viewer, Configurator, And Sandbox

| Tool | Role |
| --- | --- |
| `packages/tools/viewer` | The viewer implementation. It has a pure JS `Viewer` layer, canvas factory helpers such as `CreateViewerForCanvas`, and the Lit/web-component `ViewerElement` layer. |
| `packages/tools/viewer-configurator` | A web app for generating viewer configuration and snippets. It depends on built viewer output. |
| `packages/tools/sandbox` | A hosted asset/model viewer using core/loaders directly, not the new viewer package. |

Viewer itself does not use the snippet server; viewer-configurator does. Keep that boundary clear when debugging save/share behavior.

## Babylon Server Details

- `serve` runs declaration and UMD freshness checks before serving.
- UMD dev freshness uses stamps because normal UMD and dev-fast builds can write overlapping outputs.
- The server hosts declarations, UMD bundles, editor bundles, codec/WASM assets, physics assets, glTF validator assets, shader tooling, and scene host pages.
- Many tests and app bootstraps assume Babylon Server is available at `localhost:1337` unless `CDN_BASE_URL` or related env vars override it.

## Test Mechanics

- Visualization tests can preload snippets on the Node side with `@tools/snippet-loader`, transpile TypeScript, strip unsupported module syntax, then pass eval-ready code to the browser.
- Render waiting usually needs several readiness checks: frame count, scene readiness, GUI readiness, and asset readiness.
- Screenshot comparisons use Playwright thresholds, so visual diffs are not just binary equality.
- Performance helpers use interleaved baseline/candidate samples, trimmed means, statistical checks, a noise gate, and confirmation passes.
- Memory leak tests use memlab initial/action/back snapshots. Harness idle state before snapshots matters more than arbitrary sleeps.

## Build And Publishing Links

- Tool source packages may publish through `packages/public/@babylonjs/*`, `packages/public/umd/*`, both, or neither.
- `babylonDevExternalsPlugin` explains why tool dev imports can look like source imports but execute against `globalThis.BABYLON`.
- The public package layer is summarized in [Public Packages And Distribution](./public-packages-and-distribution.md).

## Clarifications Kept From Codex

- The `accessibility` README/source mismatch still matters: current source behavior should be checked before relying on README DOM placement language.
- Workspace package names such as `@tools/node-editor` and published package names such as `@babylonjs/node-editor` refer to different layers.
- Missing package-local declaration `config.json` warnings in `packages/tools/*` do not contradict valid config files under `packages/public/umd/*`.
