# `FrameGraphTextureManager`

`packages/dev/core/src/FrameGraph/frameGraphTextureManager.ts:61`

```ts
export class FrameGraphTextureManager {
    public readonly engine: AbstractEngine;
    public showDebugLogsForTextureAllcationOptimization: boolean;       // line 76
    public readonly backBufferTextureOverriden: boolean;                // line 513
    public readonly hasHistoryTextures: boolean;                        // line 623

    constructor(engine: AbstractEngine, _debugTextures: boolean, _scene: Scene); // line 88
}
```

One instance per `FrameGraph`, exposed as `frameGraph.textureManager` (`frameGraph.ts:35`).

## Texture options

The two main option records (`frameGraphTypes.ts:23-71`):

```ts
export type FrameGraphTextureOptions = {
    createMipMaps?: boolean;
    samples?: number;                 // MSAA sample count
    targetTypes?: number[];           // Constants.TEXTURE_2D | _2D_ARRAY | _CUBE_MAP | _CUBE_MAP_ARRAY | _3D
    layerCounts?: number[];           // for 3D / 2D_ARRAY / CUBE_MAP_ARRAY
    types?: number[];                 // TEXTURETYPE_UNSIGNED_BYTE | _HALF_FLOAT | _FLOAT | ...
    formats?: number[];               // TEXTUREFORMAT_RGBA | _DEPTH24 | _DEPTH32_FLOAT | ...
    useSRGBBuffers?: boolean[];
    creationFlags?: number[];         // e.g. Constants.TEXTURE_CREATIONFLAG_STORAGE
    labels?: string[];
};

export type FrameGraphTextureCreationOptions = {
    size: TextureSize;                  // number, {width, height}, or with depth/layers
    options: FrameGraphTextureOptions;
    sizeIsPercentage: boolean;          // true => size is in percentage of the screen
    isHistoryTexture?: boolean;         // creates a ping-pong pair
};
```

`*` arrays are indexed by **texture slot** — a single call to `createRenderTargetTexture` with N entries in `types[]` creates an MRT of N color attachments and reserves N consecutive handles (`frameGraphTextureManager.ts:907`).

## Importing an existing texture

```ts
public importTexture(name: string, texture: InternalTexture, handle?: FrameGraphTextureHandle): FrameGraphTextureHandle; // line 274
```

Wraps an externally-owned `InternalTexture` in a `TextureEntry` with `namespace = External`. The manager **never disposes** the underlying texture, even on `dispose()`. The creation options are reconstructed from the texture's runtime properties (`width`, `height`, `samples`, `type`, `format`, `_useSRGBBuffer`, `_creationFlags`, `generateMipMaps`).

Use this to feed cubemap probes, video textures, or render-target-textures produced by older subsystems into the graph.

## Creating a transient texture

```ts
public createRenderTargetTexture(
    name: string,
    creationOptions: FrameGraphTextureCreationOptions,
    handle?: FrameGraphTextureHandle
): FrameGraphTextureHandle;                                             // line 305
```

If called outside a `task.record()` block, namespace is `Graph` (persists across rebuilds, re-allocated each build). Inside `record()`, namespace is `Task` (deleted entirely on each rebuild). The flag `FrameGraphTextureManager._isRecordingTask` is toggled by `FrameGraph.buildAsync` (`frameGraph.ts:266`).

The size can be expressed in pixels or as a percentage of the render canvas:

```ts
// 50% of canvas, half-float RGBA, 4 MSAA samples
textureManager.createRenderTargetTexture("halfRes", {
    size: { width: 50, height: 50 },
    sizeIsPercentage: true,
    options: {
        createMipMaps: false,
        samples: 4,
        types: [Constants.TEXTURETYPE_HALF_FLOAT],
        formats: [Constants.TEXTUREFORMAT_RGBA],
        useSRGBBuffers: [false],
        labels: ["halfRes"],
    },
});
```

`getAbsoluteDimensions(size, screenWidth?, screenHeight?)` (line 425) resolves percentage sizes against the current render width/height (or the overridden backbuffer size if set).

`computeTotalTextureSize(optimizedSize, outputWidth, outputHeight)` (line 468) returns the byte-size of all textures, optionally factoring out aliased ones — useful for profiling.

## Dangling handles

```ts
public createDanglingHandle(): FrameGraphTextureHandle;                         // line 370
public resolveDanglingHandle(
    danglingHandle: FrameGraphTextureHandle,
    handle?: FrameGraphTextureHandle,
    newTextureName?: string,
    creationOptions?: FrameGraphTextureCreationOptions
): void;                                                                        // line 381
```

A dangling handle is just an integer reserved by the counter — no `TextureEntry` yet. `resolveDanglingHandle`:

- If `handle` is given, sets `dangling.refHandle = handle` so the manager forwards all lookups (lifetime, get, lifetime) to the target entry (`getTextureFromHandle`, line 254 walks `refHandle`).
- Otherwise, creates a brand-new texture under `danglingHandle` with the given `newTextureName`/`creationOptions`.

This is how tasks publish stable output handles before they know the backing texture. `FrameGraphPostProcessTask` constructs `outputTexture` as a dangling handle (`postProcessTask.ts:140`); during `record()` it points it at either `this.targetTexture` (user-provided) or a fresh texture created with the source texture's options (`postProcessTask.ts:166`).

`outputTexture` and `outputDepthAttachmentTexture` differ from the input `targetTexture`/`depthAttachmentTexture` **only by handle id** — the data underneath is the same. The two-handle scheme lets downstream tasks state "I depend on the output of task A" without coupling to "I depend on whatever physical texture A's caller happens to have provided".

## MRT helper

```ts
public createRenderTarget(
    name: string,
    renderTargets?: FrameGraphTextureHandle | FrameGraphTextureHandle[],
    renderTargetDepth?: FrameGraphTextureHandle,
    depthReadOnly?: boolean,
    stencilReadOnly?: boolean
): FrameGraphRenderTarget;                                                      // line 330
```

Returns a `FrameGraphRenderTarget` (`frameGraphRenderTarget.ts:6`) — a lazy wrapper around `RenderTargetWrapper`. The actual GPU framebuffer is created on first `renderTargetWrapper` access (`frameGraphRenderTarget.ts:27`) via `engine.createMultipleRenderTarget(...)`. The render context (`FrameGraphRenderContext.createRenderTarget`, `frameGraphRenderContext.ts:104`) forwards to this method.

For history textures, the wrapper is registered in `historyEntry.references` so `_updateHistoryTextures` (line 765) can swap the bound texture every frame.

## History (ping-pong) textures

Pass `isHistoryTexture: true` when creating. The manager allocates a second `TextureEntry` named `"<name> pong"` and stores both handles plus a `references[]` array of render targets in `HistoryTexture` (`frameGraphTextureManager.ts:26`). On `_updateHistoryTextures` (called by `FrameGraph.execute()` before tasks run, `frameGraph.ts:380`):

- `entry.index = entry.index ^ 1` — flips read/write side.
- All registered render target wrappers are reseated to point at the new write texture.

`getTextureFromHandle(handle, historyGetWriteTexture?)` (line 254) returns the read side by default, write side if asked. `bindTextureHandle` (`frameGraphRenderContext.ts:212`) automatically substitutes the read side when the write side is the current render target.

`isHistoryTexture(handle, checkAllTextures?)` (line 174) reports whether a handle is the primary handle of a history pair, or (with `checkAllTextures = true`) any of the two.

## Backbuffer override

```ts
public setBackBufferTextures(
    width: number, height: number,
    textureCreationOptions?: FrameGraphTextureCreationOptions,
    depthStencilTextureCreationOptions?: FrameGraphTextureCreationOptions
): void;                                                                        // line 527
public resetBackBufferTextures(): void;                                         // line 616
```

Replaces the textures behind `backbufferColorTextureHandle` / `backbufferDepthStencilTextureHandle` with a graph-owned pair. `_backBufferTextureOverriden` flips to `true`, which makes `isBackbuffer()` return `false` for those handles so the lifetime optimiser is free to alias them (`_optimizeTextureAllocation`, line 942 skips backbuffer entries only when `_backBufferTextureOverriden === false`). Useful for offscreen rendering, capture, or compositing.

## Allocation pipeline

`buildAsync` calls `textureManager._allocateTextures(this._tasks)` (`frameGraph.ts:274`). Steps:

1. **`_releaseTextures(false)`** (line 721) — disposes `Graph`/`Task` textures, deletes `Task` entries. `Graph` entries are kept (their `texture` is reset to `null`) so the rebuild reuses the same handle ids.
2. **`_optimizeTextureAllocation(tasks)`** (line 942) — only when `optimizeTextureAllocation === true`:
    - `_computeTextureLifespan(tasks)` (line 998) walks every task and pass. Render passes contribute via `collectDependencies` (`renderPass.ts:120`). Object-list passes are ignored. `task.dependencies` is folded in at index `t*100 + 99` so it always counts as the *last* use within the task.
    - Textures are grouped by `_createTextureDescriptionHash` (size, mip flag, sample count, target type, channel type, format, layer count, sRGB, creation flags — line 925).
    - For each candidate texture (excluding external, history-related, and dangling-resolved), the optimiser scans existing cache entries with matching hash and finds one whose accumulated lifespans don't overlap with the candidate's. If found, sets `entry.aliasHandle = sourceHandle`.
3. **Loop over `_textures`**, allocating `InternalTexture` for each entry whose `texture` is still `null`:
    - If `refHandle` is set (resolved dangling), point at the ref entry's texture and `incrementReferences()`.
    - Else if `aliasHandle` is set, share the alias entry's texture and `incrementReferences()`.
    - Else call `engine._createInternalTexture(size, options, false, source)` (line 691). `source` is `DepthStencil` / `Depth` / `RenderTarget` depending on the format.
    - If `_debugTextures = true`, wrap in a `Texture` for the inspector (line 825).
4. **Loop over `_historyTextures`**, point both physical textures into the new entry's `texture` slot.

Debugging tip: `frameGraph.textureManager.showDebugLogsForTextureAllcationOptimization = true` (line 76) dumps the lifespan analysis to the console.

## Inspecting handles

```ts
public isBackbuffer(handle): boolean;             // line 101 (returns false if overridden)
public isBackbufferColor(handle): boolean;        // line 128
public isBackbufferDepthStencil(handle): boolean; // line 150
public isHistoryTexture(handle, checkAllTextures?): boolean; // line 174

public getTextureCreationOptions(handle, preserveHistoryTextureFlag?): FrameGraphTextureCreationOptions; // line 195
public getTextureDescription(handle): FrameGraphTextureDescription; // line 214
public getTextureFromHandle(handle, historyGetWriteTexture?): Nullable<InternalTexture>; // line 254
public getTextureAbsoluteDimensions(handleOrCreationOptions): { width: number; height: number }; // line 449
```

`getTextureCreationOptions` always returns `size` in pixels for non-percentage textures and `isHistoryTexture: false` unless `preserveHistoryTextureFlag` is true — handy when forwarding options into a follow-up `createRenderTargetTexture` call (used everywhere in `Tasks/PostProcesses/*.ts`).
