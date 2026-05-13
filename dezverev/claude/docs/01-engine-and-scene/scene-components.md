# Scene Components

`ISceneComponent` is Babylon's plug-in mechanism that lets a feature (depth renderer, shadow generator, sprite system, post process pipeline, audio, physics, ...) hook into the `Scene.render()` pipeline at well-defined points **without the `Scene` class itself knowing anything about that feature**. This is what keeps `scene.ts` decoupled from every optional subsystem.

- Interface  — `packages/dev/core/src/sceneComponent.ts:114`
- Constants  — `packages/dev/core/src/sceneComponent.ts:19`
- `Stage<T>` — `packages/dev/core/src/sceneComponent.ts:244`
- Stages on `Scene` — `packages/dev/core/src/scene.ts:1899` onwards

## The contract

```typescript
// sceneComponent.ts:114
export interface ISceneComponent {
    name: string;
    scene: Scene;
    register(): void;
    rebuild(): void;
    dispose(): void;
}

// sceneComponent.ts:147
export interface ISceneSerializableComponent extends ISceneComponent {
    addFromContainer(container: IAssetContainer): void;
    removeFromContainer(container: IAssetContainer, dispose?: boolean): void;
    serialize(serializationObject: any): void;
}
```

- `register()` inserts the component's actions into one or more *stages* on the scene.
- `rebuild()` is called after a context-lost event so the component can rebuild GPU resources.
- `dispose()` releases everything the component allocated.
- `ISceneSerializableComponent` extends the interface so the scene serializer can include the component's data when saving/loading a scene.

## Stages

A `Stage<T>` is just an `Array<{ index, component, action }>` with a `registerStep` method that inserts ordered steps (`sceneComponent.ts:244`). The scene exposes one stage per pipeline phase. Components push actions into the stages they care about, and `Scene.render()` walks each stage in turn.

| Stage (on `Scene`)                          | Action signature                                                | When it fires (inside `Scene.render`)                            |
| ------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------- |
| `_beforeCameraUpdateStage`                  | `SimpleStageAction = () => void`                                | Before active cameras call `update()` (`scene.ts:5581`).         |
| `_beforeClearStage`                         | `SimpleStageAction`                                              | Before the framebuffer clear (`scene.ts:5644`).                  |
| `_beforeRenderTargetClearStage`             | `RenderTargetStageAction`                                       | Before an RTT is cleared.                                        |
| `_gatherRenderTargetsStage`                 | `RenderTargetsStageAction`                                      | Collects scene-global RTTs to render this frame (`scene.ts:5652`). |
| `_gatherActiveCameraRenderTargetsStage`     | `RenderTargetsStageAction`                                      | Collects RTTs needed by a specific camera.                       |
| `_isReadyForMeshStage`                      | `MeshStageAction = (mesh, hwInstancing) => boolean`             | Drives `mesh.isReady()` for shadow/depth/etc.                    |
| `_beforeEvaluateActiveMeshStage`            | `SimpleStageAction`                                              | Before the per-frame frustum cull.                               |
| `_evaluateSubMeshStage`                     | `EvaluateSubMeshStageAction = (mesh, subMesh) => void`          | During submesh evaluation.                                       |
| `_preActiveMeshStage`                       | `PreActiveMeshStageAction = (mesh) => void`                     | Before each active mesh is processed.                            |
| `_cameraDrawRenderTargetStage`              | `CameraStageFrameBufferAction = (camera) => boolean`            | Lets a component substitute the camera's framebuffer.            |
| `_beforeCameraDrawStage`                    | `CameraStageAction = (camera) => void`                          | Before main camera draw (PrePass, EffectLayer, Layer hook here). |
| `_beforeRenderTargetDrawStage`              | `RenderTargetStageAction`                                       | Before an RTT is drawn.                                          |
| `_beforeRenderingGroupDrawStage`            | `RenderingGroupStageAction = (groupId) => void`                 | Before a rendering group draws.                                  |
| `_beforeRenderingMeshStage`                 | `RenderingMeshStageAction`                                      | Before a single mesh draw — PrePass, Outline plug in here.       |
| `_afterRenderingMeshStage`                  | `RenderingMeshStageAction`                                      | After a single mesh draw.                                        |
| `_afterRenderingGroupDrawStage`             | `RenderingGroupStageAction`                                     | After a rendering group draws.                                   |
| `_afterCameraDrawStage`                     | `CameraStageAction`                                              | After main camera draw — LensFlare, EffectLayer draw, FluidRenderer. |
| `_afterCameraPostProcessStage`              | `CameraStageAction`                                              | After camera post-process pass.                                  |
| `_afterRenderTargetDrawStage`               | `RenderTargetStageAction`                                       | After an RTT is drawn.                                            |
| `_afterRenderTargetPostProcessStage`        | `RenderTargetStageAction`                                       | After RTT post-process pass.                                     |
| `_afterRenderStage`                         | `SimpleStageAction`                                              | After the whole frame finishes (`scene.ts:5673`).                |
| `_pointerMoveStage`                         | `PointerMoveStageAction`                                        | During pointer-move (Sprite picking).                            |
| `_pointerDownStage`, `_pointerUpStage`      | `PointerUpDownStageAction`                                      | During pointer down/up.                                          |

All `index` values used when calling `Stage.registerStep(index, ...)` are declared on `SceneComponentConstants` (`sceneComponent.ts:19`). Smaller indices fire earlier. This is how, for example, the PrePass renderer guarantees it runs before the EffectLayer in `_beforeCameraDrawStage`:

```typescript
// sceneComponent.ts:55–57
public static readonly STEP_BEFORECAMERADRAW_PREPASS     = 0;
public static readonly STEP_BEFORECAMERADRAW_EFFECTLAYER = 1;
public static readonly STEP_BEFORECAMERADRAW_LAYER       = 2;
```

## Lifecycle inside `Scene.render`

`Scene.render()` walks several of these stages in order:

1. `_beforeCameraUpdateStage` (`scene.ts:5581`)
2. `_beforeRenderTargetsRenderObservable` (notifies; not a stage)
3. (custom RTTs render)
4. `_beforeClearStage` (`scene.ts:5644`)
5. `_gatherRenderTargetsStage` (`scene.ts:5652`)
6. Per camera, inside `_renderForCamera`:
   - `_beforeEvaluateActiveMeshStage`
   - `_evaluateSubMeshStage` (called per submesh during evaluation)
   - `_preActiveMeshStage` (per active mesh)
   - `_gatherActiveCameraRenderTargetsStage`
   - `_cameraDrawRenderTargetStage`
   - `_beforeCameraDrawStage`
   - rendering groups → `_beforeRenderingGroupDrawStage` / `_beforeRenderingMeshStage` / `_afterRenderingMeshStage` / `_afterRenderingGroupDrawStage`
   - `_afterCameraDrawStage`
   - post processes → `_afterCameraPostProcessStage`
7. `_afterRenderStage` (`scene.ts:5673`)

Transient additions: `Scene._addComponent(component)` (`scene.ts:1870`) pushes to `_transientComponents`; the next `render()` call's `_registerTransientComponents` (`scene.ts:1853`) walks them and calls `register()`. So you can add a component mid-render without race conditions — it'll be wired up at the start of the next frame.

## Built-in components

These ship with `@babylonjs/core`. Most are auto-registered when you import or use the feature. The component name (`name` field) corresponds to a `SceneComponentConstants.NAME_*` constant.

| Component class                                | `NAME_*` constant            | File                                                                                            |
| ---------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------- |
| `AudioSceneComponent`                          | `NAME_AUDIO`                 | `packages/dev/core/src/Audio/audioSceneComponent.ts`                                            |
| `OctreeSceneComponent`                         | `NAME_OCTREE`                | `packages/dev/core/src/Culling/Octrees/octreeSceneComponent.ts`                                 |
| `GamepadSystemSceneComponent`                  | `NAME_GAMEPAD`               | `packages/dev/core/src/Gamepads/gamepadSceneComponent.ts`                                       |
| `EffectLayerSceneComponent`                    | `NAME_EFFECTLAYER`           | `packages/dev/core/src/Layers/effectLayerSceneComponent.ts`                                     |
| `LayerSceneComponent`                          | `NAME_LAYER`                 | `packages/dev/core/src/Layers/layerSceneComponent.ts`                                           |
| `LensFlareSystemSceneComponent`                | `NAME_LENSFLARESYSTEM`       | `packages/dev/core/src/LensFlares/lensFlareSystemSceneComponent.ts`                             |
| `ClusteredLightingSceneComponent`              | `NAME_CLUSTEREDLIGHTING`     | `packages/dev/core/src/Lights/Clustered/clusteredLightingSceneComponent.ts`                     |
| `ShadowGeneratorSceneComponent`                | `NAME_SHADOWGENERATOR`       | `packages/dev/core/src/Lights/Shadows/shadowGeneratorSceneComponent.ts`                         |
| `ProceduralTextureSceneComponent`              | `NAME_PROCEDURALTEXTURE`     | `packages/dev/core/src/Materials/Textures/Procedurals/proceduralTextureSceneComponent.ts`       |
| `SimplificationQueueSceneComponent`            | `NAME_SIMPLIFICATIONQUEUE`   | `packages/dev/core/src/Meshes/meshSimplificationSceneComponent.ts`                              |
| `PostProcessRenderPipelineManagerSceneComponent` | `NAME_POSTPROCESSRENDERPIPELINEMANAGER` | `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent.ts` |
| `DepthPeelingSceneComponent`                   | `NAME_DEPTHPEELINGRENDERER`  | `packages/dev/core/src/Rendering/depthPeelingSceneComponent.ts`                                 |
| `DepthRendererSceneComponent`                  | `NAME_DEPTHRENDERER`         | `packages/dev/core/src/Rendering/depthRendererSceneComponent.ts`                                |
| `GeometryBufferRendererSceneComponent`         | `NAME_GEOMETRYBUFFERRENDERER`| `packages/dev/core/src/Rendering/geometryBufferRendererSceneComponent.ts`                       |
| `IblCdfGeneratorSceneComponent`                | `NAME_IBLCDFGENERATOR`       | `packages/dev/core/src/Rendering/iblCdfGeneratorSceneComponent.ts`                              |
| `PrePassRendererSceneComponent`                | `NAME_PREPASSRENDERER`       | `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`                              |
| `SubSurfaceSceneComponent`                     | `NAME_SUBSURFACE`            | `packages/dev/core/src/Rendering/subSurfaceSceneComponent.ts`                                   |
| `SpriteSceneComponent`                         | `NAME_SPRITE`                | `packages/dev/core/src/Sprites/spriteSceneComponent.ts`                                         |
| `BoundingBoxRendererSceneComponent`            | `NAME_BOUNDINGBOXRENDERER`   | (in `packages/dev/core/src/Rendering/boundingBoxRenderer.ts`)                                   |
| `OutlineRenderer` component                    | `NAME_OUTLINERENDERER`       | `packages/dev/core/src/Rendering/outlineRenderer.ts`                                            |
| `ParticleSystemSceneComponent`                 | `NAME_PARTICLESYSTEM`        | `packages/dev/core/src/Particles/`                                                              |
| `PhysicsEngineSceneComponent`                  | `NAME_PHYSICSENGINE`         | `packages/dev/core/src/Physics/`                                                                |
| `FluidRendererSceneComponent`                  | `NAME_FLUIDRENDERER`         | `packages/dev/core/src/Rendering/fluidRendererSceneComponent.ts`                                |

Look up an already-registered component by name:

```typescript
import { SceneComponentConstants } from "@babylonjs/core";

const depthComp = scene._getComponent(SceneComponentConstants.NAME_DEPTHRENDERER);
```

## How `DepthRenderer` plugs in (worked example)

Read `packages/dev/core/src/Rendering/depthRendererSceneComponent.ts:98` for the full source.

The component:

1. Implements `name`, `scene`, `register`, `rebuild`, `dispose`.
2. In `register()` (`depthRendererSceneComponent.ts:120`) it pushes three steps:

   ```typescript
   this.scene._gatherRenderTargetsStage.registerStep(
       SceneComponentConstants.STEP_GATHERRENDERTARGETS_DEPTHRENDERER, this, this._gatherRenderTargets);

   this.scene._gatherActiveCameraRenderTargetsStage.registerStep(
       SceneComponentConstants.STEP_GATHERACTIVECAMERARENDERTARGETS_DEPTHRENDERER, this, this._gatherActiveCameraRenderTargets);

   this.scene._isReadyForMeshStage.registerStep(
       SceneComponentConstants.STEP_ISREADYFORMESH_DEPTHRENDERER, this, this._isReadyForMesh);
   ```

3. `_gatherRenderTargets` pushes every enabled per-camera depth map into the `renderTargets` smart array — the scene then renders them automatically.
4. The component is registered into the scene by patching `Scene.prototype.enableDepthRenderer` (`depthRendererSceneComponent.ts:44`), so simply calling `scene.enableDepthRenderer()` is enough.

```typescript
const depthRenderer = scene.enableDepthRenderer();
const depthMap = depthRenderer.getDepthMap();
// Bind depthMap as a texture on a post-process material.
```

This pattern — feature ships a `*SceneComponent.ts` that:

- declares augmentations on the `Scene` interface via `declare module "../scene"`
- attaches methods to `Scene.prototype`
- contains an `ISceneComponent` class whose `register()` injects the right stage steps
- assigns itself to a `_SceneComponentInitialization` hook on the feature class

— is the standard recipe for everything in the table above.

## Writing your own component

```typescript
import { Scene, ISceneComponent, SceneComponentConstants, SimpleStageAction } from "@babylonjs/core";

class FrameLogSceneComponent implements ISceneComponent {
    public readonly name = "FrameLog";
    public scene: Scene;

    constructor(scene: Scene) {
        this.scene = scene;
    }

    public register(): void {
        this.scene._beforeClearStage.registerStep(
            /* index */ 1000,           // run late within _beforeClearStage
            this,
            this._beforeClear,
        );
        this.scene._afterRenderStage.registerStep(1000, this, this._afterRender);
    }

    public rebuild(): void {}
    public dispose(): void {}

    private _beforeClear: SimpleStageAction = () => {
        console.time(`frame-${this.scene._frameId}`);
    };

    private _afterRender: SimpleStageAction = () => {
        console.timeEnd(`frame-${this.scene._frameId}`);
    };
}

// Wire it up
scene._addComponent(new FrameLogSceneComponent(scene));
```

Because `Scene._addComponent` pushes into `_transientComponents`, the `register()` call is deferred until the next `Scene.render()`. That's the right behaviour — calling `registerStep` mid-frame would otherwise iterate a mutating array.

## Subtle behaviors

- Don't call `register()` yourself — use `Scene._addComponent(component)` and let `_registerTransientComponents` (`scene.ts:1853`) drive it.
- `Stage.registerStep` inserts before the first entry with a strictly-larger `index` (`sceneComponent.ts:267`). Equal indices keep insertion order, which is rarely what you want — pick a unique index.
- `rebuild()` is called by `AbstractEngine._rebuildBuffers` flow during context restore. If your component allocates GPU buffers/textures, recreate them here.
- Components are NOT cloned across `Scene.dispose()` and recreation. If you re-create the scene, you re-instantiate components.
- `Stage<T>` extends `Array`, so you can iterate its entries directly for debugging:

  ```typescript
  for (const step of scene._beforeRenderingMeshStage) {
      console.log(step.index, step.component.name);
  }
  ```
