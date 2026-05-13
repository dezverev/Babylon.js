# Flow Graph Editor (FGE)

## What it is

A visual authoring environment for `FlowGraph` — Babylon's experimental scripting / KHR_interactivity runtime. For the engine-side runtime (coordinator, blocks, execution contexts, signal vs data ports), see [../30-flow-graph-and-smart-assets/README.md](../30-flow-graph-and-smart-assets/README.md) and its `flow-graph-overview.md`, `flow-graph-blocks.md`, `flow-graph-builtin-blocks.md`. Compared with the four node-graph editors (NME, NGE, NPE, NRGE) this tool ships substantially more functionality: a live scene preview, glTF (`KHR_interactivity` + `BABYLON_flow_graph`) import/export, an execution-state machine (Start / Pause / Stop / Reset / Step), breakpoints, debug visualisation, variables panel, smart groups, sticky notes, multi-graph coordinator support, and a Playwright e2e suite. Public entry: `FlowGraphEditor.Show({ flowGraph, ... })`.

## Key files

| File | Purpose |
|---|---|
| `packages/tools/flowGraphEditor/src/index.ts:1` | Re-exports `flowGraphEditor.ts`. |
| `packages/tools/flowGraphEditor/src/flowGraphEditor.ts:33` | `FlowGraphEditor.Show(options)`. |
| `packages/tools/flowGraphEditor/src/flowGraphEditor.ts:17` | `IFlowGraphEditorOptions`. |
| `packages/tools/flowGraphEditor/src/legacy/legacy.ts:1` | Mounts the class on `globalThis.BABYLON.FlowGraphEditor`. |
| `packages/tools/flowGraphEditor/src/main.ts:1` | Vite dev entry; defers dynamic import until `babylonFlowGraphEditorReady`. |
| `packages/tools/flowGraphEditor/src/globalState.ts:29` | Shared state. Holds an optional `coordinator` (multi-graph mode) and `_activeGraphIndex`. |
| `packages/tools/flowGraphEditor/src/graphEditor.tsx` | Root React component. |
| `packages/tools/flowGraphEditor/src/sceneContext.ts` | `SceneContext` — wraps the live scene (default scene, snippet-loaded playground scenes, dropped glTF files) so blocks can resolve mesh/animation references. |
| `packages/tools/flowGraphEditor/src/serializationTools.ts:15` | `Serialize` (line 77), `DeserializeAsync` (line 138), `InjectSavedContexts`, glTF import/export (`GLTF_EXTENSION_NAME = "BABYLON_flow_graph"`, line 315). |
| `packages/tools/flowGraphEditor/src/compositeTemplates.ts` | Multi-block palette templates (common patterns, animation, communication, glTF interactivity). |
| `packages/tools/flowGraphEditor/src/variableUtils.ts` | Variables panel logic (rename, delete, propagate to contexts). |
| `packages/tools/flowGraphEditor/src/components/propertyTab/propertyTabComponent.tsx:187` | `saveToSnippetServerAsync`. Line 242: `loadFromSnippetAsync`. |
| `packages/tools/flowGraphEditor/src/components/preview/scenePreviewComponent.tsx` | Scene preview pane (Playground snippet loader, drag-drop file). |
| `packages/tools/flowGraphEditor/src/components/help/helpContent.ts` | Help topics — kept in sync with `MANUAL.md` (see `MANUAL.md:3`). |
| `packages/tools/flowGraphEditor/src/components/howToUse/howToUseDialogComponent.tsx` | Generates copy-pasteable embed code for the user's flow graph. |
| `packages/tools/flowGraphEditor/MANUAL.md:1` | User-facing manual (UI, shortcuts, debug, validation, blocks). |
| `packages/tools/flowGraphEditor/vite.config.ts:1` | Dev-server config: port `1347`, dev shim, BABYLON externals. |
| `packages/tools/flowGraphEditor/package.json:1` | Build scripts, dependencies, e2e test scripts. |
| `packages/tools/flowGraphEditor/test/` | `playwright/` (e2e) and `unit/` test suites. |

## Public entry points

```ts
// packages/tools/flowGraphEditor/src/flowGraphEditor.ts:17
export interface IFlowGraphEditorOptions {
    /** The flow graph to edit */
    flowGraph: FlowGraph;
    /** Optional host scene (defaults to the flow graph's scene) */
    hostScene?: Scene;
    /** Optional host element to render the editor into (a popup is created if omitted) */
    hostElement?: HTMLElement;
    /** Optional custom save configuration with a label and async action */
    customSave?: { label: string; action: (data: string) => Promise<void> };
    /** Optional observable that provides data to load into the editor */
    customLoadObservable?: Observable<any>;
}

// packages/tools/flowGraphEditor/src/flowGraphEditor.ts:41
public static Show(options: IFlowGraphEditorOptions);
```

FGE-specific behaviour at `Show`-time:

- **Multi-graph mode.** If `options.flowGraph.coordinator` is set, FGE attaches to the coordinator and exposes every `coordinator.flowGraphs[i]` as a tab. The current graph is the index of the passed `flowGraph` within the coordinator's list (`flowGraphEditor.ts:67`).
- **Single-graph mode.** Otherwise the passed `flowGraph` is stored as `globalState.flowGraph` directly (`flowGraphEditor.ts:75`). The single-graph path is the simple fall-back.
- **`customLoadObservable` is awaited.** Unlike the other editors, FGE wraps the deserialize in `SerializationTools.DeserializeAsync` (`flowGraphEditor.ts:94`) because parsing now resolves async assets via `ParseFlowGraphAsync` (`packages/dev/core/src/FlowGraph/flowGraphParser`).

## Package metadata

| Field | Value | Citation |
|---|---|---|
| `name` | `@tools/flow-graph-editor` (private) | `package.json:2` |
| `main` / `module` / `types` | `dist/index.js` × 2, `dist/index.d.ts` | `package.json:8` |
| `dependencies` | `react`, `react-dom` (^18) | `package.json:22` |
| `devDependencies` | `@dev/core`, `@dev/shared-ui-components`, `@dev/build-tools`, `@tools/snippet-loader`, `split.js` | `package.json:26` |
| Scripts | adds `test:e2e` / `test:e2e:ui` (Playwright) on top of the standard set | `package.json:18` |
| `sideEffects` | `true` | `package.json:35` |

`split.js` powers the resizable split between the canvas and the right-hand property panel. `@tools/snippet-loader` is reused for fetching Playground scene snippets at runtime.

## How it builds

| Script | Action |
|---|---|
| `npm run serve` | `vite`, default port `1347` (`vite.config.ts:8`, env override `FGE_PORT`). |
| `npm run build` | `tsc -b tsconfig.build.json` → `dist/`. |
| `npm run build:declaration` | `build-tools -c pud --config ./config.json`. |
| `npm run build:deployment` | `vite build` UMD bundle. |
| `npm run postcompile` | `build-tools -c pa`. |
| `npm run test:e2e` | `playwright test -c ../../../playwright.config.ts --project=flowGraphEditor` (`package.json:18`). |

`vite.config.ts:12` declares CDN externals `{ "@dev/core": "BABYLON", core: "BABYLON", loaders: "BABYLON" }` and production externals `{ babylonjs: "BABYLON", "babylonjs-loaders": "BABYLON" }`. Same dev shim pattern as the other editors (`vite.config.ts:30` serves `/babylon.flowGraphEditor.js`).

## How it integrates with the engine

- **Edits:** `FlowGraph` from `packages/dev/core/src/FlowGraph/flowGraph.ts` (the runtime is annotated `@experimental` — see [../30-flow-graph-and-smart-assets/README.md](../30-flow-graph-and-smart-assets/README.md) line 10).
- **Coordinator awareness.** When the consumer passes a `FlowGraph` that belongs to a `FlowGraphCoordinator`, FGE attaches to the coordinator (`flowGraphEditor.ts:68`) and surfaces all sibling graphs as tabs. New graphs are added via `globalState.coordinator.createGraph()`.
- **Execution state machine.** The editor drives the runtime via `FlowGraphState` transitions (Stopped / Running / Paused / Breakpoint). UI controls in `components/graphControls/` wrap `flowGraph.start()`, `stop()`, `pause()`, `resume()` etc.
- **Scene preview.** FGE creates a default scene (camera + light + ground + box/sphere/cylinder; see `MANUAL.md:14`) so the user can author/test without supplying assets. Dropping a `.glb`/`.gltf`/`.babylon` file or entering a Playground snippet ID replaces the preview scene.
- **glTF round-trip.**
  - **Import:** drop a glTF with the `KHR_interactivity` extension and the flow graph is parsed into the editor. The custom `BABYLON_flow_graph` extension (`serializationTools.ts:315`) is also recognised — both produced by this editor and as a fallback for graphs that don't fit the public spec.
  - **Export:** `Export glTF (.glb)` writes the graph into the `BABYLON_flow_graph` extension; if `@dev/serializers` is available, the preview scene is exported alongside.
- **`ParseFlowGraphAsync`.** Deserialize calls `ParseFlowGraphAsync(graphData, { coordinator, pathConverter })` (`serializationTools.ts:168`). That parser is the same code path the runtime uses for snippet/file loads — the editor is just one consumer.
- **Validation.** `ValidateFlowGraphWithBlockList` from `core/FlowGraph/flowGraphValidator` (`globalState.ts:22`) drives both manual and live validation. UI toggle exposed in toolbar.
- **Block registration:** `RegisterToDisplayManagers`, `RegisterToPropertyTabManagers`, `RegisterTypeLedger` (`flowGraphEditor.ts:43`) — same shared ledgers as the other editors, with FGE-specific registrations in `graphSystem/`.
- **Shared UI:** `shared-ui-components/nodeGraphSystem/*`, `popupHelper.ts:9`.

## Snippet server

| Endpoint | Where |
|---|---|
| `https://snippet.babylonjs.com` | `Constants.SnippetUrl` (`packages/dev/core/src/Engines/constants.ts:987`). Imported via `import { Constants } from "core/Engines/constants"` in the editor. |
| Save (graph) | `POST {SnippetUrl}/{snippetId?}` from `propertyTabComponent.tsx:197`. Body: `{ payload: JSON.stringify({ flowGraph: json }), name: "", description: "", tags: "" }`. The returned `id` (plus `version` if non-zero) is stored as `globalState.flowGraphSnippetId` (`globalState.ts:878`), copied to the clipboard, and written to the URL hash. |
| Load (graph) | `GET {SnippetUrl}/{id.replace(/#/g, "/")}` from `propertyTabComponent.tsx:251`. Response's `jsonPayload.flowGraph` is passed to `SerializationTools.DeserializeAsync`. |
| Playground scene snippet | Loaded by `scenePreviewComponent.tsx` via `@tools/snippet-loader` to drive the preview against a real Babylon scene. |

The "How to Use" dialog (`howToUseDialogComponent.tsx`) generates code samples that fetch the graph via the snippet server URL and parse it with `ParseFlowGraphAsync(data, { coordinator })` from `@babylonjs/core/FlowGraph/flowGraphParser` — see `MANUAL.md:51`.

## How it differs from the four node-graph editors

| Capability | NME / NGE / NPE / NRGE | FGE |
|---|---|---|
| Block model | `nodeGraphSystem` ledgers | `nodeGraphSystem` ledgers (same shell) |
| Execution at edit time | None (preview is rendered, but no "run" / "step") | Full Start / Pause / Stop / Reset / Step state machine |
| Breakpoints | — | F9, with continue/step |
| Debug overlay | — | Block flash, port glow, animated flow dots |
| Multi-graph | — | Coordinator with tab bar |
| Scene preview | Per-tool mini-scene (material preview, mesh preview, particle preview) | Full Babylon scene with mesh/light/camera, drag-drop loaders, Playground snippet loader |
| Variables panel | — | Yes (per-context, rename propagates) |
| Smart groups (Ctrl+G) | — | Yes (auto-expose boundary ports) |
| Sticky notes (Ctrl+M) | — | Yes |
| glTF round-trip | — | `KHR_interactivity` + `BABYLON_flow_graph` extensions |
| Templates palette | — | `compositeTemplates.ts` — multi-block patterns |
| Toast notifications | — | `toast/` component, observable channel |
| E2E tests | — | Playwright suite in `test/playwright/` |

## Gotchas

- **`HelpTopics` must mirror `MANUAL.md`.** The first line of `MANUAL.md:3` literally instructs: "When updating the manual you must update the `HelpTopics` array in `helpContent.ts` to reflect the changes." `components/help/helpContent.ts` is the single source of truth for in-app help.
- **Coordinator hijack.** If `options.flowGraph.coordinator` exists, FGE switches to multi-graph mode and the `flowGraph` you passed becomes "just one of the tabs." The behavioural divergence is silent.
- **`disposeOnClose` is NOT a thing here.** Unlike NPE, FGE never disposes the user's `FlowGraph` on popup close. It only removes the editor; teardown of the graph is the consumer's responsibility.
- **Async deserialise.** `customLoadObservable` data is consumed via `SerializationTools.DeserializeAsync` (`serializationTools.ts:138`) — pass JSON, not a parse callback.
- **Time-scale persists across `Reset`.** From `MANUAL.md:146`: "The selected speed persists when the scene is reloaded via Reset."
- **Debug throttle.** Debug-mode visual updates are throttled to 100 ms per node (`MANUAL.md:183`). This is intentional — too many notifications kill the UI; the side effect is that very fast graph executions look "averaged out" in the overlay.
- **Pre-`Show` event capture.** `src/main.ts:15` checks `window.__viteFlowGraphEditorArgs` before subscribing to the event, because the CDN bootstrap may have fired `BABYLON.FlowGraphEditor.Show(...)` before the React entry loaded. Same pattern as the other editors but worth noting because FGE's startup is the slowest (more code).
- **Popup window.** `CreatePopup("BABYLON.JS FLOW GRAPH EDITOR", { width: 1000, height: 800 })` (`flowGraphEditor.ts:56`). Popup blockers will silently kill the editor.
- **Singletons.** `_CurrentState`, `_PopupWindow` are static (`flowGraphEditor.ts:34`); only one editor active per page.
- **`beforeunload` listener cleanup.** Unlike NME/NGE/NPE/NRGE, FGE removes its `beforeunload` listener when the popup closes (`flowGraphEditor.ts:120`). The earlier editors leak the listener but it's harmless on the inner popup window.

## See also

- [../30-flow-graph-and-smart-assets/README.md](../30-flow-graph-and-smart-assets/README.md) — engine-side overview.
- [../30-flow-graph-and-smart-assets/flow-graph-overview.md](../30-flow-graph-and-smart-assets/flow-graph-overview.md) — coordinator/graph/block hierarchy.
- [../30-flow-graph-and-smart-assets/flow-graph-blocks.md](../30-flow-graph-and-smart-assets/flow-graph-blocks.md) — block types.
- [../30-flow-graph-and-smart-assets/flow-graph-builtin-blocks.md](../30-flow-graph-and-smart-assets/flow-graph-builtin-blocks.md) — in-tree block catalog.
- `packages/tools/flowGraphEditor/MANUAL.md` — user manual.
