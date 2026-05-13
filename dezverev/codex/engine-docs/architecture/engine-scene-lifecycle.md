# Table Of Contents

- [Scope](#scope)
- [Core Source Map](#core-source-map)
- [Object Ownership Model](#object-ownership-model)
- [Engine Lifecycle](#engine-lifecycle)
- [Scene Lifecycle](#scene-lifecycle)
- [Render Loop And Frame Flow](#render-loop-and-frame-flow)
- [Node, TransformNode, AbstractMesh, And Mesh](#node-transformnode-abstractmesh-and-mesh)
- [Scene Components And Ordered Stages](#scene-components-and-ordered-stages)
- [Observables](#observables)
- [Disposal Lifecycle](#disposal-lifecycle)
- [Package Boundary Notes](#package-boundary-notes)

## Scope

This document follows the source path from engine creation to scene rendering and disposal. It is intentionally source-oriented: the local files listed here are the entry points to read before changing lifecycle behavior.

The discussion is about the core package implementation under `packages/dev/core/src`. Public packages and UMD bundles re-export or build from this source; package boundaries are mapped in [package-map.md](package-map.md).

## Core Source Map

| Concept | Important local source paths |
| --- | --- |
| Engine registry | `packages/dev/core/src/Engines/engineStore.ts` |
| Abstract engine base | `packages/dev/core/src/Engines/abstractEngine.ts` |
| Thin WebGL engine layer | `packages/dev/core/src/Engines/thinEngine.ts` |
| Browser WebGL engine | `packages/dev/core/src/Engines/engine.ts` |
| WebGPU engine | `packages/dev/core/src/Engines/webgpuEngine.ts` |
| Native and null engines | `packages/dev/core/src/Engines/nativeEngine.ts`, `packages/dev/core/src/Engines/nullEngine.ts` |
| Scene | `packages/dev/core/src/scene.ts` |
| Scene component contract and stages | `packages/dev/core/src/sceneComponent.ts` |
| Base scene graph node | `packages/dev/core/src/node.ts` |
| Transform-only node | `packages/dev/core/src/Meshes/transformNode.ts` |
| Renderable mesh base | `packages/dev/core/src/Meshes/abstractMesh.ts` |
| Concrete geometry mesh | `packages/dev/core/src/Meshes/mesh.ts` |
| Observable implementation | `packages/dev/core/src/Misc/observable.ts` |
| Core barrel exports | `packages/dev/core/src/index.ts`, `packages/dev/core/src/Engines/index.ts`, `packages/dev/core/src/Meshes/index.ts` |

## Object Ownership Model

At runtime the main ownership chain is:

```text
EngineStore
  -> AbstractEngine / ThinEngine / Engine
      -> scenes and virtual scenes
          -> Scene collections
              -> rootNodes, transformNodes, meshes, cameras, lights, materials, textures
```

`EngineStore` is the global registry. `AbstractEngine` pushes itself into `EngineStore.Instances` during construction and exposes convenience access through `Engine.Instances`, `Engine.LastCreatedEngine`, and `Engine.LastCreatedScene` in `packages/dev/core/src/Engines/engine.ts`.

`Scene` attaches itself to an engine in its constructor. Normal scenes are pushed into `engine.scenes` and become `EngineStore._LastCreatedScene`; virtual scenes are pushed into `engine._virtualScenes`. Scene creation also notifies `engine.onNewSceneAddedObservable` for non-virtual scenes.

Objects below `Scene` generally register with scene collections during construction:

- `Node` stores a scene reference and can become a root node.
- `TransformNode` extends `Node` and registers with `scene.addTransformNode`.
- `AbstractMesh` extends `TransformNode` and registers with `scene.addMesh`.
- `Mesh` extends `AbstractMesh` and adds geometry, instances, render observables, and draw logic.

## Engine Lifecycle

`AbstractEngine` in `packages/dev/core/src/Engines/abstractEngine.ts` is the lifecycle base. Its constructor records the engine in `EngineStore.Instances`, initializes timing, configures matrix precision, and sets up shared engine state used by concrete backends.

`ThinEngine` in `packages/dev/core/src/Engines/thinEngine.ts` extends `AbstractEngine` with WebGL-facing resources and lower-level rendering APIs. `Engine` in `packages/dev/core/src/Engines/engine.ts` extends `ThinEngine` with the browser engine surface and custom animation frame requester support.

The important engine lifetime phases are:

1. Construction registers the engine globally in `EngineStore.Instances`.
2. Scenes are added to `engine.scenes` as they are constructed.
3. `runRenderLoop` appends callback functions to `_activeRenderLoops` and queues the first frame.
4. `_renderLoop` processes a frame, then queues the next one while active render loops remain.
5. `dispose` releases effects, stops the render loop, disposes scenes and virtual scenes, clears observables, and removes the engine from `EngineStore.Instances`.

Engine disposal is deliberately broad. In `AbstractEngine.dispose`, scene disposal is driven from the engine by repeatedly disposing `this.scenes[0]` and `this._virtualScenes[0]` until both lists are empty.

## Scene Lifecycle

`Scene` in `packages/dev/core/src/scene.ts` is the coordinator for renderable state. Its constructor receives an engine or falls back to `EngineStore.LastCreatedEngine`, initializes defaults, creates the `RenderingManager`, attaches input control when a window exists, creates uniform buffers, and notifies the engine that a non-virtual scene was added.

The scene keeps typed collections for major subsystems, including:

- `rootNodes` for hierarchy roots.
- `transformNodes` for transform-only nodes.
- `meshes` for renderable meshes.
- `cameras`, `lights`, `materials`, `multiMaterials`, `textures`, `particleSystems`, `skeletons`, `animationGroups`, and related render helpers.

Scene collection methods are part of the lifecycle contract. `addMesh`, `removeMesh`, `addTransformNode`, and `removeTransformNode` in `packages/dev/core/src/scene.ts` update the relevant arrays, maintain `rootNodes` when the object has no parent, and notify add/remove observables.

The scene also owns many per-frame scratch structures: active mesh arrays, render target arrays, processed material arrays, active particle systems, active skeletons, and software-skinned mesh lists. These are reset during render and disposed during scene disposal to avoid retaining old frame state.

## Render Loop And Frame Flow

The engine render loop is callback-based. `AbstractEngine.runRenderLoop` adds a callback to `_activeRenderLoops` and schedules a frame with `_queueNewFrame`. `AbstractEngine.stopRenderLoop` removes one callback or clears the entire list; when the list becomes empty it cancels the queued frame.

Frame execution flows through these methods:

```text
runRenderLoop(callback)
  -> _queueNewFrame(_boundRenderFunction)
      -> _renderLoop(timestamp)
          -> _processFrame(timestamp)
              -> beginFrame()
              -> _renderViews() or _renderFrame()
              -> endFrame()
          -> queue next frame if callbacks remain
```

`AbstractEngine._renderFrame` simply invokes each function in `_activeRenderLoops`. In a typical app that callback calls `scene.render()`.

`Engine._renderLoop` overrides the base loop to support `customAnimationFrameRequester`, but keeps the same core rule: process the frame, then queue another frame only if `_activeRenderLoops.length > 0` and no frame is already queued.

Inside `Scene.render`, the source flow is:

1. Return immediately if the scene is disposed.
2. Check readiness if `onReadyObservable` has observers.
3. Increment frame state and check camera render targets.
4. Register transient scene components added since the previous registration pass.
5. Reset frame counters and cached material state.
6. Notify `onBeforeAnimationsObservable`, run action-manager frame triggers, and animate unless `ignoreAnimations` is true.
7. Run `_beforeCameraUpdateStage`, then update active cameras or active camera.
8. If `customRenderFunction` is set, call it instead of the standard render path.
9. Otherwise notify `onBeforeRenderObservable`, render custom render targets, clear the frame buffer, gather render targets from components, and process active cameras.
10. Check intersections, run `_afterRenderStage`, call `afterRender`, notify `onAfterRenderObservable`, and dispose queued `_toBeDisposed` items.

Camera rendering is split into `_processSubCameras` and `_renderForCamera`. `_renderForCamera` sets the viewport, binds frame buffers, updates transform matrices, notifies camera render observables, evaluates active meshes, renders render targets, runs camera draw stages, calls `RenderingManager.render`, finalizes post-processes, resets render-target scratch arrays, and notifies camera completion.

Active mesh evaluation happens in `_evaluateActiveMeshes`. It resets active frame arrays, runs `_beforeEvaluateActiveMeshStage`, gets mesh candidates, computes world matrices, applies visibility/layer/frustum tests, dispatches submeshes to the rendering manager, and dispatches particles. Component stages can inject behavior before evaluation, while observables bracket the active-mesh and particle phases.

## Node, TransformNode, AbstractMesh, And Mesh

The hierarchy is source-level inheritance:

```text
Node
  -> TransformNode
      -> AbstractMesh
          -> Mesh
```

`Node` in `packages/dev/core/src/node.ts` stores identity, scene membership, parent/child relationships, behaviors, enabled state, metadata, and base disposal. When a node has no parent it may be present in `scene.rootNodes`; assigning a parent removes it from roots, and clearing a parent adds it back unless it is being disposed.

`TransformNode` in `packages/dev/core/src/Meshes/transformNode.ts` adds position, rotation, scaling, billboard state, world-matrix logic, and `onAfterWorldMatrixUpdateObservable`. Its constructor calls `super(name, scene, false)` so the base `Node` does not register it as a pure root node; then it calls `scene.addTransformNode(this)` when `isPure` is true.

`AbstractMesh` in `packages/dev/core/src/Meshes/abstractMesh.ts` is the renderable base. It extends `TransformNode`, sets the scene renderable layer mask, registers through `scene.addMesh(this)`, manages bounding/culling/collision/rendering metadata, light synchronization, submeshes, material references, action manager links, skeleton links, and its per-mesh uniform buffer.

`Mesh` in `packages/dev/core/src/Meshes/mesh.ts` is the concrete geometry carrier. It adds geometry ownership/sharing, regular instances, thin instances, draw observables, instance buffers, and the `render(subMesh, enableAlphaMode, effectiveMeshReplacement?)` path. Mesh-level `onBeforeRenderObservable` and `onAfterRenderObservable` are lazily created and notified around mesh rendering.

The distinction matters when reading lifecycle code:

- A `TransformNode` participates in hierarchy and transforms but is not a mesh candidate.
- An `AbstractMesh` participates in scene mesh lists, culling, render groups, lights, collisions, and active mesh evaluation.
- A `Mesh` owns or references geometry and performs concrete draw/instance buffer work.

## Scene Components And Ordered Stages

Scene components decouple optional workloads from the central `Scene` class. The contract is in `packages/dev/core/src/sceneComponent.ts`:

- `ISceneComponent` requires `name`, `scene`, `register()`, `rebuild()`, and `dispose()`.
- `ISceneSerializableComponent` adds container and serialization hooks.
- `SceneComponentConstants` centralizes component names and numeric stage ordering.
- `Stage<T>` stores ordered `{ index, component, action }` entries and binds actions to component instances.

`Scene._addComponent` stores components in `_components`, adds them to `_transientComponents`, and records serializable components in `_serializableComponents` when they expose the serialization methods. `Scene.render` calls `_registerTransientComponents`, which invokes each pending component's `register()`.

Components register into stage lists such as:

- `_beforeCameraUpdateStage`
- `_beforeClearStage`
- `_gatherRenderTargetsStage`
- `_gatherActiveCameraRenderTargetsStage`
- `_beforeEvaluateActiveMeshStage`
- `_preActiveMeshStage`
- `_beforeCameraDrawStage`
- `_afterCameraDrawStage`
- `_afterRenderStage`

Examples in local source include:

- `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/geometryBufferRendererSceneComponent.ts`
- `packages/dev/core/src/Lights/Shadows/shadowGeneratorSceneComponent.ts`
- `packages/dev/core/src/Sprites/spriteSceneComponent.ts`
- `packages/dev/core/src/Audio/audioSceneComponent.ts`
- `packages/dev/core/src/Culling/Octrees/octreeSceneComponent.ts`

The pattern is lazy: feature code checks `scene._getComponent(name)` and creates/registers a component only when the feature is used.

## Observables

`Observable<T>` and `Observer<T>` live in `packages/dev/core/src/Misc/observable.ts`. `Observable.add` creates an `Observer`, supports masks, optional priority insertion, scope binding, and one-shot observers through `addOnce` or `unregisterOnFirstCall`. `notifyObservers` reuses an `EventState`, filters observers by mask, and stops the chain if an observer sets `skipNextObservers`. `clear` removes observer references and clears the remembered notification state.

Observables are used as lifecycle extension points at every level:

- Engine: `onNewSceneAddedObservable`, `onBeginFrameObservable`, `onEndFrameObservable`, `onDisposeObservable`, context loss/restoration, resize, shader compilation, and texture initialization.
- Scene: render, camera, active mesh, particle, pointer, keyboard, add/remove, ready, disposal, and environment events.
- Node: `onDisposeObservable`, enabled-state changes, clone notifications, accessibility tag changes.
- TransformNode: `onAfterWorldMatrixUpdateObservable`.
- Mesh: lazily allocated render, bind, draw, and pass observables.

Disposal code generally notifies the relevant dispose observable and then clears it. Many non-dispose observables are also cleared during object disposal to release callback references.

## Disposal Lifecycle

Disposal follows ownership from the top down, but individual objects also unregister themselves from their owning collections.

Engine disposal in `AbstractEngine.dispose`:

- Calls `releaseEffects`.
- Marks the engine disposed and stops render loops.
- Releases empty textures and post-processes.
- Disposes all normal scenes and virtual scenes.
- Aborts active requests.
- Notifies and clears engine observables.
- Removes the engine from `EngineStore.Instances`.
- Notifies `EngineStore.OnEnginesDisposedObservable` when the last engine is gone.

Scene disposal in `Scene.dispose`:

- Returns if already disposed.
- Clears render-stage arrays, transient components, callbacks, metadata, and readiness checks.
- Stops active animations and clears animation-end callbacks before stopping them.
- Disposes active-frame arrays and render managers.
- Aborts active requests.
- Notifies `onDisposeObservable`.
- Detaches input control and camera controls.
- Disposes animation groups, lights, materials, meshes, transform nodes, cameras, particles, post-processes, textures, morph targets, frame graphs, UBOs, post-process manager, and components.
- Removes itself from `engine.scenes` or `engine._virtualScenes`.
- Updates `EngineStore._LastCreatedScene`.
- Wipes engine caches and clears scene observables.
- Marks `_isDisposed` true at the end.

Node disposal in `Node.dispose`:

- Marks node data disposed.
- Recursively disposes descendants unless `doNotRecurse` is true.
- Removes the node from `rootNodes` or detaches from its parent.
- Notifies and clears `onDisposeObservable`.
- Clears enabled/clone observables, detaches behaviors, and clears metadata.

Transform and mesh disposal add more specialized cleanup before calling `super.dispose`:

- `TransformNode.dispose` stops animations, removes itself from `scene.transformNodes`, removes itself from a parent asset container, clears world-matrix update observers, optionally detaches direct transform children, then calls `Node.dispose`.
- `AbstractMesh.dispose` releases material mesh map entries, active mesh/rendering group retainers, action manager ownership, skeleton links, transform matrix textures, intersection links, light include/exclude references, shadow render lists, submeshes, occlusion query, scene mesh membership, optional material/textures, particle systems using the mesh as emitter, facet data, uniform buffers, mesh observables, then calls `TransformNode.dispose`.
- `Mesh.dispose` releases morph target manager references, geometry references, mesh-level observables, clone/source mesh maps, instance and thin-instance data, readiness observer registration, then calls `AbstractMesh.dispose`.

The practical rule is: do not remove an object from a scene collection by editing arrays directly. Use `dispose` or the scene add/remove methods so root-node state, observers, caches, and auxiliary maps stay consistent.

## Package Boundary Notes

The implementation files above belong to the private workspace package `@dev/core` at `packages/dev/core`. The public ESM package `@babylonjs/core` is built from the same source through `packages/public/@babylonjs/core/tsconfig.build.json`, which points `rootDir` at `packages/dev/core/src`. The UMD package `babylonjs` enters through `packages/public/umd/babylonjs/src/index.ts`, which imports `core/Legacy/legacy`.

Other engine-adjacent packages should generally depend on core instead of duplicating lifecycle concepts. For example, loaders, materials, GUI, post-processes, serializers, procedural textures, and addons have their own `packages/dev/*/src` roots and import `core/*` paths for shared scene, mesh, engine, observable, and component contracts.
