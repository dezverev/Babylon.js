# Table of Contents

1. [Simulation Systems Source Tracing](#simulation-systems-source-tracing)
2. [Audience and Local Source Boundary](#audience-and-local-source-boundary)
3. [Runtime Map](#runtime-map)
4. [Source Tracing Walkthrough](#source-tracing-walkthrough)
5. [Animation Runtime and Timing](#animation-runtime-and-timing)
6. [AnimationGroup Coordination](#animationgroup-coordination)
7. [Skeletons, Bones, Morph Targets, and BVA](#skeletons-bones-morph-targets-and-bva)
8. [Physics Runtime](#physics-runtime)
9. [Navigation Runtime](#navigation-runtime)
10. [Actions and Behaviors](#actions-and-behaviors)
11. [FlowGraph Runtime](#flowgraph-runtime)
12. [Hot Paths](#hot-paths)
13. [Backend Plugin Contracts](#backend-plugin-contracts)
14. [Extension Points](#extension-points)
15. [Failure Modes](#failure-modes)
16. [Code Review Checklist](#code-review-checklist)
17. [Source Files to Read First](#source-files-to-read-first)

# Simulation Systems Source Tracing

## Audience and Local Source Boundary

This document is for a senior SDE joining the Babylon.js engine team who needs to debug or review simulation behavior from source. It assumes comfort with render-loop ownership, scene observables, and public API compatibility. It goes deeper than the generated overview notes in:

- `dezverev/codex/engine-docs/simulation/animation-physics-navigation.md`
- `dezverev/codex/engine-docs/simulation/actions-behaviors-flowgraph.md`

All source paths below are local paths relative to `E:\engines_fork\Babylon.js`. The implementation source of truth is under `packages/dev/core/src`. This page intentionally avoids public-doc phrasing and describes behavior found in the local TypeScript sources.

The key mental model is that these systems do not share one simulation scheduler. They attach themselves to the scene through different surfaces:

- Animation is driven by scene animation extensions installed from `packages/dev/core/src/Animations/animatable.core.ts`.
- Skeletons, morph targets, and baked vertex animation expose render-facing data consumed later by mesh/material binding paths.
- Physics is installed as a scene component from `packages/dev/core/src/Physics/joinedPhysicsEngineComponent.ts` and delegates backend work to v1 or v2 plugins.
- Recast navigation owns its own navmesh/crowd objects and updates crowds from a scene observable in `packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts`.
- Actions are dispatched from input and scene code into `ActionManager.processTrigger`.
- Behaviors attach observers and helper state directly to nodes.
- FlowGraph creates a graph runtime over scene events, data connections, execution signals, async pending blocks, and serialization/validation.

## Runtime Map

| Area | Primary local source paths |
| --- | --- |
| Animation clip data | `packages/dev/core/src/Animations/animation.ts`, `packages/dev/core/src/Animations/animationEvent.ts`, `packages/dev/core/src/Animations/animationRange.ts`, `packages/dev/core/src/Animations/easing.ts` |
| Runtime animation state | `packages/dev/core/src/Animations/runtimeAnimation.ts`, `packages/dev/core/src/Animations/animatable.core.ts`, `packages/dev/core/src/Animations/animatable.interface.ts` |
| Animation groups and masks | `packages/dev/core/src/Animations/animationGroup.ts`, `packages/dev/core/src/Animations/animationGroupMask.ts` |
| Skeletons and bones | `packages/dev/core/src/Bones/skeleton.ts`, `packages/dev/core/src/Bones/bone.ts`, `packages/dev/core/src/Bones/skeleton.functions.ts`, `packages/dev/core/src/Bones/boneIKController.ts`, `packages/dev/core/src/Bones/boneLookController.ts` |
| Morph targets | `packages/dev/core/src/Morph/morphTarget.ts`, `packages/dev/core/src/Morph/morphTargetManager.ts` |
| Baked vertex animation | `packages/dev/core/src/BakedVertexAnimation/vertexAnimationBaker.ts`, `packages/dev/core/src/BakedVertexAnimation/bakedVertexAnimationManager.ts` |
| Physics scene bridge | `packages/dev/core/src/Physics/joinedPhysicsEngineComponent.ts`, `packages/dev/core/src/Physics/physicsEngineComponent.ts`, `packages/dev/core/src/Physics/IPhysicsEngine.ts`, `packages/dev/core/src/Physics/physicsRaycastResult.ts`, `packages/dev/core/src/Physics/castingResult.ts` |
| Physics v1 | `packages/dev/core/src/Physics/v1/physicsEngine.ts`, `packages/dev/core/src/Physics/v1/physicsImpostor.ts`, `packages/dev/core/src/Physics/v1/physicsJoint.ts`, `packages/dev/core/src/Physics/v1/IPhysicsEnginePlugin.ts`, `packages/dev/core/src/Physics/v1/physicsEngineComponent.ts`, `packages/dev/core/src/Physics/v1/Plugins/cannonJSPlugin.ts`, `packages/dev/core/src/Physics/v1/Plugins/ammoJSPlugin.ts`, `packages/dev/core/src/Physics/v1/Plugins/oimoJSPlugin.ts` |
| Physics v2 | `packages/dev/core/src/Physics/v2/physicsEngine.ts`, `packages/dev/core/src/Physics/v2/physicsBody.ts`, `packages/dev/core/src/Physics/v2/physicsShape.ts`, `packages/dev/core/src/Physics/v2/physicsConstraint.ts`, `packages/dev/core/src/Physics/v2/physicsAggregate.ts`, `packages/dev/core/src/Physics/v2/IPhysicsEnginePlugin.ts`, `packages/dev/core/src/Physics/v2/physicsEngineComponent.ts`, `packages/dev/core/src/Physics/v2/Plugins/havokPlugin.ts` |
| Navigation | `packages/dev/core/src/Navigation/INavigationEngine.ts`, `packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts` |
| Actions | `packages/dev/core/src/Actions/abstractActionManager.ts`, `packages/dev/core/src/Actions/actionManager.ts`, `packages/dev/core/src/Actions/action.ts`, `packages/dev/core/src/Actions/actionEvent.ts`, `packages/dev/core/src/Actions/condition.ts`, `packages/dev/core/src/Actions/directActions.ts`, `packages/dev/core/src/Actions/interpolateValueAction.ts` |
| Action dispatch callers | `packages/dev/core/src/Inputs/scene.inputManager.ts`, `packages/dev/core/src/scene.ts` |
| Behaviors | `packages/dev/core/src/Behaviors/behavior.ts`, `packages/dev/core/src/node.ts`, `packages/dev/core/src/Behaviors/Meshes/pointerDragBehavior.ts`, `packages/dev/core/src/Behaviors/Meshes/baseSixDofDragBehavior.ts`, `packages/dev/core/src/Behaviors/Cameras/framingBehavior.ts` |
| FlowGraph core | `packages/dev/core/src/FlowGraph/flowGraphCoordinator.ts`, `packages/dev/core/src/FlowGraph/flowGraph.ts`, `packages/dev/core/src/FlowGraph/flowGraphContext.ts`, `packages/dev/core/src/FlowGraph/flowGraphBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphConnection.ts`, `packages/dev/core/src/FlowGraph/flowGraphDataConnection.ts`, `packages/dev/core/src/FlowGraph/flowGraphSignalConnection.ts` |
| FlowGraph execution and events | `packages/dev/core/src/FlowGraph/flowGraphExecutionBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphExecutionBlockWithOutSignal.ts`, `packages/dev/core/src/FlowGraph/flowGraphAsyncExecutionBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphEventBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphSceneEventCoordinator.ts`, `packages/dev/core/src/FlowGraph/flowGraphEventType.ts` |
| FlowGraph serialization and validation | `packages/dev/core/src/FlowGraph/serialization.ts`, `packages/dev/core/src/FlowGraph/flowGraphParser.ts`, `packages/dev/core/src/FlowGraph/flowGraphValidator.ts`, `packages/dev/core/src/FlowGraph/Blocks/flowGraphBlockFactory.ts`, `packages/dev/core/src/FlowGraph/Blocks/flowGraphBlockNames.ts` |
| FlowGraph simulation bridge blocks | `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation/flowGraphPlayAnimationBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation/flowGraphStopAnimationBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation/flowGraphPauseAnimationBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation/flowGraphInterpolationBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Physics`, `packages/dev/core/src/FlowGraph/Blocks/Data/Physics`, `packages/dev/core/src/FlowGraph/Blocks/Event/flowGraphPhysicsCollisionEventBlock.ts` |

## Source Tracing Walkthrough

### Animation: Scene Time to Property Write

Start in `packages/dev/core/src/Animations/animatable.core.ts`. `AddAnimationExtensions` installs animation methods on `Scene`, including `_animate`, `beginAnimation`, `beginDirectAnimation`, `stopAnimation`, and lookup helpers. The implementation is not primarily in `packages/dev/core/src/scene.ts`; scene render code calls into extension methods that are patched onto `Scene`.

The frame path is:

1. `Scene._animate` computes a delta from `PrecisionDate.Now`, `scene._animationTimeLast`, `scene.useConstantAnimationDeltaTime`, and `scene.animationTimeScale`.
2. It advances `scene._animationTime`.
3. It iterates `scene._activeAnimatables`.
4. Each `Animatable._animate(delay)` advances its `RuntimeAnimation` instances unless paused, manually delayed by `goToFrame`, or active-paused after zero-weight evaluation.
5. Each `RuntimeAnimation.animate(...)` converts elapsed milliseconds into an absolute animation frame using `framePerSecond`, `speedRatio`, current range, loop mode, and sync-root state.
6. `Animation._interpolate(...)` in `packages/dev/core/src/Animations/animation.ts` evaluates the typed value.
7. `RuntimeAnimation._setValue(...)` writes to the resolved target property path or registers a late weighted binding.
8. After all active animatables run, `ProcessLateAnimationBindings` in `animatable.core.ts` combines weighted override and additive values per target/property.

The property path is prepared once in `RuntimeAnimation._preparePath`. It walks `animation.targetPropertyPath` against the target and throws if a path segment cannot be resolved. This is why reviews of new animation target surfaces should confirm the property is present at runtime, not just structurally typed.

### AnimationGroup: One Logical Clip, Many Animatables

Open `packages/dev/core/src/Animations/animationGroup.ts`. `AnimationGroup.start(...)` does not run one monolithic animation. It creates one direct `Animatable` per `TargetedAnimation` by calling scene animation APIs, stores them in `_animatables`, wires callbacks, applies shared weight/speed/play order, syncs the mask, and sorts active animatables through `scene.sortActiveAnimatables`.

Source trace:

1. `AnimationGroup.addTargetedAnimation(animation, target)` stores a target pair and expands group `_from` and `_to`.
2. `AnimationGroup.normalize(begin, end)` can add constant keys at the shared boundaries so all clips cover the same group range.
3. `AnimationGroup.start(loop, speedRatio, from, to, isAdditive)` creates per-target direct animations.
4. `syncWithMask` pauses or restarts animatables based on `AnimationGroupMask.retainsTarget(target.name)` from `packages/dev/core/src/Animations/animationGroupMask.ts`.
5. `stop(skipOnAnimationEnd)` stops copies of active animatables and compacts `scene._activeAnimatables`.

Group bugs usually appear as one target running at a different lifecycle than the group. The local source makes clear that group state is coordination state over multiple `Animatable` instances, not an alternative animation evaluator.

### Skeleton: Bone Local Matrix to Skinning Buffer

Open `packages/dev/core/src/Bones/skeleton.ts` and `packages/dev/core/src/Bones/bone.ts`.

The source path for matrix production is:

1. Animation can target `Bone._matrix` through the normal animation runtime.
2. `Bone` marks its skeleton dirty when local matrix state changes.
3. `Skeleton.getTransformMatrices(mesh)` is the render-facing entry point for CPU-side matrix buffer data.
4. `Skeleton.prepare(dontCheckFrameId)` skips duplicate work for the same scene render id unless forced, syncs linked transform nodes into bones, allocates or reuses the matrix buffer, and chooses the per-mesh initial-skin-matrix path when needed.
5. `Skeleton._computeTransformMatrices(targetMatrix, initialSkinMatrix)` walks all bones, computes final matrices from local and parent final transforms, multiplies by each bone's absolute inverse bind matrix, and writes matrices into the flat buffer at mapped bone indices.
6. The last matrix slot is an identity matrix at `bones.length * 16`.
7. If texture storage is active, `getTransformMatrixTexture(mesh)` returns the skeleton or mesh-specific `RawTexture`.

`Bone` owns local, bind, absolute bind, absolute inverse bind, rest, absolute, and final matrices. Parent changes in `Bone.setParent` update child ownership and absolute bind state. `Bone._updateAbsoluteBindMatrices` multiplies parent absolute bind matrices, inverts into `_absoluteInverseBindMatrix`, recurses children, and stores determinant sign. Code that changes bind/rest semantics must trace through both classes.

### Morph Targets: Influence Change to Shader Inputs

Open `packages/dev/core/src/Morph/morphTarget.ts` and `packages/dev/core/src/Morph/morphTargetManager.ts`.

The source path is:

1. `MorphTarget` stores optional vertex streams: positions, normals, tangents, UVs, UV2s, and colors.
2. `MorphTarget.influence` is animatable through the standard animation system.
3. Influence changes notify `onInfluenceChanged` only when a target crosses the zero/nonzero boundary, which is the point where active layout may change.
4. `MorphTargetManager.addTarget` registers influence and data-layout observers, then calls `_syncActiveTargets`.
5. `_syncActiveTargets` rebuilds active target lists, influence arrays, and texture indices. In attribute mode it caps active morph targets to `MaxActiveMorphTargetsInVertexAttributeMode`.
6. `synchronize()` validates compatible vertex counts and rebuilds the texture array path when texture mode is enabled and supported.
7. `_bind(effect)` writes morph target count, influences, texture info, texture indices, and texture to the effect.

The manager has a frozen update mode through `areUpdatesFrozen`; while frozen, some synchronization is deferred. Review code that changes target data or influence while frozen carefully because the manager records that it must synchronize later.

### BVA/VAT: Baking Skeleton Frames to Texture

The local implementation uses "baked vertex animation" naming under `packages/dev/core/src/BakedVertexAnimation`.

The bake path in `packages/dev/core/src/BakedVertexAnimation/vertexAnimationBaker.ts` is explicit:

1. `VertexAnimationBaker` is constructed with a skeleton or a mesh that has a skeleton.
2. `bakeVertexDataSync(ranges, halfFloat)` resets the skeleton to rest.
3. For each frame in each `AnimationRange`, it starts the skeleton animation for that exact frame, calls `scene.render()`, computes absolute matrices, and copies `skeleton.getTransformMatrices(mesh)` into a baked array.
4. `textureFromBakedVertexData(...)` creates a nearest-sampled `RawTexture` with width `(boneCount + 1) * 4`.
5. Serialization uses base64 helpers for the baked array.

Runtime binding is in `packages/dev/core/src/BakedVertexAnimation/bakedVertexAnimationManager.ts`. The manager owns `texture`, `isEnabled`, `animationParameters`, and `time`. `bind(effect, useInstances)` sends inverted texture dimensions, baked animation time, the non-instance settings vector, and the texture.

The important review point is that baking evaluates the real skeleton path during bake, including scene rendering in the synchronous path. Runtime BVA avoids per-frame skeleton evaluation for the baked clip, but correctness depends on how the bake sampled matrices.

### Physics: Scene Registration to Backend Step

Open `packages/dev/core/src/Physics/joinedPhysicsEngineComponent.ts`.

The registration path is:

1. `Scene.enablePhysics(gravity, plugin)` checks plugin version.
2. No plugin or plugin version `1` creates `packages/dev/core/src/Physics/v1/physicsEngine.ts`.
3. Plugin version `2` creates `packages/dev/core/src/Physics/v2/physicsEngine.ts`.
4. The scene registers `PhysicsEngineSceneComponent`.
5. The component owns `onBeforePhysicsObservable`, `onAfterPhysicsObservable`, `_physicsEngine`, and `_physicsTimeAccumulator`.
6. `Scene._advancePhysicsEngineStep(step)` applies substep accumulation when configured, notifies before/after physics observables, and calls engine `_step(seconds)`.

V1 then enters `packages/dev/core/src/Physics/v1/physicsEngine.ts`, which owns impostors and joints, regenerates bodies that require initialization, clamps invalid deltas, and delegates to `plugin.executeStep(delta, impostors)`.

V2 enters `packages/dev/core/src/Physics/v2/physicsEngine.ts`, which owns `PhysicsBody` instances, clamps deltas, delegates to `plugin.executeStep(delta, _physicsBodies)`, and exposes raycast variants.

### Physics v2: Body, Shape, Constraint, Event

V2 object creation is deliberately split:

1. `PhysicsBody` in `packages/dev/core/src/Physics/v2/physicsBody.ts` attaches backend body state to a `TransformNode`. The constructor requires an enabled v2 physics engine, ensures `rotationQuaternion`, initializes one body or thin-instance bodies through the plugin, assigns `transformNode.physicsBody`, registers the body with the engine, and observes node disposal.
2. `PhysicsShape` in `packages/dev/core/src/Physics/v2/physicsShape.ts` represents geometry and material/filter/trigger state. Construction delegates to `plugin.initShape(...)` unless wrapping existing plugin data.
3. `PhysicsConstraint` in `packages/dev/core/src/Physics/v2/physicsConstraint.ts` wraps backend constraints and exposes common enable/collision/body lookup methods plus specialized 6DoF limit and motor controls.
4. `PhysicsAggregate` in `packages/dev/core/src/Physics/v2/physicsAggregate.ts` is a convenience creator for a body, shape, and material. It computes common shape sizes from transform/bounding data and assigns mass/material/shape.

The v2 event path is plugin-owned. `packages/dev/core/src/Physics/v2/Plugins/havokPlugin.ts` updates bodies before stepping, steps Havok worlds, syncs transforms back, and notifies collisions and triggers. Body-level observables are exposed through `PhysicsBody.getCollisionObservable()` and `PhysicsBody.getCollisionEndedObservable()`. The FlowGraph collision event block at `packages/dev/core/src/FlowGraph/Blocks/Event/flowGraphPhysicsCollisionEventBlock.ts` enables collision callbacks on the body, subscribes per graph context, and disables callbacks when its observable has no observers.

Raycasts are also plugin-owned. `packages/dev/core/src/Physics/physicsRaycastResult.ts` stores query flags such as membership/collide masks, trigger inclusion, and ignored body. Havok's `raycast(...)` implementation consumes those flags, sorts hits by distance, and writes `PhysicsRaycastResult` data.

### Navigation: Meshes to Recast, Crowd to TransformNode

Open `packages/dev/core/src/Navigation/INavigationEngine.ts` and `packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts`.

The navmesh build path is:

1. `RecastJSPlugin.createNavMesh(meshes, parameters, completion?)` collects positions and indices from input meshes.
2. Vertices are transformed to world space using each mesh world matrix.
3. Thin instance matrices are included by combining thin instance world matrices with the mesh world matrix.
4. Parameters are mapped into a Recast `rcConfig`.
5. If a worker URL and completion callback are configured, data is posted to a worker. Otherwise the plugin builds synchronously.

The query boundary is simple: Babylon `Vector3` values are converted into temporary Recast vectors, the Recast method is called, and results are copied back into Babylon vectors or arrays.

`RecastJSCrowd` in the same file owns Detour crowd state. Its constructor registers a scene `onBeforeAnimationsObservable` observer. `update(deltaTime)` updates navmesh obstacles, advances the crowd using configured fixed substeps, writes each agent position back to its stored `TransformNode`, and fires `onReachTargetObservable` when the destination radius is reached.

### Actions: Input or Scene Trigger to Command

Open `packages/dev/core/src/Actions/actionManager.ts`, `packages/dev/core/src/Actions/action.ts`, `packages/dev/core/src/Inputs/scene.inputManager.ts`, and `packages/dev/core/src/scene.ts`.

The action path is:

1. Input or scene code creates an `ActionEvent` from `packages/dev/core/src/Actions/actionEvent.ts`.
2. Pointer and keyboard calls originate primarily in `packages/dev/core/src/Inputs/scene.inputManager.ts`.
3. Every-frame and intersection triggers are processed from `packages/dev/core/src/scene.ts`.
4. `ActionManager.processTrigger(trigger, evt)` loops registered actions whose trigger matches.
5. Key triggers also match key code, key string, or trigger parameter predicate.
6. `Action._executeCurrent(evt)` evaluates the condition cache for the current render id, notifies `onBeforeExecuteObservable`, executes the active action, and advances the `then(...)` chain.

The source is intentionally imperative. A trigger calls a manager, the manager finds actions, and actions mutate state immediately or start another engine subsystem such as animation.

### Behaviors: Node Attachment to Observer Lifetime

Open `packages/dev/core/src/Behaviors/behavior.ts` and `packages/dev/core/src/node.ts`.

The lifecycle path is:

1. `Node.addBehavior(behavior, attachImmediately)` rejects duplicate behavior instances.
2. It calls `behavior.init()`.
3. It either calls `behavior.attach(this)` immediately or defers attachment until `scene.onDataLoadedObservable.addOnce(...)` if the scene is still loading and immediate attachment was not requested.
4. `Node.removeBehavior(behavior)` calls `detach()` and removes it from the private behavior list.
5. `Node.dispose()` detaches all remaining behaviors.

Behavior implementations usually subscribe to scene, camera, pointer, or XR observables. For example, `packages/dev/core/src/Behaviors/Meshes/pointerDragBehavior.ts` uses `scene.onPointerObservable` and `scene.onBeforeRenderObservable`, manages a drag plane, and detaches camera controls during active drag when configured. `packages/dev/core/src/Behaviors/Cameras/framingBehavior.ts` attaches to an `ArcRotateCamera` and observes pointer/camera input state.

### FlowGraph: Scene Event to Signals, Data, and Async Pending Work

Open the core files in `packages/dev/core/src/FlowGraph`.

The source path is:

1. `FlowGraphCoordinator` owns graphs for a scene, custom event observables, custom event queuing, and per-frame execution throttles.
2. `FlowGraph` owns blocks, event blocks grouped by `FlowGraphEventType`, execution contexts, graph state, and a `FlowGraphSceneEventCoordinator`.
3. `FlowGraphSceneEventCoordinator` converts scene ready/dispose/before-render, pointer, keyboard, pointer-over/out, and canvas blur events into typed graph events.
4. `FlowGraph._attachEventObserver` receives scene events, skips work unless started, gets contextual event block order, and calls each event block's `_executeEvent(context, payload)`.
5. `FlowGraphContext` stores user variables, type annotations, execution variables, global graph variables, connection values, pending async blocks, execution id, logging, and breakpoints.
6. `FlowGraphSignalConnection._activateSignal(context)` pushes execution through connected signal inputs.
7. `FlowGraphDataConnection.getValue(context)` pulls values through data connections, causing output blocks to update themselves lazily.
8. `FlowGraphAsyncExecutionBlock` registers pending blocks with the context so `_executeOnTick` can run on scene ticks.

Serialization and validation are not side features. `packages/dev/core/src/FlowGraph/flowGraphParser.ts` reconstructs graphs, contexts, block instances, and data/signal connections. `packages/dev/core/src/FlowGraph/serialization.ts` serializes primitives, engine math values, scene assets, animation groups, and JSON-safe config. `packages/dev/core/src/FlowGraph/flowGraphValidator.ts` checks required inputs, signal reachability, data type compatibility, execution input wiring, and data dependency cycles.

## Animation Runtime and Timing

`Animation` in `packages/dev/core/src/Animations/animation.ts` is the reusable clip definition. It stores target property path, frames per second, data type, loop mode, keys, ranges, events, easing, and serialization. Its `_interpolate(...)` method is where typed interpolation happens for floats, quaternions, vectors, sizes, colors, and matrices. Matrix interpolation is gated by `Animation.AllowMatricesInterpolation`; matrix decomposition interpolation is gated by `Animation.AllowMatrixDecomposeForInterpolation`.

`RuntimeAnimation` in `packages/dev/core/src/Animations/runtimeAnimation.ts` is per target plus per animation. It is not just a cursor:

- It snapshots or inherits original values through `_getOriginalValues`.
- It resolves nested target property paths through `_preparePath`.
- It injects a frame `0` key when the first key is not frame `0`.
- It clones animation events so runtime event state is not shared across runs.
- It handles blending, additive/relative/yoyo loop offsets, sync roots, loop reset, event dispatch, and stopped/completed state.
- It calls `target.markAsDirty(...)` after value writes when the target supports it.

`Animatable` in `packages/dev/core/src/Animations/animatable.core.ts` groups one or more `RuntimeAnimation` instances for a single target. The constructor pushes itself into `scene._activeAnimatables`. `appendAnimations` creates runtime animations. `syncWith(root)` reorders the active animatable list so this animatable runs after its sync root. `goToFrame(frame, useWeight)` computes a manual jump delay from clip fps, range, and speed, then calls each runtime animation's `goToFrame`.

`Animatable._animate(delay)` has several timing details worth reviewing:

- Paused animatables keep a local delay offset so resume does not include the paused duration.
- `goToFrame` uses `_manualJumpDelay` and clears it after the manual jump.
- Weight `0` can active-pause the animatable after it has evaluated at zero weight twice.
- Runtime animations are called with `delay - _localDelayOffset`.
- Completion removes the animatable from the scene when `disposeOnEnd` is true.

Weighted blending is deferred. Runtime animations can register late bindings instead of directly owning the final property write. `ProcessLateAnimationBindings` in `animatable.core.ts` groups runtime animations by target path and combines them after the per-runtime pass. The source has special handling for matrices and quaternions, and separate override/additive accumulation. When reviewing weighted animation fixes, trace the runtime value and the late-binding value separately.

Scene-level animation extension methods live in `animatable.core.ts`:

- `Scene.beginAnimation(target, from, to, loop, speedRatio, onAnimationEnd, animatable, stopCurrent, targetMask, onAnimationLoop, isAdditive)`
- `Scene.beginDirectAnimation(target, animations, from, to, loop, speedRatio, onAnimationEnd, onAnimationLoop, isAdditive)`
- hierarchy variants that traverse `target.getAnimatables()`
- lookup and stop helpers such as `getAnimatableByTarget`, `getAllAnimatablesByTarget`, `stopAnimation`, and `stopAllAnimations`

This matters because many systems below use these APIs indirectly. Actions call animation start/stop. FlowGraph play blocks create `AnimationGroup`s that call direct animation APIs. BVA baking starts skeleton animations through scene animation APIs.

## AnimationGroup Coordination

`TargetedAnimation` in `packages/dev/core/src/Animations/animationGroup.ts` is the unit: one `Animation` plus one target. `AnimationGroup` is the coordination object over a set of these units.

Key fields to track:

- `_targetedAnimations`: the persistent clip-target pairs.
- `_animatables`: active runtime `Animatable`s created by `start`.
- `_from` and `_to`: aggregate group range.
- `_speedRatio`, `_loopAnimation`, `_isAdditive`, `_weight`, `_playOrder`.
- Observables for group play, pause, end, loop, targeted animation end, and disposal.
- Optional `AnimationGroupMask`.

`AnimationGroup.start(...)` should be read with the scene animation extension open. It creates one animatable per targeted animation through direct scene animation, sets callbacks, stores the animatable, applies group-level runtime properties, syncs the mask, and sorts active animatables. If a group appears "started" but one target is idle, inspect mask state and per-animatable paused/stopped state before changing core animation timing.

Masking is name-based in `packages/dev/core/src/Animations/animationGroupMask.ts`. `retainsTarget(name)` returns inclusion or exclusion depending on mask mode, and `disabled` bypasses filtering. `AnimationGroup.syncWithMask(forceUpdate)` pauses animatables whose targets are excluded and restarts those retained. `removeUnmaskedAnimations()` is destructive: it stops/removes active animatables and removes targeted animations that the mask excludes.

Serialization and parsing preserve target identity through target ids or unique ids. This is important for asset loading and editor workflows: a group can be runtime-created, cloned, serialized, parsed, masked, normalized, and then started later.

FlowGraph animation blocks depend on these semantics:

- `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation/flowGraphPlayAnimationBlock.ts` can use an existing `AnimationGroup` or create a temporary group from individual `Animation` objects and a target.
- It tracks running groups by unique id in context global variables.
- It subscribes to group end/loop observables for graph event outputs.
- It disposes only internally created groups with the `flowGraphAnimationGroup-` prefix when stopping duplicates.
- `flowGraphStopAnimationBlock.ts` can stop immediately or register a pending stop-at-frame check.
- `flowGraphInterpolationBlock.ts` creates animation objects and marks them as interpolation animations so the play block can stop duplicate interpolations for the same target property.

## Skeletons, Bones, Morph Targets, and BVA

### Skeleton and Bone Matrix Ownership

`Skeleton` in `packages/dev/core/src/Bones/skeleton.ts` is both animation target and render-data owner. It stores bones, skeleton-level animations, animation ranges, dirty state, transform matrix buffers, optional matrix textures, and per-mesh data for initial skin matrix cases.

`getTransformMatrices(mesh)` is the main CPU buffer entry point. It requires a mesh when `needInitialSkinMatrix` is true because that path keeps buffers per mesh. `prepare(dontCheckFrameId)` gates recomputation by scene render id, synchronizes linked transform nodes, creates buffers sized to `(bones.length + 1) * 16`, computes matrices, updates textures, and clears `_isDirty`.

`_computeTransformMatrices(targetMatrix, initialSkinMatrix)` does the final skinning math. For each bone, it computes a final transform from local matrix and parent final matrix or from the initial skin/root path, then writes `absoluteInverseBind * final` to the mapped matrix slot. The identity tail matrix is intentional and should be preserved when changing buffer sizing or shader assumptions.

`Bone` in `packages/dev/core/src/Bones/bone.ts` owns the hierarchy-side state. Its `_matrix` property maps to the local matrix animation path. Mutations call `markAsDirty`, which increments update ids and marks the skeleton. `setParent` manages child lists and absolute bind updates. `computeAbsoluteMatrices` composes local and parent transforms. `returnToRest` and `setCurrentPoseAsRest` are not equivalent; one applies existing rest data, the other changes the rest baseline.

Linked transform nodes are a cross-system point. `Skeleton.prepare` syncs linked transform nodes into bones before computing final matrices. If a behavior, action, FlowGraph block, or physics sync path changes a transform node used by a bone, the skeleton matrix result changes at prepare time.

### Morph Target Manager State

`MorphTarget` is an `IAnimatable`, so normal animations can drive `influence`. The target data itself lives in per-stream arrays set by `setPositions`, `setNormals`, `setTangents`, `setUVs`, `setUV2s`, and `setColors`. Data layout changes notify the manager.

`MorphTargetManager` owns:

- target list and active target list
- influence array
- texture-mode support flags and texture index mapping
- supported attribute flags
- frozen update state
- manager registration with the scene

Texture mode depends on `MorphTargetManager.EnableTextureStorage` and engine capabilities such as vertex id, float textures, vertex texture units, and texture array layer count. Attribute mode has an active target cap. `synchronize()` validates vertex counts and builds a `RawTexture2DArray` in texture mode. `_syncActiveTargets` is the practical hot path when influences cross zero or target layout changes.

Reviewers should distinguish three changes: influence value changes, active target set changes, and stream layout changes. They do not have the same cost or synchronization behavior.

### Baked Vertex Animation Runtime

`VertexAnimationBaker` samples skeleton output into texture data. The synchronous bake path calls `scene.beginAnimation(...)`, `scene.render()`, `skeleton.computeAbsoluteMatrices(true)`, and `skeleton.getTransformMatrices(mesh)` per sampled frame. That is a real runtime evaluation path used to produce data, not a separate math implementation.

`BakedVertexAnimationManager` is much smaller. It binds the already baked texture and parameters at render time. `texture` and `isEnabled` are expanded properties that mark submeshes as attributes-dirty. `bind(effect, useInstances)` returns early when disabled or texture is missing; otherwise it sets texture size inverses, time, settings vector, and texture.

The most common source-level confusion is naming. The code paths here are under `BakedVertexAnimation`, while teams may colloquially call the feature VAT. In this tree, use the BVA source paths above for implementation tracing.

## Physics Runtime

### Scene Component and Engine Selection

`packages/dev/core/src/Physics/joinedPhysicsEngineComponent.ts` is the entry point for both physics generations. It extends `Scene` with physics APIs and creates one of two engine implementations based on plugin version. `packages/dev/core/src/Physics/physicsEngineComponent.ts` imports the joined component plus v1 and v2 extensions for compatibility.

The common engine shape is `IPhysicsEngine` in `packages/dev/core/src/Physics/IPhysicsEngine.ts`. Both generations expose gravity, plugin version/name/plugin, time step, sub time step, dispose, raycast, and `_step(delta)`.

`Scene._advancePhysicsEngineStep(step)` receives milliseconds and passes seconds to the engine. With a sub time step, it accumulates milliseconds and loops while enough time is available. Without a sub time step, it calls one engine step. `onBeforePhysicsObservable` and `onAfterPhysicsObservable` wrap each actual physics step, not merely each rendered frame.

### Physics v1 Source Structure

V1 is centered on impostors:

- `packages/dev/core/src/Physics/v1/physicsEngine.ts`
- `packages/dev/core/src/Physics/v1/physicsImpostor.ts`
- `packages/dev/core/src/Physics/v1/physicsJoint.ts`
- `packages/dev/core/src/Physics/v1/IPhysicsEnginePlugin.ts`
- `packages/dev/core/src/Physics/v1/physicsEngineComponent.ts`

`PhysicsEngine` owns arrays of `PhysicsImpostor` and joint records. `addImpostor` assigns a unique id and generates a body only for root impostors. `_step(delta)` regenerates bodies whose impostors require initialization, clamps deltas larger than `0.1` seconds or non-positive deltas, and calls `plugin.executeStep(delta, impostors)`. The v1 engine does not know Cannon, Ammo, or Oimo internals; the plugin owns backend-specific body generation, stepping, synchronization, and raycasts.

`PhysicsImpostor` wraps a mesh-like object plus options and plugin body state. Its constructor validates scene/physics availability, ensures a rotation quaternion, sets default mass/friction/restitution, and initializes immediately when it has no parent or ignores parents. `beforeStep` pushes transforms into the plugin unless bidirectional transform sync is disabled. `afterStep` asks the plugin to set the transformation from the physics body, then converts through parent space when needed. `onCollide` maps native bodies back to impostors and fires registered callbacks.

`physicsEngineComponent.ts` defines `AbstractMesh.physicsImpostor` plus helpers such as `applyImpulse` and `setPhysicsLinkWith`. That means v1 public ergonomics are mesh-extension driven.

V1 plugin implementations in this tree are:

- `packages/dev/core/src/Physics/v1/Plugins/cannonJSPlugin.ts`
- `packages/dev/core/src/Physics/v1/Plugins/ammoJSPlugin.ts`
- `packages/dev/core/src/Physics/v1/Plugins/oimoJSPlugin.ts`

### Physics v2 Source Structure

V2 separates simulation concepts:

- engine registry and stepping: `packages/dev/core/src/Physics/v2/physicsEngine.ts`
- transform-backed bodies: `packages/dev/core/src/Physics/v2/physicsBody.ts`
- collision geometry: `packages/dev/core/src/Physics/v2/physicsShape.ts`
- constraints: `packages/dev/core/src/Physics/v2/physicsConstraint.ts`
- body/shape convenience wrapper: `packages/dev/core/src/Physics/v2/physicsAggregate.ts`
- plugin contract and enums: `packages/dev/core/src/Physics/v2/IPhysicsEnginePlugin.ts`
- TransformNode extension: `packages/dev/core/src/Physics/v2/physicsEngineComponent.ts`
- Havok backend: `packages/dev/core/src/Physics/v2/Plugins/havokPlugin.ts`

`PhysicsBody` constructor validates that a v2 engine is enabled, initializes plugin data, assigns `transformNode.physicsBody`, registers with the engine, and disposes when the transform node disposes. Motion types are `STATIC`, `ANIMATED`, and `DYNAMIC`; prestep types are `DISABLED`, `TELEPORT`, and `ACTION`. Static bodies set `disableSync` by default in the constructor.

The shape setter on `PhysicsBody` stores the shape and delegates `plugin.setShape`. Most mutators are thin plugin calls: event masks, motion type, prestep type, mass properties, damping, linear/angular velocities, impulses, forces, torque, constraints, gravity factor, and target transform. The body also owns per-body collision observable access and callback enablement.

`PhysicsShape` delegates shape creation to `plugin.initShape(type, parameters)` and then exposes filtering, material, density, compound children, bounding box, trigger state, and disposal. Concrete shape classes map to `PhysicsShapeType` values such as sphere, capsule, cylinder, box, convex hull, container, mesh, and heightfield.

`PhysicsConstraint` is a base wrapper around plugin constraints. Specialized classes store their typed options and call into plugin APIs for limits, motors, enabled state, collisions, body lookup, and disposal. If a feature needs a new constraint behavior, start by checking whether it belongs in the plugin contract or in a typed wrapper around existing plugin capability.

`PhysicsAggregate` is intentionally less explicit. It creates a body, derives shape sizes from transform/bounding data when possible, creates or accepts a shape, sets trigger/material/mass, and assigns the shape to the body. It is a convenient bridge from v1-style construction, but backend-sensitive code should still understand the underlying body and shape lifetime.

### Collision, Trigger, and Raycast Flow

In v1, collision reporting is centered on impostor callbacks and plugin body mapping. `PhysicsImpostor.onCollide` receives native body data, maps it to another impostor, and executes legacy and registered callbacks.

In v2, collision reporting is body/plugin observable based. `HavokPlugin` steps the world, reads collision and trigger events, and notifies global plugin observables plus body observables. `PhysicsBody.setCollisionCallbackEnabled` and `setCollisionEndedCallbackEnabled` write backend event masks through the plugin. Consumers that subscribe to collisions should own callback enablement and cleanup.

Raycasts use common result types:

- `packages/dev/core/src/Physics/castingResult.ts`
- `packages/dev/core/src/Physics/physicsRaycastResult.ts`

V1 raycast is part of the v1 plugin contract. V2 exposes `raycastToRef`, `raycast`, and `raycastMulti` through the engine and plugin. The Havok implementation consumes query flags such as membership mask, collide-with mask, trigger inclusion, and ignored body before returning sorted hit data.

## Navigation Runtime

Navigation is intentionally plugin-bounded. `packages/dev/core/src/Navigation/INavigationEngine.ts` defines `INavigationEnginePlugin`, `ICrowd`, `IAgentParameters`, and `INavMeshParameters`. The implementation in this tree is `packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts`.

`RecastJSPlugin` owns one Recast navmesh and optional worker state. Its constructor accepts an injected Recast object and logs when Recast is missing or passed as an unresolved function. `setWorkerURL` creates a worker when the environment supports it.

`createNavMesh(meshes, parameters, completion?)` is the build boundary. It extracts mesh geometry in world space, handles thin instances, maps Babylon navmesh parameters into Recast config fields, and either posts work to a worker or builds directly. The plugin does not subscribe to mesh movement and rebuild automatically; callers must rebuild or update obstacles when the world changes.

Query methods include:

- `createDebugNavMesh`
- `getClosestPoint`
- `getRandomPointAround`
- `moveAlong`
- `computePath`
- `computePathSmooth`
- `setDefaultQueryExtent`
- `getNavmeshData`
- `buildFromNavmeshData`
- obstacle add/remove helpers

`RecastJSCrowd` implements `ICrowd`. It owns a Recast crowd, scene observer, agent transform list, reach radii, and destination state. It registers on `scene.onBeforeAnimationsObservable`, so crowd-written transform positions are available before the normal animation pass for that frame. The crowd's `update(deltaTime)` also updates navmesh obstacles before stepping agents.

Crowd stepping can be fixed-step. `timeStep`, `maximumSubStepCount`, and `timeFactor` control how `update` subdivides the frame delta. Review these settings when investigating crowd jitter, destination overshoot, or inconsistent behavior between high and low frame rates.

## Actions and Behaviors

### Actions and Triggers

`AbstractActionManager` in `packages/dev/core/src/Actions/abstractActionManager.ts` owns static trigger counters through `Triggers`, `HasTriggers`, `HasPickTriggers`, and `HasSpecificTrigger`. These counters are global acceleration state for input/scene code.

`ActionManager` in `packages/dev/core/src/Actions/actionManager.ts` owns registered actions. `registerAction` rejects `OnEveryFrameTrigger` on non-scene managers, increments trigger counters, attaches the manager to the action, and prepares the action. `dispose` decrements static counts, clears actions, removes itself from `scene.actionManagers`, and clears owner mesh action managers.

`Action` in `packages/dev/core/src/Actions/action.ts` owns trigger options, optional condition, child chaining, and execution. `_evaluateConditionForCurrentFrame` caches condition result by scene render id. `_executeCurrent` runs the condition, notifies, executes the current active action, and advances the chain.

Built-in actions in `packages/dev/core/src/Actions/directActions.ts` mutate booleans, state, values, parentage, animation state, or execute user code. `packages/dev/core/src/Actions/interpolateValueAction.ts` creates a temporary `Animation` and runs it through `scene.beginDirectAnimation`.

Dispatch callers are the important debugging entry points:

- `packages/dev/core/src/Inputs/scene.inputManager.ts` handles pick/down/up/out/over/long/double pointer triggers and keyboard triggers.
- `packages/dev/core/src/scene.ts` handles every-frame and intersection triggers.

Intersection triggers in `scene.ts` use mesh intersection checks and manually fire enter/exit action chains. Pointer triggers depend on picked mesh action managers and scene pointer state.

### Behavior Attachment Lifecycle

`Behavior<T>` in `packages/dev/core/src/Behaviors/behavior.ts` is a small lifecycle interface. The engine-side host implementation is on `Node` in `packages/dev/core/src/node.ts`.

`Node.addBehavior` calls `behavior.init()`, defers attachment while scene loading unless requested otherwise, and then pushes the behavior. `Node.removeBehavior` calls `behavior.detach()`. Node disposal detaches all behavior instances.

That simple contract means behavior complexity is implementation-owned. `PointerDragBehavior` in `packages/dev/core/src/Behaviors/Meshes/pointerDragBehavior.ts` creates helper state, subscribes to pointer and before-render observables, manages drag plane/ray state, optionally detaches camera controls, and emits drag observables. `BaseSixDofDragBehavior` in `packages/dev/core/src/Behaviors/Meshes/baseSixDofDragBehavior.ts` owns virtual transform nodes and multi-pointer state. `FramingBehavior` in `packages/dev/core/src/Behaviors/Cameras/framingBehavior.ts` attaches to `ArcRotateCamera` observables and pointer state.

When reviewing a behavior, treat `attach` and `detach` as resource acquisition and release. The source pattern is observer-heavy, so stale observers and helper nodes are the main risk.

## FlowGraph Runtime

### Execution, Data, and Event Model

FlowGraph has three movement types:

- Event movement from scene/coordinator into event blocks.
- Signal movement through execution connections.
- Data movement through lazy data connections.

`FlowGraphCoordinator` in `packages/dev/core/src/FlowGraph/flowGraphCoordinator.ts` owns scene-level graph registration, custom events, throttling, and disposal. `MaxEventsPerType` and `MaxEventTypeExecutionPerFrame` bound custom-event execution. The coordinator's `onBeforeRenderObservable` handler clears execution counters and dispatches queued custom events when asynchronous dispatch is used.

`FlowGraph` in `packages/dev/core/src/FlowGraph/flowGraph.ts` owns graph state. It stores `_eventBlocks` by event type, `_allBlocks`, execution contexts, a scene reference, and a `FlowGraphSceneEventCoordinator`. `start()` creates a context if needed, attaches the event observer, starts pending event tasks, and manually fires scene-ready behavior when the scene is already ready. `pause()` detaches event observation and clears pending blocks while keeping contexts. `stop()` clears pending state and activations, detaches observation, and resets state.

Event block order is contextual. `_getContextualOrder` sorts by descending `initPriority`. Mesh pick ordering puts child mesh blocks before parent mesh blocks. Returning `false` from an event block stops propagation for that event type.

`FlowGraphContext` in `packages/dev/core/src/FlowGraph/flowGraphContext.ts` is the per-run state bag. It owns user variables, variable rich types, block-scoped execution variables, global context variables, connection values, pending async blocks, execution id, assets context, logging, right-handed data mode, and breakpoint control. `_notifyOnTick` writes global `timeSinceStart` and `deltaTime`, then calls `_executeOnTick` on pending blocks.

`FlowGraphDataConnection.getValue(context)` implements pull dataflow. Output connections cause their owner block to update outputs, then read the value from context. Input connections either return their default value or pull from the connected output. Inputs are singular; outputs can feed multiple inputs.

`FlowGraphSignalConnection._activateSignal(context)` implements push execution. Output signals activate connected input signals sorted by priority. Input activation checks breakpoints, notifies execution observers, times block execution, calls the owner block's `_execute`, and increments execution id.

`FlowGraphAsyncExecutionBlock` in `packages/dev/core/src/FlowGraph/flowGraphAsyncExecutionBlock.ts` adds `done`, pending task setup, per-tick work, cancellation, and reset. `FlowGraphEventBlock` in `packages/dev/core/src/FlowGraph/flowGraphEventBlock.ts` removes the inherited `in` signal, starts pending work without firing outputs, and fires both `done` and `out` when the event executes.

### Scene Event Coordinator

`FlowGraphSceneEventCoordinator` in `packages/dev/core/src/FlowGraph/flowGraphSceneEventCoordinator.ts` subscribes to:

- scene ready
- scene dispose
- scene before render
- pointer pick, down, up, and move
- mesh-under-pointer changes for pointer over/out
- keyboard down/up
- canvas blur

It tracks pressed keys by `event.code` and a virtual `CommandOrControl` key, then emits typed events from `FlowGraphEventType` in `packages/dev/core/src/FlowGraph/flowGraphEventType.ts`.

Custom events bypass this scene coordinator. `FlowGraphSendCustomEventBlock` calls `FlowGraphCoordinator.notifyCustomEvent`, while receive blocks subscribe to coordinator custom event observables. The coordinator can queue for the next before-render frame or dispatch synchronously, with per-frame execution limits.

### Serialization, Parsing, and Validation

`packages/dev/core/src/FlowGraph/serialization.ts` serializes primitives directly, math objects by class name and value, scene nodes and animation groups by identity fields, and JSON-safe objects recursively. It skips path converters and objects with functions. Parsing resolves nodes and animation groups back through the scene/assets context.

`packages/dev/core/src/FlowGraph/flowGraphParser.ts` reconstructs:

- coordinator settings
- graphs
- block instances through `blockFactory`
- config values
- block unique ids
- data inputs and outputs
- signal inputs and outputs
- connection topology
- contexts, variables, variable types, connection values, and assets-context ids

It throws when serialized connection ids cannot be resolved. Blocks that need a path converter are detected by `needsPathConverter` in `serialization.ts`.

`packages/dev/core/src/FlowGraph/flowGraphValidator.ts` checks for missing event blocks, required unconnected data inputs, non-event execution blocks without `in`, data type mismatches, unreachable blocks, and data dependency cycles. `ValidateFlowGraphWithBlockList` uses `FlowGraph._allBlocks` so validation can include registered but unreachable blocks.

### Simulation Bridge Blocks

Animation bridge blocks under `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation` create and control normal engine animations. They do not implement a separate animation evaluator. `flowGraphPlayAnimationBlock.ts` builds or uses an `AnimationGroup`, starts it, tracks active groups in context globals, and wires group observables into graph outputs. `flowGraphStopAnimationBlock.ts` can wait for a stop frame through pending tick work. `flowGraphPauseAnimationBlock.ts` calls `AnimationGroup.pause()`. `flowGraphInterpolationBlock.ts` creates animation objects and records their unique ids as interpolation animations for conflict handling.

Physics bridge blocks under `packages/dev/core/src/FlowGraph/Blocks/Execution/Physics` and `packages/dev/core/src/FlowGraph/Blocks/Data/Physics` are v2 body adapters. They call `PhysicsBody.applyForce`, `applyImpulse`, `setLinearVelocity`, `setAngularVelocity`, `setMotionType`, `getLinearVelocityToRef`, `getAngularVelocityToRef`, and `getMassProperties`. `flowGraphPhysicsCollisionEventBlock.ts` subscribes directly to a body collision observable and manages callback enablement per context.

Variable/property setters are also simulation-relevant. `packages/dev/core/src/FlowGraph/Blocks/Execution/flowGraphSetVariableBlock.ts` and `packages/dev/core/src/FlowGraph/Blocks/Execution/flowGraphSetPropertyBlock.ts` stop conflicting animation groups before forcing context variables or target properties.

## Hot Paths

- `packages/dev/core/src/Animations/animatable.core.ts`: `Scene._animate`, `Animatable._animate`, and `ProcessLateAnimationBindings` run every animation frame with active animations. Avoid per-frame allocation or broad scans in this path.
- `packages/dev/core/src/Animations/runtimeAnimation.ts`: `RuntimeAnimation.animate` performs frame math, event checks, interpolation, and property writes per runtime animation. Target path lookup is cached; do not undo that property.
- `packages/dev/core/src/Animations/animation.ts`: `_interpolate` is called for every runtime animation evaluation. Typed interpolation branches matter for CPU cost.
- `packages/dev/core/src/Animations/animationGroup.ts`: `start`, `stop`, and mask sync can create, pause, restart, and remove multiple animatables. Group operations can be O(number of targeted animations).
- `packages/dev/core/src/Bones/skeleton.ts`: `prepare` and `_computeTransformMatrices` run for dirty skeletons and feed skinning buffers/textures. Bone count multiplies cost directly.
- `packages/dev/core/src/Morph/morphTargetManager.ts`: `_syncActiveTargets`, `synchronize`, and `_bind` manage active target state and GPU-facing buffers/textures. Influence boundary crossings are more expensive than ordinary nonzero value changes.
- `packages/dev/core/src/BakedVertexAnimation/bakedVertexAnimationManager.ts`: `bind` is a render-time effect binding path. It should remain a small constant-cost operation.
- `packages/dev/core/src/Physics/joinedPhysicsEngineComponent.ts`: `_advancePhysicsEngineStep` can loop multiple substeps per rendered frame.
- `packages/dev/core/src/Physics/v1/physicsEngine.ts`: `_step` regenerates required bodies and delegates to plugin step over impostors.
- `packages/dev/core/src/Physics/v2/physicsEngine.ts`: `_step` delegates to plugin step over all bodies.
- `packages/dev/core/src/Physics/v2/Plugins/havokPlugin.ts`: `executeStep`, transform sync, collision notification, trigger notification, and raycasts are backend hot paths.
- `packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts`: navmesh build is geometry-size dependent; crowd `update` runs from `scene.onBeforeAnimationsObservable`.
- `packages/dev/core/src/Actions/actionManager.ts`: `processTrigger` scans actions for matching triggers. Pointer-heavy scenes depend on static trigger counters and pick-trigger checks to avoid unnecessary work.
- `packages/dev/core/src/scene.ts`: every-frame actions and intersection checks run from the scene frame path.
- `packages/dev/core/src/Behaviors/Meshes/pointerDragBehavior.ts`: pointer move and before-render observers run during active interaction.
- `packages/dev/core/src/FlowGraph/flowGraph.ts`: event dispatch walks contexts and event blocks. Context count multiplies event work.
- `packages/dev/core/src/FlowGraph/flowGraphDataConnection.ts`: data outputs update lazily when pulled, so apparently simple `getValue` calls can execute upstream block logic.
- `packages/dev/core/src/FlowGraph/flowGraphContext.ts`: pending async blocks are ticked every scene-before-render event.

## Backend Plugin Contracts

### Physics Common Contract

`packages/dev/core/src/Physics/IPhysicsEngine.ts` is the shared engine-facing shape. It is intentionally small: gravity, plugin version, time step/sub time step, dispose, plugin lookup, raycast, and `_step`. Version-specific plugin contracts carry the real backend surface.

### Physics v1 Plugin Contract

`packages/dev/core/src/Physics/v1/IPhysicsEnginePlugin.ts` is the v1 backend contract. The engine and impostors call into it for:

- world/name/version support
- gravity and timestep
- `executeStep(delta, impostors)`
- body generation and removal
- joint generation and removal
- transform push/pull
- velocities
- mass, friction, restitution
- force and impulse application
- sleep and wake
- raycast and raycast-to-ref
- joint motor and limit controls
- shape size/radius queries
- plugin disposal

The contract also includes optional soft-body related hooks. A backend can expose specialized behavior, but the engine-facing v1 lifecycle still flows through impostors and plugin methods.

### Physics v2 Plugin Contract

`packages/dev/core/src/Physics/v2/IPhysicsEnginePlugin.ts` is broader and more explicit. It defines shape, motion, prestep, event, constraint, axis, limit, and motor enums, then requires plugin methods for:

- world/name/version support
- gravity, timestep, velocity limits, and stepping
- body initialization, thin-instance initialization, sync, transform sync, disposal, and geometry queries
- shape assignment, shape creation, filtering, material, density, children, bounds, trigger state, and disposal
- body motion/mass/damping/velocity/force/impulse/torque APIs
- constraints, limits, motors, collisions, enabled state, and disposal
- collision and collision-ended observables
- gravity factor and target transforms
- raycasts
- plugin disposal

`packages/dev/core/src/Physics/v2/Plugins/havokPlugin.ts` is the concrete implementation inspected here. It owns Havok world regions, body/shape/constraint native objects, event masks, event translation, sync, raycast query collection, and disposal.

### Navigation Plugin Contract

`packages/dev/core/src/Navigation/INavigationEngine.ts` defines the navigation backend boundary. `RecastJSPlugin` implements that contract with injected Recast objects. The contract covers navmesh creation, debug mesh creation, closest/random/move/path queries, crowd creation, query extent, navmesh data serialization, timestep/substep controls, dynamic obstacles, and disposal.

Recast is not hidden behind scene geometry state. The plugin consumes explicit mesh arrays at build time and explicit obstacle calls at runtime. Moving meshes do not implicitly change the navmesh.

## Extension Points

- Add a new animation data behavior by extending `Animation` or its interpolation/key/event handling in `packages/dev/core/src/Animations/animation.ts`, then verify `RuntimeAnimation` and serialization behavior.
- Add a new runtime animation control by using scene animation APIs in `packages/dev/core/src/Animations/animatable.core.ts` rather than bypassing `Animatable` and `RuntimeAnimation`.
- Add coordinated animation features in `packages/dev/core/src/Animations/animationGroup.ts` when the behavior spans multiple target animations.
- Add skeletal helpers beside `packages/dev/core/src/Bones/boneIKController.ts` or `packages/dev/core/src/Bones/boneLookController.ts` when the feature manipulates bones, but keep matrix ownership in `Bone` and `Skeleton`.
- Add morph features through `MorphTarget` or `MorphTargetManager`; do not duplicate active target bookkeeping in mesh code.
- Add v2 physics feature wrappers around `PhysicsBody`, `PhysicsShape`, or `PhysicsConstraint` when they are engine concepts; extend `IPhysicsEnginePluginV2` only when backend capability is required.
- Add v1 support only when compatibility with impostor-based APIs is required. New physics features should prefer v2 unless there is a concrete compatibility reason.
- Add navigation features through `INavigationEnginePlugin` or `ICrowd` if they must be backend-neutral; Recast-only behavior belongs in `recastJSPlugin.ts`.
- Add an action by subclassing `Action` or adding to built-in action files, and register through `ActionManager`. Preserve static trigger counter behavior.
- Add a behavior by implementing `Behavior<T>` and making `attach`/`detach` symmetrical. Behaviors should own their observers and helper nodes explicitly.
- Add a FlowGraph block by registering a class name in the FlowGraph block catalog, implementing data/signal ports, serialization needs, and validation expectations. Bridge blocks should call existing engine APIs rather than reimplementing subsystem logic.
- Add FlowGraph event sources through `FlowGraphSceneEventCoordinator` only when the event is scene-wide. Object-specific events, like v2 physics collisions, can subscribe directly from an event block if cleanup is per context.

## Failure Modes

- Invalid animation target property paths throw from `RuntimeAnimation._preparePath`. Dynamic property creation can hide bugs until animation start.
- Original value capture in `RuntimeAnimation._getOriginalValues` can inherit from an existing active animation. Review overlapping animations before assuming the original value is the target's current property.
- Zero-weight animation still has runtime state. `Animatable._animate` has active-pause behavior after repeated zero-weight evaluation.
- Weighted animation can look wrong when a fix updates direct property writes but not late binding in `ProcessLateAnimationBindings`.
- `AnimationGroup` state can diverge from per-target state when masks pause/restart only a subset of animatables.
- `AnimationGroup.removeUnmaskedAnimations()` removes data, not just runtime activity.
- Bone changes that do not mark the skeleton dirty will not reliably update skinning buffers.
- Initial skin matrix paths require mesh-specific skeleton buffers. Calling `getTransformMatrices` without the mesh can fail when `needInitialSkinMatrix` is true.
- Morph target influence changes within nonzero range are cheaper than zero/nonzero crossings. Code that toggles many influences can force repeated manager sync.
- Frozen morph manager updates defer synchronization. Always account for `_mustSynchronize` and delayed influence updates.
- BVA baking can mutate timing-visible scene state because the synchronous path starts animations and renders per sampled frame.
- Physics enablement without a supported plugin logs or throws along the source path in `joinedPhysicsEngineComponent.ts`.
- Plugin version mismatch sends callers into the wrong engine generation or unsupported path.
- V1 impostor parent/compound behavior is rooted in `PhysicsImpostor._init` and engine root-body generation. Child impostors are not independent bodies in the same way v2 bodies are.
- V1 `disableBidirectionalTransformation` changes transform synchronization expectations.
- V2 body construction requires physics to be enabled and v2. Creating a `PhysicsBody` before scene physics setup is not recoverable by later plugin assignment.
- V2 body/shape lifetime is split. Disposing a body does not mean every external shape reference is gone unless ownership is clear.
- Collision callbacks require backend event masks. Subscribing without enablement, or enabling without cleanup, causes missed events or stale backend work.
- Raycast query flags can intentionally ignore triggers or bodies. Treat "raycast missed" reports as query-contract issues before treating them as broadphase bugs.
- Recast plugin construction depends on an injected Recast object. Passing an unresolved async factory is explicitly handled as an error path.
- Recast navmesh geometry is build-time input. Moving meshes are not automatically reflected unless the navmesh or obstacles are updated.
- Action static trigger counters must remain balanced on register/dispose; stale counts can keep input paths doing unnecessary work.
- `OnEveryFrameTrigger` is valid only on `scene.actionManager`.
- Behavior observer leaks usually come from incomplete `detach`.
- FlowGraph data pulls can execute upstream output update logic. A pure-looking data read may have runtime cost.
- FlowGraph async/event blocks must cancel pending tasks and observers in `_cancelPendingTasks`; otherwise stop, pause, block removal, or graph disposal leaves work alive.
- FlowGraph parser throws on missing serialized connection ids. Serialization changes need parse compatibility.
- FlowGraph validation allows warnings and errors with different severity. Do not treat a warning-only graph the same as a validated error-free graph without an explicit policy.

## Code Review Checklist

- Confirm the frame owner: scene animation extension, physics component, Recast crowd observer, input manager, behavior observer, action trigger, or FlowGraph event.
- For animation changes, trace `Animation` data, `RuntimeAnimation` state, `Animatable` timing, and late binding. Include AnimationGroup behavior when multiple targets are involved.
- For AnimationGroup changes, test mentally against masks, stop callbacks, `skipOnAnimationEnd`, direct animation creation, and scene active animatable sorting.
- For skeleton changes, preserve dirty marking, render-id caching, initial skin matrix behavior, matrix texture updates, and the identity tail matrix.
- For morph changes, distinguish stream layout, influence value, active target list, and texture-mode support.
- For BVA changes, verify both bake-time skeleton sampling and runtime manager binding.
- For physics changes, identify v1 or v2 first. Do not mix impostor assumptions with body/shape/constraint assumptions.
- For v1, verify body regeneration, parent impostor handling, plugin transform sync, callbacks, and joint plugin ownership.
- For v2, verify body creation timing, transform node disposal, shape ownership, thin-instance behavior, event masks, constraints, and plugin disposal.
- For raycasts/collisions, inspect query flags, trigger settings, ignored body, callback enablement, and observer cleanup.
- For navigation, confirm whether the feature belongs in the backend-neutral interface or the Recast implementation. Verify mesh data extraction, worker behavior, and crowd update ordering.
- For actions, keep trigger counters balanced and ensure new triggers have dispatch callers.
- For behaviors, make `attach` and `detach` symmetrical and avoid retaining scene/camera/node references after detach.
- For FlowGraph changes, verify context-local state, connection serialization, block registration, validation, pending async cancellation, and graph start/pause/stop semantics.
- For FlowGraph simulation bridge blocks, call engine APIs and handle conflicts with currently running animations or body observables explicitly.

## Source Files to Read First

| Topic | First files |
| --- | --- |
| Animation frame timing | `packages/dev/core/src/Animations/animatable.core.ts`, `packages/dev/core/src/Animations/runtimeAnimation.ts`, `packages/dev/core/src/Animations/animation.ts` |
| Animation groups | `packages/dev/core/src/Animations/animationGroup.ts`, `packages/dev/core/src/Animations/animationGroupMask.ts` |
| Skeletons and bones | `packages/dev/core/src/Bones/skeleton.ts`, `packages/dev/core/src/Bones/bone.ts` |
| Morph targets | `packages/dev/core/src/Morph/morphTarget.ts`, `packages/dev/core/src/Morph/morphTargetManager.ts` |
| Baked vertex animation | `packages/dev/core/src/BakedVertexAnimation/vertexAnimationBaker.ts`, `packages/dev/core/src/BakedVertexAnimation/bakedVertexAnimationManager.ts` |
| Physics scene registration | `packages/dev/core/src/Physics/joinedPhysicsEngineComponent.ts`, `packages/dev/core/src/Physics/physicsEngineComponent.ts`, `packages/dev/core/src/Physics/IPhysicsEngine.ts` |
| Physics v1 | `packages/dev/core/src/Physics/v1/physicsEngine.ts`, `packages/dev/core/src/Physics/v1/physicsImpostor.ts`, `packages/dev/core/src/Physics/v1/IPhysicsEnginePlugin.ts`, `packages/dev/core/src/Physics/v1/physicsJoint.ts` |
| Physics v2 | `packages/dev/core/src/Physics/v2/physicsEngine.ts`, `packages/dev/core/src/Physics/v2/physicsBody.ts`, `packages/dev/core/src/Physics/v2/physicsShape.ts`, `packages/dev/core/src/Physics/v2/physicsConstraint.ts`, `packages/dev/core/src/Physics/v2/physicsAggregate.ts`, `packages/dev/core/src/Physics/v2/IPhysicsEnginePlugin.ts`, `packages/dev/core/src/Physics/v2/Plugins/havokPlugin.ts` |
| Physics results and helpers | `packages/dev/core/src/Physics/castingResult.ts`, `packages/dev/core/src/Physics/physicsRaycastResult.ts`, `packages/dev/core/src/Physics/physicsHelper.ts` |
| Navigation | `packages/dev/core/src/Navigation/INavigationEngine.ts`, `packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts` |
| Actions | `packages/dev/core/src/Actions/abstractActionManager.ts`, `packages/dev/core/src/Actions/actionManager.ts`, `packages/dev/core/src/Actions/action.ts`, `packages/dev/core/src/Actions/actionEvent.ts`, `packages/dev/core/src/Actions/condition.ts`, `packages/dev/core/src/Actions/directActions.ts`, `packages/dev/core/src/Actions/interpolateValueAction.ts`, `packages/dev/core/src/Inputs/scene.inputManager.ts` |
| Behaviors | `packages/dev/core/src/Behaviors/behavior.ts`, `packages/dev/core/src/node.ts`, `packages/dev/core/src/Behaviors/Meshes/pointerDragBehavior.ts`, `packages/dev/core/src/Behaviors/Meshes/baseSixDofDragBehavior.ts`, `packages/dev/core/src/Behaviors/Cameras/framingBehavior.ts` |
| FlowGraph core | `packages/dev/core/src/FlowGraph/flowGraphCoordinator.ts`, `packages/dev/core/src/FlowGraph/flowGraph.ts`, `packages/dev/core/src/FlowGraph/flowGraphContext.ts`, `packages/dev/core/src/FlowGraph/flowGraphBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphDataConnection.ts`, `packages/dev/core/src/FlowGraph/flowGraphSignalConnection.ts` |
| FlowGraph events and async | `packages/dev/core/src/FlowGraph/flowGraphSceneEventCoordinator.ts`, `packages/dev/core/src/FlowGraph/flowGraphEventType.ts`, `packages/dev/core/src/FlowGraph/flowGraphExecutionBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphAsyncExecutionBlock.ts`, `packages/dev/core/src/FlowGraph/flowGraphEventBlock.ts` |
| FlowGraph serialization and validation | `packages/dev/core/src/FlowGraph/serialization.ts`, `packages/dev/core/src/FlowGraph/flowGraphParser.ts`, `packages/dev/core/src/FlowGraph/flowGraphValidator.ts`, `packages/dev/core/src/FlowGraph/Blocks/flowGraphBlockFactory.ts`, `packages/dev/core/src/FlowGraph/Blocks/flowGraphBlockNames.ts` |
| FlowGraph animation/physics bridges | `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation/flowGraphPlayAnimationBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation/flowGraphStopAnimationBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation/flowGraphPauseAnimationBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Animation/flowGraphInterpolationBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Physics/flowGraphApplyForceBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Physics/flowGraphApplyImpulseBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Physics/flowGraphSetLinearVelocityBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Physics/flowGraphSetAngularVelocityBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Execution/Physics/flowGraphSetPhysicsMotionTypeBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Data/Physics/flowGraphGetLinearVelocityBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Data/Physics/flowGraphGetAngularVelocityBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Data/Physics/flowGraphGetPhysicsMassPropertiesBlock.ts`, `packages/dev/core/src/FlowGraph/Blocks/Event/flowGraphPhysicsCollisionEventBlock.ts` |
