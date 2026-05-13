# Table of Contents

1. [Runtime Architecture Source Tracing](#runtime-architecture-source-tracing)
2. [Audience and Scope](#audience-and-scope)
3. [Runtime Mental Model](#runtime-mental-model)
4. [Engine Layer Responsibilities](#engine-layer-responsibilities)
5. [Scene Ownership](#scene-ownership)
6. [SceneComponent Pattern](#scenecomponent-pattern)
7. [Observables as Lifecycle and API Contracts](#observables-as-lifecycle-and-api-contracts)
8. [Node, TransformNode, AbstractMesh, and Mesh Ownership](#node-transformnode-abstractmesh-and-mesh-ownership)
9. [Render-Loop Timing](#render-loop-timing)
10. [Request Lifetime](#request-lifetime)
11. [Disposal Ordering](#disposal-ordering)
12. [Multi-Scene Considerations](#multi-scene-considerations)
13. [Native, WebGPU, and WebGL Backend Boundaries](#native-webgpu-and-webgl-backend-boundaries)
14. [Public API Compatibility Constraints](#public-api-compatibility-constraints)
15. [Source Tracing Walkthrough](#source-tracing-walkthrough)
16. [Hot Paths](#hot-paths)
17. [Extension Points](#extension-points)
18. [Failure Modes](#failure-modes)
19. [Code Review Checklist](#code-review-checklist)
20. [Source Files to Read First](#source-files-to-read-first)

# Runtime Architecture Source Tracing

## Audience and Scope

This document is for a senior SDE joining the Babylon.js engine team who needs to reason about runtime ownership, frame flow, backend boundaries, and compatibility risk from source. It builds on the existing generated overview docs at:

- `dezverev/codex/engine-docs/architecture/engine-scene-lifecycle.md`
- `dezverev/codex/engine-docs/architecture/package-map.md`

The source of truth for this page is local implementation under `packages/dev/core/src`. The public packages compile from that source, so runtime changes in core are also public API changes when exported through the core barrels.

## Runtime Mental Model

The runtime is not a single renderer object. It is a set of ownership rings:

```text
EngineStore
  -> AbstractEngine-derived instance
      -> normal scenes and virtual scenes
          -> scene-owned collections and transient frame state
              -> nodes, transform nodes, meshes, materials, textures, cameras, lights
                  -> backend draw/resource calls
```

`EngineStore` is global process state. `AbstractEngine` owns engine lifetime, scenes, virtual scenes, frame scheduling, frame observables, and engine-level file requests. `Scene` owns traversal, collections, scene components, render targets, active mesh state, and scene-level requests. Nodes and meshes register themselves into a scene during construction and unregister during disposal. Backends implement the same high-level engine surface through WebGL, WebGPU, or Babylon Native command submission.

The most important separation is:

- Engine schedules frames.
- Application render callbacks choose which scenes render.
- `Scene.render(...)` performs traversal and render target orchestration.
- `RenderingManager`, `RenderingGroup`, `SubMesh`, and `Mesh` convert active scene state into draw calls.
- Backend engines implement `drawElementsType(...)`, `drawArraysType(...)`, resource creation, state binding, and command submission.

## Engine Layer Responsibilities

The browser WebGL inheritance chain is:

```text
packages/dev/core/src/Engines/abstractEngine.ts
  AbstractEngine
    -> packages/dev/core/src/Engines/thinEngine.ts
       ThinEngine
         -> packages/dev/core/src/Engines/engine.ts
            Engine
```

### EngineStore

`packages/dev/core/src/Engines/engineStore.ts` is intentionally small, but it is architectural. It stores:

- `EngineStore.Instances`
- `EngineStore.OnEnginesDisposedObservable`
- `EngineStore._LastCreatedScene`
- getters for `LastCreatedEngine` and `LastCreatedScene`

`AbstractEngine` pushes itself into `EngineStore.Instances` in its constructor. `Scene` updates `EngineStore._LastCreatedScene` for non-virtual scenes. `Node` can fall back to `EngineStore.LastCreatedScene` when no scene is passed. That fallback is convenient for application code, but engine code should prefer explicit scene ownership because global "last created" state is ambiguous in multi-scene and test hosts.

`packages/dev/core/src/Engines/engine.ts` exposes compatibility facades:

- `Engine.Instances`
- `Engine.LastCreatedEngine`
- `Engine.LastCreatedScene`

These are wrappers over `EngineStore`, so changing `EngineStore` behavior changes both old and new call sites.

### AbstractEngine

`packages/dev/core/src/Engines/abstractEngine.ts` owns the common engine lifecycle:

- engine registration in `EngineStore.Instances`
- `scenes: Scene[]`
- `_virtualScenes: Scene[]`
- `_activeRenderLoops`
- `_frameHandler`
- `beginFrame()` and `endFrame()` observables
- `runRenderLoop(...)`, `stopRenderLoop(...)`, `_processFrame(...)`, `_renderLoop(...)`, `_renderFrame(...)`
- engine-level `_activeRequests`
- engine disposal of scenes, virtual scenes, active requests, observables, and `EngineStore` membership

The constructor also normalizes creation options, sets matrix precision through `PerformanceConfigurator.SetMatrixPrecision(...)`, stores device ratio behavior, and initializes shared engine state used by concrete engines.

The base frame scheduler has two important invariants in `_renderLoop(...)`:

1. It only queues a next frame if `_activeRenderLoops.length > 0`.
2. It only queues if `_frameHandler === 0`, which prevents duplicate pending frames when callbacks call `stopRenderLoop(...)` or `runRenderLoop(...)` during a frame.

`_processFrame(...)` resets `_frameHandler` before rendering, skips rendering on context loss, max-FPS throttling, disposal, or background restrictions, then brackets render-loop callbacks with `beginFrame()` and `endFrame()`.

### ThinEngine

`packages/dev/core/src/Engines/thinEngine.ts` is the WebGL implementation layer. It extends `AbstractEngine` and adds:

- WebGL context acquisition from canvas or supplied context
- WebGL version detection and shader platform name
- WebGL extension and caps discovery
- context lost/restored event handling
- texture, buffer, framebuffer, shader, and pipeline context implementation
- GL state application
- WebGL draw submission in `drawElementsType(...)` and `drawArraysType(...)`

`ThinEngine` is "thin" relative to the full browser `Engine`, not relative to WebGL. It is the large backend implementation for WebGL resources and commands. For example, mesh drawing ultimately reaches `ThinEngine.drawElementsType(...)`, which applies engine states, records a draw call, maps Babylon fill mode to GL draw mode, chooses unsigned short versus unsigned int indices, and calls `gl.drawElements` or `gl.drawElementsInstanced`.

### Engine

`packages/dev/core/src/Engines/engine.ts` extends `ThinEngine` with browser-facing behavior and compatibility surface:

- static wrappers over `EngineStore`
- `customAnimationFrameRequester`
- browser fullscreen and pointer lock helpers
- image bitmap and image resizing helpers
- performance monitor sampling
- common browser initialization/disposal via `engine.common`
- `_renderLoop(...)` override to use `customAnimationFrameRequester` when present

`Engine.dispose()` hides the loading UI, disposes the rescale post-process if present, runs common browser disposal, then calls `super.dispose()`.

## Scene Ownership

`packages/dev/core/src/scene.ts` is the runtime coordinator for one world. Its constructor:

- initializes `activeCameras`
- normalizes `SceneOptions`
- stores the engine, falling back to `EngineStore.LastCreatedEngine`
- pushes normal scenes to `engine.scenes`
- pushes virtual scenes to `engine._virtualScenes`
- updates `EngineStore._LastCreatedScene` only for non-virtual scenes
- creates the `RenderingManager`
- attaches input control when a window exists
- creates scene uniform buffers
- initializes optional image processing configuration
- initializes candidate providers and map options
- notifies `engine.onNewSceneAddedObservable` for non-virtual scenes

Scene owns typed collections and collection mutators. Use methods such as `addMesh(...)`, `removeMesh(...)`, `addTransformNode(...)`, and `removeTransformNode(...)` instead of mutating arrays directly. Those methods update `scene.rootNodes`, notify add/remove observables, invalidate input mesh state, and maintain compact scene indexes.

Important scene-owned state includes:

- persistent object collections: `meshes`, `transformNodes`, `cameras`, `lights`, `materials`, `textures`, particle systems, skeletons, animation groups, frame graphs
- root hierarchy collection: `rootNodes`
- render traversal state: `_activeMeshes`, `_renderTargets`, `_materialsRenderTargets`, `_processedMaterials`, `_activeParticleSystems`, `_activeSkeletons`, `_softwareSkinnedMeshes`
- render components: `_components`, `_transientComponents`, `_serializableComponents`
- delayed disposal list: `_toBeDisposed`
- scene-level request list: `_activeRequests`

`Scene.render(...)` is both traversal entry point and lifecycle checkpoint. It returns immediately when `isDisposed` is true, checks readiness observers, increments scene frame id, registers transient components, resets frame counters, runs animation and action-manager phases, updates cameras, renders custom render targets, gathers component render targets, processes cameras, checks intersections, runs after-render stages, notifies `onAfterRenderObservable`, and finally disposes queued `_toBeDisposed` items.

## SceneComponent Pattern

`packages/dev/core/src/sceneComponent.ts` defines the optional workload pattern. `ISceneComponent` requires:

- `name`
- `scene`
- `register()`
- `rebuild()`
- `dispose()`

`ISceneSerializableComponent` adds asset-container and serialization hooks.

The `Stage<T>` type is the ordered execution mechanism. `Stage.registerStep(index, component, action)` inserts by numeric index and binds the action to the component instance. Scene code owns many stage arrays, including:

- `_beforeCameraUpdateStage`
- `_beforeClearStage`
- `_gatherRenderTargetsStage`
- `_gatherActiveCameraRenderTargetsStage`
- `_isReadyForMeshStage`
- `_beforeEvaluateActiveMeshStage`
- `_preActiveMeshStage`
- `_evaluateSubMeshStage`
- `_beforeCameraDrawStage`
- `_afterCameraDrawStage`
- `_afterRenderStage`

`Scene._addComponent(...)` pushes a component into `_components` and `_transientComponents`. `Scene.render(...)` calls `_registerTransientComponents()`, which calls `component.register()` for pending components and then clears `_transientComponents`. The source comment notes that a component added after the registration point may be registered on the next frame. That timing matters for feature code that expects a stage hook to affect the current render.

Representative component implementations:

- `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/geometryBufferRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/depthRendererSceneComponent.ts`
- `packages/dev/core/src/Lights/Shadows/shadowGeneratorSceneComponent.ts`
- `packages/dev/core/src/Layers/effectLayerSceneComponent.ts`
- `packages/dev/core/src/Rendering/boundingBoxRenderer.ts`
- `packages/dev/core/src/Sprites/spriteSceneComponent.ts`
- `packages/dev/core/src/Audio/audioSceneComponent.ts`

The design goal is to keep `Scene` as the central scheduler while letting optional features register ordered work without making every feature an eager dependency of scene construction.

## Observables as Lifecycle and API Contracts

`packages/dev/core/src/Misc/observable.ts` implements the observable contract used across engine, scene, node, mesh, request, and loading code.

Key source behavior:

- `Observable.add(...)` supports masks, insertion at the front, optional scope binding, and unregister-on-first-call behavior.
- `Observable.addOnce(...)` delegates to `add(..., unregisterOnFirstCall = true)`.
- `Observable.remove(...)` marks observers for deferred removal and clears the observer's remove function.
- `notifyObservers(...)` reuses one `EventState`, filters by mask, updates `lastReturnValue`, and stops when `eventState.skipNextObservers` is set.
- `clear()` nulls observer remove functions, empties the list, clears observer-added callback state, and clears remembered notification state.

Observables are public lifecycle contracts, not just internal notifications. Examples:

- Engine: `onBeginFrameObservable`, `onEndFrameObservable`, `onDisposeObservable`, `onNewSceneAddedObservable`, context loss/restoration, resize, canvas focus/blur, shader/effect errors.
- Scene: before/after render, render targets, camera render, active mesh evaluation, particles, drawing phases, add/remove collections, pointer/keyboard input, readiness, disposal.
- Node: disposal, enabled-state changes, cloning.
- TransformNode: world-matrix update.
- Mesh: before render, before bind, before draw, after render, between pass, readiness.
- Requests: `IFileRequest.onCompleteObservable`.

The compatibility burden is high because applications and feature packages attach logic to these observables. A source change can be behavioral even if no method signature changes. Review observer ordering, masking, whether notifications happen before or after state mutation, and whether disposal clears the observable after notification.

## Node, TransformNode, AbstractMesh, and Mesh Ownership

The scene graph chain is:

```text
packages/dev/core/src/node.ts
  Node
    -> packages/dev/core/src/Meshes/transformNode.ts
       TransformNode
         -> packages/dev/core/src/Meshes/abstractMesh.ts
            AbstractMesh
              -> packages/dev/core/src/Meshes/mesh.ts
                 Mesh
```

### Node

`Node` owns identity, scene reference, hierarchy links, root-node membership, behaviors, enabled state, metadata, and base disposal. Its constructor stores `scene || EngineStore.LastCreatedScene`, gets a scene unique id, initializes cache, and, for pure nodes, adds itself to `scene.rootNodes`.

The `parent` setter is not a simple field assignment. It:

- removes the node from the old parent's `_children`
- adds it to `scene.rootNodes` when detaching from a parent and not disposed
- stores the new parent
- adds it to the new parent's `_children`
- removes it from `scene.rootNodes` when it gains a parent from root state
- synchronizes parent enabled state

`Node.dispose(...)` marks the node disposed, recursively disposes direct descendants unless `doNotRecurse` is set, removes root membership or clears parent, notifies and clears `onDisposeObservable`, clears enabled and clone observables, detaches behaviors, and clears metadata.

### TransformNode

`TransformNode` calls `super(name, scene, false)`, so it does not register as a pure root node through `Node`. If constructed as a pure transform node, it calls `scene.addTransformNode(this)`. That method adds it to `scene.transformNodes`, assigns `_indexInSceneTransformNodesArray`, updates root nodes when parentless, and notifies `onNewTransformNodeAddedObservable`.

`TransformNode` adds transform state, world-matrix computation, billboard behavior, parent-preserving `setParent(...)`, and `onAfterWorldMatrixUpdateObservable`. Its disposal stops animations on the node, removes it from `scene.transformNodes`, removes asset-container membership, clears world-matrix observers, optionally detaches direct transform children when `doNotRecurse` is set, then calls `Node.dispose(...)`.

### AbstractMesh

`AbstractMesh` extends `TransformNode` but calls `super(name, scene, false)`, then registers through `scene.addMesh(this)`. Meshes are not also in `scene.transformNodes` through the base `TransformNode` path. `AbstractMesh` is the renderable ownership boundary: layer mask, material reference, submeshes, action manager, skeleton, light synchronization, collisions, visibility, culling, rendering group id, occlusion query, per-mesh uniform buffer, and render-stage integration.

`AbstractMesh.dispose(...)` releases material mesh-map entries, frees active mesh and rendering group retainers, handles shared action manager ownership, clears skeleton links, releases transform matrix textures, removes intersection links, removes light include/exclude and shadow render-list references, releases submeshes, deletes occlusion query, wipes engine caches, removes itself from `scene.meshes`, optionally disposes material/textures, disposes particle systems using the mesh as emitter, disables facet data, disposes its uniform buffer, clears mesh-level observables inherited from transform/mesh state, then calls `TransformNode.dispose(...)`.

### Mesh

`Mesh` is the concrete geometry and draw carrier. It owns or shares `Geometry`, regular instances, thin instances, cloned-source relationships, mesh render observables, and the draw path.

The render path in `packages/dev/core/src/Meshes/mesh.ts` is:

```text
Mesh.render(subMesh, enableAlphaMode, effectiveMeshReplacement?)
  -> check occlusion and instances
  -> validate geometry/index buffers
  -> notify mesh before-render observers
  -> resolve material and readiness
  -> set alpha mode
  -> run scene._beforeRenderingMeshStage
  -> material pre-bind and bind
  -> Mesh._processRendering(...)
      -> instanced, thin-instanced, or per-instance draw
      -> Mesh._draw(...)
          -> engine.drawArraysType(...) or engine.drawElementsType(...)
  -> material unbind
  -> scene._afterRenderingMeshStage
  -> mesh after-render observers
```

`Mesh.dispose(...)` clears morph target manager, releases geometry for the mesh, clears mesh render observables, severs clone/source maps, disposes instance and thin-instance data, removes a readiness observer from `scene.onBeforeRenderObservable`, then delegates to `AbstractMesh.dispose(...)`.

## Render-Loop Timing

Engine frame timing starts at `AbstractEngine.runRenderLoop(...)` in `packages/dev/core/src/Engines/abstractEngine.ts`.

The base flow is:

```text
runRenderLoop(callback)
  -> push callback if not already present
  -> queue first frame when this is the first active callback
  -> _renderLoop(timestamp)
      -> _processFrame(timestamp)
          -> _frameHandler = 0
          -> skip on context loss, max-FPS throttle, disposal, or background block
          -> beginFrame()
          -> _renderViews() or _renderFrame()
          -> endFrame()
      -> queue next frame only when callbacks remain and no frame is queued
```

`_renderFrame()` only invokes active render-loop callbacks. In normal application code, those callbacks call one or more `scene.render()` methods. The engine does not automatically render every scene in `engine.scenes`.

`stopRenderLoop(...)` with no argument clears all callbacks and cancels the queued frame. With a callback, it removes only that callback and cancels the frame if the active list becomes empty.

`Engine._renderLoop(...)` in `packages/dev/core/src/Engines/engine.ts` preserves the same invariants but can use `customAnimationFrameRequester` for scheduling and cancellation.

`WebGPUEngine.endFrame()` in `packages/dev/core/src/Engines/webgpuEngine.ts` does backend-specific frame finalization before `super.endFrame()`: ends the current render pass, ends snapshot rendering and timestamp query, flushes command buffers, destroys deferred WebGPU resources, ends pipeline/bind-group caches, then lets `AbstractEngine.endFrame()` increment engine frame id and notify `onEndFrameObservable`.

## Request Lifetime

Request handles are defined by `IFileRequest` in `packages/dev/core/src/Misc/fileRequest.ts`:

- `onCompleteObservable`
- `abort()`

There are two active request owners:

- Engine-level `_activeRequests` in `packages/dev/core/src/Engines/abstractEngine.ts`
- Scene-level `_activeRequests` in `packages/dev/core/src/scene.ts`

`AbstractEngine._loadFile(...)` calls `_LoadFile(...)`, pushes the request into `_activeRequests`, and removes it when `request.onCompleteObservable` fires. Engine disposal aborts all remaining engine-level requests.

`Scene._loadFile(...)`, `Scene._requestFile(...)`, and `Scene._readFile(...)` call `LoadFile`, `RequestFile`, and `ReadFile` from `packages/dev/core/src/Misc/fileTools.ts`. Each pushes the request into the scene list and removes it on completion. Scene disposal copies the active request list, aborts each request, then clears the scene list.

`packages/dev/core/src/Misc/fileTools.ts` owns the higher-level request behavior:

- `ReadFile(...)` wraps `FileReader`.
- `LoadFile(...)` handles `File`, `file:`, base64 data URLs, and URL requests.
- `RequestFile(...)` handles URL preprocessing, offline provider fallback, retry strategy, `WebRequest`, success/error dispatch, and abort cleanup.

`packages/dev/core/src/Misc/webRequest.ts` wraps XHR and exposes global customization:

- `WebRequest.CustomRequestHeaders`
- `WebRequest.CustomRequestModifiers`
- `WebRequest.SkipRequestModificationForBabylonCDN`
- `WebRequest.FetchAsync(...)`

Pending scene loading state is separate from request ownership. `Scene.addPendingData(...)` and `Scene.removePendingData(...)` update `_pendingData` and notify `onDataLoadedObservable` when loading transitions to complete. A request can be active without being pending data, and pending data can represent more than a raw network request.

## Disposal Ordering

Disposal is ownership-based and intentionally distributed. The important review question is not "does this object release memory?" but "does it unregister from every owner that can retain or call it?"

### Engine disposal

`AbstractEngine.dispose()` in `packages/dev/core/src/Engines/abstractEngine.ts`:

1. Calls `releaseEffects()`.
2. Marks the engine disposed.
3. Stops the render loop.
4. Releases empty textures.
5. Clears texture-init observable.
6. Disposes post-processes.
7. Disposes normal scenes with `while (this.scenes.length) this.scenes[0].dispose()`.
8. Disposes virtual scenes the same way.
9. Releases compute effects and resets the effect cache.
10. Aborts active engine requests.
11. Notifies and clears `onDisposeObservable`.
12. Clears resize, canvas, scene-added, and effect-error observables.
13. Removes itself from `EngineStore.Instances`.
14. Notifies and clears `EngineStore.OnEnginesDisposedObservable` if no engines remain.
15. Clears begin/end frame observables.

`ThinEngine.dispose()` removes WebGL context event listeners before `super.dispose()`, then releases WebGL-specific objects and state after scene disposal. `WebGPUEngine.dispose()` destroys WebGPU resources and the GPU device before common disposal and `super.dispose()`. `ThinNativeEngine.dispose()` calls `super.dispose()`, then releases native vertex array and native engine resources.

### Scene disposal

`Scene.dispose()` in `packages/dev/core/src/scene.ts`:

1. Returns if already disposed.
2. Clears callbacks, metadata, transient components, stage arrays, and readiness checks.
3. Stops animations after clearing animation-end callbacks.
4. Resets cached material and disposes active smart arrays.
5. Nulls active camera state.
6. Aborts active scene requests.
7. Notifies `onDisposeObservable` inside a try/catch.
8. Detaches scene and camera controls.
9. Disposes animation groups, lights, default/material lists, meshes, transform nodes, cameras, particles, post-processes, textures, morph targets, frame graphs, UBOs, post-process manager, and components.
10. Removes itself from `engine.scenes` and `engine._virtualScenes`.
11. Resets matrix overrides if it was the last normal scene for the engine.
12. Recomputes `EngineStore._LastCreatedScene`.
13. Wipes engine caches.
14. Clears scene observables.
15. Sets `_isDisposed = true` at the end.

The timing of `onDisposeObservable` is significant: observers run after active render arrays and active camera state have been cleared, but before most scene-owned object collections are disposed and before `_isDisposed` becomes true.

### Node and mesh disposal

Node graph disposal removes hierarchy/root ownership. Transform disposal removes transform-node ownership. Abstract mesh disposal removes render ownership. Mesh disposal removes geometry/instance ownership before delegating up the chain.

This means a renderable mesh disposal usually crosses all of these owners:

```text
Mesh geometry and instance state
  -> AbstractMesh render state, materials, lights, submeshes, scene.meshes
      -> TransformNode scene.transformNodes only for pure transform nodes, world-matrix observers
          -> Node parent/children/rootNodes/behaviors/base observers
```

Do not bypass disposal by manually splicing scene arrays unless the source method you are editing already owns all secondary indexes and observer side effects.

## Multi-Scene Considerations

An `AbstractEngine` can own multiple normal scenes and virtual scenes. The engine loop does not impose scene render order. Application callbacks decide whether to render one scene, multiple scenes, virtual scenes, or no scene.

Important source-grounded constraints:

- Normal scenes are in `engine.scenes`; virtual scenes are in `engine._virtualScenes`.
- `engine.onNewSceneAddedObservable` is notified for non-virtual scenes only.
- `EngineStore._LastCreatedScene` tracks non-virtual scene construction and is recomputed during scene disposal.
- `Node` fallback construction uses `EngineStore.LastCreatedScene`, so implicit scene ownership is risky in multi-scene code.
- `Scene.activeCameras` takes precedence over `Scene.activeCamera` in render traversal.
- `Scene._renderRenderTarget(...)` and camera render-target paths temporarily use render-target cameras, then restore current active camera state.
- Engine caches and backend state are shared by all scenes on the same engine; scene rendering resets cached material state and updates engine `currentRenderPassId`.
- Engine disposal disposes all normal scenes before virtual scenes.

For multi-scene features, require explicit scene parameters and treat engine state as shared. Do not assume the "current" scene can be derived from `EngineStore` or from the last rendered scene.

## Native, WebGPU, and WebGL Backend Boundaries

The high-level contract is shared, but backend implementation is not a simple subclass stack.

### WebGL

WebGL uses:

- `packages/dev/core/src/Engines/abstractEngine.ts`
- `packages/dev/core/src/Engines/thinEngine.ts`
- `packages/dev/core/src/Engines/engine.ts`

`ThinEngine` owns the WebGL context, caps, extensions, resource creation, GL state, shader program creation, texture upload, framebuffer binding, and draw calls. `Engine` adds browser integration and compatibility surface.

### WebGPU

WebGPU uses:

- `packages/dev/core/src/Engines/thinWebGPUEngine.ts`
- `packages/dev/core/src/Engines/webgpuEngine.ts`
- `packages/dev/core/src/Engines/WebGPU/*`

`ThinWebGPUEngine` extends `AbstractEngine`, not `ThinEngine`. `WebGPUEngine` sets `_isWebGPU = true`, initializes with `initAsync(...)`, requests adapter/device through `navigator.gpu`, derives caps from device limits and enabled features, creates WebGPU buffer/texture/cache managers, manages command encoders, and submits command buffers in `flushFramebuffer(...)`.

The WebGPU draw path builds or reuses render pipelines and bind groups, applies render pass changes, writes render bundles in non-compatibility paths, and calls `drawIndexed`, `draw`, or indirect variants on a `GPURenderPassEncoder` or `GPURenderBundleEncoder`.

### Native

Native uses:

- `packages/dev/core/src/Engines/nativeEngine.ts`
- `packages/dev/core/src/Engines/thinNativeEngine.ts`
- `packages/dev/core/src/Engines/Native/Extensions/*`

`NativeEngine` extends `Engine`, but `nativeEngine.ts` explicitly says `_initializeNativeEngine(...)` is overridden by the thin native implementation and applies `ThinNativeEngine` methods through a local `applyMixins(...)`. `ThinNativeEngine` creates `_native.Engine`, validates protocol version, sets native caps, and encodes commands through `CommandBufferEncoder`. Native draw calls encode `_native.Engine.COMMAND_DRAW*` commands rather than calling WebGL or WebGPU APIs directly.

### Backend review rule

Core render traversal should usually target `AbstractEngine` or public engine methods. Backend-specific code belongs in backend engine files or extension files, guarded by existing feature checks such as `engine.isWebGPU` when source already uses that boundary. A change to mesh/material/render traversal must be checked against WebGL, WebGPU, and Native because the shared caller may be identical while the backend state transition is different.

## Public API Compatibility Constraints

The private dev source is the public package source.

`packages/public/@babylonjs/core/tsconfig.build.json` sets:

- `rootDir` to `../../../dev/core/src`
- `include` to `../../../dev/core/src/**/*`
- declaration output enabled

`packages/dev/core/src/index.ts` exports the core runtime barrels, including `Engines`, `Meshes`, `Materials`, `Rendering`, `scene`, `sceneComponent`, and `node`. `packages/dev/core/src/Engines/index.ts` exports `abstractEngine`, `thinEngine`, `thinNativeEngine`, `engine`, `engineStore`, `nullEngine`, WebGPU types, Native types, and extension indexes.

The UMD package enters through `packages/public/umd/babylonjs/src/index.ts`, which imports and re-exports `core/Legacy/legacy`. `packages/dev/core/src/Legacy/legacy.ts` imports `core/index`, attaches missing exports to `global.BABYLON`, and exports core again.

Compatibility implications:

- A public class member can be consumed even when it has an underscore prefix, especially if it appears in generated declarations.
- `@internal` comments signal intent, but existing packages and user code may still depend on exported behavior.
- Static compatibility facades such as `Engine.LastCreatedScene` must continue matching `EngineStore`.
- Observable names, order, and data payloads are API contracts.
- Scene component stage order constants in `SceneComponentConstants` are cross-feature contracts.
- Side-effect extension files augment engine prototypes; moving or renaming methods can break imports that rely on those side effects.
- Legacy UMD/global behavior means exported names can be consumed as `BABYLON.Engine`, `BABYLON.Scene`, and similar globals.

When changing runtime architecture, review both source references and package export paths before treating a method as private.

## Source Tracing Walkthrough

Use this walkthrough when tracing a runtime behavior from host code to backend calls.

1. Engine creation

   Start with `packages/dev/core/src/Engines/engine.ts` for browser WebGL, `packages/dev/core/src/Engines/webgpuEngine.ts` for WebGPU, or `packages/dev/core/src/Engines/nativeEngine.ts` for Native. Then read `packages/dev/core/src/Engines/abstractEngine.ts` constructor to see global registration and shared option normalization.

2. Scene creation

   Read `packages/dev/core/src/scene.ts` constructor. Confirm whether the scene is normal or virtual, whether it updates `EngineStore._LastCreatedScene`, whether it notifies `engine.onNewSceneAddedObservable`, and which scene-owned maps are enabled.

3. Object registration

   For a pure node, read `packages/dev/core/src/node.ts` constructor and root-node helpers. For a transform node, read `packages/dev/core/src/Meshes/transformNode.ts` constructor and `Scene.addTransformNode(...)`. For a mesh, read `packages/dev/core/src/Meshes/abstractMesh.ts` constructor and `Scene.addMesh(...)`, then `packages/dev/core/src/Meshes/mesh.ts` constructor for geometry, source, instance, and readiness behavior.

4. Frame scheduling

   Read `AbstractEngine.runRenderLoop(...)`, `_processFrame(...)`, `_renderLoop(...)`, and `_renderFrame(...)` in `packages/dev/core/src/Engines/abstractEngine.ts`. If the engine is browser WebGL, also read `Engine._renderLoop(...)` in `packages/dev/core/src/Engines/engine.ts`. If the engine is WebGPU, read `WebGPUEngine.beginFrame()`, `endFrame()`, and `flushFramebuffer(...)`.

5. Scene render

   Read `Scene.render(...)` in `packages/dev/core/src/scene.ts`. Follow the order: transient components, animations, camera update stages, custom render function check, render target handling, clear stages, component render target gathering, active camera processing, after-render stages, `_toBeDisposed` cleanup.

6. Camera and active mesh traversal

   Read `Scene._processSubCameras(...)`, `Scene._renderForCamera(...)`, `Scene._evaluateActiveMeshes(...)`, `Scene._activeMesh(...)`, and `Scene._evaluateSubMesh(...)`. This shows where active cameras, render targets, material render targets, particles, skeletons, and submesh dispatch enter the frame.

7. Rendering manager and mesh draw

   Read `packages/dev/core/src/Rendering/renderingManager.ts`, then `packages/dev/core/src/Rendering/renderingGroup.ts`. The handoff is `RenderingManager.dispatch(...)` -> `RenderingGroup.dispatch(...)` -> `RenderingGroup.render(...)` -> `SubMesh.render(...)` in `packages/dev/core/src/Meshes/subMesh.ts` -> `Mesh.render(...)` in `packages/dev/core/src/Meshes/mesh.ts`.

8. Backend draw

   For WebGL, continue into `ThinEngine.drawElementsType(...)` and `ThinEngine.drawArraysType(...)` in `packages/dev/core/src/Engines/thinEngine.ts`. For WebGPU, continue into `WebGPUEngine._draw(...)`, `drawElementsType(...)`, and `drawArraysType(...)` in `packages/dev/core/src/Engines/webgpuEngine.ts`. For Native, continue into `ThinNativeEngine.drawElementsType(...)` and `ThinNativeEngine.drawArraysType(...)` in `packages/dev/core/src/Engines/thinNativeEngine.ts`.

9. Disposal

   Trace disposal top-down: `AbstractEngine.dispose()` -> `Scene.dispose()` -> `Mesh.dispose()` -> `AbstractMesh.dispose()` -> `TransformNode.dispose()` -> `Node.dispose()`. Check every owner array and observable cleared by the source before adding new retained state.

10. Requests

   Trace `_loadFile(...)` from `AbstractEngine` or `Scene` into `packages/dev/core/src/Misc/fileTools.ts`, then `packages/dev/core/src/Misc/webRequest.ts`. Confirm whether the request is engine-owned, scene-owned, pending scene data, or only a loader-local operation.

## Hot Paths

Frame hot path:

```text
packages/dev/core/src/Engines/abstractEngine.ts
  AbstractEngine._processFrame(...)
  AbstractEngine._renderFrame(...)

packages/dev/core/src/scene.ts
  Scene.render(...)
  Scene._renderForCamera(...)
  Scene._evaluateActiveMeshes(...)
  Scene._evaluateSubMesh(...)

packages/dev/core/src/Rendering/renderingManager.ts
  RenderingManager.dispatch(...)
  RenderingManager.render(...)

packages/dev/core/src/Rendering/renderingGroup.ts
  RenderingGroup.dispatch(...)
  RenderingGroup.render(...)

packages/dev/core/src/Meshes/subMesh.ts
  SubMesh.render(...)

packages/dev/core/src/Meshes/mesh.ts
  Mesh.render(...)
  Mesh._processRendering(...)
  Mesh._draw(...)
```

Backend hot path:

- WebGL: `packages/dev/core/src/Engines/thinEngine.ts`
  - `applyStates()`
  - `drawElementsType(...)`
  - `drawArraysType(...)`
  - shader program and pipeline context creation
  - texture upload and framebuffer binding
- WebGPU: `packages/dev/core/src/Engines/webgpuEngine.ts`
  - `beginFrame()`
  - `endFrame()`
  - `flushFramebuffer(...)`
  - `_draw(...)`
  - `drawElementsType(...)`
  - `drawArraysType(...)`
  - render pipeline, bind group, bundle, and command encoder paths
- Native: `packages/dev/core/src/Engines/thinNativeEngine.ts`
  - `CommandBufferEncoder`
  - `drawElementsType(...)`
  - `drawArraysType(...)`
  - native pipeline context and command encoding

Allocation-sensitive areas:

- active mesh candidate traversal and `SmartArray` resets in `Scene._evaluateActiveMeshes(...)`
- render target gathering in scene stages
- material readiness and effect/draw wrapper selection in `Mesh.render(...)`
- instance and thin-instance buffers in `Mesh._processRendering(...)`
- observer callbacks on frame, scene, camera, mesh, and request lifecycles
- WebGPU pipeline/bind-group cache misses

## Extension Points

Prefer existing extension points before adding new ownership surfaces.

- Engine frame hooks: `onBeginFrameObservable`, `onEndFrameObservable`, `runRenderLoop(...)`, `stopRenderLoop(...)`, `customAnimationFrameRequester`.
- Engine lifecycle hooks: context lost/restored observables, resize/canvas observables, `onDisposeObservable`, `onNewSceneAddedObservable`.
- Scene frame hooks: before/after render observables, render target observables, camera render observables, active mesh evaluation observables, draw phase observables, pointer/keyboard observables.
- Scene components: `ISceneComponent`, `Scene._addComponent(...)`, and `Stage.registerStep(...)`.
- Scene custom render: `Scene.customRenderFunction`.
- Per-node and per-mesh hooks: node dispose/clone/enabled observables, transform world-matrix observable, mesh before render/bind/draw/after render observables.
- Rendering manager customization: rendering group sort and custom render functions in `packages/dev/core/src/Rendering/renderingManager.ts` and `packages/dev/core/src/Rendering/renderingGroup.ts`.
- Request customization: `WebRequest.CustomRequestHeaders`, `WebRequest.CustomRequestModifiers`, `FileToolsOptions`, and scene/engine `_loadFile` wrappers.
- Backend extension files: `packages/dev/core/src/Engines/Extensions/*`, `packages/dev/core/src/Engines/WebGPU/Extensions/*`, and `packages/dev/core/src/Engines/Native/Extensions/*`.

Adding a new hook should come with a clear owner, ordering point, disposal behavior, and multi-scene story. Many runtime needs can be solved by a stage step plus an observable, without adding another global singleton.

## Failure Modes

- Implicit scene ownership: constructing `Node` or derived types without an explicit scene can bind to `EngineStore.LastCreatedScene`, which is unsafe when multiple scenes are alive.
- Direct array mutation: splicing `scene.meshes`, `scene.transformNodes`, `scene.rootNodes`, `engine.scenes`, or render smart arrays can bypass indexes, root membership, observers, or cache invalidation.
- Component timing: `Scene._addComponent(...)` registers through `_transientComponents`; if added after the transient registration point, stage hooks may not run until the next render.
- Missing camera: `Scene.render(...)` throws `"No camera defined"` when neither `activeCameras` nor `activeCamera` is available in the standard render path. `_renderForCamera(...)` throws if the active camera is not set.
- Observer reentrancy: observers can stop render loops, dispose objects, add components, or set `skipNextObservers`. Review whether the source is iterating a mutable list, using deferred removal, or expecting callbacks to be side-effect free.
- Disposal timing assumptions: `Scene.onDisposeObservable` fires before many scene-owned collections are disposed and before `_isDisposed` is set true, but after active camera state is cleared.
- Request callbacks after owner teardown: scene and engine disposal abort active requests. Request completion observers remove active-list entries. Avoid success/error code that assumes the scene is still renderable after abort/dispose paths begin.
- Multi-camera confusion: `activeCameras` changes traversal order and can make code that only checks `activeCamera` incorrect.
- Render target camera overrides: render targets can use special active cameras and temporarily change camera/render-pass state.
- Backend drift: shared mesh/material code can work on WebGL while breaking WebGPU pipeline caches or Native command encoding.
- WebGPU initialization: `WebGPUEngine` requires `initAsync(...)`; constructor setup alone does not create adapter/device resources.
- Native protocol mismatch: `ThinNativeEngine` validates `_native.Engine.PROTOCOL_VERSION` and throws on mismatch.
- Public API assumptions: underscore-prefixed public members and observable ordering may still be depended on by external code through generated declarations or UMD globals.

## Code Review Checklist

- Does every new runtime object have a clear owner and disposal path?
- If a scene collection changes, are add/remove methods and root-node membership preserved?
- If an engine collection changes, are `EngineStore`, normal scenes, and virtual scenes handled?
- Are observables notified at the same lifecycle point as before?
- Are observer lists cleared on disposal?
- Could an observer dispose or mutate the object currently being iterated?
- Does the change work with `activeCameras` as well as `activeCamera`?
- Does it behave when multiple scenes share one engine?
- Does it avoid relying on `EngineStore.LastCreatedScene` or `LastCreatedEngine` in engine internals?
- Does request cancellation remove active request references on success, error, and abort?
- Does disposal abort requests before clearing request lists?
- Does the render path still pass through component stages in the same order?
- Does the render path still work for render targets and camera output render targets?
- Has the WebGL path in `ThinEngine` been considered?
- Has the WebGPU path in `WebGPUEngine` and `ThinWebGPUEngine` been considered?
- Has the Native path in `NativeEngine` and `ThinNativeEngine` been considered?
- Are public barrels or UMD legacy exports affected?
- Is any `@internal` or underscore-prefixed member still exported through declarations?
- Are added hooks documented with ordering and disposal behavior?
- Are hot-path allocations avoided or justified?

## Source Files to Read First

Read these in order for runtime architecture work:

1. `packages/dev/core/src/Engines/engineStore.ts`
2. `packages/dev/core/src/Engines/abstractEngine.ts`
3. `packages/dev/core/src/Engines/thinEngine.ts`
4. `packages/dev/core/src/Engines/engine.ts`
5. `packages/dev/core/src/Engines/thinWebGPUEngine.ts`
6. `packages/dev/core/src/Engines/webgpuEngine.ts`
7. `packages/dev/core/src/Engines/nativeEngine.ts`
8. `packages/dev/core/src/Engines/thinNativeEngine.ts`
9. `packages/dev/core/src/scene.ts`
10. `packages/dev/core/src/sceneComponent.ts`
11. `packages/dev/core/src/node.ts`
12. `packages/dev/core/src/Meshes/transformNode.ts`
13. `packages/dev/core/src/Meshes/abstractMesh.ts`
14. `packages/dev/core/src/Meshes/mesh.ts`
15. `packages/dev/core/src/Meshes/subMesh.ts`
16. `packages/dev/core/src/Rendering/renderingManager.ts`
17. `packages/dev/core/src/Rendering/renderingGroup.ts`
18. `packages/dev/core/src/Misc/observable.ts`
19. `packages/dev/core/src/Misc/fileRequest.ts`
20. `packages/dev/core/src/Misc/fileTools.ts`
21. `packages/dev/core/src/Misc/webRequest.ts`
22. `packages/dev/core/src/index.ts`
23. `packages/dev/core/src/Engines/index.ts`
24. `packages/dev/core/src/Legacy/legacy.ts`
25. `packages/public/@babylonjs/core/tsconfig.build.json`
26. `packages/public/umd/babylonjs/src/index.ts`

Then read representative component/backend extension files relevant to the change:

- `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/geometryBufferRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/depthRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/boundingBoxRenderer.ts`
- `packages/dev/core/src/Layers/effectLayerSceneComponent.ts`
- `packages/dev/core/src/Lights/Shadows/shadowGeneratorSceneComponent.ts`
- `packages/dev/core/src/Engines/Extensions/index.ts`
- `packages/dev/core/src/Engines/WebGPU/Extensions/index.ts`
- `packages/dev/core/src/Engines/Native/Extensions/index.ts`
