# Frame Graph — core concepts

## `FrameGraph`

`packages/dev/core/src/FrameGraph/frameGraph.ts:31`

```ts
export class FrameGraph implements IDisposable {
    public readonly textureManager: FrameGraphTextureManager; // frameGraph.ts:35
    public readonly uniqueId: number;                          // frameGraph.ts:55
    public name = "Frame Graph";                               // frameGraph.ts:50
    public optimizeTextureAllocation = true;                   // frameGraph.ts:60
    public onBuildObservable: Observable<FrameGraph>;          // frameGraph.ts:65
    public pausedExecution = false;                            // frameGraph.ts:91

    constructor(scene: Scene, debugTextures?: boolean, _linkedNodeRenderGraph?: Nullable<NodeRenderGraph>); // frameGraph.ts:107

    public addTask(task: FrameGraphTask): void;                                                   // frameGraph.ts:172
    public addPass(name: string, whenTaskDisabled?: boolean): FrameGraphPass<FrameGraphContext>;  // frameGraph.ts:191
    public addRenderPass(name: string, whenTaskDisabled?: boolean): FrameGraphRenderPass;         // frameGraph.ts:201
    public addObjectListPass(name: string, whenTaskDisabled?: boolean): FrameGraphObjectListPass; // frameGraph.ts:211

    public buildAsync(waitForReadiness?: boolean): Promise<void>; // frameGraph.ts:252
    public isReady(): boolean;                                    // frameGraph.ts:308
    public whenReadyAsync(timeStep?: number, maxTimeout?: number): Promise<void>; // frameGraph.ts:323
    public execute(): void;                                       // frameGraph.ts:373
    public clear(): void;                                         // frameGraph.ts:393
    public dispose(): void;                                       // frameGraph.ts:456

    public findMainCamera(): Nullable<Camera>;                                  // frameGraph.ts:412
    public findMainObjectRenderer(): Nullable<FrameGraphObjectRendererTask>;    // frameGraph.ts:437
    public getTaskByName<T extends FrameGraphTask>(name: string): T | undefined;// frameGraph.ts:135
}
```

A `FrameGraph` owns three long-lived collaborators (constructed in `frameGraph.ts:115-117`):

- `FrameGraphTextureManager` — the texture pool (see `texture-manager.md`).
- `FrameGraphContext` — non-render context, exposed to non-render passes (debug markers, viewport, depth state).
- `FrameGraphRenderContext` — render context, exposed to render passes (binds render targets, runs full-screen effects, copies textures).

Creating a graph also calls `scene.addFrameGraph(this)` (`scene.ts:3529`); assigning `scene.frameGraph = fg` (`scene.ts:1559`) replaces the scene's `customRenderFunction` with `_renderWithFrameGraph` (`scene.ts:5376`), which iterates cameras, updates render targets, then calls `fg.execute()`.

### Lifecycle

1. **Construct tasks** and call `frameGraph.addTask(task)` for each.  `addTask` only stores the task and starts its `initAsync()` promise (`frameGraph.ts:172`).
2. **`await frameGraph.buildAsync()`** (`frameGraph.ts:252`):
    1. Releases transient textures from the previous build (`textureManager._releaseTextures(false)`).
    2. `pausedExecution = true` to make `execute()` a no-op while building.
    3. Awaits the matching `engine.multiRender` import promise.
    4. Awaits all `task.initAsync()` promises.
    5. For each task in order: sets `_currentProcessedTask`, flips `textureManager._isRecordingTask = true`, calls `task.record()`. During `record()` the task may call `frameGraph.addPass` / `addRenderPass` / `addObjectListPass` (gated by `_currentProcessedTask !== null`, `frameGraph.ts:215`).
    6. `textureManager._allocateTextures(this._tasks)` allocates GPU memory, computing lifetimes and aliasing.
    7. `task._checkTask()` validates every pass; `onTexturesAllocatedObservable` fires; `task._initializePasses()` calls each pass's `_initialize` (which for render passes constructs the `FrameGraphRenderTarget`).
    8. `onBuildObservable` fires.
    9. If `waitForReadiness` (default), awaits `whenReadyAsync()` which polls `isReady()` until every task and the render context report ready.
3. **`frameGraph.execute()`** (`frameGraph.ts:373`):
    - Bails if `pausedExecution`.
    - Calls `_renderContext.restoreDefaultFramebuffer()`.
    - `textureManager._updateHistoryTextures()` flips ping-pong indices.
    - For each task: pushes a debug group, runs every pass in the active list (`task._passes` or `task._passesDisabled` if `disabled === true`), pops the debug group, notifies the before/after task observables.

Tasks are run **in insertion order**. The graph does **not** perform topological sorting from dependency edges — the developer is responsible for adding tasks in a valid order. Dependencies (`pass.addDependencies(...)`, `task.dependencies`) are used only for lifetime/alias analysis.

## `FrameGraphTask`

`frameGraphTask.ts:17`

```ts
export abstract class FrameGraphTask {
    public name: string;
    public disabled: boolean;                                         // frameGraphTask.ts:43
    public dependencies?: Set<FrameGraphTextureHandle>;               // frameGraphTask.ts:68

    public abstract record(skipCreationOfDisabledPasses?: boolean): void; // frameGraphTask.ts:74
    public initAsync(): Promise<unknown>;                              // frameGraphTask.ts:90
    public isReady(): boolean;                                         // frameGraphTask.ts:113
    public dispose(): void;
    public getClassName(): string;

    public onTexturesAllocatedObservable: Observable<FrameGraphRenderContext>; // frameGraphTask.ts:97
    public onBeforeTaskExecute: Observable<FrameGraphTask>;                    // frameGraphTask.ts:102
    public onAfterTaskExecute:  Observable<FrameGraphTask>;                    // frameGraphTask.ts:107

    constructor(name: string, frameGraph: FrameGraph);                         // frameGraphTask.ts:132
}
```

Every concrete task subclass:

- Holds **input** handle/object fields that the caller assigns (`sourceTexture`, `targetTexture`, `objectList`, `camera`, …). Most are plain public fields — assignment order doesn't matter; only `record()` reads them.
- Exposes one or more **output** handle fields. These are created in the constructor via `textureManager.createDanglingHandle()` (`frameGraphTextureManager.ts:370`) so consumer tasks can refer to them before the producer task has actually picked a backing texture. In `record()` the task calls `textureManager.resolveDanglingHandle(this.outputTexture, this.targetTexture ?? newName, creationOptionsIfCreating)` to point that dangling handle at a real texture entry.
- Implements `record()` which must add at least one pass via `frameGraph.addPass*` and call `pass.setExecuteFunc(...)`. Many tasks also create a *disabled* pass (a pass added with `whenTaskDisabled = true`) so that toggling `task.disabled = true` keeps the rest of the graph valid (same render targets, just a no-op or a copy).

`_checkTask()` (`frameGraphTask.ts:160`) walks the task's enabled and disabled passes, ensures every pass `_isValid()`, and asserts that the **enabled and disabled pass branches produce the same output textures and depth attachment**, except when those outputs are history textures. This is why disabled passes commonly fall back to `context.copyTexture(this.sourceTexture)` writing to the same `targetTexture`.

## `FrameGraphPass`, `FrameGraphRenderPass`, `FrameGraphObjectListPass`

Three pass flavours, all implementing `IFrameGraphPass` (`frameGraphTypes.ts:88`):

```ts
export interface IFrameGraphPass {
    name: string;
    disabled: boolean;
    setInitializeFunc(func: (context: FrameGraphContext) => void): void;
    setExecuteFunc(func: (context: FrameGraphContext) => void): void;
    /** @internal */ _initialize(): void;
    /** @internal */ _execute(): void;
    /** @internal */ _isValid(): Nullable<string>;
    /** @internal */ _dispose(): void;
}
```

- **`FrameGraphPass<FrameGraphContext>`** (`Passes/pass.ts:6`) — generic; carries an `_executeFunc` and optional `_initFunc`. Used for compute shader dispatches, custom CPU-side work, and as the base class.
- **`FrameGraphRenderPass`** (`Passes/renderPass.ts:29`) — extends `FrameGraphPass<FrameGraphRenderContext>`. Adds:
    - `setRenderTarget(handle | handle[])` (line 86), `setRenderTargetDepth(handle)` (line 94) — color & depth attachments. Stored separately because the alias optimiser reasons about them.
    - `addDependencies(handle | handle[])` (line 102) — auxiliary inputs that don't appear as render targets (textures the pass reads).
    - `setOutputLayerAndFaceIndices(indices)` (line 147) — for cube/array MRT slots.
    - `_initialize()` constructs a `FrameGraphRenderTarget` lazily (`renderPass.ts:157`); `_execute()` first calls `context.bindRenderTarget(this._frameGraphRenderTarget)` then the user closure, then `restoreDefaultFramebuffer()`.
    - `collectDependencies(set)` (line 120) returns the union of `addDependencies` handles and any current render target / depth handle — used by `FrameGraphTextureManager._computeTextureLifespanForPasses` (`frameGraphTextureManager.ts:1037`).
- **`FrameGraphObjectListPass`** (`Passes/objectListPass.ts:7`) — pass whose product is a `FrameGraphObjectList` (`frameGraphObjectList.ts:6`, `{ meshes, particleSystems }`) instead of a render target. `FrameGraphCullObjectsTask` is the canonical user (`Tasks/Misc/cullObjectsTask.ts`).

A pass is only meaningful inside a task's `record()`: `FrameGraph._addPass` throws otherwise (`frameGraph.ts:217`).

## `FrameGraphTextureHandle`

```ts
export type FrameGraphTextureHandle = number; // frameGraphTypes.ts:6
export const backbufferColorTextureHandle: FrameGraphTextureHandle = 0;        // frameGraphTypes.ts:12
export const backbufferDepthStencilTextureHandle: FrameGraphTextureHandle = 1; // frameGraphTypes.ts:18
```

A handle is just an integer. The texture manager maps it to a `TextureEntry` (`frameGraphTextureManager.ts:38`). Handles fall into three **namespaces** (`frameGraphTextureManager.ts:52`):

- `External` — wrapped by `importTexture` (`frameGraphTextureManager.ts:274`); the manager never disposes the underlying `InternalTexture`.
- `Graph` — created with `createRenderTargetTexture` before any task started recording. Persists across rebuilds.
- `Task` — created during `task.record()` (the manager flips `_isRecordingTask = true`, see `frameGraph.ts:266`). Disposed and **deleted** on each rebuild.

Handle classes you'll encounter:

- **Concrete output handles** — `createRenderTargetTexture` returns a real handle with a backing `InternalTexture`.
- **Dangling handles** — `createDanglingHandle()` returns a fresh integer with no backing entry. `resolveDanglingHandle(dangling, realHandle)` later links `dangling.refHandle = real`, so the dangling handle becomes a re-exported alias.  This pattern lets `FrameGraphPostProcessTask` expose `outputTexture` at construction-time, even though it will only know the real target during `record()` (see `Tasks/PostProcesses/postProcessTask.ts:140`).
- **MRT sub-handles** — when `createRenderTargetTexture` is called with `creationOptions.options.types.length > 1`, `handle+1`, `handle+2`, … are reserved for the additional color attachments (`frameGraphTextureManager.ts:907`).
- **History texture handles** — `isHistoryTexture: true` creates two handles internally; the manager flips the read/write side every frame (`_updateHistoryTextures`, `frameGraphTextureManager.ts:765`).

### Read/write semantics & lifetime

There is no compile-time read/write annotation on handles. A handle's role is inferred from where it's used:

- If passed to `pass.setRenderTarget(...)` / `pass.setRenderTargetDepth(...)` → the pass **writes** it.
- If passed to `pass.addDependencies(...)`, or bound via `context.bindTextureHandle(effect, name, handle)` (`frameGraphRenderContext.ts:212`) → the pass **reads** it.

`FrameGraphTextureManager._computeTextureLifespan` (`frameGraphTextureManager.ts:998`) folds both into a single integer interval `[firstTask*100 + firstPass, lastTask*100 + lastPass]`. Two transient textures with identical `_createTextureDescriptionHash` (`frameGraphTextureManager.ts:925`) and non-overlapping intervals are aliased onto a shared GPU allocation (`_optimizeTextureAllocation`, `frameGraphTextureManager.ts:942`). Backbuffer, external, and history textures are excluded.

Set `frameGraph.optimizeTextureAllocation = false` (`frameGraph.ts:60`) to disable aliasing for debugging or when handle identity must imply distinct memory.

## `FrameGraphContext` and `FrameGraphRenderContext`

`FrameGraphContext` (`frameGraphContext.ts:6`):

```ts
public renderUnmanaged(component: { render: () => void }, intermediateRendering?: boolean): void; // line 28
public getTextureFromHandle(handle: FrameGraphTextureHandle): Nullable<InternalTexture>;          // line 55
public pushDebugGroup(name: string): void;                                                        // line 63
public popDebugGroup(): void;                                                                     // line 70
public insertDebugMarker(text: string): void;                                                     // line 78
public saveDepthStates(): void; public restoreDepthStates(): void;                                // lines 85, 93
public setDepthStates(depthTest: boolean, depthWrite: boolean): void;                             // line 103
public setViewport(viewport: IViewportLike, requiredWidth?: number, requiredHeight?: number): void; // line 114
```

`FrameGraphRenderContext extends FrameGraphContext` (`frameGraphRenderContext.ts:43`) — adds the render-target-aware API. Key methods:

```ts
public isBackbuffer(handle): boolean;                                                  // line 72
public createRenderTarget(name, renderTargets?, renderTargetDepth?, depthReadOnly?, stencilReadOnly?): FrameGraphRenderTarget; // line 104
public clear(color, backBuffer, depth, stencil?, stencilClearValue?): void;            // line 122
public clearColorAttachments(color, attachments: number[]): void;                      // line 132
public clearAttachments(color, attachments, backBuffer, depth, stencil?, stencilClearValue?): void; // line 147
public bindAttachments(attachments: number[]): void;                                   // line 157
public generateMipMaps(handle?: FrameGraphTextureHandle): void;                        // line 166
public setTextureSamplingMode(handle: FrameGraphTextureHandle, samplingMode: number): void; // line 198
public bindTextureHandle(effect: Effect, name: string, handle: FrameGraphTextureHandle): void; // line 212
public applyFullScreenEffect(drawWrapper, customBindings?, stencilState?, disableColorWrite?, drawBackFace?, depthTest?, noViewport?, alphaMode?): boolean; // line 245
public copyTexture(sourceTexture, forceCopyToBackbuffer?, noViewport?, lodLevel?): void; // line 303
public render(object: Layer | ObjectRenderer | UtilityLayerRenderer, viewportWidth?, viewportHeight?, restoreDefaultFramebuffer?): void; // line 334
public bindRenderTarget(renderTarget?: FrameGraphRenderTarget, applyImmediately?: boolean): void; // line 369
public restoreDefaultFramebuffer(): void;                                              // line 380
```

`bindRenderTarget` is **lazy** — it stores the target and only actually rebinds the GPU framebuffer when the next draw call (clear/applyFullScreenEffect/...) triggers `_applyRenderTarget()` (`frameGraphRenderContext.ts:387`). This means you can call `bindRenderTarget` many times in a single pass without paying the bind cost.

`bindTextureHandle` has a clever guard for history textures: if the currently-bound render target writes to the *write* half of the history pair, the *read* half is bound to the effect instead (`frameGraphRenderContext.ts:215`). This is what makes TAA-style reprojection safe.

## Backbuffer handles

`backbufferColorTextureHandle = 0` and `backbufferDepthStencilTextureHandle = 1` always exist (`FrameGraphTextureManager._addSystemTextures`, `frameGraphTextureManager.ts:777`). You can route them as either render target or depth attachment in any task; the texture manager treats them as `External` so they're never aliased or disposed.

For offline rendering you can call `textureManager.setBackBufferTextures(width, height, colorOpts?, depthStencilOpts?)` (`frameGraphTextureManager.ts:527`) — after this, `isBackbuffer()` returns `false` for handles 0/1 (so the optimiser is allowed to alias them) but writes/reads to those handles still target the override textures. Call `resetBackBufferTextures()` (line 616) to return to the engine's native backbuffer.

## Where to look in the engine

- `scene.frameGraph` setter — `scene.ts:1559`. Stores the graph and replaces `customRenderFunction`.
- `scene._renderWithFrameGraph` — `scene.ts:5376`. The per-frame render path when a frame graph is assigned.
- `scene.frameGraphs` — `scene.ts:1579`. List of all graphs attached to the scene (a scene can host multiple, only one of which is "the" active render graph).
- Multi-render-target extension loader — `frameGraph.ts:114`. WebGL and WebGPU each have their own `engine.multiRender` extension; the graph awaits the right one in `buildAsync`.
