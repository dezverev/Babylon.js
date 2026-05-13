# Node Render Graph Editor (NRGE)

## What it is

The visual editor for `NodeRenderGraph` — Babylon's node-graph authoring layer for the `FrameGraph` system (see [../16-frame-graph/README.md](../16-frame-graph/README.md) and `core-concepts.md` in the same section). It is the youngest of the node-graph editors and the only one that authors a *render pipeline* rather than an asset. Public host: `https://nrge.babylonjs.com`. Public surface: `NodeRenderGraphEditor.Show({ nodeRenderGraph, hostScene?, ... })`.

## Key files

| File | Purpose |
|---|---|
| `packages/tools/nodeRenderGraphEditor/src/index.ts:1` | Re-exports `nodeRenderGraphEditor.ts`. |
| `packages/tools/nodeRenderGraphEditor/src/nodeRenderGraphEditor.ts:30` | `NodeRenderGraphEditor.Show(options)`. |
| `packages/tools/nodeRenderGraphEditor/src/nodeRenderGraphEditor.ts:18` | `INodeEditorOptions`. |
| `packages/tools/nodeRenderGraphEditor/src/legacy/legacy.ts:1` | Mounts the class on `globalThis.BABYLON.NodeRenderGraphEditor`. |
| `packages/tools/nodeRenderGraphEditor/src/main.ts:1` | Vite dev entry; defers dynamic import until `babylonNodeRenderGraphEditorReady`. |
| `packages/tools/nodeRenderGraphEditor/src/globalState.ts` | Shared state. Constructed with a `Scene` (see `nodeRenderGraphEditor.ts:60`). |
| `packages/tools/nodeRenderGraphEditor/src/graphEditor.tsx` | Root React component. |
| `packages/tools/nodeRenderGraphEditor/src/serializationTools.ts:7` | `Serialize` / `Deserialize` / `AddFrameToRenderGraph`. |
| `packages/tools/nodeRenderGraphEditor/src/components/propertyTab/propertyTabComponent.tsx:132` | Snippet-server save and load. |
| `packages/tools/nodeRenderGraphEditor/vite.config.ts:1` | Dev-server config: port `1344`, dev shim, BABYLON externals. |
| `packages/tools/nodeRenderGraphEditor/package.json:1` | Build scripts and dependencies (notably `@dev/gui`). |
| `packages/tools/nodeRenderGraphEditor/README.md:1` | One-page user intro. |

## Public entry points

```ts
// packages/tools/nodeRenderGraphEditor/src/nodeRenderGraphEditor.ts:18
export interface INodeEditorOptions {
    nodeRenderGraph: NodeRenderGraph;
    hostScene?: Scene;
    hostElement?: HTMLElement;
    customSave?: { label: string; action: (data: string) => Promise<void> };
    customLoadObservable?: Observable<any>;
    customBlockDescriptions?: INodeRenderGraphCustomBlockDescription[];
}

// packages/tools/nodeRenderGraphEditor/src/nodeRenderGraphEditor.ts:38
public static Show(options: INodeEditorOptions);
```

Two NRGE-specific options compared with the other graph editors:

- **`customBlockDescriptions`** (`nodeRenderGraphEditor.ts:24`) — `INodeRenderGraphCustomBlockDescription[]` from `core/FrameGraph/Node/Types/nodeRenderGraphTypes`. Lets consumers register additional blocks at editor launch.
- **No `customLoadObservable` rebuild call.** `customLoadObservable` callback still calls `onResetRequiredObservable` + `onBuiltObservable` (`nodeRenderGraphEditor.ts:81`).

Also notable: `globalState.noAutoFillExternalInputs = options.nodeRenderGraph.options.autoFillExternalInputs === false` (`nodeRenderGraphEditor.ts:68`). The editor mirrors the runtime's `autoFillExternalInputs` flag from `NodeRenderGraph.options`.

The engine class `NodeRenderGraph` exposes `static EditorURL` (`packages/dev/core/src/FrameGraph/Node/nodeRenderGraph.ts:48`) and `static SnippetUrl` (`nodeRenderGraph.ts:51`).

## Package metadata

| Field | Value | Citation |
|---|---|---|
| `name` | `@tools/node-render-graph-editor` (private) | `package.json:2` |
| `main` / `module` / `types` | `dist/index.js` × 2, `dist/index.d.ts` | `package.json:8` |
| `dependencies` | `react`, `react-dom` (^18) | `package.json:20` |
| `devDependencies` | `@dev/core`, `@dev/serializers`, `@dev/gui`, `@dev/shared-ui-components`, `@dev/build-tools`, `dagre` | `package.json:24` |
| `sideEffects` | `true` | `package.json:35` |

`@dev/gui` is included because the render graph can output to GUI textures (full-screen UI overlays, RTT GUIs). `vite.config.ts:10` aliases `gui` to `../../dev/gui/dist` (built artefact, not source) — see Gotchas.

## How it builds

| Script | Action |
|---|---|
| `npm run serve` | `vite`, default port `1344` (`vite.config.ts:8`, env override `NRGE_PORT`). |
| `npm run build` | `tsc -b tsconfig.build.json` → `dist/`. |
| `npm run build:declaration` | `build-tools -c pud --config ./config.json`. |
| `npm run build:deployment` | `vite build` UMD bundle. |
| `npm run postcompile` | `build-tools -c pa`. |

`vite.config.ts:12` declares CDN externals `{ "@dev/core": "BABYLON", core: "BABYLON", loaders: "BABYLON" }` and production externals `{ babylonjs: "BABYLON", "babylonjs-loaders": "BABYLON" }`. GUI is NOT externalised — it is aliased to the built dist, meaning a fresh checkout needs to build `@dev/gui` before NRGE will serve.

## How it integrates with the engine

- **Edits:** `NodeRenderGraph` from `packages/dev/core/src/FrameGraph/Node/nodeRenderGraph.ts`. See [../16-frame-graph/README.md](../16-frame-graph/README.md) — line 44 of that README already calls out NRGE as the visual editor for `NodeRenderGraph`.
- **Edit target is a pipeline.** `NodeRenderGraph` compiles into a `FrameGraph` (see [../16-frame-graph/core-concepts.md](../16-frame-graph/core-concepts.md) line 16: `frameGraph.ts:107` constructor takes `_linkedNodeRenderGraph?: Nullable<NodeRenderGraph>`). Editing the graph rewires render passes and resources.
- **Custom blocks:** `globalState.customBlockDescriptions` (`nodeRenderGraphEditor.ts:69`) is consumed by the palette to inject user blocks alongside the built-in render-graph blocks.
- **Block registration:** `RegisterToDisplayManagers`, `RegisterToPropertyTabManagers`, `RegisterTypeLedger` (`nodeRenderGraphEditor.ts:40`) — same pattern as the other editors.
- **Serialization:** `SerializationTools.Serialize` (`serializationTools.ts:30`) calls `renderGraph.serialize(selectedBlocks)`. `Deserialize` (`serializationTools.ts:40`) calls `nodeRenderGraph.parseSerializedObject(...)`.
- **Shared UI:** `shared-ui-components/nodeGraphSystem/*`, `popupHelper.ts:9`.

## Snippet server

| Endpoint | Where |
|---|---|
| `https://snippet.babylonjs.com` | `Constants.SnippetUrl` (`packages/dev/core/src/Engines/constants.ts:987`), reached via `NodeRenderGraph.SnippetUrl` (`nodeRenderGraph.ts:51`). |
| Save | `XMLHttpRequest POST` to `NodeRenderGraph.SnippetUrl + "/" + renderGraph.snippetId?` (`propertyTabComponent.tsx:174`). |
| Load | `loadFromSnippet` prompts for an ID and calls `NodeRenderGraph.ParseFromSnippetAsync` (`nodeRenderGraph.ts:894`). |

## Gotchas

- **`@dev/gui` is path-aliased to a built artefact.** `vite.config.ts:10` resolves `gui` to `../../dev/gui/dist`. If `dist` is missing, dev-serve fails — build the GUI package first.
- **No `customSave` short-circuit.** Like the other editors, if `customSave` is supplied (`INodeEditorOptions.customSave`), the property tab will offer it as an extra save action alongside the snippet-server flow.
- **`autoFillExternalInputs` mirrored.** The editor reads `nodeRenderGraph.options.autoFillExternalInputs` (`nodeRenderGraphEditor.ts:68`) once at `Show`-time. Toggling the option on the runtime instance after launch is not picked up.
- **Dev shim.** `vite.config.ts:30` serves `/babylon.nodeRenderGraphEditor.js` that captures `Show(...)` arguments and fires `babylonNodeRenderGraphEditorReady`. `src/main.ts:18` defers dynamic import until then.
- **Popup window.** `CreatePopup("BABYLON.JS NODE RENDER GRAPH EDITOR", { width: 1000, height: 800 })` (`nodeRenderGraphEditor.ts:53`). Popup blockers will silently kill the editor.
- **Singletons.** `_CurrentState`, `_PopupWindow` are static (`nodeRenderGraphEditor.ts:31`); only one editor active per page.

## See also

- [../16-frame-graph/README.md](../16-frame-graph/README.md) — engine-side FrameGraph overview.
- [../16-frame-graph/core-concepts.md](../16-frame-graph/core-concepts.md) — `FrameGraph` ↔ `NodeRenderGraph` linkage.
