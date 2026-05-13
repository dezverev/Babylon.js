# Smart Filters Editor (`@tools/smart-filters-editor`)

## What it is

The **standalone single-page web application** that ships at `https://sfe.babylonjs.com` for authoring Smart Filter graphs. It boots a `ThinEngine`, instantiates a `SmartFilterRenderer`, wires a `CustomBlockManager`, loads the starting filter (from URL hash, snippet server, or default template), and then hands everything to the reusable `SmartFilterEditorControl` (see [`smart-filters-editor-control.md`](./smart-filters-editor-control.md)) which renders the actual UI. The runtime side it edits is documented in [`../22-procedural-and-smart-filters/README.md`](../22-procedural-and-smart-filters/README.md).

## Key files

| File | Role |
|---|---|
| `packages/tools/smartFiltersEditor/index.html:34` | Static HTML shell — single `<div id="container">` then `app.ts`. |
| `packages/tools/smartFiltersEditor/src/app.ts:39` | `Main()` — full bootstrap (engine wiring, options assembly, `SmartFilterEditorControl.Show`). |
| `packages/tools/smartFiltersEditor/src/smartFilterRenderer.ts:45` | `SmartFilterRenderer` — builds runtime via `SmartFilter.createRuntimeAsync` + `RenderTargetGenerator`, runs the optimizer, manages the texture asset cache. |
| `packages/tools/smartFiltersEditor/src/customBlockManager.ts` | Stores user-uploaded custom block definitions in `localStorage` and turns them into runtime blocks. |
| `packages/tools/smartFiltersEditor/src/defaultSmartFilter.ts` | The default in-memory filter shown on first launch. |
| `packages/tools/smartFiltersEditor/src/blockRegistration/` | Bridges custom block definitions and the editor control's `BlockEditorRegistration`. |
| `packages/tools/smartFiltersEditor/src/smartFilterLoadSave/loadStartingSmartFilter.ts` | Decides where the initial filter comes from (URL → snippet → default). |
| `packages/tools/smartFiltersEditor/src/smartFilterLoadSave/saveToSnipperServer.ts:10` | `SaveToSnippetServerAsync` — POSTs the serialized filter to the snippet server. (Filename is `saveToSnipperServer.ts` — a typo, real export is `SaveToSnippetServerAsync`.) |
| `packages/tools/smartFiltersEditor/src/smartFilterLoadSave/loadSmartFilterFromSnippetServer.ts` | The matching GET path. |
| `packages/tools/smartFiltersEditor/src/smartFilterLoadSave/constants.ts:4` | `SnippetUrl = "https://snippet.babylonjs.com"`. |
| `packages/tools/smartFiltersEditor/src/smartFilterLoadSave/hashFunctions.ts` | `GetSnippet()` / `SetSnippet()` — read/write the snippet ID off `location.hash`. |
| `packages/tools/smartFiltersEditor/src/texturePresets.ts:1` | The list of `TexturePreset` items injected into the editor. |
| `packages/tools/smartFiltersEditor/src/optimizerUnitTestHelper.ts` | Captures optimized shader source for the smart-filters unit tests. |
| `packages/tools/smartFiltersEditor/vite.config.ts:7` | Vite dev config; default port `1346` (env `SFE_PORT`). |

## Public entry points

This package is **private** (`packages/tools/smartFiltersEditor/package.json:1` — no `main` / `module` / `types`). It exists to be served, not imported. The Vite-served bundle starts at `app.ts` (`packages/tools/smartFiltersEditor/index.html:34`), runs `Main()`, and immediately calls `SmartFilterEditorControl.Show(options)` (`packages/tools/smartFiltersEditor/src/app.ts:343`).

## Options assembled at the boundary

`app.ts:250` builds the `SmartFilterEditorOptions` for the editor control with these wired-in implementations:

| Callback | Implementation |
|---|---|
| `onNewEngine(engine)` | `onNewEngineAsync` — disposes the old `SmartFilterRenderer`, allocates a new one, loads the starting filter (`app.ts:107`). |
| `downloadSmartFilter` | `DownloadSmartFilter` (`smartFilterLoadSave/downloadSmartFilter.ts`). |
| `loadSmartFilterAsync(file, engine)` | `LoadSmartFilterFromFile`. |
| `copySmartFilterToClipboard` / `copySmartFilterToStringAsync` | `CopySmartFilterToClipboard` / `CopySmartFilterToString`. |
| `pasteSmartFilterFromClipboardAsync` / `pasteSmartFilterFromStringAsync` | `PasteSmartFilterFromClipboardAsync` / `PasteSmartFilterFromStringAsync`. |
| `saveToSnippetServer` | `SaveToSnippetServerAsync` → POSTs JSON to `${SnippetUrl}/${snippetToken || ""}` and updates `location.hash` with the returned `id#version` (`packages/tools/smartFiltersEditor/src/smartFilterLoadSave/saveToSnipperServer.ts:24`). |
| `rebuildRuntime` | `startRenderingAsync` — re-runs the optimizer + `createRuntimeAsync`. |
| `reloadAssets` | `renderer.reloadAssetsAsync()`. |
| `addCustomBlock` / `deleteCustomBlock` / `clearCustomBlocks` | Delegated to `CustomBlockManager` + the registration helpers in `src/blockRegistration/`. |
| `blockEditorRegistration` | Union of custom blocks + `EditorBlockRegistrations` (WebCam input etc.) + `builtInBlockRegistrations` from `@dev/smart-filters-blocks`, fed through `GetBlockEditorRegistration` (`packages/tools/smartFiltersEditor/src/app.ts:100`). |
| `texturePresets` | `TexturePresets` from `texturePresets.ts`. |
| `onLogRequiredObservable` | A local `Observable<LogEntry>`; `Logger.Log/Warn/Error` are redirected into it (`app.ts:58`). |

## Snippet save / load

| Direction | URL | Code |
|---|---|---|
| Save | `POST https://snippet.babylonjs.com/${token || ""}` body `{ payload, name, description, tags }` | `packages/tools/smartFiltersEditor/src/smartFilterLoadSave/saveToSnipperServer.ts:24` |
| Load | `GET https://snippet.babylonjs.com/<id>/<version>` then deserialize via `SmartFilterDeserializer` | `packages/tools/smartFiltersEditor/src/smartFilterLoadSave/loadSmartFilterFromSnippetServer.ts` |
| Hash codec | `<id>#<version>` written into `location.hash` | `packages/tools/smartFiltersEditor/src/smartFilterLoadSave/hashFunctions.ts` |

A `hashchange` listener re-loads the filter when the URL fragment changes (`packages/tools/smartFiltersEditor/src/app.ts:165`).

## How it builds

| Script | Command | Output |
|---|---|---|
| `build` / `compile` | `tsc -b tsconfig.build.json` | TypeScript build only (`packages/tools/smartFiltersEditor/package.json:8`). |
| `build:deployment` | `vite build` | Static site → `dist/` (`vite.config.ts:19`). |
| `serve` / `serve:dev` | `vite` | Dev server on port `1346` (`vite.config.ts:8`). |
| `serve:prod` | `vite build && vite preview` | Preview the built site. |
| `serve:https` | `vite --host :: --https` | HTTPS dev (required for some media-device APIs, e.g. WebCam input block). |

Vite aliases all `smart-filters*` packages to their `dist/` sibling folders (`packages/tools/smartFiltersEditor/vite.config.ts:11`) and bundles everything — `productionExternals: {}` (`vite.config.ts:18`) — so the deployed bundle is self-contained.

## How it integrates with the engine

| Concern | Detail |
|---|---|
| Engine class hosted | `ThinEngine` from `@dev/core` (constructed inside the editor control's `InitializePreview` and passed back via `onNewEngine`). |
| Graph engine | `SmartFilter`, `SmartFilterDeserializer`, `SmartFilterOptimizer`, `RenderTargetGenerator`, `SmartFilterRuntime` from `@dev/smart-filters`. |
| Block library | `@dev/smart-filters-blocks` (`builtInBlockRegistrations` + per-block `deserialize` functions). |
| Custom blocks | `CustomBlockManager` persists serialized definitions to local storage; `blockFactory` reconstructs them at deserialize time (`packages/tools/smartFiltersEditor/src/blockRegistration/blockFactory.ts`). |
| Logger | `Logger.Log/Warn/Error` from `@dev/smart-filters` is hooked at startup (`app.ts:58`) so editor-control log output also flows from runtime errors. |
| Local-storage keys | `OptimizeSmartFilter`, `OptimizeSmartFilterDebugMode` (`app.ts:33`). |

## Gotchas

- The package name in `package.json` is `@tools/smart-filters-editor`; the npm root script to run it is `npm run start:sfe` per the package readme (`packages/tools/smartFiltersEditor/readme.md:7`).
- `saveToSnipperServer.ts` is misspelled on disk; the **export** name `SaveToSnippetServerAsync` is correct. Don't auto-rename or imports break.
- All Smart-Filters-side aliases resolve to `dist/`, so a fresh checkout requires `npm run watch:dev` (or equivalent) on the underlying packages first, otherwise the dev server will 404 on `smart-filters/*`.
- The editor injects its own `Logger` redirection — if you load `@dev/smart-filters` in another context on the same page, you'll see its logs in the editor console too.
- `hashchange` triggers a full reload of the filter; ongoing unsaved edits are lost without confirmation.
- `optimizerUnitTestHelper.ts` is wired in via `RegisterOptimizedShaderBlockCodeForUnitTests` (`packages/tools/smartFiltersEditor/src/smartFilterRenderer.ts:15`); it has no effect at runtime but is what populates `packages/dev/smartFilters/test/optimization` fixtures.
