# Flow Graph & Smart Assets

Two relatively new subsystems that often appear together because both came in as part of Babylon's push for data-driven authoring and glTF interactivity.

| Subsystem | Purpose | Key files |
|---|---|---|
| **Flow Graph** | Node-graph visual scripting for scene logic | `packages/dev/core/src/FlowGraph/flowGraph.ts:88`, `flowGraphCoordinator.ts`, `flowGraphBlock.ts` |
| **Smart Assets** | Scene-level registry of asset URLs that can be resolved lazily | `packages/dev/core/src/SmartAssets/smartAssetManager.ts` |

Both are experimental — the `FlowGraph` class is explicitly annotated `@experimental` in source (`flowGraph.ts:86`). Treat APIs as subject to change between versions, but the architectural shape is settled.

## Reading order

1. **[flow-graph-overview.md](flow-graph-overview.md)** — coordinator → graph → block hierarchy, lifecycle
2. **[flow-graph-blocks.md](flow-graph-blocks.md)** — block types (event, execution, data); connections (signal vs data)
3. **[flow-graph-builtin-blocks.md](flow-graph-builtin-blocks.md)** — catalog of in-tree blocks (math, logic, events, mesh, audio, animation)
4. **[flow-graph-execution-model.md](flow-graph-execution-model.md)** — signal flow, data pull, sub-graphs
5. **[flow-graph-serialization.md](flow-graph-serialization.md)** — JSON parse/serialize, glTF KHR_interactivity interop
6. **[smart-assets-overview.md](smart-assets-overview.md)** — registry, URL resolution, reload sources
7. **[smart-assets-api.md](smart-assets-api.md)** — module functions, manager state, observables
8. **[flowgraph-vs-actions.md](flowgraph-vs-actions.md)** — when to use FlowGraph vs ActionManager

## Flow Graph quick taste

```ts
import { FlowGraphCoordinator } from "@babylonjs/core/FlowGraph";

const coordinator = new FlowGraphCoordinator({ scene });
const graph = coordinator.createGraph();

const onPointerDown = graph.createEventBlock(FlowGraphBlockNames.MeshPickEvent, { targetMesh: ball });
const playSound    = graph.createExecutionBlock(FlowGraphBlockNames.PlayAudio, { sound: clickSound });

onPointerDown.signalOutputs.out.connectTo(playSound.signalInputs.in);
graph.start();
```

In source-of-truth form: build a graph, wire event-block outputs to execution-block inputs, call `start()`. The coordinator subscribes to scene events and routes them to the registered event blocks.

## Smart Assets quick taste

```ts
import { GetSmartAssetManager, RegisterSmartAssetUrl, LoadSmartAssetAsync } from "@babylonjs/core/SmartAssets";

const mgr = GetSmartAssetManager(scene);
RegisterSmartAssetUrl(mgr, "playerModel", "/cdn/models/player.glb");
const container = await LoadSmartAssetAsync(mgr, "playerModel");
container.addAllToScene();
```

Smart Assets is intentionally **module functions, not class methods** — see `smartAssetManager.ts:30` — so you can tree-shake away the operations you don't use.

## How they relate

The Flow Graph **runtime** doesn't depend on Smart Assets. But the **glTF interactivity** import path (KHR_interactivity extension) does: incoming graphs reference assets by key, which the loader resolves through the scene's Smart Asset registry. If you load a glTF that uses interactivity, expect both subsystems in play.

For hand-authored runtime graphs in TypeScript, you only need Flow Graph.

## When to use Flow Graph

| Use case | Pick |
|---|---|
| Designer-authored level scripting | Flow Graph (visual editing in Inspector) |
| One-off "play this sound on pick" | `ActionManager` (lighter) |
| Complex chained game logic in code | Plain TypeScript callbacks |
| Imported from glTF (KHR_interactivity) | Flow Graph (it's the spec target) |

`ActionManager` is older, simpler, and sufficient for trigger-action pairs. Flow Graph adds: typed data flow, branching, math/logic, sub-graphs, async sequencing — but at higher complexity. See [flowgraph-vs-actions.md](flowgraph-vs-actions.md).
