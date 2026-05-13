# GUI Editor (`@tools/gui-editor`)

## What it is

A web-based visual authoring tool for Babylon.js' 2D `AdvancedDynamicTexture` (ADT) GUIs. It draws an HTML/React workbench (drag-and-drop control palette, scene explorer, property grid, gizmo overlay) that operates on a live ADT instance and serializes results either to a custom `customSave` callback or to the Babylon snippet server. It is loaded by the Playground/Inspector by calling `BABYLON.GUIEditor.Show(options)` and typically detaches into a popup window. It edits the runtime side of the GUI subsystem documented in [`../13-gui/README.md`](../13-gui/README.md) — specifically the 2D `AdvancedDynamicTexture` covered in [`../13-gui/2d-fundamentals.md`](../13-gui/2d-fundamentals.md).

## Key files

| File | Role |
|---|---|
| `packages/tools/guiEditor/src/guiEditor.ts:24` | `GUIEditor.Show(options, embed?)` — the only public entry point. |
| `packages/tools/guiEditor/src/guiEditor.ts:12` | `IGUIEditorOptions` shape (`liveGuiTexture`, `customSave`/`customLoad`, `currentSnippetToken`, `hostElement`, `customLoadObservable`). |
| `packages/tools/guiEditor/src/legacy/legacy.ts:7` | Installs the class on `window.BABYLON.GuiEditor` / `BABYLON.GUIEditor` for the UMD bundle. |
| `packages/tools/guiEditor/src/globalState.ts:30` | `GlobalState` — central observable bus; holds `liveGuiTexture` and `guiTexture` (the editable ADT). |
| `packages/tools/guiEditor/src/workbenchEditor.tsx:36` | React root: three-column layout (palette / workbench / property tab) + command bar. |
| `packages/tools/guiEditor/src/diagram/workbench.tsx:508` | `loadFromSnippet(snippetId)` calls `AdvancedDynamicTexture.parseFromSnippetAsync`. |
| `packages/tools/guiEditor/src/components/propertyTab/propertyTabComponent.tsx:186` | `saveToSnippetServerHelper` — POSTs the serialized GUI to the snippet server. |
| `packages/tools/guiEditor/src/components/commandBarComponent.tsx:131` | "Save to snippet" / "Load from snippet" menu items. |
| `packages/tools/guiEditor/index.html:42` | Standalone-page entry point (`<div id="host-element">`). |
| `packages/tools/guiEditor/vite.config.ts:7` | Vite dev config; default port `1341` (env `GUIEDITOR_PORT`). |

## Public entry points

The package exports exactly one class: **`GUIEditor`** with a single static method **`Show(options, embed?)`** (`packages/tools/guiEditor/src/guiEditor.ts:34`).

`legacy.ts` additionally registers it under three globals so a Playground (which loads it via UMD) can call it without an import:

| Global | Set at |
|---|---|
| `BABYLON.GuiEditor` | `packages/tools/guiEditor/src/legacy/legacy.ts:7` |
| `BABYLON.GUIEditor` | `packages/tools/guiEditor/src/legacy/legacy.ts:8` |
| `GUIEDITOR.GUIEditor` | `packages/tools/guiEditor/src/legacy/legacy.ts:10` |

### `IGUIEditorOptions`

| Field | Type | Purpose |
|---|---|---|
| `liveGuiTexture` | `AdvancedDynamicTexture` | A scene-attached ADT to edit in-place (changes are mirrored onto the live texture via `workbench.synchronizeLiveGUI`). |
| `hostElement` | `HTMLElement` | If present, render inline; otherwise pop out (see below). |
| `customSave` | `{ label; action(data): Promise<string> }` | Replaces the default snippet-server save with caller-supplied persistence. |
| `customLoad` | `{ label; action(data): Promise<string> }` | Custom load action, invoked alongside snippet load. |
| `currentSnippetToken` | `string` | If present, the workbench will `loadFromSnippet` it after mount. |
| `customLoadObservable` | `Observable<any>` | Notifying it triggers `onResetRequiredObservable` + `onBuiltObservable` (used by the Inspector to re-sync). |

## How it builds

| Script | Command | Output |
|---|---|---|
| `build` | `tsc -b tsconfig.build.json` | `dist/index.js` (`packages/tools/guiEditor/package.json:12`). |
| `build:deployment` | `vite build` | Standalone single-page deployment from `index.html`. |
| `serve` | `vite` | Dev server on port `1341` (`packages/tools/guiEditor/vite.config.ts:8`). |

Vite externalizes `@dev/core` and `gui` to `BABYLON` / `BABYLON.GUI` for both dev (via the inline `gui-editor-dev-shim` middleware, `packages/tools/guiEditor/vite.config.ts:28`) and production (via `productionExternals`, `vite.config.ts:17`).

The dev shim injects `BABYLON.GuiEditor.Show = function(...) { window.__viteGuiEditorArgs = args; dispatchEvent("babylonGuiEditorReady") }` so that the CDN-loaded `index.js` (which expects a UMD bundle) can call `Show()` before the source modules have loaded; `main.ts` then dynamically imports `./guiEditor` and forwards the captured args (`packages/tools/guiEditor/src/main.ts:10`).

## How it integrates with the engine

| Concern | Detail |
|---|---|
| Engine class edited | `AdvancedDynamicTexture` from `@dev/gui` (`packages/dev/gui/src/2D/advancedDynamicTexture.ts:48`). |
| Live edit handle | `globalState.liveGuiTexture` mirrors edits into the in-scene ADT (`packages/tools/guiEditor/src/diagram/workbench.tsx:511`). |
| Snippet server URL | `AdvancedDynamicTexture.SnippetUrl` = `https://snippet.babylonjs.com` (`packages/dev/gui/src/2D/advancedDynamicTexture.ts:50`, value from `Constants.SnippetUrl` at `packages/dev/core/src/Engines/constants.ts:987`). |
| Snippet load | `loadFromSnippet` calls `parseFromSnippetAsync` on the live or scratch ADT (`packages/tools/guiEditor/src/diagram/workbench.tsx:508`). |
| Snippet save | `saveToSnippetServerHelper` POSTs `{ payload, name, description, tags }` to `SnippetUrl[/snippetId]` and assigns the returned `id#version` back to `adt.snippetId` (`packages/tools/guiEditor/src/components/propertyTab/propertyTabComponent.tsx:230`). |
| Shared UI library | `shared-ui-components` (alias for `packages/dev/sharedUiComponents/src` per `vite.config.ts:10`) — used for `popupHelper`, `MessageDialog`, `tabs/propertyGrids/lockObject`, etc. |

## Popup-window pattern

When `options.hostElement` is omitted, `GUIEditor.Show` calls `CreatePopup("BABYLON.JS GUI EDITOR", { width: 1200, height: 800 })` (`packages/tools/guiEditor/src/guiEditor.ts:54`). `CreatePopup` (`packages/dev/sharedUiComponents/src/popupHelper.ts:9`) opens `window.open("", title, ...)`, builds a fresh `<div>` parent in the new document, copies stylesheets via `CopyStyles` (`popupHelper.ts:66`), and returns the new parent element. `GUIEditor` stores the window reference in `_PopupWindow` and registers a `beforeunload` handler on the host window so the popup closes when the launching page navigates away (`guiEditor.ts:101`).

## Keyboard shortcuts

Handled inline by `WorkbenchEditor` (`packages/tools/guiEditor/src/workbenchEditor.tsx:66`):

| Key | Tool |
|---|---|
| `s` | Select |
| `p` / `Space` | Pan (Space is momentary — releases via `removePressToolControls`, `workbenchEditor.tsx:97`) |
| `z` | Zoom |
| `g` | Toggle outlines |
| `f` | Fit controls to window |

## Gotchas

- Calling `Show()` twice on the same page with a `hostElement` while `_CurrentState` already exists is treated as a snippet reload, not a re-mount (`packages/tools/guiEditor/src/guiEditor.ts:38`).
- The popup path expects `CopyStyles` to inline the launching page's CSS into the new window; if you load the editor inside a heavily-sandboxed iframe or strip stylesheets, the popup will look unstyled.
- `legacy.ts` clobbers any pre-existing `BABYLON.GuiEditor` global on import.
- The Playground integration listens for `Playground.onRequestCodeChangeObservable` (`packages/tools/guiEditor/src/components/propertyTab/propertyTabComponent.tsx:200`) — it rewrites the user's source so an updated `snippetId#version` is persisted after Save.
