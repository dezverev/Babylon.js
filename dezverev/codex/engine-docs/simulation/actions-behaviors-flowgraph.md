## Table of Contents

- [Scope](#scope)
- [Source Map](#source-map)
- [Actions](#actions)
- [Action Event Flow](#action-event-flow)
- [Behaviors](#behaviors)
- [Behavior Attachment Flow](#behavior-attachment-flow)
- [Flow Graph Core Model](#flow-graph-core-model)
- [Flow Graph Event Flow](#flow-graph-event-flow)
- [Flow Graph Data Flow](#flow-graph-data-flow)
- [Flow Graph Execution And Async Flow](#flow-graph-execution-and-async-flow)
- [Flow Graph Bridges To Animation And Physics](#flow-graph-bridges-to-animation-and-physics)
- [Serialization, Parsing, And Validation](#serialization-parsing-and-validation)

# Actions, Behaviors, And Flow Graph

## Scope

This note covers the source paths under:

- `packages/dev/core/src/Actions`
- `packages/dev/core/src/Behaviors`
- `packages/dev/core/src/FlowGraph`

It focuses on runtime ownership and event/data movement. It intentionally avoids repeating external documentation.

## Source Map

| Area | Main source paths |
| --- | --- |
| Actions core | `packages/dev/core/src/Actions/abstractActionManager.ts`, `packages/dev/core/src/Actions/actionManager.ts`, `packages/dev/core/src/Actions/action.ts`, `packages/dev/core/src/Actions/actionEvent.ts`, `packages/dev/core/src/Actions/condition.ts` |
| Built-in actions | `packages/dev/core/src/Actions/directActions.ts`, `packages/dev/core/src/Actions/directAudioActions.ts`, `packages/dev/core/src/Actions/interpolateValueAction.ts` |
| Action dispatch callers | `packages/dev/core/src/Inputs/scene.inputManager.ts`, `packages/dev/core/src/scene.ts` |
| Behavior contract | `packages/dev/core/src/Behaviors/behavior.ts`, `packages/dev/core/src/node.ts` |
| Mesh behaviors | `packages/dev/core/src/Behaviors/Meshes/pointerDragBehavior.ts`, `packages/dev/core/src/Behaviors/Meshes/baseSixDofDragBehavior.ts`, `packages/dev/core/src/Behaviors/Meshes/sixDofDragBehavior.ts`, `packages/dev/core/src/Behaviors/Meshes/multiPointerScaleBehavior.ts`, `packages/dev/core/src/Behaviors/Meshes/followBehavior.ts`, `packages/dev/core/src/Behaviors/Meshes/fadeInOutBehavior.ts`, `packages/dev/core/src/Behaviors/Meshes/handConstraintBehavior.ts`, `packages/dev/core/src/Behaviors/Meshes/surfaceMagnetismBehavior.ts`, `packages/dev/core/src/Behaviors/Meshes/attachToBoxBehavior.ts` |
| Camera behaviors | `packages/dev/core/src/Behaviors/Cameras/autoRotationBehavior.ts`, `packages/dev/core/src/Behaviors/Cameras/bouncingBehavior.ts`, `packages/dev/core/src/Behaviors/Cameras/framingBehavior.ts`, `packages/dev/core/src/Behaviors/Cameras/interpolatingBehavior.ts`, `packages/dev/core/src/Behaviors/Cameras/geospatialClippingBehavior.ts` |
| Flow graph core | `packages/dev/core/src/FlowGraph/flowGraphCoordinator.ts`, `packages/dev/core/src/FlowGraph/flowGraph.ts`, `packages/dev/core/src/FlowGraph/flowGraphContext.ts`, `packages/dev/core/src/FlowGraph/flowGraphBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphConnection.ts`, `packages/dev/core/src/FlowGraph/flowGraphDataConnection.ts`, `packages/dev/core/src/FlowGraph/flowGraphSignalConnection.ts` |
| Flow graph execution/event bases | `packages/dev/core/src/FlowGraph/flowGraphExecutionBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphExecutionBlockWithOutSignal.ts`, `packages/dev/core/src/FlowGraph/flowGraphAsyncExecutionBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphEventBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphSceneEventCoordinator.ts`, `packages/dev/core/src/FlowGraph/flowGraphEventType.ts` |
| Flow graph block catalog | `packages/dev/core/src/FlowGraph/Blocks/flowGraphBlockNames.ts`, `packages/dev/core/src/FlowGraph/Blocks/flowGraphBlockFactory.ts`, `packages/dev/core/src/FlowGraph/Blocks/Event`, `packages/dev/core/src/FlowGraph/Blocks/Execution`, `packages/dev/core/src/FlowGraph/Blocks/Data` |
| Flow graph support | `packages/dev/core/src/FlowGraph/flowGraphAssetsContext.ts`, `packages/dev/core/src/FlowGraph/flowGraphRichTypes.ts`, `packages/dev/core/src/FlowGraph/serialization.ts`, `packages/dev/core/src/FlowGraph/flowGraphParser.ts`, `packages/dev/core/src/FlowGraph/flowGraphValidator.ts`, `packages/dev/core/src/FlowGraph/flowGraphLogger.ts`, `packages/dev/core/src/FlowGraph/flowGraphPathConverter.ts`, `packages/dev/core/src/FlowGraph/typeDefinitions.ts` |

## Actions

Actions are the older event-to-command system. An `ActionManager` stores a flat list of actions and runs matching entries when an engine trigger is processed.

`AbstractActionManager` in `packages/dev/core/src/Actions/abstractActionManager.ts` defines the shared contract and the static trigger counters. Those counters let the scene/input code quickly know whether any action manager cares about pick, key, intersection, or frame triggers.

`ActionManager` in `packages/dev/core/src/Actions/actionManager.ts` owns concrete triggers. It declares constants for pick, pointer, key, every-frame, and intersection triggers; registers/unregisters actions; checks trigger presence; serializes action trees; and dispatches through `processTrigger`.

`Action` in `packages/dev/core/src/Actions/action.ts` is the base executable node. It stores the trigger, optional trigger parameter, optional `Condition`, optional child action, and `onBeforeExecuteObservable`. `_executeCurrent` evaluates the condition once per frame, notifies observers, executes the current active action, and advances the action chain created with `then`.

`Condition` subclasses in `packages/dev/core/src/Actions/condition.ts` gate execution:

- `ValueCondition` compares a target property to a value.
- `PredicateCondition` calls user code.
- `StateCondition` compares a target `state` string.

Built-in action files:

- `packages/dev/core/src/Actions/directActions.ts` includes `SwitchBooleanAction`, `SetStateAction`, `SetValueAction`, `IncrementValueAction`, `PlayAnimationAction`, `StopAnimationAction`, `DoNothingAction`, `CombineAction`, `ExecuteCodeAction`, and `SetParentAction`.
- `packages/dev/core/src/Actions/interpolateValueAction.ts` creates a temporary `Animation` and uses `scene.beginDirectAnimation` to tween a property.
- `packages/dev/core/src/Actions/directAudioActions.ts` contains sound play/stop actions.

## Action Event Flow

Action events originate outside `ActionManager`.

Pointer and keyboard dispatch is in `packages/dev/core/src/Inputs/scene.inputManager.ts`. Pointer picks call `processTrigger` on the picked mesh action manager for pick/down/up/out/over/long/double events. Keyboard events call `scene.actionManager.processTrigger` for key up/down. Every-frame and intersection paths are in `packages/dev/core/src/scene.ts`; `OnEveryFrameTrigger` is restricted to `scene.actionManager`.

The runtime path is:

1. Input or scene code builds an `ActionEvent` from `packages/dev/core/src/Actions/actionEvent.ts`.
2. The relevant `ActionManager.processTrigger` loops through registered actions.
3. Key triggers additionally match trigger parameters against key code, key string, or predicate.
4. `Action._executeCurrent` checks the condition cache for the current render id.
5. The selected action's `execute` method mutates state, starts/stops animation, calls user code, or runs child actions.
6. `Action.skipToNextActiveAction` advances chained `then` actions, wrapping back to the root when the chain ends.

The system is intentionally imperative. A trigger fires, an action runs immediately, and action chains hold minimal state beyond the next active child.

## Behaviors

Behaviors are attachable objects that add runtime logic to nodes without routing through trigger IDs.

The contract is `Behavior<T>` in `packages/dev/core/src/Behaviors/behavior.ts`: a behavior has a `name`, `init`, `attach`, `detach`, and `attachedNode`. `IBehaviorAware<T>` declares host methods for adding, removing, and looking up behaviors.

The host implementation is on `Node` in `packages/dev/core/src/node.ts`. Since meshes, transform nodes, cameras, and lights inherit from `Node`, behavior support is available broadly. `Node.addBehavior` calls `behavior.init()`, then either attaches immediately or defers attachment until scene data loading completes. `Node.removeBehavior` calls `detach` and removes the behavior from the private behavior list. Node disposal detaches all remaining behaviors.

Mesh behavior examples:

- `PointerDragBehavior` in `packages/dev/core/src/Behaviors/Meshes/pointerDragBehavior.ts` listens to `scene.onPointerObservable`, creates a virtual drag plane, tracks pointer ids/rays, optionally detaches camera controls, moves the attached mesh, and emits drag start/drag/drag end observables.
- `BaseSixDofDragBehavior` in `packages/dev/core/src/Behaviors/Meshes/baseSixDofDragBehavior.ts` is the XR-style base for six-degree interaction. It uses virtual transform nodes per pointer to compute drag pivots, supports multi-pointer state, and exposes drag observables.
- `SixDofDragBehavior` in `packages/dev/core/src/Behaviors/Meshes/sixDofDragBehavior.ts` specializes the base behavior for mesh interactions.
- `MultiPointerScaleBehavior` in `packages/dev/core/src/Behaviors/Meshes/multiPointerScaleBehavior.ts` composes two pointer drag behaviors and scales a mesh from the changing distance between pointers.
- `FollowBehavior`, `FadeInOutBehavior`, `HandConstraintBehavior`, `SurfaceMagnetismBehavior`, and `AttachToBoxBehavior` each attach scene/camera/XR observers and apply their own transform or visibility rules.

Camera behavior examples:

- `FramingBehavior` in `packages/dev/core/src/Behaviors/Cameras/framingBehavior.ts` attaches to an `ArcRotateCamera`, observes pointer and camera input state, animates camera framing around mesh targets, and maintains elevation constraints.
- `AutoRotationBehavior` in `packages/dev/core/src/Behaviors/Cameras/autoRotationBehavior.ts` rotates an idle arc rotate camera.
- `BouncingBehavior` in `packages/dev/core/src/Behaviors/Cameras/bouncingBehavior.ts` animates radius rebound at camera limits.
- `InterpolatingBehavior` in `packages/dev/core/src/Behaviors/Cameras/interpolatingBehavior.ts` interpolates camera properties.
- `GeospatialClippingBehavior` in `packages/dev/core/src/Behaviors/Cameras/geospatialClippingBehavior.ts` integrates with geospatial camera clipping.

## Behavior Attachment Flow

Behavior flow is lifecycle-oriented rather than trigger-oriented:

1. Caller invokes `node.addBehavior(behavior)`.
2. `Node.addBehavior` rejects duplicate instances, calls `behavior.init()`, and attaches immediately unless scene loading defers it.
3. The behavior subscribes to the observables it needs, stores the host in `attachedNode`, and owns any helper scene/node state.
4. On `node.removeBehavior(behavior)` or node disposal, the behavior's `detach()` removes observers and clears references.

This means behavior bugs are usually observer lifetime bugs: wrong scene observer, missing detach, stale attached node, or conflicting pointer/camera control state.

## Flow Graph Core Model

Flow Graph is a block graph runtime. Its core objects are:

- `FlowGraphCoordinator` in `packages/dev/core/src/FlowGraph/flowGraphCoordinator.ts`: owns all graphs for a scene, starts/disposes them, manages custom events, throttles repeated event execution, and registers itself for inspector lookup.
- `FlowGraph` in `packages/dev/core/src/FlowGraph/flowGraph.ts`: owns blocks, event blocks, execution contexts, scene event coordinator, state, and graph traversal.
- `FlowGraphContext` in `packages/dev/core/src/FlowGraph/flowGraphContext.ts`: owns per-run state: user variables, variable type annotations, execution variables, global context variables, connection values, pending async blocks, execution id, logging, and breakpoint state.
- `FlowGraphBlock` in `packages/dev/core/src/FlowGraph/flowGraphBlock.ts`: base block with data inputs and outputs.
- `FlowGraphConnection` in `packages/dev/core/src/FlowGraph/flowGraphConnection.ts`: base connection with input/output direction, uniqueness, connect/disconnect, and serialization.
- `FlowGraphDataConnection` in `packages/dev/core/src/FlowGraph/flowGraphDataConnection.ts`: pull-based typed data connection.
- `FlowGraphSignalConnection` in `packages/dev/core/src/FlowGraph/flowGraphSignalConnection.ts`: push-based execution connection.

Blocks are registered in the graph through `addBlock` or `addEventBlock`. Event blocks are also stored in `FlowGraph._eventBlocks` by `FlowGraphEventType`.

## Flow Graph Event Flow

Scene event observation is centralized in `FlowGraphSceneEventCoordinator` at `packages/dev/core/src/FlowGraph/flowGraphSceneEventCoordinator.ts`. It subscribes to:

- scene ready and dispose
- scene before render
- pointer pick/down/up/move
- mesh-under-pointer changes for over/out
- keyboard down/up
- canvas blur for clearing pressed keys

The coordinator emits typed events through `onEventTriggeredObservable`. `FlowGraph._attachEventObserver` listens to those events. If the graph is started, it iterates all execution contexts, gets the contextual event block order, and calls each block's `_executeEvent(context, payload)`. Returning `false` stops propagation for that event type.

Event block base behavior is in `packages/dev/core/src/FlowGraph/flowGraphEventBlock.ts`. Event blocks inherit from async execution blocks, but remove the inherited `in` signal. At graph start, event blocks prepare pending tasks without firing output. When the actual event arrives, `_execute` fires both `done` and `out` so KHR-interactivity style wiring and editor-style wiring both work.

Representative event blocks:

- `FlowGraphSceneTickEventBlock` in `packages/dev/core/src/FlowGraph/Blocks/Event/flowGraphSceneTickEventBlock.ts` exposes `timeSinceStart` and `deltaTime` from `SceneBeforeRender`.
- `FlowGraphPointerDownEventBlock` in `packages/dev/core/src/FlowGraph/Blocks/Event/flowGraphPointerDownEventBlock.ts` can filter by target mesh and outputs pointer id, picked mesh, and picked point.
- `FlowGraphMeshPickEventBlock` in `packages/dev/core/src/FlowGraph/Blocks/Event/flowGraphMeshPickEventBlock.ts` filters by mesh/descendant/name and outputs picked point, ray origin, pointer id, and picked mesh.
- `FlowGraphReceiveCustomEventBlock` in `packages/dev/core/src/FlowGraph/Blocks/Event/flowGraphReceiveCustomEventBlock.ts` subscribes to coordinator custom event observables and emits configured data outputs.
- `FlowGraphPhysicsCollisionEventBlock` in `packages/dev/core/src/FlowGraph/Blocks/Event/flowGraphPhysicsCollisionEventBlock.ts` subscribes directly to a v2 `PhysicsBody` collision observable rather than using the scene event coordinator.

Custom events are coordinated by `FlowGraphCoordinator`. `FlowGraphSendCustomEventBlock` in `packages/dev/core/src/FlowGraph/Blocks/Event/flowGraphSendCustomEventBlock.ts` collects its data inputs into an event payload and calls `context.configuration.coordinator.notifyCustomEvent`. The coordinator can dispatch synchronously or queue for the next scene before-render frame.

## Flow Graph Data Flow

Data flow is pull-based. `FlowGraphDataConnection.getValue(context)` is the key operation:

- On an output connection, the owner block is notified/executed for data update through `_updateOutputs`, then the value is read from the context connection-value map.
- On an input connection, if unconnected it returns its default value; if connected it pulls from the connected output.
- Input data connections are singular, while output data connections can feed multiple inputs.

Values are stored per `FlowGraphContext`, keyed by connection unique id. This allows multiple contexts to run the same graph with different variable and connection state.

Important data block paths:

- `packages/dev/core/src/FlowGraph/Blocks/Data/flowGraphGetVariableBlock.ts` reads a user variable from context.
- `packages/dev/core/src/FlowGraph/Blocks/Execution/flowGraphSetVariableBlock.ts` writes user variables and stops conflicting running animation groups for that variable.
- `packages/dev/core/src/FlowGraph/Blocks/Data/flowGraphGetPropertyBlock.ts` reads dotted property paths from an input object, optionally through a custom getter.
- `packages/dev/core/src/FlowGraph/Blocks/Execution/flowGraphSetPropertyBlock.ts` writes dotted property paths and stops conflicting running animation groups for that property.
- `packages/dev/core/src/FlowGraph/Blocks/Data/flowGraphConstantBlock.ts`, `flowGraphCachedOperationBlock.ts`, `flowGraphBinaryOperationBlock.ts`, `flowGraphUnaryOperationBlock.ts`, and math/vector/matrix blocks under `packages/dev/core/src/FlowGraph/Blocks/Data/Math` implement the pure data side.

Types are described by `RichType` in `packages/dev/core/src/FlowGraph/flowGraphRichTypes.ts`. Rich types provide default values, serialization names, and optional transformation to engine types.

## Flow Graph Execution And Async Flow

Signal flow is push-based. `FlowGraphSignalConnection._activateSignal(context)` either executes the owner block if the signal is an input or activates downstream connections if it is an output. Output connections sort connected inputs by priority.

Execution bases:

- `FlowGraphExecutionBlock` in `packages/dev/core/src/FlowGraph/flowGraphExecutionBlock.ts` owns `in`, `error`, signal input/output arrays, and the abstract `_execute`.
- `FlowGraphExecutionBlockWithOutSignal` in `packages/dev/core/src/FlowGraph/flowGraphExecutionBlockWithOutSignal.ts` adds the common synchronous `out` signal.
- `FlowGraphAsyncExecutionBlock` in `packages/dev/core/src/FlowGraph/flowGraphAsyncExecutionBlock.ts` adds `done`, optional event-specific outputs, pending task preparation, per-tick execution, cancellation, and context registration.

Synchronous control flow is implemented under `packages/dev/core/src/FlowGraph/Blocks/Execution/ControlFlow`. For example, `FlowGraphBranchBlock` in `flowGraphBranchBlock.ts` reads a boolean data input and activates `onTrue` or `onFalse`. Other blocks in that directory provide sequence, switch, loops, delay, debounce, throttle, gates, flip-flop, counters, and wait-all behavior.

Async blocks register themselves in `FlowGraphContext._pendingBlocks`. On scene tick, `FlowGraph` sends tick payloads to the context, and `FlowGraphContext._notifyOnTick` stores `timeSinceStart` and `deltaTime` globals before calling `_executeOnTick` for pending blocks. Stop, pause, dispose, and block removal all call cancellation paths so observers and timers can be cleaned up.

The context also contains debugger-oriented flow controls. `breakpointPredicate`, `_shouldBreak`, `continueExecution`, and `stepExecution` pause and resume signal activation at execution-block boundaries.

## Flow Graph Bridges To Animation And Physics

Flow Graph is not isolated from the rest of simulation.

Animation execution blocks live under `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation`:

- `flowGraphPlayAnimationBlock.ts` starts an `AnimationGroup` directly or creates a temporary group from one or more `Animation` objects and a target. It registers loop/end outputs, updates current frame/time on tick, tracks running groups in context globals, and disposes internally created groups when appropriate.
- `flowGraphStopAnimationBlock.ts` stops a running group immediately or waits until a configured frame through pending per-tick checks.
- `flowGraphPauseAnimationBlock.ts`, `flowGraphEasingBlock.ts`, `flowGraphBezierCurveEasingBlock.ts`, and `flowGraphInterpolationBlock.ts` provide related animation control/data.

Physics execution and data blocks live under `packages/dev/core/src/FlowGraph/Blocks/Execution/Physics` and `packages/dev/core/src/FlowGraph/Blocks/Data/Physics`:

- `flowGraphApplyForceBlock.ts` applies a force to a v2 `PhysicsBody`.
- `flowGraphApplyImpulseBlock.ts`, `flowGraphSetLinearVelocityBlock.ts`, `flowGraphSetAngularVelocityBlock.ts`, and `flowGraphSetPhysicsMotionTypeBlock.ts` mutate body state.
- `flowGraphGetLinearVelocityBlock.ts`, `flowGraphGetAngularVelocityBlock.ts`, and `flowGraphGetPhysicsMassPropertiesBlock.ts` read body state.
- `packages/dev/core/src/FlowGraph/Blocks/Event/flowGraphPhysicsCollisionEventBlock.ts` listens to v2 collision events and exposes the other body, contact point, normal, impulse, and distance.

This bridge means flow graph changes can interfere with standard animation and physics state. The set-variable and set-property blocks explicitly stop conflicting animation groups before forcing values.

## Serialization, Parsing, And Validation

Serialization paths are part of the runtime model rather than an editor-only side channel.

- `packages/dev/core/src/FlowGraph/serialization.ts` serializes and parses values, including asset references.
- `packages/dev/core/src/FlowGraph/flowGraphParser.ts` reconstructs graphs, contexts, blocks, and connections from serialized objects.
- `packages/dev/core/src/FlowGraph/flowGraphValidator.ts` checks graph validity and can include unreachable blocks through `ValidateFlowGraphWithBlockList`.
- `packages/dev/core/src/FlowGraph/Blocks/flowGraphBlockFactory.ts` maps block names to lazy block constructors.
- `packages/dev/core/src/FlowGraph/typeDefinitions.ts` defines serialized graph, block, connection, and context shapes.

When debugging a serialized graph, first verify block class names and connection unique ids, then inspect context connection values and variables. Runtime data is context-scoped, so a block can be correct while a specific context has stale connection or execution variables.
