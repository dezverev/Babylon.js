# Flow Graph overview

A `FlowGraph` is a directed graph of blocks that fire and pass data in response to scene events. Three layers wrap each other:

```
+-- FlowGraphCoordinator (one per scene) --+
|                                          |
| +--- FlowGraph (one or many) ---+        |
| |                               |        |
| | +-- FlowGraphContext --+      |        |
| | |  variables           |      |        |
| | |  asset references    |      |        |
| | +----------------------+      |        |
| |                               |        |
| | _allBlocks[] : FlowGraphBlock |        |
| | _eventBlocks[type] : []       |        |
| +-------------------------------+        |
+------------------------------------------+
```

## Files

- `packages/dev/core/src/FlowGraph/flowGraphCoordinator.ts` — `FlowGraphCoordinator`
- `packages/dev/core/src/FlowGraph/flowGraph.ts:88` — `FlowGraph`
- `packages/dev/core/src/FlowGraph/flowGraphContext.ts` — `FlowGraphContext`
- `packages/dev/core/src/FlowGraph/flowGraphBlock.ts` — `FlowGraphBlock` base
- `packages/dev/core/src/FlowGraph/flowGraphExecutionBlock.ts` — `FlowGraphExecutionBlock`
- `packages/dev/core/src/FlowGraph/flowGraphEventBlock.ts` — `FlowGraphEventBlock`
- `packages/dev/core/src/FlowGraph/flowGraphSceneEventCoordinator.ts` — bridges scene observables to graphs

## FlowGraphCoordinator

The top-level owner. One per scene, attached to `scene.metadata.flowGraphs` or similar (see source). Holds zero or more `FlowGraph` instances and the global `parser` / `validator` utilities.

```ts
const coordinator = new FlowGraphCoordinator({ scene });
const graph = coordinator.createGraph();      // empty FlowGraph
coordinator.start();                          // starts all graphs
coordinator.stop();                           // stops all graphs
coordinator.dispose();                        // removes from scene
```

## FlowGraph

Owns a list of blocks (`_allBlocks`) and a per-event-type bucket of event blocks (`_eventBlocks`). Each graph has at least one `FlowGraphContext` — the runtime variable scope. Multiple contexts let you instantiate the same graph against different sets of objects (e.g. one graph definition, one context per NPC).

State enum:

```ts
enum FlowGraphState {
    Stopped,
    Started,
}
```

Lifecycle:

```ts
graph.start();    // initializes all event blocks, subscribes to scene events
graph.stop();     // unsubscribes, halts in-flight execution
```

Event blocks supported (`flowGraph.ts:104–118`):

| `FlowGraphEventType` | Trigger |
|---|---|
| `SceneReady` | Once when the scene is ready |
| `SceneDispose` | When `scene.dispose()` is called |
| `SceneBeforeRender` | Every frame before render |
| `SceneAfterRender` | Every frame after render |
| `MeshPick` | Pointer pick on a specific mesh |
| `PointerDown` | Any pointer-down event |
| `PointerUp` | Any pointer-up event |
| `PointerMove` | Pointer move |
| `PointerOver` | Pointer enters a mesh |
| `PointerOut` | Pointer leaves a mesh |
| `KeyDown` | Keyboard key pressed (added in recent commit) |
| `KeyUp` | Keyboard key released (added in recent commit) |
| `NoTrigger` | Manual / programmatic only |

## FlowGraphContext

The runtime scope. Holds variables, asset references, and per-execution path state. One context is created with each graph; you can add more for parallel instantiation:

```ts
const ctx = graph.createContext();
ctx.setVariable("hp", 100);
const hp = ctx.getVariable<number>("hp");
```

Asset references go through the context's `IFlowGraphAssetsContext`:

```ts
ctx.assetsContext.getAsset(...);   // resolves a typed asset reference
```

## FlowGraphSceneEventCoordinator

The bridge between scene-level observables (pointer, keyboard, physics collisions, render tick) and the graph's event blocks. You usually don't interact with it directly — `graph.start()` wires it up. Inspect `graph.sceneEventCoordinator` to see currently-pressed keys, for example, which the `KeyDown` / `KeyUp` event blocks consume.

## Building a graph

There are two paths:

### Programmatic

```ts
import { FlowGraphMeshPickEventBlock } from "@babylonjs/core/FlowGraph/Blocks/Event/flowGraphMeshPickEventBlock";
import { FlowGraphPlayAnimationBlock } from "@babylonjs/core/FlowGraph/Blocks/Execution/Animation/flowGraphPlayAnimationBlock";

const pick = new FlowGraphMeshPickEventBlock({ name: "onPick" });
pick.config.targetMesh.setValue(mesh, graph._executionContexts[0]);

const play = new FlowGraphPlayAnimationBlock({ name: "playWalk" });
play.config.animation.setValue(walkAnim, graph._executionContexts[0]);

graph.addBlock(pick);
graph.addBlock(play);

pick.signalOutputs.out.connectTo(play.signalInputs.in);
graph.start();
```

### Serialized JSON

```ts
import { FlowGraphParser } from "@babylonjs/core/FlowGraph";

const json = { /* serialized graph */ };
const parser = new FlowGraphParser(coordinator);
const graph = parser.parse(json);
graph.start();
```

Authored most often via the Inspector v2 Flow Graph editor or by the glTF KHR_interactivity loader.

## Multiple graphs per scene

A scene can have any number of graphs running concurrently. Use this to:

- Separate UI logic from gameplay logic in different graphs.
- Hot-swap a graph at runtime (`coordinator.removeGraph(g); coordinator.addGraph(newG); newG.start()`).
- Run designer-authored content alongside engine-driven gameplay.

## Cleanup

```ts
graph.stop();
coordinator.removeGraph(graph);
graph.dispose();   // disposes all blocks and contexts
```

Always stop a graph before disposing — running blocks may hold scene observables that need to be removed.
