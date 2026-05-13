## Table of Contents

- [Scope](#scope)
- [Source Map](#source-map)
- [Animation Runtime](#animation-runtime)
- [Animation Groups](#animation-groups)
- [Skeletal Animation](#skeletal-animation)
- [Morph Targets](#morph-targets)
- [Baked Vertex Animation](#baked-vertex-animation)
- [Physics Scene Integration](#physics-scene-integration)
- [Physics V1: Impostors, Joints, Plugins](#physics-v1-impostors-joints-plugins)
- [Physics V2: Bodies, Shapes, Constraints, Plugins](#physics-v2-bodies-shapes-constraints-plugins)
- [Navigation And Crowds](#navigation-and-crowds)
- [Runtime Ordering Notes](#runtime-ordering-notes)

# Animation, Physics, And Navigation

## Scope

This note is source-oriented. It describes how the simulation-facing runtime pieces fit together in the Babylon.js core sources under:

- `packages/dev/core/src/Animations`
- `packages/dev/core/src/BakedVertexAnimation`
- `packages/dev/core/src/Bones`
- `packages/dev/core/src/Morph`
- `packages/dev/core/src/Physics`
- `packages/dev/core/src/Navigation`

It is not an API tutorial. The intent is to make it faster to move from a runtime behavior to the class files that own it.

## Source Map

| Area | Main source paths |
| --- | --- |
| Animation data and interpolation | `packages/dev/core/src/Animations/animation.ts`, `packages/dev/core/src/Animations/animationKey.ts`, `packages/dev/core/src/Animations/animationEvent.ts`, `packages/dev/core/src/Animations/easing.ts`, `packages/dev/core/src/Animations/animationRange.ts`, `packages/dev/core/src/Animations/animationPropertiesOverride.ts` |
| Running animations | `packages/dev/core/src/Animations/runtimeAnimation.ts`, `packages/dev/core/src/Animations/animatable.core.ts`, `packages/dev/core/src/Animations/animatable.interface.ts`, `packages/dev/core/src/Animations/animatable.ts` |
| Coordinated animation sets | `packages/dev/core/src/Animations/animationGroup.ts`, `packages/dev/core/src/Animations/animationGroupMask.ts` |
| Skeletons and bones | `packages/dev/core/src/Bones/skeleton.ts`, `packages/dev/core/src/Bones/bone.ts`, `packages/dev/core/src/Bones/skeleton.functions.ts`, `packages/dev/core/src/Bones/boneIKController.ts`, `packages/dev/core/src/Bones/boneLookController.ts` |
| Morphing | `packages/dev/core/src/Morph/morphTarget.ts`, `packages/dev/core/src/Morph/morphTargetManager.ts` |
| Baked vertex animation | `packages/dev/core/src/BakedVertexAnimation/vertexAnimationBaker.ts`, `packages/dev/core/src/BakedVertexAnimation/bakedVertexAnimationManager.ts` |
| Physics scene bridge | `packages/dev/core/src/Physics/joinedPhysicsEngineComponent.ts`, `packages/dev/core/src/Physics/physicsEngineComponent.ts`, `packages/dev/core/src/Physics/IPhysicsEngine.ts`, `packages/dev/core/src/Physics/physicsHelper.ts` |
| Physics v1 | `packages/dev/core/src/Physics/v1/physicsEngine.ts`, `packages/dev/core/src/Physics/v1/physicsImpostor.ts`, `packages/dev/core/src/Physics/v1/physicsJoint.ts`, `packages/dev/core/src/Physics/v1/IPhysicsEnginePlugin.ts`, `packages/dev/core/src/Physics/v1/Plugins/cannonJSPlugin.ts`, `packages/dev/core/src/Physics/v1/Plugins/ammoJSPlugin.ts`, `packages/dev/core/src/Physics/v1/Plugins/oimoJSPlugin.ts` |
| Physics v2 | `packages/dev/core/src/Physics/v2/physicsEngine.ts`, `packages/dev/core/src/Physics/v2/physicsBody.ts`, `packages/dev/core/src/Physics/v2/physicsShape.ts`, `packages/dev/core/src/Physics/v2/physicsConstraint.ts`, `packages/dev/core/src/Physics/v2/physicsAggregate.ts`, `packages/dev/core/src/Physics/v2/IPhysicsEnginePlugin.ts`, `packages/dev/core/src/Physics/v2/Plugins/havokPlugin.ts`, `packages/dev/core/src/Physics/v2/characterController.ts`, `packages/dev/core/src/Physics/v2/ragdoll.ts` |
| Navigation | `packages/dev/core/src/Navigation/INavigationEngine.ts`, `packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts` |

## Animation Runtime

`Animation` in `packages/dev/core/src/Animations/animation.ts` is the reusable clip definition: target property path, frame rate, data type, loop mode, keys, ranges, events, and easing. The interpolation implementation lives there, including handling for floats, vectors, quaternions, matrices, colors, sizes, constant/cycle/relative/yoyo modes, and additive conversion.

`RuntimeAnimation` in `packages/dev/core/src/Animations/runtimeAnimation.ts` is the per-target execution state for one `Animation`. It resolves the target property path once, caches original values, tracks the current frame, manages loop/event state, computes frame position from elapsed milliseconds and `framePerSecond`, then writes the interpolated value back to the active target.

`Animatable` in `packages/dev/core/src/Animations/animatable.core.ts` groups one or more `RuntimeAnimation` instances for a target. Its constructor appends itself to `scene._activeAnimatables`; `appendAnimations` creates runtime animations; `_animate` advances each runtime animation; `pause`, `restart`, `stop`, `goToFrame`, `syncWith`, `weight`, `speedRatio`, and blending helpers control playback.

The same file installs the scene-level runtime through `AddAnimationExtensions`. The important scene methods are implemented there, not in `scene.ts`:

- `Scene._animate` computes scaled delta time, advances `scene._animationTime`, iterates `scene._activeAnimatables`, and then processes late animation bindings.
- `Scene.beginAnimation` starts animations from `target.animations` and optionally recurses into `target.getAnimatables()`.
- `Scene.beginDirectAnimation` starts a caller-provided list of `Animation` objects on one target.
- `Scene.stopAnimation`, `Scene.stopAllAnimations`, `Scene.getAnimatableByTarget`, and `Scene.getAllAnimatablesByTarget` manage active animatables.

Weighted animation has a special late-binding path. `RuntimeAnimation.setValue` can register target/property updates for deferred blending; `RegisterTargetForLateAnimationBinding` and `ProcessLateAnimationBindings` in `packages/dev/core/src/Animations/animatable.core.ts` combine override and additive animations after all runtime animations have produced current values. Matrix and quaternion blending get dedicated paths to avoid naive component mixing where possible.

## Animation Groups

`AnimationGroup` in `packages/dev/core/src/Animations/animationGroup.ts` coordinates multiple `TargetedAnimation` pairs. A targeted animation binds one `Animation` to one target; the group owns the aggregate frame range, current animatables, weight, speed ratio, loop/additive flags, play order, and observables.

Key runtime calls in `AnimationGroup`:

- `addTargetedAnimation` adds a clip-target pair and expands the group frame range.
- `normalize` makes targeted animations cover a shared begin/end interval.
- `start` creates per-target `Animatable` instances through scene animation APIs and wires end/loop callbacks.
- `pause`, `play`, `restart`, `reset`, `stop`, `goToFrame`, and `setWeightForAllAnimatables` fan out to the active animatables.
- `clone`, `serialize`, `Parse`, and `MakeAnimationAdditive` cover reuse and asset loading paths.

`AnimationGroupMask` in `packages/dev/core/src/Animations/animationGroupMask.ts` is a runtime filter over target names. `AnimationGroup.syncWithMask` pauses animatables whose target names are not retained and restarts those retained by the active mask. `removeUnmaskedAnimations` is the destructive cleanup path when masked-out animation data is no longer needed.

## Skeletal Animation

Skeleton runtime is split between `Skeleton` and `Bone`.

`Skeleton` in `packages/dev/core/src/Bones/skeleton.ts` owns the bone list, skeleton-level animations, animation ranges, transform matrix buffers, optional bone matrix texture, and scene registration. `getTransformMatrices` and `getTransformMatrixTexture` are the rendering-facing outputs. `prepare` recomputes matrix data when dirty or when an initial skin matrix is needed. `_computeTransformMatrices` writes the final matrices from each bone into the float buffer used by skinning.

`Bone` in `packages/dev/core/src/Bones/bone.ts` stores local, bind, inverse bind, absolute, rest, and final matrices. Mutating a bone marks the skeleton dirty, and `computeAbsoluteTransforms` refreshes hierarchy transforms. Bones also expose local position/rotation/scaling accessors and can be linked to transform nodes for node-driven skeleton data.

Animation-wise, a skeleton is an `IAnimatable`. `Skeleton.beginAnimation` starts a named animation range on the skeleton; `copyAnimationRange` copies ranges from another skeleton and can rescale translated keys for different dimensions or bone lengths. `returnToRest` resets bones to rest matrices, and `enableBlending` applies blending flags to bone/skeleton animations.

Additional skeletal helpers:

- `packages/dev/core/src/Bones/skeleton.functions.ts` creates skeletons from transform node hierarchies.
- `packages/dev/core/src/Bones/boneIKController.ts` adjusts bones to solve IK-like constraints.
- `packages/dev/core/src/Bones/boneLookController.ts` rotates a bone toward a target.

## Morph Targets

`MorphTarget` in `packages/dev/core/src/Morph/morphTarget.ts` is an animatable target containing per-vertex deltas for positions, normals, tangents, UVs, UV2s, and colors. Its main runtime property is `influence`; changing between zero and nonzero notifies the manager that active target layout may need to change. Because it implements `IAnimatable`, influence or other target properties can be driven by the standard animation system.

`MorphTargetManager` in `packages/dev/core/src/Morph/morphTargetManager.ts` owns target registration, active target selection, influence arrays, feature flags, and GPU upload state. It can operate with classic vertex attributes or texture storage. Texture mode is controlled by `MorphTargetManager.EnableTextureStorage`, device capabilities, and manager settings such as `numMaxInfluencers`. `_syncActiveTargets` rebuilds active target data, records which vertex attributes are supported, and updates the texture/index state used by shader binding.

The practical data flow is:

1. A mesh references a `MorphTargetManager`.
2. The manager tracks all targets and which targets have nonzero influence.
3. The material/shader side uses manager flags and buffers/textures to include morphing attributes.
4. Animations can drive `MorphTarget.influence`, which triggers manager synchronization when a target enters or leaves the active set.

## Baked Vertex Animation

Baked vertex animation is a skeleton animation optimization path.

`VertexAnimationBaker` in `packages/dev/core/src/BakedVertexAnimation/vertexAnimationBaker.ts` samples a skeleton over one or more `AnimationRange` instances. For each frame, it drives the skeleton animation, forces matrix computation, and writes `(boneCount + 1) * 16` matrix values into a frame row. It can produce full float data or half-float data, create a `RawTexture`, and serialize/deserialize the baked array.

`BakedVertexAnimationManager` in `packages/dev/core/src/BakedVertexAnimation/bakedVertexAnimationManager.ts` is the runtime binding object placed on a mesh. It stores:

- `texture`: the baked animation texture.
- `animationParameters`: a `Vector4(startFrame, endFrame, offset, speedFramesPerSecond)`.
- `time`: the frame-time selector used by the shader.
- `isEnabled`: a mesh attribute dirtying switch.

At render binding time, `bind` sends inverted texture size, current time, per-mesh animation parameters, and the texture to the effect. The runtime tradeoff is explicit: baking avoids evaluating the skeleton on the CPU each frame, but the animation is limited to sampled matrix frames encoded into texture data.

## Physics Scene Integration

`packages/dev/core/src/Physics/joinedPhysicsEngineComponent.ts` is the shared scene bridge for physics v1 and v2. It extends `Scene` with `enablePhysics`, `disablePhysicsEngine`, `isPhysicsEnabled`, `getPhysicsEngine`, `onBeforePhysicsObservable`, and `onAfterPhysicsObservable`.

`Scene.enablePhysics` chooses the engine implementation by plugin version:

- No plugin or plugin version `1` creates `PhysicsEngine` from `packages/dev/core/src/Physics/v1/physicsEngine.ts`.
- Plugin version `2` creates `PhysicsEngine` from `packages/dev/core/src/Physics/v2/physicsEngine.ts`.

Scene stepping is centralized in `Scene._advancePhysicsEngineStep` in `joinedPhysicsEngineComponent.ts`. It applies the engine sub time step when configured, notifies before/after physics observables, and calls the engine `_step` method with seconds.

`packages/dev/core/src/Physics/physicsEngineComponent.ts` is a back-compat import file that wires the joined component plus v1 and v2 mesh/node extensions.

## Physics V1: Impostors, Joints, Plugins

V1 is the older impostor-based API. The central classes are:

- `PhysicsEngine` in `packages/dev/core/src/Physics/v1/physicsEngine.ts`
- `PhysicsImpostor` in `packages/dev/core/src/Physics/v1/physicsImpostor.ts`
- `PhysicsJoint` and subclasses in `packages/dev/core/src/Physics/v1/physicsJoint.ts`
- `IPhysicsEnginePlugin` in `packages/dev/core/src/Physics/v1/IPhysicsEnginePlugin.ts`

The v1 engine owns arrays of impostors and impostor joints. `_step` regenerates bodies that require initialization, clamps invalid frame delta values, and delegates the solve to the plugin through `executeStep(delta, impostors)`. The plugin contract includes gravity, timestep, body generation/removal, joint generation/removal, transformations, velocities, mass/friction/restitution, raycasts, force/impulse application, sleep/wake, and joint motor/limit updates.

`PhysicsImpostor` is a wrapper around a physics-enabled object plus a plugin-native body. It supports common shape constants such as `SphereImpostor`, `BoxImpostor`, `PlaneImpostor`, `MeshImpostor`, `CapsuleImpostor`, `CylinderImpostor`, `ParticleImpostor`, `HeightmapImpostor`, `ConvexHullImpostor`, `CustomImpostor`, `RopeImpostor`, `ClothImpostor`, and `SoftbodyImpostor`. The v1 mesh extension in `packages/dev/core/src/Physics/v1/physicsEngineComponent.ts` adds `AbstractMesh.physicsImpostor`, `getPhysicsImpostor`, `applyImpulse`, and `setPhysicsLinkWith`.

V1 plugin implementations are:

- `CannonJSPlugin` in `packages/dev/core/src/Physics/v1/Plugins/cannonJSPlugin.ts`
- `AmmoJSPlugin` in `packages/dev/core/src/Physics/v1/Plugins/ammoJSPlugin.ts`
- `OimoJSPlugin` in `packages/dev/core/src/Physics/v1/Plugins/oimoJSPlugin.ts`

Ammo owns the most specialized v1 paths, including soft body, cloth, rope, and custom shape creation. Cannon and Oimo cover rigid body workflows and plugin-specific shape/raycast handling.

## Physics V2: Bodies, Shapes, Constraints, Plugins

V2 separates body, shape, material, and constraint concepts instead of combining them into an impostor.

`PhysicsEngine` in `packages/dev/core/src/Physics/v2/physicsEngine.ts` owns active `PhysicsBody` instances and delegates all simulation work to an `IPhysicsEnginePluginV2`. It exposes gravity, timestep, sub timestep, velocity limits, body registration, and raycast variants including multi-hit raycasts.

`PhysicsBody` in `packages/dev/core/src/Physics/v2/physicsBody.ts` attaches simulation state to a `TransformNode`. It initializes the plugin body, supports single transform nodes and thin instances, stores the associated `PhysicsShape`, and exposes motion type, prestep type, mass properties, damping, velocities, impulses, forces, torques, event masks, collision observables, gravity factor, target transforms, clone, and dispose. Motion type is defined in `IPhysicsEnginePlugin.ts` as `STATIC`, `ANIMATED`, or `DYNAMIC`; prestep is `DISABLED`, `TELEPORT`, or `ACTION`.

`PhysicsShape` in `packages/dev/core/src/Physics/v2/physicsShape.ts` represents collision geometry. Shape types are declared in `packages/dev/core/src/Physics/v2/IPhysicsEnginePlugin.ts`: sphere, capsule, cylinder, box, convex hull, container, mesh, and heightfield. Shapes own material/density, filter masks, child shapes, bounding boxes, trigger state, and plugin data.

`PhysicsConstraint` in `packages/dev/core/src/Physics/v2/physicsConstraint.ts` is the base holder for plugin constraints. Specialized classes include `Physics6DoFConstraint`, `BallAndSocketConstraint`, `DistanceConstraint`, `HingeConstraint`, `SliderConstraint`, `LockConstraint`, `PrismaticConstraint`, and `SpringConstraint`. Constraint axes, limit modes, motor types, and constraint types are declared in `IPhysicsEnginePlugin.ts`.

`PhysicsAggregate` in `packages/dev/core/src/Physics/v2/physicsAggregate.ts` is a convenience wrapper that creates a body, shape, and material together. It is intentionally a transition/prototyping helper: easier to construct, less explicit than managing body and shape objects yourself.

The v2 plugin contract in `packages/dev/core/src/Physics/v2/IPhysicsEnginePlugin.ts` is much broader than v1. It includes body initialization, instance update, sync, shape assignment, event masks, motion/mass/damping/velocity operations, force/impulse/torque operations, collision and trigger observables, shape creation and filtering, material/density, compound children, constraints, raycasts, and disposal.

The primary v2 plugin implementation in this tree is `HavokPlugin` at `packages/dev/core/src/Physics/v2/Plugins/havokPlugin.ts`. It owns Havok world setup, stepping, collision/trigger notification, body/instance creation, shape creation, constraint creation, raycasts, and disposal.

Related v2 helpers:

- `packages/dev/core/src/Physics/v2/characterController.ts` defines `PhysicsCharacterController` and character support state.
- `packages/dev/core/src/Physics/v2/ragdoll.ts` builds ragdoll bodies/constraints around skeleton bones.
- `packages/dev/core/src/Physics/physicsHelper.ts` provides radial explosion, gravitational field, updraft, and vortex helpers for both v1 impostors and v2 bodies.
- `packages/dev/core/src/Physics/v2/physicsEngineComponent.ts` adds `TransformNode.physicsBody`, `getPhysicsBody`, `applyImpulse`, `applyAngularImpulse`, and `applyTorque`.

## Navigation And Crowds

Navigation is plugin-driven through `INavigationEnginePlugin` and `ICrowd` in `packages/dev/core/src/Navigation/INavigationEngine.ts`.

The concrete implementation in this source tree is `RecastJSPlugin` in `packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts`. It wraps Recast/Detour objects and owns one `navMesh` instance. `createNavMesh` collects indices and world-space positions from input meshes, including thin instance world matrices, then builds a Recast config from `INavMeshParameters`. If a worker URL has been set and a completion callback is provided, mesh data is posted to the worker; otherwise creation is blocking.

Core navmesh operations in `RecastJSPlugin`:

- `createDebugNavMesh` converts Recast debug triangles into a Babylon `Mesh`.
- `getClosestPoint`, `getRandomPointAround`, `moveAlong`, `computePath`, and `computePathSmooth` convert between Babylon `Vector3` values and Recast vector objects.
- `setDefaultQueryExtent` controls spatial query bounds.
- `getNavmeshData` and `buildFromNavmeshData` serialize/restore the Recast navmesh memory buffer.
- `addCylinderObstacle`, `addBoxObstacle`, and `removeObstacle` forward dynamic obstacle operations to the navmesh.
- `setTimeStep`, `setMaximumSubStepCount`, and `timeFactor` tune crowd update stepping.

`RecastJSCrowd` in the same file implements `ICrowd`. It creates a Detour crowd from the plugin navmesh, stores one `TransformNode` per agent, and registers an observer on `scene.onBeforeAnimationsObservable`. Every update it refreshes navmesh obstacles, advances the crowd using fixed substeps when configured, writes agent positions back to the stored transform nodes, and emits `onReachTargetObservable` when an armed destination enters the configured radius.

Crowd-facing methods include `addAgent`, `removeAgent`, `agentGoto`, `agentTeleport`, `updateAgentParameters`, `getAgentPosition`, `getAgentVelocity`, `getAgentNextTargetPath`, `getAgentState`, `overOffmeshConnection`, `getCorners`, query extent accessors, `update`, and `dispose`.

## Runtime Ordering Notes

Animation, physics, and navigation are connected through scene observables rather than one monolithic simulation loop:

- `Scene._advancePhysicsEngineStep` in `packages/dev/core/src/Physics/joinedPhysicsEngineComponent.ts` steps the active physics engine and wraps the step with before/after physics observables.
- `Scene._animate` installed by `packages/dev/core/src/Animations/animatable.core.ts` advances active animatables and processes late animation bindings.
- `RecastJSCrowd` in `packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts` registers on `scene.onBeforeAnimationsObservable`, so crowd transforms update before the animation pass for that frame.
- Skeleton and morph state are animation targets, but their render-facing data is consumed later by mesh/material binding paths through transform matrices, morph target buffers/textures, or baked vertex animation textures.

When tracking a frame bug, start with the scene callback that owns the symptom, then follow the object registered there: active `Animatable`, active physics engine body/impostor, or Recast crowd agent.
