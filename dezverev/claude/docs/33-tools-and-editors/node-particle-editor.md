# Node Particle Editor (NPE)

## What it is

The editor-tool for `NodeParticleSystemSet` — Babylon's graph-authored particle pipeline. For the engine-side runtime (block model, build → `ParticleSystemSet` conversion, type ledger), see [../09-particles/node-particle-system.md](../09-particles/node-particle-system.md). This document covers only the React-based editor that ships under `packages/tools/nodeParticleEditor/`. Hosted at `https://npe.babylonjs.com`. Public surface is `NodeParticleEditor.Show({ nodeParticleSet, hostScene, ... })`.

## Key files

| File | Purpose |
|---|---|
| `packages/tools/nodeParticleEditor/src/index.ts:1` | Re-exports `nodeParticleEditor.ts`. |
| `packages/tools/nodeParticleEditor/src/nodeParticleEditor.ts:32` | `NodeParticleEditor.Show(options)`. |
| `packages/tools/nodeParticleEditor/src/nodeParticleEditor.ts:18` | `INodeEditorOptions`. |
| `packages/tools/nodeParticleEditor/src/legacy/legacy.ts:1` | Mounts the class on `globalThis.BABYLON.NodeParticleEditor`. |
| `packages/tools/nodeParticleEditor/src/main.ts:1` | Vite dev entry; defers dynamic import until `babylonNodeParticleEditorReady`. |
| `packages/tools/nodeParticleEditor/src/globalState.ts` | Shared state (host scene, particle set, observables). |
| `packages/tools/nodeParticleEditor/src/graphEditor.tsx` | Root React component composing palette / canvas / preview / property tab / log. |
| `packages/tools/nodeParticleEditor/src/serializationTools.ts:7` | `Serialize` / `Deserialize` / `AddFrameToParticleSystemSet`. |
| `packages/tools/nodeParticleEditor/src/components/propertyTab/propertyTabComponent.tsx:133` | Snippet-server save and load. |
| `packages/tools/nodeParticleEditor/src/components/preview/` | Live particle preview (separate scene + render loop). |
| `packages/tools/nodeParticleEditor/vite.config.ts:1` | Dev server config: port `1345`, dev shim, BABYLON externals. |
| `packages/tools/nodeParticleEditor/package.json:1` | Build scripts and dependencies. |
| `packages/tools/nodeParticleEditor/README.md:1` | One-page user intro. |

## Public entry points

```ts
// packages/tools/nodeParticleEditor/src/nodeParticleEditor.ts:18
export interface INodeEditorOptions {
    nodeParticleSet: NodeParticleSystemSet;
    hostScene: Scene;
    hostElement?: HTMLElement;
    customSave?: { label: string; action: (data: string) => Promise<void> };
    customLoadObservable?: Observable<any>;
    backgroundColor?: Color4;
    /** If true, the node particle system set will be disposed when the editor is closed (default: true) */
    disposeOnClose?: boolean;
}

// packages/tools/nodeParticleEditor/src/nodeParticleEditor.ts:40
public static Show(options: INodeEditorOptions);
```

Notable differences from NME / NGE:

- `hostScene` is **required** (`nodeParticleEditor.ts:20`). The editor needs a scene to host both the source particle set and its preview side.
- `disposeOnClose` defaults to `true` (`nodeParticleEditor.ts:70`). When the popup closes, the particle set is disposed unless the consumer opts out.

The engine class `NodeParticleSystemSet` exposes `static EditorURL` (`packages/dev/core/src/Particles/Node/nodeParticleSystemSet.ts:54`) and `static SnippetUrl` (`nodeParticleSystemSet.ts:57`).

## Package metadata

| Field | Value | Citation |
|---|---|---|
| `name` | `@tools/node-particle-editor` (private) | `package.json:2` |
| `main` / `module` / `types` | `dist/index.js` × 2, `dist/index.d.ts` | `package.json:8` |
| `dependencies` | `react`, `react-dom` (^18) | `package.json:20` |
| `devDependencies` | `@dev/core`, `@dev/serializers`, `@dev/materials`, `@dev/shared-ui-components`, `@dev/build-tools`, `dagre` | `package.json:24` |
| `sideEffects` | `true` | `package.json:35` |

The `@dev/serializers` and `@dev/materials` dev deps mirror NGE — particle previews can use standard/PBR materials and serialise via the same path.

## How it builds

| Script | Action |
|---|---|
| `npm run serve` | `vite`, default port `1345` (`vite.config.ts:8`, env override `NPE_PORT`). |
| `npm run build` | `tsc -b tsconfig.build.json` → `dist/`. |
| `npm run build:declaration` | `build-tools -c pud --config ./config.json`. |
| `npm run build:deployment` | `vite build` UMD bundle. |
| `npm run postcompile` | `build-tools -c pa`. |

`vite.config.ts:12` declares CDN externals `{ "@dev/core": "BABYLON", core: "BABYLON", loaders: "BABYLON", materials: "BABYLON" }` and production externals `{ babylonjs: "BABYLON", "babylonjs-loaders": "BABYLON", "babylonjs-materials": "BABYLON" }`. Compared with NGE, NPE does **not** include `serializers` in `productionExternals` despite having it as a devDependency — that asymmetry matters only when self-hosting.

## How it integrates with the engine

- **Edits:** `NodeParticleSystemSet` from `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.ts`. Engine runtime details — block catalog, build state, conversion from classic `ParticleSystem` via `nodeParticleSystemSet.helper.ts`, default block layouts — live in [../09-particles/node-particle-system.md](../09-particles/node-particle-system.md). The editor reuses that runtime verbatim; it adds only the UI layer.
- **Block registration:** `RegisterToDisplayManagers`, `RegisterToPropertyTabManagers`, `RegisterTypeLedger` (`nodeParticleEditor.ts:42`) populate the same shared ledgers used by every node graph editor.
- **Build trigger:** `globalState.onBuildRequiredObservable` (used in `nodeParticleEditor.ts:86`) fires the runtime `nodeParticleSet.buildAsync(...)` which compiles the graph into a `ParticleSystemSet`.
- **Preview:** A separate `Scene` runs in the preview panel — same architectural pattern as NME's preview manager — driven by the host scene the consumer supplied.
- **Shared UI:** `shared-ui-components/nodeGraphSystem/*`, `popupHelper.ts:9`.

## Snippet server

| Endpoint | Where |
|---|---|
| `https://snippet.babylonjs.com` | `Constants.SnippetUrl` (`packages/dev/core/src/Engines/constants.ts:987`), reached via `NodeParticleSystemSet.SnippetUrl` (`nodeParticleSystemSet.ts:57`). |
| Save | `XMLHttpRequest POST` to `NodeParticleSystemSet.SnippetUrl + "/" + nodeParticleSet.snippetId?` (`propertyTabComponent.tsx:177`). |
| Load | `loadFromSnippet` prompts for an ID, then `NodeParticleSystemSet.ParseFromSnippetAsync` (`nodeParticleSystemSet.ts:658`) fetches and parses. |

## Gotchas

- **`disposeOnClose` defaults to `true`** (`nodeParticleEditor.ts:70`). If you pass an in-use particle set without explicitly setting `disposeOnClose: false`, closing the popup will dispose it.
- **Required `hostScene`.** Unlike NME (which derives its scene from the material) and NGE (where `hostScene` is optional), NPE requires it (`nodeParticleEditor.ts:20`).
- **Dev shim.** `vite.config.ts:30` serves `/babylon.nodeParticleEditor.js` that captures `Show(...)` arguments into `window.__viteNodeParticleEditorArgs` and fires `babylonNodeParticleEditorReady`. `src/main.ts:18` waits for the event before dynamically importing the editor — same rationale as NME/NGE (`babylonDevExternalsPlugin` requires `window.BABYLON` to be populated first).
- **Plugin name typo.** `vite.config.ts:30` names the plugin `"node-particle-editor-dev-shim"` but its `productionExternals` does NOT include `serializers`, while `package.json` lists it as a dev dependency. Either harmless or a latent bug if a self-hosted production build pulls serializers into the bundle.
- **Popup window.** `CreatePopup("BABYLON.JS NODE PARTICLE EDITOR", { width: 1000, height: 800 })` (`nodeParticleEditor.ts:55`). Popup blockers will silently kill the editor.
- **Singletons.** `_CurrentState`, `_PopupWindow` are static (`nodeParticleEditor.ts:33`); only one editor active per page.

## See also

- [../09-particles/node-particle-system.md](../09-particles/node-particle-system.md) — engine-side runtime, block model, conversion helpers.
- `dezverev/codex/node-particle-editor-docs/` — older, deeper Codex pass on the editor + runtime if you need block-by-block detail.
