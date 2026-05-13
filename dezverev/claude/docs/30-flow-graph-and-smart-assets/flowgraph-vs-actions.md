# Flow Graph vs ActionManager

Both subsystems do "respond to scene events." The differences matter when choosing one for a project.

## Side by side

| Aspect | `ActionManager` (older) | `FlowGraph` (newer) |
|---|---|---|
| Status | Stable, will remain | Experimental, evolving |
| Authoring | Code: trigger + action chain | Visual editor (Inspector v2) + JSON |
| Triggers | Pick, key, intersection, ~12 total | Pick, pointer, keyboard, sound, physics, scene tick, custom |
| Actions | ExecuteCode, Interpolate, SetProperty, PlayAnim, ~10 total | All of those plus math, logic, control flow, async, custom blocks |
| Data flow | None — actions are imperative chains | Typed data graph alongside signal graph |
| Branching | `Condition` on individual actions | Native `Branch`, `Switch`, `For`, `While` blocks |
| Math | None | Comprehensive (arithmetic, trig, vector, matrix, quaternion) |
| Sub-graphs | None | Yes |
| Async | None natively | `FlowGraphAsyncExecutionBlock` |
| Serialization | `.babylon` JSON, attached to mesh/scene | Standalone JSON; glTF KHR_interactivity import |
| Per-instance state | Per ActionManager | Per `FlowGraphContext` |
| Inspector integration | View only | Full graph editor |

## When to pick `ActionManager`

- A handful of triggers, all "on event → do thing" with no branching.
- You're writing code anyway; visual editing isn't a win.
- You ship to environments where Flow Graph's experimental status concerns you.

Example: a door that opens on pointer-down.

```ts
import { ActionManager, ExecuteCodeAction } from "@babylonjs/core/Actions";

door.actionManager = new ActionManager(scene);
door.actionManager.registerAction(
    new ExecuteCodeAction(ActionManager.OnPickTrigger, () => door.openAnimation.play()),
);
```

Done. 4 lines, no graph, no coordinator.

## When to pick `FlowGraph`

- **Content is authored by non-programmers** in a visual editor.
- You need control flow (if/while/sub-graphs) inside the trigger-action layer.
- You're importing glTF KHR_interactivity (no choice; that spec maps to Flow Graph).
- You need typed data flowing through the response chain (read mesh position → math → set another property).
- You want graph instancing (one definition, many NPCs each with their own context).

Example: a puzzle whose state advances through 3 phases, triggered by different keys, with cooldowns:

```ts
// Programmatically this would be hundreds of lines of state machine code.
// In FlowGraph: ~15 blocks, all visually editable in the Inspector.
```

## Translating ActionManager to Flow Graph

| ActionManager | Flow Graph equivalent |
|---|---|
| `OnPickTrigger` | `FlowGraphMeshPickEventBlock` |
| `OnLeftPickTrigger` | `FlowGraphPointerDownEventBlock` with filter on button |
| `OnPointerOverTrigger` | `FlowGraphPointerOverEventBlock` |
| `OnPointerOutTrigger` | `FlowGraphPointerOutEventBlock` |
| `OnKeyDownTrigger` | `FlowGraphKeyDownEventBlock` |
| `OnKeyUpTrigger` | `FlowGraphKeyUpEventBlock` |
| `OnEveryFrameTrigger` | `FlowGraphSceneTickEventBlock` |
| `OnIntersectionEnterTrigger` | (no direct equivalent; use physics collision or write a custom event block) |
| `ExecuteCodeAction` | Custom `FlowGraphExecutionBlock` |
| `InterpolateValueAction` | `FlowGraphAnimateToBlock` |
| `IncrementValueAction` | Add op data block → `FlowGraphSetPropertyBlock` |
| `SetValueAction` | `FlowGraphSetPropertyBlock` |
| `PlayAnimationAction` | `FlowGraphPlayAnimationBlock` |
| `StopAnimationAction` | `FlowGraphStopAnimationBlock` |
| `CombineAction` | `FlowGraphSequenceBlock` for ordered fan-out |
| `then()` chain | Wire `out` signal to next block's `in` |
| `Condition` | `FlowGraphBranchBlock` |

## Can both coexist?

Yes. They don't interact. A scene can have an `ActionManager` on some meshes and a `FlowGraph` running globally. They subscribe to the same scene observables but don't see each other.

## Performance

ActionManager is lighter: no graph coordinator, no per-frame block update machinery, just direct observable subscriptions. For trigger-action use cases without control flow, prefer it.

Flow Graph has overhead per running graph (~negligible per block at idle). Once you have data pull-resolution chains and signal propagation in a hot frame block, it can show up — `captureFrameTime` will tell you.

## glTF KHR_interactivity is Flow-Graph-only

If your glTF asset contains a `KHR_interactivity` extension, the loader builds a `FlowGraph` from it. No equivalent path exists for `ActionManager`. This single fact often forces the choice: if your art pipeline emits interactivity, Flow Graph wins.
