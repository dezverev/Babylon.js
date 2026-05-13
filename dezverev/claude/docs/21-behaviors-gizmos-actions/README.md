# 21 – Behaviors, Gizmos, and Actions

This module documents the three interactive-overlay subsystems that Babylon.js layers on top of nodes, meshes, and the scene. They are independent but cooperate (gizmos use behaviors internally, behaviors emit observable events that you can wire into actions, and Flow Graph blocks can act as drop-in replacements for the entire stack at scripting level).

## Subsystems at a glance

| Subsystem | Source root | Attached to | Lifecycle owner | Purpose |
|-----------|-------------|-------------|-----------------|---------|
| **Behaviors** | `packages/dev/core/src/Behaviors/` | `Node`-derived host that implements `IBehaviorAware<T>` (cameras, meshes, transform nodes) | The host node — `addBehavior`/`removeBehavior` calls `behavior.attach()` / `behavior.detach()` | Reusable, encapsulated "componentized" behavior (drag, follow camera, auto-rotate, fade in/out, surface snap, …) |
| **Gizmos** | `packages/dev/core/src/Gizmos/` | An `AbstractMesh` (via `attachedMesh`) or any `Node` (via `attachedNode`) | A `UtilityLayerRenderer` (their own utility scene rendered on top) | Editor-style 3D handles for translate/rotate/scale, visualisation of lights and cameras, bounding box manipulation |
| **Actions** | `packages/dev/core/src/Actions/` | An `AbstractMesh.actionManager` or `Scene.actionManager` | The mesh/scene owning the `ActionManager` | Declarative event-driven scripting: "on pick, increment a value", "on key down, play animation", "on every frame, check a predicate" |

### Boundaries and how they cooperate

- A **behavior** has no concept of triggers; it is a long-lived plugin that hooks into observables (`scene.onBeforeRenderObservable`, `scene.onPointerObservable`, …) the moment it is attached. The interface (`Behavior<T>`) is intentionally minimal: `name`, `init()`, `attach(target)`, `detach()`, `attachedNode`.
- A **gizmo** is a renderable + interactive helper. Every transform gizmo (`AxisDragGizmo`, `PlaneRotationGizmo`, `AxisScaleGizmo`, …) internally instantiates a `PointerDragBehavior` to capture mouse/touch interactions, then writes back to the attached node's transform. So gizmos *consume* behaviors but expose their own higher-level events (`onDragStartObservable`, `onSnapObservable`, …).
- An **action** is the simplest unit: a typed object (`IAction`) that lives inside an `AbstractActionManager` and is executed when the manager's `processTrigger(trigger, evt)` is called. The mesh/scene's pointer/keyboard pipeline calls `processTrigger` for built-in triggers, and you can call it manually for custom workflows. Actions can be chained with `then(...)` and grouped in parallel with `CombineAction`.

### Comparison with Flow Graph

Flow Graph (added in 8.x, see `packages/dev/core/src/FlowGraph/`) is a graph-based scripting system that overlaps with actions and some behaviors:

- **Actions** are imperative-friendly TypeScript objects. They are small, fast, and serialize cleanly (each `Action` has a `serialize(parent)` / `RegisterClass(...)` pair, see `directActions.ts:571-582`). They are perfect for static event wiring and are still the recommended path for content that ships via `.babylon`/`scene.actionManager` serialization.
- **Flow Graph** can model the same triggers (`FlowGraphMeshPickEventBlock`, the new `FlowGraphKeyDownEventBlock`, …) plus arbitrary computation, async timers, animation control, etc. It is graph-editable in the Inspector and is the long-term successor for visual scripting.
- **Behaviors** are out of scope of Flow Graph: they are reusable C++-style "monobehaviours" that hold their own internal state machines (e.g. `BouncingBehavior._radiusBounceTransition`). Flow Graph can drive *parameters* of behaviors (e.g. setting `framingBehavior.framingTime`), but cannot replace them.

In other words: **behaviors = stateful plugins**, **gizmos = editor handles**, **actions = lightweight triggers**, **flow graph = visual scripting that consumes/replaces actions**.

## Files in this module

| File | Topic |
|------|-------|
| [`behaviors-core.md`](./behaviors-core.md) | `Behavior<T>` and `IBehaviorAware<T>`; `Node.addBehavior` / `removeBehavior` / `getBehaviorByName`; lifecycle and dispose patterns |
| [`camera-behaviors.md`](./camera-behaviors.md) | `AutoRotationBehavior`, `BouncingBehavior`, `FramingBehavior` (and notes on `GeospatialClippingBehavior` / `InterpolatingBehavior`) |
| [`mesh-behaviors.md`](./mesh-behaviors.md) | `PointerDragBehavior`, `SixDofDragBehavior`, `MultiPointerScaleBehavior`, `AttachToBoxBehavior`, `SurfaceMagnetismBehavior`, `HandConstraintBehavior`, `FollowBehavior`, `FadeInOutBehavior` |
| [`gizmo-manager.md`](./gizmo-manager.md) | `GizmoManager`: attachable filtering, auto-picking, enabling individual gizmos, utility-layer wiring |
| [`transform-gizmos.md`](./transform-gizmos.md) | `PositionGizmo`, `RotationGizmo`, `ScaleGizmo`, `BoundingBoxGizmo`: snap, sensitivity, colors, observables |
| [`light-and-camera-gizmos.md`](./light-and-camera-gizmos.md) | `LightGizmo`, `CameraGizmo` |
| [`actions-overview.md`](./actions-overview.md) | `ActionManager`, triggers, `processTrigger`, `ActionEvent` |
| [`built-in-actions.md`](./built-in-actions.md) | `ExecuteCodeAction`, `InterpolateValueAction`, `IncrementValueAction`, `SetValueAction`, `SwitchBooleanAction`, `PlayAnimationAction`, `StopAnimationAction`, `CombineAction`, `SetParentAction`, `SetStateAction`, `DoNothingAction` |
| [`action-conditions.md`](./action-conditions.md) | `Condition`, `PredicateCondition`, `ValueCondition`, `StateCondition` |
| [`chaining-actions.md`](./chaining-actions.md) | `then()`, `CombineAction`, condition propagation, common idioms |

## Source-of-truth files (quick index)

- `packages/dev/core/src/Behaviors/behavior.ts:7` – `interface Behavior<T>`
- `packages/dev/core/src/Behaviors/behavior.ts:33` – `interface IBehaviorAware<T>`
- `packages/dev/core/src/Gizmos/gizmo.ts:62` – `interface IGizmo extends IDisposable`
- `packages/dev/core/src/Gizmos/gizmo.ts:125` – `class Gizmo implements IGizmo`
- `packages/dev/core/src/Gizmos/gizmoManager.ts:21` – `class GizmoManager implements IDisposable`
- `packages/dev/core/src/Actions/abstractActionManager.ts:12` – `abstract class AbstractActionManager`
- `packages/dev/core/src/Actions/actionManager.ts:23` – `class ActionManager extends AbstractActionManager`
- `packages/dev/core/src/Actions/action.ts:21` – `interface IAction`
- `packages/dev/core/src/Actions/action.ts:80` – `class Action implements IAction`
- `packages/dev/core/src/Actions/condition.ts:9` – `class Condition`
