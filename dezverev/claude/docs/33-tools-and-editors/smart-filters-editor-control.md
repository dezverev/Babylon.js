# Smart Filters Editor Control (`@tools/smart-filters-editor-control`)

## What it is

A **reusable, embeddable React control** that draws the Smart Filter visual graph editor — node palette, graph canvas, property tab, preview canvas, console — for any host application that owns a `ThinEngine` and a `SmartFilter` graph. It is *not* a standalone app: it expects the host to wire up persistence, custom-block management, snippet save, asset reloading, and runtime rebuild via a `SmartFilterEditorOptions` callback bag. The standalone Smart Filters Editor app (`@tools/smart-filters-editor`, see [`smart-filters-editor.md`](./smart-filters-editor.md)) and the Smart Filters Debugger browser extension (`@tools/smart-filters-debugger`, see [`smart-filters-debugger.md`](./smart-filters-debugger.md)) are both consumers of this control. The runtime side it edits is documented in [`../22-procedural-and-smart-filters/README.md`](../22-procedural-and-smart-filters/README.md).

## Key files

| File | Role |
|---|---|
| `packages/tools/smartFiltersEditorControl/src/smartFilterEditorControl.ts:168` | `SmartFilterEditorControl` class with static `Show(options)` / `Hide()`. |
| `packages/tools/smartFiltersEditorControl/src/smartFilterEditorControl.ts:21` | `SmartFilterEditorOptions` — every callback the host must wire in. |
| `packages/tools/smartFiltersEditorControl/src/index.ts:1` | Barrel re-exports: control, helpers, registrations, log types, observable property, texture preset. |
| `packages/tools/smartFiltersEditorControl/src/graphEditor.tsx:65` | `GraphEditor` React component — the actual editor UI. |
| `packages/tools/smartFiltersEditorControl/src/globalState.ts:29` | `GlobalState` — observables + engine/filter wiring. |
| `packages/tools/smartFiltersEditorControl/src/initializePreview.ts:9` | `InitializePreview(canvas, forceWebGL1)` — builds the editor-owned preview `ThinEngine` when the host does not pass one. |
| `packages/tools/smartFiltersEditorControl/src/configuration/blockEditorRegistration.ts` | `BlockEditorRegistration` type the host fills with per-block UI metadata. |
| `packages/tools/smartFiltersEditorControl/src/configuration/getBlockEditorRegistration.ts` | Helper to assemble that registration from an array of `IBlockRegistration` (from `@dev/smart-filters-blocks`). |
| `packages/tools/smartFiltersEditorControl/src/graphSystem/` | Display + property managers, port data, default-input creation, type ledger. |
| `packages/tools/smartFiltersEditorControl/src/configuration/editorBlocks/` | Editor-only block additions (e.g. WebCam input block). |
| `packages/tools/smartFiltersEditorControl/src/helpers/serializationTools.ts` | Helpers the host uses to persist editor-layout data on the filter. |
| `packages/tools/smartFiltersEditorControl/src/helpers/textureAssetCache.ts` | Texture/video asset cache reused across runtime rebuilds. |

## Public entry points

The package has **no UMD/`legacy.ts`** wrapper — it is consumed as an ESM module (`packages/tools/smartFiltersEditorControl/package.json:11` `"type": "module"`). The barrel `src/index.ts` exports:

| Symbol | Source | Purpose |
|---|---|---|
| `SmartFilterEditorControl` | `smartFilterEditorControl.ts:168` | The entry class (`Show` / `Hide`). |
| `SmartFilterEditorOptions` (type) | `smartFilterEditorControl.ts:21` | Options bag (engine, filter, callbacks). |
| `GlobalState`, `TexturePreset` | `globalState.ts:29`, `globalState.ts:21` | State + texture-preset shape. |
| `InputDisplayManager` | `graphSystem/display/inputDisplayManager.js` | Render helper for input-block previews. |
| `LogEntry`, `LogLevel` | `components/log/logComponent` | Console log payload. |
| `GetBlockEditorRegistration`, `BlockEditorRegistration` | `configuration/getBlockEditorRegistration`, `configuration/blockEditorRegistration` | Block registration builder + shape. |
| `EditorBlockRegistrations`, `InputBlockDeserializer`, `WebCamInputBlock` | `configuration/editorBlocks/*` | Editor-only blocks the host must merge into its registrations. |
| `CustomBlocksNamespace` | `configuration/constants.ts` | The namespace string used for user-supplied custom blocks. |
| `GetBlockKey`, `DecodeBlockKey` | `helpers/blockKeyConverters.js` | `namespace::blockType` string codec. |
| `RegisterAnimations`, `TextureAssetCache` | `helpers/registerAnimations.js`, `helpers/textureAssetCache.js` | Asset/animation plumbing the host's renderer needs. |
| `SerializationTools` | `helpers/serializationTools.js` | Persist editor data into the filter. |
| `ObservableProperty` | `helpers/observableProperty.js` | Two-way bound primitive between host UI and the control. |
| `createDefaultValue` | `graphSystem/registerDefaultInput` | Build a default value for a connection-point type. |

### `SmartFilterEditorOptions` highlights

(`packages/tools/smartFiltersEditorControl/src/smartFilterEditorControl.ts:21`)

| Field | When required | Effect when absent |
|---|---|---|
| `engine: ThinEngine` | Host owns the engine | Editor builds its own preview engine via `InitializePreview` (`initializePreview.ts:9`) and emits it through `onNewEngine`. |
| `onNewEngine(engine)` | Editor owns the engine | — |
| `onSmartFilterLoadedObservable` | Editor owns engine | — |
| `filter: SmartFilter` | Host has a graph ready | Editor starts empty. |
| `blockEditorRegistration` | — | "Add block" UI is disabled. |
| `hostElement: HTMLElement` | Embedded | Editor pops out via `CreatePopup`. |
| `downloadSmartFilter` / `loadSmartFilterAsync` | — | The respective toolbar button is hidden. |
| `copySmartFilterToClipboard` / `copySmartFilterToStringAsync` / `pasteSmartFilterFromClipboardAsync` / `pasteSmartFilterFromStringAsync` | — | The respective button is hidden. |
| `saveToSnippetServer` | — | The "save to snippet" button is hidden — the **control itself does not call any snippet endpoint**. |
| `optimizerEnabled`, `optimizerDebugMode` | Host wants the optimizer toggle UI | The toggle and debug-mode dropdown disappear. |
| `beforeRenderObservable` | Editor loads video / time blocks | Animations/video frames will not tick. |
| `rebuildRuntime`, `reloadAssets` | Host owns runtime | Structural edits are blocked / asset reload button hidden. |
| `addCustomBlock`, `deleteCustomBlock`, `clearCustomBlocks` | Host persists custom blocks | The custom-block UI is read-only. |
| `texturePresets: TexturePreset[]` | — | No preset dropdown. |
| `onLogRequiredObservable`, `onSaveEditorDataRequiredObservable` | — | Console reads only editor-internal logs. |

## Popup-window pattern

`SmartFilterEditorControl.Show` calls `CreatePopup("BABYLON.JS SMART FILTER EDITOR", { width: 1500, height: 800 })` when `hostElement` is omitted (`packages/tools/smartFiltersEditorControl/src/smartFilterEditorControl.ts:187`). The same `popupHelper.ts` is used as the GUI Editor (`packages/dev/sharedUiComponents/src/popupHelper.ts:9`). Inside the callback the body display is forced to `"block"` because `CopyStyles` may import styles that hide the body.

When the host passes an `engine`, the control hooks `engine.onDisposeObservable.addOnce` so the popup auto-closes if the parent scene is disposed (`smartFilterEditorControl.ts:243`).

## How it builds

| Script | Command | Output |
|---|---|---|
| `build` | `tsc -p ./tsconfig.build.json` | `dist/index.js` |
| `test` | `vitest run --passWithNoTests` | — |

Distributed as ESM only; `main`, `module`, `esnext`, `types` all point to `dist/index` (`packages/tools/smartFiltersEditorControl/package.json:7`). Consumers (smartFiltersEditor, smartFiltersDebugger) bundle its `dist/` via Vite/Rollup aliases.

## How it integrates with the engine

| Concern | Detail |
|---|---|
| Engine objects edited | `SmartFilter`, `BaseBlock`, `ConnectionPoint`, `InputBlock`, `ShaderBlock`, `OptimizerDebugMode` from `smart-filters` (e.g. `packages/dev/smartFilters/src/optimization/smartFilterOptimizer.ts:87` for `OptimizerDebugMode`). |
| Engine package consumed | `smart-filters` (= `@dev/smart-filters`) + `smart-filters-blocks` (= `@dev/smart-filters-blocks`) — both are dev-only peers in `package.json:32`. |
| Required peer host deps | `react`/`react-dom`, fontawesome trio (`packages/tools/smartFiltersEditorControl/package.json:24`). |
| Preview engine | `ThinEngine` constructed with `stencil:false, depth:false, preserveDrawingBuffer:false`, `parallelShaderCompile` disabled (`packages/tools/smartFiltersEditorControl/src/initializePreview.ts:11`). |
| LocalStorage keys | `PreviewBackground`, `ForceWebGL1` (`packages/tools/smartFiltersEditorControl/src/globalState.ts:26`). |

## Distinction vs. the standalone Smart Filters Editor

| Aspect | `@tools/smart-filters-editor-control` | `@tools/smart-filters-editor` |
|---|---|---|
| Form | Embeddable React control (library) | Vite-served standalone web app |
| Owns engine? | Optional — host can provide one | Always: builds its own `ThinEngine`, renderer, custom-block manager |
| Snippet server | No — exposes a `saveToSnippetServer` callback hook | Yes — implements the POST against `https://snippet.babylonjs.com` (`packages/tools/smartFiltersEditor/src/smartFilterLoadSave/saveToSnipperServer.ts:24`) |
| Custom block storage | No — host provides `addCustomBlock` etc. | Yes — `CustomBlockManager` persists to local storage |
| Build target | `dist/` ESM library | Deployed site (sfe.babylonjs.com) + dev server |

## Gotchas

- The package uses `ReactDOM.render` (legacy React 17/18 API), not `createRoot` — see `packages/tools/smartFiltersEditorControl/src/smartFilterEditorControl.ts:234`. This will warn under React 18 strict mode but is intentional for now.
- It also has `import * as react from "react"` / `import * as reactDOM from "react-dom"` with lowercase names — keep the casing if you fork.
- The control hands out a `_CurrentState` singleton; calling `Show` again closes the prior popup (`smartFilterEditorControl.ts:177`).
- The list of editor-only blocks (`EditorBlockRegistrations`, `WebCamInputBlock`) must be merged into the host's `IBlockRegistration[]` *before* `GetBlockEditorRegistration` is called, otherwise those blocks will not appear in the palette (see how the standalone editor does it at `packages/tools/smartFiltersEditor/src/app.ts:100`).
- `onSaveEditorDataRequiredObservable` is the only way the host learns it needs to flush node positions back to the filter's editor-data blob before serializing.
