# `Scene` — Deep Dive

`Scene` is the container for everything the engine renders: meshes, lights, cameras, materials, animations, particle systems, post processes, layers, and the entire scene graph. One engine can own many scenes (`engine.scenes`).

Source: `packages/dev/core/src/scene.ts:187`

## Constructor

```typescript
// scene.ts:2034
constructor(engine: AbstractEngine, options?: SceneOptions)
```

`SceneOptions` (`scene.ts:129`):

| Option                       | Default     | Notes                                                                                       |
| ---------------------------- | ----------- | ------------------------------------------------------------------------------------------- |
| `useGeometryUniqueIdsMap`    | `true`      | Speeds up geometry lookup once you have many meshes.                                        |
| `useMaterialMeshMap`         | `true`      | Each material keeps a map of meshes using it for fast disposal.                             |
| `useClonedMeshMap`           | `true`      | Each mesh keeps a map of its clones.                                                        |
| `useFloatingOrigin`          | `false`     | Per-scene floating-origin offset. Needs `useHighPrecisionMatrix` on the engine.             |
| `virtual`                    | `false`     | Virtual scenes do not appear in `engine.scenes` (used by `UtilityLayerRenderer`).           |
| `defaultCameraLayerMask`     | `0x0fffffff`| Initial `layerMask` for new cameras.                                                        |
| `defaultRenderableLayerMask` | `0x0fffffff`| Initial `layerMask` for new renderables.                                                    |

The constructor:

1. Falls back to `EngineStore.LastCreatedEngine` if `engine` is null.
2. Pushes itself onto `engine.scenes` (or `engine._virtualScenes` if `virtual`).
3. Sets `EngineStore._LastCreatedScene` so `Scene.LastCreatedScene` works.
4. Sets up floating-origin matrix overrides if requested.
5. Constructs `RenderingManager`, `PostProcessManager`, `_imageProcessingConfiguration`.
6. Calls `attachControl()` if a `window` exists.
7. Calls `_createUbo()` for the per-scene `UniformBuffer`.
8. Sets `getActiveMeshCandidates`, `getActiveSubMeshCandidates` to defaults (`setDefaultCandidateProviders`).
9. Notifies `engine.onNewSceneAddedObservable`.

## Render pipeline: `scene.render(updateCameras = true, ignoreAnimations = false)`

Signature: `scene.ts:5537`. This is the single entry point you call from `engine.runRenderLoop`. Internally:

1. Early-out if `this.isDisposed`.
2. Run `_checkIsReady()` if there are pending `onReadyObservable` observers.
3. Increment `_frameId`. Mark default framebuffer "not cleared yet".
4. `_checkCameraRenderTarget(activeCamera)` and each `activeCameras`.
5. `_registerTransientComponents()` — promotes any newly added `ISceneComponent`s into the active list.
6. `_activeParticles.fetchNewFrame()`, `_totalVertices.fetchNewFrame()`, `_activeIndices.fetchNewFrame()`, `_activeBones.fetchNewFrame()`.
7. `_meshesForIntersections.reset()`, `resetCachedMaterial()`.
8. Notify `onBeforeAnimationsObservable`.
9. Fire `ACTION_OnEveryFrameTrigger` on the scene action manager.
10. If `!ignoreAnimations`, call `this.animate()` (`scene.ts:5288`) which advances animation groups.
11. Run `_beforeCameraUpdateStage` component hooks.
12. If `updateCameras`, call `update()` on `activeCamera` (and rig cameras) or every entry in `activeCameras`.
13. If `customRenderFunction` is set → call it and skip the rest of the pipeline. Otherwise:
14. Notify `onBeforeRenderObservable` (your usual hook).
15. Notify `onBeforeRenderTargetsRenderObservable`.
16. Render `customRenderTargets` (if `renderTargetsEnabled`).
17. Set `engine.currentRenderPassId`.
18. `_bindFrameBuffer(activeCamera, false)` to bind the default framebuffer.
19. Notify `onAfterRenderTargetsRenderObservable`.
20. Run `_beforeClearStage`.
21. `_clearFrameBuffer(activeCamera)` — clears color/depth using `clearColor`/`autoClear`.
22. Run `_gatherRenderTargetsStage` (depth renderer, shadow generator, geometry buffer renderer collect their RTTs here).
23. For each active camera → `_processSubCameras(camera, isMain)` → `_renderForCamera(camera)` (`scene.ts:5005`) → renders the cull list, RTTs needed by that camera, opaque/transparent groups via `RenderingManager`.
24. `_checkIntersections()`.
25. Run `_afterRenderStage`.
26. Call `this.afterRender?.()` (a single callback property, distinct from the observable).
27. Notify `onAfterRenderObservable`.
28. Dispose anything queued in `_toBeDisposed`.
29. `engine.restoreDefaultFramebuffer()`.

The `_renderForCamera` method (`scene.ts:5005`) is where:

- `_evaluateActiveMeshes()` runs frustum culling and assembles the draw list.
- Render targets needed by the camera get drawn.
- The opaque/alpha-test/alpha-blend rendering groups are submitted via `RenderingManager`.
- Post processes execute.

## Adding & removing meshes

```typescript
// scene.ts:2948
public addMesh(newMesh: AbstractMesh, recursive = false): void;

// scene.ts:2980
public removeMesh(toRemove: AbstractMesh, recursive = false): number;
```

`addMesh` pushes onto `scene.meshes`, resyncs light sources, adds to root nodes if no parent, then **defers** the `onNewMeshAddedObservable` notification via `Tools.SetImmediate`. The `recursive` flag walks child meshes via `getChildMeshes()`.

`removeMesh` splices, removes from scene root nodes if no parent, invalidates the pointer-picking cache for that mesh, notifies `onMeshRemovedObservable`, and recurses if asked.

Parallel APIs exist for the other entity types — see `scene.ts` for `addLight`/`removeLight`, `addCamera`/`removeCamera`, `addTransformNode`/`removeTransformNode`, `addMaterial`/`removeMaterial`, `addParticleSystem`, `addAnimationGroup`, etc.

> Note: most loaders call these for you. Manual `addMesh` is only needed if you instantiated a mesh with `scene = null` or were operating in a `KeepAssets` context.

`scene._blockEntityCollection` (set internally by `KeepAssets` flows) is checked at the top of `addMesh` (`scene.ts:2949`) and short-circuits the add.

## Lookups by name / id

```typescript
public getMeshByName(name: string): Nullable<AbstractMesh>;      // scene.ts:4240
public getMeshById(id: string): Nullable<AbstractMesh>;          // scene.ts:4017
public getNodeByName(name: string): Nullable<Node>;              // scene.ts:4206
public getTransformNodeByName(name: string): Nullable<TransformNode>;
public getCameraByName(name: string): Nullable<Camera>;          // scene.ts:3792
public getLightByName(name: string): Nullable<Light>;            // scene.ts:3843
public getMaterialByName(name: string, allowMultiMaterials?: boolean): Nullable<Material>;  // scene.ts:3700
```

These are O(n) linear scans. For hot-path lookups, hold the reference returned at creation time or use the unique-id maps (`useGeometryUniqueIdsMap`, etc.) where Babylon offers them.

```typescript
const box = scene.getMeshByName("box");
if (box) {
    box.position.y = 1;
}
```

## `executeWhenReady` / `whenReadyAsync`

```typescript
// scene.ts:2704
public executeWhenReady(func: () => void, checkRenderTargets = false): void;

// scene.ts:2719
public async whenReadyAsync(checkRenderTargets = false): Promise<void>;
```

The scene is "ready" once every mesh's material and shader effect has compiled. Use this before kicking off gameplay code that assumes shaders are loaded:

```typescript
await scene.whenReadyAsync(true); // also wait for RTT-bound meshes
startGame();
```

The internal poller (`_checkIsReady`) runs on a `setTimeout` chain capped by `onReadyTimeoutDuration` (default 2 minutes — see `scene.ts:2735`).

`executeWhenReady` registers a *one-shot* observer via `onReadyObservable.addOnce(func)`. The `func` is invoked the next time `_checkIsReady` finds everything ready.

## `executeOnceBeforeRender`

```typescript
// scene.ts:2627
public executeOnceBeforeRender(func: () => void, timeout?: number): void;
```

Schedules `func` to run once at the start of the next frame's `onBeforeRenderObservable`, then auto-unregisters itself. If you pass a `timeout`, the registration itself is delayed via `setTimeout` first.

```typescript
scene.executeOnceBeforeRender(() => {
    camera.detachControl();
});
```

This is the canonical way to defer work to "after current execution context but inside the next render frame". Cheaper than `setTimeout` because it guarantees you run inside the engine's render tick.

## Per-frame hooks (callbacks vs observables)

You have several entry points; pick the most specific:

| Hook                                          | Source                  | When                                                |
| --------------------------------------------- | ----------------------- | --------------------------------------------------- |
| `scene.beforeRender: () => void`              | property                | Single user callback before render.                 |
| `scene.afterRender: () => void`               | property                | Single user callback after render.                  |
| `scene.onBeforeRenderObservable`              | `scene.ts:716`          | Multi-subscriber; main render hook.                 |
| `scene.onAfterRenderObservable`               | `scene.ts:732`          | Multi-subscriber; post-frame.                       |
| `scene.onBeforeAnimationsObservable`          | `scene.ts:755`          | Before the animation step.                          |
| `scene.onAfterAnimationsObservable`           | `scene.ts:760`          | After the animation step.                           |
| `scene.onBeforeCameraRenderObservable`        | `scene.ts:780`          | Once per active camera, before its pass.            |
| `scene.onAfterCameraRenderObservable`         | `scene.ts:796`          | Once per active camera, after its pass.             |
| `scene.onBeforeRenderTargetsRenderObservable` | `scene.ts:988`          | Before custom RTTs are drawn.                       |
| `scene.onAfterRenderTargetsRenderObservable`  | `scene.ts:994`          | After custom RTTs.                                  |
| `scene.onBeforeDrawPhaseObservable`           | `scene.ts:765`          | Just before the draw calls fire.                    |
| `scene.onAfterDrawPhaseObservable`            | `scene.ts:770`          | Just after draw.                                    |
| `registerBeforeRender(fn)`                    | `scene.ts:2582`         | Sugar around `onBeforeRenderObservable.add`.        |
| `unregisterBeforeRender(fn)`                  | `scene.ts:2590`         | Sugar around `onBeforeRenderObservable.removeCallback`. |

See [`observables-and-events.md`](./observables-and-events.md) for the full list.

## Performance knobs

### `blockMaterialDirtyMechanism`

```typescript
// scene.ts:6367
public get blockMaterialDirtyMechanism(): boolean;
public set blockMaterialDirtyMechanism(value: boolean);
```

Babylon's `Scene` calls `markAllMaterialsAsDirty(...)` reactively whenever lights/textures/cameras/etc. change — that flags every material for shader recompilation on the next frame. When loading many assets in one batch, **set `blockMaterialDirtyMechanism = true` first, do your work, then set it back to `false`**. The setter (`scene.ts:6372`) automatically calls `markAllMaterialsAsDirty(Constants.MATERIAL_AllDirtyFlag)` on unblock so you don't lose updates.

```typescript
scene.blockMaterialDirtyMechanism = true;
for (const asset of bigAssetList) {
    await SceneLoader.AppendAsync("./", asset, scene);
}
scene.blockMaterialDirtyMechanism = false; // triggers a single, batched recompile
```

The body of `markAllMaterialsAsDirty` (`scene.ts:6390`) returns early when the flag is set.

### `freezeActiveMeshes` / `unfreezeActiveMeshes`

```typescript
// scene.ts:4597
public freezeActiveMeshes(
    skipEvaluateActiveMeshes = false,
    onSuccess?: () => void,
    onError?: (message: string) => void,
    freezeMeshes = true,
    keepFrustumCulling = false,
): Scene;

// scene.ts:4710
public unfreezeActiveMeshes(): Scene;
```

This bypasses per-frame `_evaluateActiveMeshes()` (frustum culling, octree traversal, picking-list assembly). After freezing, the same render list is reused every frame. Use it for fixed-camera or kiosk scenes where nothing enters/leaves the frustum.

- `skipEvaluateActiveMeshes = true` skips the function entirely (max speed; no culling at all).
- `freezeMeshes = true` also calls `mesh._freeze()` on each active mesh so per-mesh state is cached.
- `keepFrustumCulling = true` keeps frustum clipping enabled even though the active list is frozen.
- When a `FrameGraph` is attached, the implementation runs the graph once to ensure cull tasks have produced their lists, then defers the freeze with `_RetryWithInterval` until each `ObjectRenderer` reports `_isFrozen` (`scene.ts:4604–4674`).

Pair it with `freezeMaterials()` for max perf:

```typescript
scene.freezeMaterials();
scene.freezeActiveMeshes(/*skipEvaluate*/ false, /*onSuccess*/ () => {
    console.log("scene frozen");
});
```

To unfreeze a specific subset, call `mesh.unfreeze()` per mesh in addition to `scene.unfreezeActiveMeshes()`.

### Other knobs worth knowing

- `scene.skipFrustumClipping = true` — bypass frustum-based culling for individual meshes.
- `scene.skipPointerMovePicking = true` — disables expensive ray-pick on every pointermove.
- `scene.constantlyUpdateMeshUnderPointer = false` — only do the picking on click.
- `scene.performancePriority = ScenePerformancePriority.Aggressive` (enum at `scene.ts:174`) — flips multiple flags at once.
- `scene.renderTargetsEnabled = false` — skip all RTT rendering for a frame (great for low-power mode).
- `scene.particlesEnabled`, `scene.lensFlaresEnabled`, `scene.skeletonsEnabled`, ... — toggle entire subsystems.

## Counters and timing

- `scene.getEngine(): AbstractEngine` — `scene.ts:2217`.
- `scene.getTotalVertices(): number` — `scene.ts:2225` (live count from this frame).
- `scene.getActiveIndices(): number` — `scene.ts:2241`.
- `scene._activeParticles`, `_activeBones`, `_totalVertices`, `_activeIndices` are `PerfCounter`s — call `.current`, `.average`, etc.
- `scene._frameId` increments inside `render()`.

## Disposal

```typescript
// scene.ts:5732
public dispose(): void;
```

The dispose is large but the order is roughly:

1. Clear `beforeRender`, `afterRender`, `metadata`.
2. Clear `skeletons`, `morphTargetManagers`, `_transientComponents`.
3. Clear every internal `Stage` (see `scene-components.md`).
4. Run each component's `.dispose()`.
5. Dispose meshes, transform nodes, lights, cameras, materials, multi-materials, geometries, textures, layers, lens flares, effect layers, post processes, particle systems, animation groups, action managers, sounds, reflection probes, sprite managers, frame graphs.
6. Notify `onDisposeObservable`, clear all observables.
7. Remove itself from `engine.scenes`.

If `scene === EngineStore._LastCreatedScene`, `EngineStore._LastCreatedScene` is updated to the new latest (in `scene.dispose()`).

## Minimal example

```typescript
import {
    Engine, Scene, ArcRotateCamera, HemisphericLight,
    MeshBuilder, Vector3, StandardMaterial, Color3,
} from "@babylonjs/core";

const canvas = document.getElementById("renderCanvas") as HTMLCanvasElement;
const engine = new Engine(canvas, true, { stencil: true });
const scene = new Scene(engine);

scene.clearColor.set(0.1, 0.1, 0.15, 1);

const cam = new ArcRotateCamera("cam", Math.PI / 2, Math.PI / 3, 6, Vector3.Zero(), scene);
cam.attachControl(canvas, true);

new HemisphericLight("h", new Vector3(0, 1, 0), scene);

const sphere = MeshBuilder.CreateSphere("s", { diameter: 1 }, scene);
const mat = new StandardMaterial("m", scene);
mat.diffuseColor = new Color3(0.4, 0.6, 1);
sphere.material = mat;

scene.registerBeforeRender(() => {
    sphere.rotation.y += 0.01;
});

scene.onAfterRenderObservable.add(() => {
    if (engine.frameId % 60 === 0) {
        console.log("FPS:", engine.getFps().toFixed(1));
    }
});

engine.runRenderLoop(() => scene.render());
window.addEventListener("resize", () => engine.resize());
```

## Subtle behaviors to remember

- `customRenderFunction` (`scene.ts:5610`) **completely replaces** the default render pipeline once set. The before/after rendering observables `onBeforeRenderObservable` and `onAfterRenderObservable` still fire (the latter from `_afterRenderStage`), but `onBeforeRenderTargetsRenderObservable`, `_clearFrameBuffer`, etc., are *not* invoked. Use it as an escape hatch only.
- `scene.beforeRender` and `scene.afterRender` are simple function-property hooks. They are independent of the observables of the same name and survive observable `.clear()` calls.
- Adding a `ISceneComponent` after the render loop has started doesn't take effect until `_registerTransientComponents` runs at the top of `render()`.
- `scene.activeCamera` and `scene.activeCameras` are mutually exclusive in spirit — if `activeCameras` is non-empty, the render loop iterates it; otherwise `activeCamera` is used.
- The scene's UBO is invalidated when light counts change. `scene._createUbo` is re-called by the rendering pipeline when needed.
- `_frameId` is the scene-level counter; `engine.frameId` is the engine-level counter. They are not always in lockstep — `engine.frameId` increments inside `endFrame()` regardless of whether any scene rendered.
