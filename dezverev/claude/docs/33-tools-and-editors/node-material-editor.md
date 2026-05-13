# Node Material Editor (NME)

## What it is

A React-based visual graph editor for `NodeMaterial`. The tool wraps the engine-side shader-graph system (see [../06-materials-core/node-material.md](../06-materials-core/node-material.md)) in a popup-window UI with palette, canvas, property panel, and live preview. It is hosted publicly at `https://nme.babylonjs.com` and runs locally on the Vite dev server. The single public entry is `NodeEditor.Show({ nodeMaterial, ... })` — pass a `NodeMaterial` instance and the editor mounts in either a supplied host element or a freshly-opened browser popup.

## Key files

| File | Purpose |
|---|---|
| `packages/tools/nodeEditor/src/index.ts:1` | Re-exports `nodeEditor.ts`. |
| `packages/tools/nodeEditor/src/nodeEditor.ts:31` | `NodeEditor.Show(options)` — the only public method. |
| `packages/tools/nodeEditor/src/nodeEditor.ts:20` | `INodeEditorOptions` shape. |
| `packages/tools/nodeEditor/src/legacy/legacy.ts:1` | Side-effect import that bolts `NodeEditor` onto `globalThis.BABYLON.NodeEditor`. |
| `packages/tools/nodeEditor/src/main.ts:1` | Vite dev entry. Dynamically imports the editor after `babylonNodeEditorReady` fires (see Gotchas). |
| `packages/tools/nodeEditor/src/globalState.ts:25` | Mutable shared state (observables, mode, preview settings) consumed by every component. |
| `packages/tools/nodeEditor/src/graphEditor.tsx:1` | Root React component (`GraphEditor`); composes palette, canvas, property tab, log, preview. |
| `packages/tools/nodeEditor/src/serializationTools.ts:9` | `Serialize`/`Deserialize` helpers; persists block positions into `material.editorData.locations`. |
| `packages/tools/nodeEditor/src/components/propertyTab/propertyTabComponent.tsx:274` | Snippet-server save (`saveToSnippetServer`) and load (`loadFromSnippet`) handlers. |
| `packages/tools/nodeEditor/public/index.js:1` | CDN bootstrap that loads `babylon.js` from `babylonServer` (port 1337) and calls `BABYLON.NodeEditor.Show(...)`. |
| `packages/tools/nodeEditor/vite.config.ts:1` | Dev-server config: port `1340`, middleware shim, BABYLON externals. |
| `packages/tools/nodeEditor/package.json:1` | Build scripts and dependency list. |
| `packages/tools/nodeEditor/README.md:1` | One-page user-facing intro (Online / Offline modes). |

## Public entry points

```ts
// packages/tools/nodeEditor/src/nodeEditor.ts:20
export interface INodeEditorOptions {
    nodeMaterial: NodeMaterial;
    hostElement?: HTMLElement;
    customSave?: { label: string; action: (data: string) => Promise<void> };
    customLoadObservable?: Observable<any>;
    backgroundColor?: Color4;
}

// packages/tools/nodeEditor/src/nodeEditor.ts:39
public static Show(options: INodeEditorOptions);
```

Downstream consumers call `BABYLON.NodeEditor.Show({ nodeMaterial })`. The class is attached to the global via `legacy.ts:7`. If `hostElement` is omitted, `CreatePopup("BABYLON.JS NODE EDITOR", { width: 1000, height: 800 })` opens a new browser window and the editor renders into a `<div>` inside it (`nodeEditor.ts:54`). Calling `Show` a second time closes the prior popup (`nodeEditor.ts:46`).

The engine class `NodeMaterial` exposes `static EditorURL` (`packages/dev/core/src/Materials/Node/nodeMaterial.ts:258`) — the engine fetches `babylon.nodeEditor.js` from a CDN on first use and then calls `BABYLON.NodeEditor.Show(...)`.

## Package metadata

| Field | Value | Citation |
|---|---|---|
| `name` | `@tools/node-editor` (private, not published) | `packages/tools/nodeEditor/package.json:2` |
| `main` / `module` / `types` | `dist/index.js` / `dist/index.js` / `dist/index.d.ts` | `package.json:8` |
| `dependencies` | `react`, `react-dom` (^18) | `package.json:20` |
| `devDependencies` | `@dev/core`, `@dev/shared-ui-components`, `@dev/build-tools`, `dagre` | `package.json:24` |
| `sideEffects` | `true` (legacy entry mutates `window.BABYLON`) | `package.json:33` |

## How it builds

| Script | Action |
|---|---|
| `npm run serve` | `vite` — dev server, default port `1340` (`vite.config.ts:8`, env override `NME_PORT`). |
| `npm run build` | `npm run clean && npm run compile` → `tsc -b tsconfig.build.json`. Emits `dist/`. |
| `npm run build:declaration` | `build-tools -c pud --config ./config.json` — produces declaration bundle. |
| `npm run build:deployment` | `vite build` — UMD bundle for CDN (`babylonjs` / `babylonjs-loaders` externalised; `package.json:14`). |
| `npm run postcompile` | `build-tools -c pa` — process aliases / declaration finalisation. |
| `npm run clean` | `rimraf dist *.tsbuildinfo`. |

The dev server uses `commonDevViteConfiguration` from `packages/public/viteToolsHelper.mjs:1`. That helper installs `babylonDevExternalsPlugin` (`viteToolsHelper.mjs:87`) which rewrites `import { X } from "core/..."` and `import { X } from "@dev/core"` into `const { X } = globalThis.BABYLON ?? {}` so the dev build can consume the CDN UMD bundle directly instead of compiling `@dev/core` itself.

## How it integrates with the engine

- **Edits:** `NodeMaterial` from `packages/dev/core/src/Materials/Node/nodeMaterial.ts`. See [../06-materials-core/node-material.md](../06-materials-core/node-material.md) for the engine side (blocks, build pipeline, modes).
- **Mode tracking:** `globalState.mode` mirrors `nodeMaterial.mode` (Material / PostProcess / ProceduralTexture / Particle / GaussianSplatting). The mode dictates which preview the editor renders.
- **Block registry:** `RegisterToDisplayManagers()`, `RegisterToPropertyTabManagers()`, `RegisterTypeLedger()` (`nodeEditor.ts:41`) populate three shared ledgers in `packages/dev/sharedUiComponents/src/nodeGraphSystem/` — they decide how each `NodeMaterialBlock` subclass renders, what property panel to show, and how its connection ports are typed.
- **Live preview:** `previewManager.tsx` creates a separate `Scene` and renders the in-progress material onto a built-in mesh (cube / sphere / plane / custom). Mode-specific previews live under `src/components/preview/`.
- **Save / load round-trip:** `SerializationTools.Serialize` (`serializationTools.ts:36`) writes node positions into `material.editorData.locations` and then calls `material.serialize(selectedBlocks)`. `Deserialize` (`serializationTools.ts:51`) calls `nodeMaterial.parseSerializedObject`.
- **Shared UI:** `shared-ui-components/nodeGraphSystem/*` (canvas, links, nodes, frames, minimap, search) is reused across all five graph editors. `popupHelper.ts:9` (`CreatePopup`) is also shared.

## Snippet server

| Endpoint | Where |
|---|---|
| `https://snippet.babylonjs.com` | `Constants.SnippetUrl` at `packages/dev/core/src/Engines/constants.ts:987`, surfaced via `NodeMaterial.SnippetUrl` (`nodeMaterial.ts:261`). |
| Save | `POST {SnippetUrl}/{snippetId?}` from `propertyTabComponent.tsx:318`. Response includes `id` + optional `version`; both are merged into `material.snippetId` and written to the clipboard. |
| Load | `NodeMaterial.ParseFromSnippetAsync` (`propertyTabComponent.tsx:345`). The user is prompted for an ID via `window.prompt`. |

## Gotchas

- **Popup vs inline.** Omitting `hostElement` opens a new browser window via `window.open` (`popupHelper.ts:35`). Popup blockers will kill the editor silently. The popup loads its own stylesheet by copying `<style>` and `<link>` tags from the opener and re-applying after a `setTimeout(0)` (`popupHelper.ts:67`) for late-bound rules.
- **Scene disposal closes the popup.** `nodeMaterial.getScene().onDisposeObservable.addOnce(...)` (`nodeEditor.ts:97`) closes the popup window when the host scene is disposed. The same handler also runs on `beforeunload`.
- **Dev shim and dynamic import.** The dev server serves a synthetic `/babylon.nodeEditor.js` that captures `Show(...)` args and fires a `babylonNodeEditorReady` `CustomEvent` (`vite.config.ts:32`). `src/main.ts:25` listens for that event and only THEN dynamically imports `./nodeEditor.ts`. Reason explained in `main.ts:9`: `babylonDevExternalsPlugin` rewrites `core/...` imports into `const { X } = window.BABYLON ?? {}`, so those bindings must be evaluated AFTER `window.BABYLON` is populated by the CDN loader.
- **`PreviewType` persistence.** `DataStorage.WriteNumber("PreviewType", ...)` on `beforeunload` (`nodeEditor.ts:109`) coerces a custom preview back to the default for the current mode so reopening doesn't try to reload a missing custom mesh.
- **`react-dom/client` root.** `createRoot(hostElement)` is called once per `Show`; there's no explicit unmount when the popup closes — the popup-window lifecycle handles teardown.
- **Singletons.** `_CurrentState` and `_PopupWindow` are static (`nodeEditor.ts:32`). Only one editor can be active per page.
