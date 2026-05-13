# Node Geometry Editor (NGE)

## What it is

A visual graph editor for `NodeGeometry` — Babylon's procedural-mesh node graph. The tool is a sibling of the Node Material Editor: same React shell, same shared `nodeGraphSystem` canvas, same popup-mounting pattern, but it edits `NodeGeometry` instances from `packages/dev/core/src/Meshes/Node/nodeGeometry.ts`. Hosted publicly at `https://nge.babylonjs.com`. Public surface is one static method: `NodeGeometryEditor.Show({ nodeGeometry, hostScene?, hostMesh?, ... })`.

## Key files

| File | Purpose |
|---|---|
| `packages/tools/nodeGeometryEditor/src/index.ts:1` | Re-exports `nodeGeometryEditor.ts`. |
| `packages/tools/nodeGeometryEditor/src/nodeGeometryEditor.ts:32` | `NodeGeometryEditor.Show(options)` — the only public method. |
| `packages/tools/nodeGeometryEditor/src/nodeGeometryEditor.ts:19` | `INodeEditorOptions` shape. |
| `packages/tools/nodeGeometryEditor/src/legacy/legacy.ts:1` | Bolts `NodeGeometryEditor` onto `globalThis.BABYLON.NodeGeometryEditor`. |
| `packages/tools/nodeGeometryEditor/src/main.ts:1` | Vite dev entry; defers dynamic import until `babylonNodeGeometryEditorReady`. |
| `packages/tools/nodeGeometryEditor/src/globalState.ts` | Shared editor state. |
| `packages/tools/nodeGeometryEditor/src/graphEditor.tsx` | Root React component. |
| `packages/tools/nodeGeometryEditor/src/serializationTools.ts:7` | `Serialize` / `Deserialize` / `AddFrameToGeometry`. |
| `packages/tools/nodeGeometryEditor/src/components/propertyTab/propertyTabComponent.tsx:134` | `saveToSnippetServer` and `loadFromSnippet`. |
| `packages/tools/nodeGeometryEditor/vite.config.ts:1` | Dev-server config: port `1343`, dev shim, BABYLON externals. |
| `packages/tools/nodeGeometryEditor/package.json:1` | Scripts and dependencies (note `@dev/serializers`, `@dev/materials`). |
| `packages/tools/nodeGeometryEditor/README.md:1` | One-page user intro. |

## Public entry points

```ts
// packages/tools/nodeGeometryEditor/src/nodeGeometryEditor.ts:19
export interface INodeEditorOptions {
    nodeGeometry: NodeGeometry;
    hostScene?: Scene;
    hostMesh?: Mesh;
    hostElement?: HTMLElement;
    customSave?: { label: string; action: (data: string) => Promise<void> };
    customLoadObservable?: Observable<any>;
    backgroundColor?: Color4;
}

// packages/tools/nodeGeometryEditor/src/nodeGeometryEditor.ts:40
public static Show(options: INodeEditorOptions);
```

`hostMesh` is unique to this editor: if supplied, the editor wires a `resyncHandler` (`nodeGeometryEditor.ts:96`) that calls `nodeGeometry.build()` followed by `nodeGeometry.updateMesh(hostMesh)` so the graph drives a live mesh in the host scene. Without `hostMesh`, the in-editor preview is the only feedback.

The engine class `NodeGeometry` exposes `static EditorURL` (`packages/dev/core/src/Meshes/Node/nodeGeometry.ts:53`) for the CDN-fetch path and `static SnippetUrl` (`nodeGeometry.ts:56`) for snippet I/O.

## Package metadata

| Field | Value | Citation |
|---|---|---|
| `name` | `@tools/node-geometry-editor` (private) | `package.json:2` |
| `main` / `module` / `types` | `dist/index.js` × 2, `dist/index.d.ts` | `package.json:8` |
| `dependencies` | `react`, `react-dom` (^18) | `package.json:20` |
| `devDependencies` | `@dev/core`, `@dev/serializers`, `@dev/materials`, `@dev/shared-ui-components`, `@dev/build-tools`, `dagre` | `package.json:24` |
| `sideEffects` | `true` | `package.json:35` |

Unlike the Node Material Editor, NGE depends on `@dev/materials` and `@dev/serializers` because procedural geometry frequently needs to be exported (e.g. to glTF) and previewed with the standard material library.

## How it builds

| Script | Action |
|---|---|
| `npm run serve` | `vite`, default port `1343` (`vite.config.ts:8`, env override `NGE_PORT`). |
| `npm run build` | `tsc -b tsconfig.build.json` → `dist/`. |
| `npm run build:declaration` | `build-tools -c pud --config ./config.json`. |
| `npm run build:deployment` | `vite build` (UMD with `babylonjs`, `babylonjs-loaders`, `babylonjs-materials`, `babylonjs-serializers` externalised; `vite.config.ts:19`). |
| `npm run postcompile` | `build-tools -c pa`. |

Externals declared in `vite.config.ts`:

```ts
cdnExternals: { "@dev/core": "BABYLON", core: "BABYLON", loaders: "BABYLON", materials: "BABYLON", serializers: "BABYLON" }
productionExternals: { babylonjs: "BABYLON", "babylonjs-loaders": "BABYLON", "babylonjs-materials": "BABYLON", "babylonjs-serializers": "BABYLON" }
```

## How it integrates with the engine

- **Edits:** `NodeGeometry` from `packages/dev/core/src/Meshes/Node/nodeGeometry.ts`. The engine class is documented alongside other procedural-mesh paths in [../05-meshes-and-geometry/](../05-meshes-and-geometry/) (see `csg-and-procedural.md`). At time of writing there is no standalone `node-geometry.md` in that section.
- **Output target:** unlike `NodeMaterial` which compiles to shaders, `NodeGeometry` compiles to `VertexData` which is then applied to a `Mesh` via `updateMesh(...)`.
- **Block registration:** `RegisterToDisplayManagers`, `RegisterToPropertyTabManagers`, `RegisterTypeLedger` (`nodeGeometryEditor.ts:42`) populate the same three shared `nodeGraphSystem` ledgers used by NME.
- **Serialization:** `SerializationTools.Serialize` (`serializationTools.ts:30`) calls `geometry.editorData.locations = [...]` then `geometry.serialize(selectedBlocks)`. `Deserialize` (`serializationTools.ts:40`) calls `nodeGeometry.parseSerializedObject(...)`.
- **Shared UI:** `shared-ui-components/nodeGraphSystem/*` plus `popupHelper.ts:9`.

## Snippet server

| Endpoint | Where |
|---|---|
| `https://snippet.babylonjs.com` | `Constants.SnippetUrl` (`packages/dev/core/src/Engines/constants.ts:987`), reached via `NodeGeometry.SnippetUrl` (`nodeGeometry.ts:56`). |
| Save | `XMLHttpRequest POST` to `NodeGeometry.SnippetUrl + "/" + geometry.snippetId?` (`propertyTabComponent.tsx:178`). On success the new ID is copied to clipboard. |
| Load | `loadFromSnippet` prompts for an ID and calls `NodeGeometry.ParseFromSnippetAsync` (snippet URL: `https://nge.babylonjs.com#<id>`). |

## Gotchas

- **`hostMesh` resync runs on every build.** If the host mesh is huge, the resync overhead becomes visible. Drop `hostMesh` to use the in-editor preview only.
- **Same dev-shim pattern as NME.** `vite.config.ts:30` serves a synthetic `/babylon.nodeGeometryEditor.js` that captures `Show(...)` args and fires `babylonNodeGeometryEditorReady`. `src/main.ts:18` waits for the event before dynamically importing the editor module — necessary so `core/...` imports rewritten to `window.BABYLON` accesses see a populated global.
- **Materials + serializers in scope.** Importing `@dev/materials` and `@dev/serializers` pulls more code into the bundle. Production builds rely on `productionExternals` to alias them to `BABYLON.*` globals — if you self-host, also self-host `babylonjs-materials` and `babylonjs-serializers`.
- **Popup window.** Same `CreatePopup("BABYLON.JS NODE GEOMETRY EDITOR", { width: 1000, height: 800 })` flow as NME (`nodeGeometryEditor.ts:55`). Popup blockers will silently kill the editor.
- **Singletons.** `_CurrentState`, `_PopupWindow` are static (`nodeGeometryEditor.ts:33`); only one editor active per page.
