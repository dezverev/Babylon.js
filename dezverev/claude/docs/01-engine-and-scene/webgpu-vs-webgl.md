# WebGPU vs WebGL — Concrete Differences

Babylon.js supports both `Engine` (WebGL2/1) and `WebGPUEngine`. Both descend from `AbstractEngine`, so the *Scene*-level API is identical. The differences live at the engine layer: how you construct it, what shader language you write, what features you can rely on, and what perf knobs you can flip.

- `Engine`        — `packages/dev/core/src/Engines/engine.ts:57`
- `WebGPUEngine`  — `packages/dev/core/src/Engines/webgpuEngine.ts:280`
- `EngineFactory` — `packages/dev/core/src/Engines/engineFactory.ts:17`

## TL;DR

| Concern               | `Engine` (WebGL)                            | `WebGPUEngine`                                              |
| --------------------- | ------------------------------------------- | ----------------------------------------------------------- |
| Construction          | Synchronous                                 | **Async** — `await WebGPUEngine.CreateAsync(...)`            |
| Support detection     | `Engine.IsSupported` (sync)                 | `await WebGPUEngine.IsSupportedAsync` (it actually requests an adapter) |
| Shader language       | GLSL (ES 1.0 / 3.0)                         | **WGSL** or GLSL (auto-transpiled via Tint WASM)            |
| Compute shaders       | Not supported                               | Yes (`ComputeShader`, storage buffers)                      |
| Render bundles        | n/a                                         | "Snapshot rendering" caches command bundles                 |
| Indirect draws        | Limited / off                               | Native                                                      |
| Y axis in NDC         | OpenGL convention (Y up, Z in [-1, 1])      | `isNDCHalfZRange = true`, `hasOriginBottomLeft = false`     |
| Multiview             | Via `OVR_multiview2` extension              | Via `WebGPU` multiview features (when exposed)              |
| Context-lost recovery | Hooks `webglcontextlost/restored`           | Hooks `GPUDevice.lost` promise and re-runs `initAsync`      |
| Best for              | Maximum compatibility                       | Higher perf ceiling, validation, modern GPU features        |

## Construction

### WebGL (sync)

```typescript
import { Engine } from "@babylonjs/core";

const engine = new Engine(canvas, /*antialias*/ true, {
    stencil: true,
    powerPreference: "high-performance",
    adaptToDeviceRatio: true,
});
```

The constructor returns a usable engine immediately. The render loop can start in the same tick.

### WebGPU (async)

```typescript
import { WebGPUEngine } from "@babylonjs/core";

if (!(await WebGPUEngine.IsSupportedAsync)) {
    throw new Error("WebGPU is not available");
}

const engine = await WebGPUEngine.CreateAsync(canvas, {
    antialias: true,
    stencil: true,
    enableAllFeatures: true,    // accept every adapter-supported feature
    setMaximumLimits: true,     // request adapter max limits
    deviceDescriptor: { /* requiredFeatures, requiredLimits, label */ },
});
```

`CreateAsync` (`webgpuEngine.ts:620`) is just a thin convenience over:

```typescript
const engine = new WebGPUEngine(canvas, options);
await engine.initAsync(options.glslangOptions, options.twgslOptions);
```

`initAsync` (`webgpuEngine.ts:717`) does the heavy lifting:

1. `navigator.gpu.requestAdapter(this._options)` — picks GPU adapter (`high-performance` / `low-power`, fallback, etc.).
2. Reads `adapter.features`, `adapter.limits`, `adapter.info`.
3. Builds a `GPUDeviceDescriptor` from `enableAllFeatures` / `setMaximumLimits` / explicit `deviceDescriptor`.
4. `adapter.requestDevice(deviceDescriptor)` → `GPUDevice`.
5. Subscribes to `device.lost` (for context-lost recovery via re-running `initAsync`).
6. Builds the WebGPU subsystems: `WebGPUBufferManager`, `WebGPUTextureManager`, `WebGPUCacheSampler`, `WebGPUCacheBindGroups`, `WebGPUTimestampQuery`, `WebGPUOcclusionQuery`, `WebGPUBundleList`, `WebGPUSnapshotRendering`.

**Always** `await` `CreateAsync` before constructing your `Scene`. The `Scene` constructor calls `engine._features` and `engine.scenes.push(...)` which both require the device to exist.

### Picking automatically

`EngineFactory.CreateAsync` returns WebGPU when supported, otherwise WebGL, otherwise `NullEngine` (`engineFactory.ts:17`):

```typescript
const engine = await EngineFactory.CreateAsync(canvas, options);
```

## `WebGPUEngineOptions`

Defined at `webgpuEngine.ts:151`. In addition to `AbstractEngineOptions`:

| Option                     | Purpose                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------- |
| `powerPreference`          | `"low-power"` or `"high-performance"`.                                                 |
| `forceFallbackAdapter`     | Only return a software/fallback adapter.                                               |
| `deviceDescriptor`         | The `GPUDeviceDescriptor` passed verbatim to `adapter.requestDevice()`.                |
| `enableAllFeatures`        | Set `requiredFeatures` to every adapter feature. Overridden by explicit `requiredFeatures`. |
| `setMaximumLimits`         | Set `requiredLimits` to the adapter's max for each known limit.                        |
| `swapChainFormat`          | Override `navigator.gpu.getPreferredCanvasFormat()`.                                   |
| `enableGPUDebugMarkers`    | Wraps command-encoder calls in `pushDebugGroup`/`popDebugGroup` (for PIX/RenderDoc).   |
| `glslangOptions`           | Where to fetch the `glslang.wasm` for GLSL→SPIR-V transpilation.                       |
| `twgslOptions`             | Where to fetch the `twgsl.wasm` for SPIR-V→WGSL conversion.                            |
| `featureLevel`             | The `GPURequestAdapterOptions.featureLevel` string.                                    |

## Shaders: WGSL vs GLSL

Babylon supports both shader languages on the WebGPU path:

- All built-in materials (`StandardMaterial`, `PBRMaterial`, ...) include both GLSL and WGSL variants. The engine picks WGSL on WebGPU.
- Custom shaders: by default Babylon expects GLSL and will transpile through `glslang` → SPIR-V → `Tint`/`twgsl` → WGSL. The first-frame cost loads both WASM modules. You can preload them with `engine.prepareGlslangAndTintAsync()` (`webgpuEngine.ts:691`).
- You can ship WGSL directly via `shaderLanguage: ShaderLanguage.WGSL` on `ShaderMaterial` / `Effect`.

```typescript
import { ShaderMaterial, ShaderLanguage } from "@babylonjs/core";

const mat = new ShaderMaterial("custom", scene, {
    vertexSource: `/* WGSL */`,
    fragmentSource: `/* WGSL */`,
}, {
    attributes: ["position", "uv"],
    uniforms: ["worldViewProjection"],
    shaderLanguage: ShaderLanguage.WGSL,
});
```

If you stick with GLSL and let Babylon transpile, be aware:

- The transpiler is heavy (~2 MB WASM total). Either preload, or accept a one-time stall the first time a new shader compiles.
- Not every GLSL extension/construct is supported by Tint. Stick to ES 3.0 grammar.

## Coordinate / NDC differences

WebGPU is half-Z (`z ∈ [0, 1]`) and has top-left framebuffer origin. Babylon exposes:

```typescript
// webgpuEngine.ts:632
public override readonly isNDCHalfZRange: boolean = true;

// webgpuEngine.ts:637
public override readonly hasOriginBottomLeft: boolean = false;
```

Babylon's internal projection matrices branch on these properties (e.g. `Matrix.PerspectiveFovLHToRef` uses `isNDCHalfZRange`). User code rarely needs to care, but custom render targets or post processes that bake projection assumptions must check `engine.isNDCHalfZRange` and `engine.hasOriginBottomLeft`.

## Compatibility mode

WebGPU rendering has a "compatibility mode" that emulates the WebGL render-order semantics so existing scenes render identically:

```typescript
// abstractEngine.ts:1120 + webgpuEngine.ts:600
engine.compatibilityMode = true;  // default for WebGPU
```

Setting it to `false` (`webgpuEngine.ts:604`) unlocks bundle-based fast paths but requires you to know your scene tolerates the different state-tracking. On WebGL the setter is a no-op — `compatibilityMode` is always `true` (`abstractEngine.ts:1124`).

## Snapshot rendering

WebGPU only. Captures the GPU command bundles for the scene's draws so subsequent identical frames can replay them:

```typescript
engine.snapshotRendering = true;
engine.snapshotRenderingMode = Constants.SNAPSHOTRENDERING_FAST;
// or SNAPSHOTRENDERING_STANDARD

// Force a re-snapshot the next frame (e.g., after a scene change):
engine.snapshotRenderingReset();
```

Implementation lives in `WebGPUSnapshotRendering` (`packages/dev/core/src/Engines/WebGPU/webgpuSnapshotRendering.ts`). This is only safe when the scene topology is stable from frame to frame — no new materials, no dynamic draws.

## Pipeline caching

`WebGPUEngine` builds three caches that materially affect cold-start cost:

- `WebGPUCacheSampler`
- `WebGPUCacheBindGroups`
- `WebGPUCacheRenderPipeline` (tree variant: `WebGPUCacheRenderPipelineTree`)

You can disable any of them individually for diagnostics:

```typescript
engine.disableCacheSamplers = true;
engine.disableCacheBindGroups = true;
engine.disableCacheRenderPipelines = true;
```

Re-enable them in production — they reduce per-frame pipeline state object churn by >10x in non-trivial scenes.

## Compute shaders (WebGPU only)

```typescript
import { ComputeShader, StorageBuffer } from "@babylonjs/core";

const shader = new ComputeShader("c", engine, {
    computeSource: `/* WGSL */`,
}, {
    bindingsMapping: { result: { group: 0, binding: 0 } },
});

const out = new StorageBuffer(engine, 1024);
shader.setStorageBuffer("result", out);
shader.dispatch(64, 1, 1);
```

`engine.compute*` family of methods (`createComputeShader`, `dispatchCompute`) throws on WebGL — query `engine.getCaps()` / `engine._features` first if you support both.

## Feature parity matrix (high-level)

| Feature                          | WebGL2          | WebGPU          |
| -------------------------------- | --------------- | --------------- |
| MSAA                             | Yes (`antialias`) | Yes (default sample count 4 — see `webgpuEngine.ts:301`, `:669`) |
| Multiple render targets (MRT)    | Yes             | Yes             |
| Float16/Float32 render textures  | If extensions present | Native      |
| 3D textures                      | Yes (`TEXTURE_3D`) | Yes          |
| Compute shaders                  | No              | Yes             |
| Storage buffers                  | No              | Yes             |
| Indirect draw                    | No              | Yes             |
| Render bundles / snapshot        | n/a             | Yes (snapshot rendering) |
| Occlusion queries                | Yes             | Yes (`WebGPUOcclusionQuery`) |
| Timestamp queries (GPU profiling)| Limited (extension) | `enableGPUTimingMeasurements` |
| Anisotropic filtering            | Via extension   | Native          |
| sRGB framebuffer                 | Via flags       | Native          |
| Hardware-instancing              | Yes             | Yes             |
| Software multiview               | OVR extension   | Native (some HW)|

## Gotchas

- **Top-level `await` matters.** `WebGPUEngine.CreateAsync` is async, so your bootstrap code must be in an `async` function or an ES module that supports top-level await. Don't try to construct `Scene` synchronously next to a non-awaited promise.
- **`Engine.LastCreatedEngine`** is updated by *any* engine subclass (it's an `EngineStore` static). Don't assume "the last engine is WebGL".
- **WGSL/GLSL switching.** If you have hand-written GLSL custom materials, they will silently work on WebGPU via Tint transpilation — but they may compile differently for edge cases (texture sampling syntax, integer attribute precision). Test on both backends.
- **`engine.compatibilityMode = false`** on WebGPU is faster but can change rendering behaviour for scenes that mutate state between meshes in non-default ways. Profile carefully.
- **Context loss.** `Engine` uses DOM events (`webglcontextlost` / `webglcontextrestored`); `WebGPUEngine` uses the `GPUDevice.lost` promise (`webgpuEngine.ts:794`). The recovery path on WebGPU re-runs `initAsync` and preserves snapshot/cache settings. Either way, listen on `engine.onContextLostObservable` and `engine.onContextRestoredObservable` rather than the DOM events directly.
- **`engine.flushFramebuffer()`** on WebGPU enqueues the current command encoder; on WebGL it calls `gl.flush()`. The semantics aren't identical — on WebGPU there is no guarantee the GPU has finished by the time it returns.
- **`isNDCHalfZRange`** affects depth buffer clear values. The two engines expose `_clearDepthValue` (`webgpuEngine.ts:296`) vs. WebGL's `1.0` clear default. Custom post processes that hand-roll depth comparisons need to branch.
- **Adapter info.** Use `(engine as WebGPUEngine).getInfo()` (`webgpuEngine.ts:587`) for vendor/architecture/description on WebGPU. WebGL uses `engine.getGlInfo()`.
- **Performance counters.** Both expose `performanceMonitor`, but WebGPU additionally exposes `engine.countersLastFrame` (`webgpuEngine.ts:355`) with `numEnableEffects`, `numEnableDrawWrapper`, `numBundleCreationNonCompatMode`, `numBundleReuseNonCompatMode` — a much finer view of cache reuse.

## When to choose which

Pick **WebGPU** when:

- Your minimum target supports it (Chrome/Edge 113+, Safari 18+, Firefox 141+). Check with `WebGPUEngine.IsSupportedAsync`.
- You need compute shaders, storage buffers, indirect draws, or precise GPU timing.
- You want the validation layer and crash diagnostics from the WebGPU spec.
- Your scene benefits from pipeline/bundle caching (many draws of similar materials).

Pick **WebGL** when:

- You need maximum compatibility (older iOS, embedded browsers, WebViews).
- Your stack still depends on a third-party library that pokes the raw `WebGLRenderingContext`.
- You need synchronous engine creation (e.g., legacy bootstrap, server-side render with `NullEngine`).

Use **`EngineFactory.CreateAsync`** when you don't care and just want "the best available".
