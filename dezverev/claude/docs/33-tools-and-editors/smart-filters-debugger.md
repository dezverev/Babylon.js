# Smart Filters Debugger (`@tools/smart-filters-debugger`)

## What it is

A **Chrome/Edge Manifest V3 browser extension** that injects the Smart Filters editor UI into whatever tab the user is currently on. When the toolbar button is clicked, a background service-worker injects a content script that reads two well-known globals on the inspected page — `window.currentSmartFilter` (a live `SmartFilter` instance) and `window.thinEngine` (its hosting `ThinEngine`) — and hands them to the same `SmartFilterEditorControl.Show` used by the standalone editor (see [`smart-filters-editor-control.md`](./smart-filters-editor-control.md)). Once attached, mutations to **input-block values** propagate live into the running web application's renderer. It is intended for local developer use and is not published to extension stores. Runtime side documented in [`../22-procedural-and-smart-filters/README.md`](../22-procedural-and-smart-filters/README.md).

## Key files

| File | Role |
|---|---|
| `packages/tools/smartFiltersDebugger/src/background.ts:1` | Service worker — on `chrome.action.onClicked`, executes `editorLauncher.js` in the active tab `MAIN` world (across all iframes). |
| `packages/tools/smartFiltersDebugger/src/editorLauncher.ts:1` | Content script — reads `window.currentSmartFilter` + `window.thinEngine` and calls `SmartFilterEditorControl.Show({ engine, filter })`. |
| `packages/tools/smartFiltersDebugger/src/assets/manifest.json` | MV3 manifest (`permissions: ["scripting", "activeTab"]`, no host permissions — relies on `activeTab` granted on click). |
| `packages/tools/smartFiltersDebugger/src/assets/icons/` | 16 / 24 / 32 / 128 px toolbar icons. |
| `packages/tools/smartFiltersDebugger/rollup.config.umd.mjs:17` | Rollup UMD config — two entry points (`background`, `editorLauncher`) emitted to `dist/scripts/*.js`, then a custom `copyExtensionAssetsPlugin` copies manifest + icons into `dist/`. |
| `packages/tools/smartFiltersDebugger/readme.md` | Build + install instructions. |

## Public entry points

This package ships **no JavaScript API** for other code to consume — its "entry points" are the two Rollup chunks loaded by Chrome:

| Chunk | Loaded by | Runs in |
|---|---|---|
| `scripts/background.js` | `manifest.json` → `background.service_worker` | Service worker context |
| `scripts/editorLauncher.js` | `chrome.scripting.executeScript({ files: [...], world: "MAIN" })` (`packages/tools/smartFiltersDebugger/src/background.ts:3`) | The inspected page's main world (so it can see the page's own JS globals) |

`background.ts` registers `chrome.action.onClicked` (toolbar button) and dispatches the content script across `allFrames: true` — so iframe-hosted Smart Filters are also picked up if any frame sets the globals.

## How it inspects runtime state

`editorLauncher.ts` reads exactly two values off the page's `window`:

| Global | Required type | Source |
|---|---|---|
| `window.currentSmartFilter` | `SmartFilter` from `@dev/smart-filters` | The host application must assign its current filter here. |
| `window.thinEngine` | `ThinEngine` used to compile/run that filter | The host application must assign its engine here. |

If `currentSmartFilter` is `undefined` the launcher logs `"No SmartFilter was found in the page"` and exits silently (`packages/tools/smartFiltersDebugger/src/editorLauncher.ts:14`). Otherwise it calls `SmartFilterEditorControl.Show({ engine, filter })` with **no `hostElement`**, so the editor pops itself into a new browser window via `CreatePopup` (`packages/tools/smartFiltersEditorControl/src/smartFilterEditorControl.ts:187`).

What the editor then visualizes against the live runtime:

| Surface | Provided by editor control |
|---|---|
| **Block graph** (block IO topology, connection points, types) | `GraphCanvasComponent` reading the `SmartFilter` object the host owns. |
| **Block IO / input-block values** | Property tab — bi-directional bound to the live `InputBlock` properties; mutations flow back into the host's running runtime. |
| **Intermediate textures / preview** | The same `ThinEngine` is shared with the host; the editor's preview area renders alongside the host (no separate engine is created because `options.engine` is provided). |
| **Compiled program** | Indirectly, via the optimizer toggle UI (when present) and runtime build logs surfaced in the console panel. |

Because no `rebuildRuntime`, `addCustomBlock`, `loadSmartFilterAsync`, `downloadSmartFilter`, `saveToSnippetServer`, etc., are passed, the corresponding buttons are hidden — the debugger is intentionally **read-mostly**: only input-block values can be safely mutated. The readme explicitly lists *"Changes to the structure of the Smart Filter (e.g. changing connections, deleting blocks, adding blocks) is not currently supported"* (`packages/tools/smartFiltersDebugger/readme.md:38`).

There is **no snippet-server interaction** in the debugger — saving/loading would not make sense against an externally-owned filter.

## How it builds

| Script | Command | Output |
|---|---|---|
| `build` | `npm run clean && rollup -c rollup.config.umd.mjs --environment ROLLUP_MODE:production` | `dist/scripts/*.js` + `dist/manifest.json` + `dist/icons/` |
| `watch` | `rollup -c rollup.config.umd.mjs --watch` | Incremental rebuilds for the dev inner-loop. |

Rollup config (`packages/tools/smartFiltersDebugger/rollup.config.umd.mjs:17`):

| Rollup option | Value |
|---|---|
| `namespace` | `SMARTFILTERSDEBUGGER` |
| `entryPoints` | `{ background, editorLauncher }` |
| `overrideFilename` | Emit as `scripts/<chunk>.js` so paths match `manifest.json` and `executeScript({ files: ["./scripts/editorLauncher.js"] })`. |
| `alias` | Smart-Filters packages resolve to their `dist/` siblings (so the build picks up the latest local source). |
| `optionalExternalFunctionSkip` | `["core", "smart-filters"]` — these are bundled rather than left external (extensions can't load externals). |

The `copyExtensionAssetsPlugin` (`rollup.config.umd.mjs:8`) is applied **only to the first config in the array** (`configs[0]`) and copies `manifest.json` + `icons/` into `dist/` so the resulting folder is loadable as an unpacked extension.

## Installation flow

From the package readme (`packages/tools/smartFiltersDebugger/readme.md:17`):

1. `npm install`
2. `npm run build:source:smart-filters` (workspace task)
3. `npm run build -w @tools/smart-filters-debugger`
4. Chrome/Edge → Manage Extensions → Developer Mode → *Load Unpacked* → `packages/tools/smartFiltersDebugger/dist`
5. In the page to debug: assign `window.currentSmartFilter` and `window.thinEngine`.
6. Click the toolbar icon → popup opens.

## How it integrates with the engine

| Concern | Detail |
|---|---|
| Engine instance | The **host page's own `ThinEngine`** — shared, not duplicated. Mutations therefore drive the same GPU resources as the page. |
| Graph object | The **host page's own `SmartFilter`** — same reference; the editor walks its blocks directly. |
| Bundled deps | `core`, `smart-filters`, `smart-filters-blocks`, `shared-ui-components`, `smart-filters-editor-control` — all bundled into the UMD chunks because Chrome extensions can't pull externals. |

## Gotchas

- The launcher relies on `world: "MAIN"` (`packages/tools/smartFiltersDebugger/src/background.ts:6`). In MV3 isolated-world content scripts, `window.currentSmartFilter` would be invisible. Anyone forking this needs to keep the `MAIN` world.
- The host page must use the **same Babylon version** that the debugger was built against, or duck-typed property access may misbehave (the readme acknowledges this is preview-quality).
- No CSP control — pages that block extension-injected scripts (strict `script-src`) will fail silently.
- The debugger does not subscribe to a `beforeRenderObservable` — it relies on the host application continuing to call `runtime.render()` of its own accord. If the host pauses rendering, edits won't appear.
- Texture inputs cannot be changed live (readme: `packages/tools/smartFiltersDebugger/readme.md:37`); the editor's "load image" affordance is shown but is best-effort.
- This extension uses the same `SmartFilterEditorControl.Show` API as `@tools/smart-filters-editor`; both implementations are kept in sync, so behavior changes in the control affect both.
