# `Engine` — Deep Dive

`Engine` is the canonical WebGL backend used by browser apps. It extends `ThinEngine`, which extends `AbstractEngine`. The runtime API surface (render loop, capabilities, lifecycle observables) lives mostly on `AbstractEngine` and is shared with `WebGPUEngine`.

- `Engine`         — `packages/dev/core/src/Engines/engine.ts:57`
- `ThinEngine`     — `packages/dev/core/src/Engines/thinEngine.ts:111`
- `AbstractEngine` — `packages/dev/core/src/Engines/abstractEngine.ts:209`
- `EngineOptions`  — `packages/dev/core/src/Engines/thinEngine.ts:72`
- `AbstractEngineOptions` — `packages/dev/core/src/Engines/abstractEngine.ts:96`

## Constructor

```typescript
// engine.ts:373
constructor(
    canvasOrContext: Nullable<HTMLCanvasElement | OffscreenCanvas | WebGLRenderingContext | WebGL2RenderingContext>,
    antialias?: boolean,
    options?: EngineOptions,
    adaptToDeviceRatio: boolean = false
)
```

`EngineOptions` extends `AbstractEngineOptions` and `WebGLContextAttributes`. Most useful fields:

| Option                       | Source                                | Notes                                                                              |
| ---------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------- |
| `antialias`                  | `AbstractEngineOptions` line 156      | Enables MSAA on the swap chain.                                                    |
| `stencil`                    | `AbstractEngineOptions` line 161      | Defaults to `true` in `_createSharedOptions` (`abstractEngine.ts:2081`).           |
| `adaptToDeviceRatio`         | `AbstractEngineOptions` line 151      | Scales render target to `window.devicePixelRatio`.                                 |
| `limitDeviceRatio`           | `AbstractEngineOptions` line 101      | Cap on device pixel ratio.                                                         |
| `useHighPrecisionMatrix`     | `AbstractEngineOptions` line 136      | Switches matrix math to 64-bit; required for "large world" rendering.              |
| `useLargeWorldRendering`     | `AbstractEngineOptions` line 146      | Enables floating-origin offset for all scenes; implies `useHighPrecisionMatrix`.   |
| `disableWebGL2Support`       | `EngineOptions` line 77               | Force WebGL1 even when WebGL2 is available.                                        |
| `useHighPrecisionFloats`     | `EngineOptions` line 82               | Pick the `highp` precision qualifier in shaders if hardware supports it.           |
| `xrCompatible`               | `EngineOptions` line 86               | Make the GL context XR-compatible.                                                 |
| `failIfMajorPerformanceCaveat` | `EngineOptions` line 91             | Refuse a software-rendering fallback.                                              |
| `loseContextOnDispose`       | `EngineOptions` line 105              | Force `WEBGL_lose_context.loseContext()` when disposing.                           |
| `doNotHandleContextLost`     | `AbstractEngineOptions` line 125      | Skip Babylon's context-lost recovery (you must reload on context loss).            |
| `premultipliedAlpha`         | `AbstractEngineOptions` line 166      | Alpha mode of the canvas backbuffer.                                               |
| `deterministicLockstep`      | `AbstractEngineOptions` line 116      | Fixed timestep mode for animation. See `lockstepMaxSteps`, `timeStep`.             |

Common pattern:

```typescript
import { Engine } from "@babylonjs/core";

const engine = new Engine(canvas, true, {
    stencil: true,
    preserveDrawingBuffer: false,
    powerPreference: "high-performance",
    adaptToDeviceRatio: true,
    disableWebGL2Support: false,
});
```

If you pass an existing `WebGLRenderingContext` instead of a canvas, Babylon will not hook DOM events on the canvas (`engine.ts:368`).

## The render loop

The render loop is implemented in `AbstractEngine` and reused by every backend.

```typescript
// abstractEngine.ts:1036
public runRenderLoop(renderFunction: () => void): void {
    if (this._activeRenderLoops.indexOf(renderFunction) !== -1) {
        return;
    }
    this._activeRenderLoops.push(renderFunction);
    if (this._activeRenderLoops.length === 1 && this._frameHandler === 0) {
        this._frameHandler = this._queueNewFrame(this._boundRenderFunction, this.getHostWindow());
    }
}

// abstractEngine.ts:854
public stopRenderLoop(renderFunction?: () => void): void { /* ... */ }
```

### Frame flow

`_boundRenderFunction` is bound once and re-queued each frame (`abstractEngine.ts:916`):

```typescript
// abstractEngine.ts:999
public _renderLoop(timestamp: number | undefined): void {
    this._processFrame(timestamp);
    if (this._activeRenderLoops.length > 0 && this._frameHandler === 0) {
        this._frameHandler = this._queueNewFrame(this._boundRenderFunction, this.getHostWindow());
    }
}
```

`_processFrame` (`abstractEngine.ts:973`) calls in order:

1. **Frame-rate gate** via `_isOverFrameTime(timestamp)` — honours `maxFPS` (`abstractEngine.ts:931`).
2. **Skip checks** — `_contextWasLost`, `isDisposed`, `renderEvenInBackground` vs `_windowIsBackground`.
3. `beginFrame()` → notifies `onBeginFrameObservable` (`abstractEngine.ts:896`).
4. `_renderViews()` for child canvases (multi-canvas mode). If it returns `false`, falls through to the main frame.
5. `_renderFrame()` (`abstractEngine.ts:1011`) iterates `_activeRenderLoops` and calls each user callback (your `() => scene.render()`).
6. `endFrame()` increments `_frameId`, notifies `onEndFrameObservable` (`abstractEngine.ts:903`).

`skipFrameRender` (`abstractEngine.ts:928`) keeps the begin/end frame heartbeat but skips the user callbacks — useful for screenshot capture.

### Custom animation frame requester

If you cannot use `requestAnimationFrame` directly (XR, Node host, custom scheduler), set:

```typescript
// engine.ts:341
engine.customAnimationFrameRequester = {
    renderFunction: (...) => { /* ... */ },
    requestAnimationFrame: (cb) => myScheduler(cb),
};
```

`_queueNewFrame` (`abstractEngine.ts:1028`) delegates to `QueueNewFrame` which checks this requester first.

### Capping FPS

```typescript
engine.maxFPS = 30; // anything from 1+, or undefined to uncap
```

The setter (`abstractEngine.ts:935`) precomputes `_minFrameTime = 1000 / value` and `_isOverFrameTime` uses an accumulator pattern so dropped frames don't bunch up.

## `resize()` and `setSize()`

```typescript
// abstractEngine.ts:2105
public resize(forceSetSize = false): void;

// abstractEngine.ts:2142
public setSize(width: number, height: number, forceSetSize = false): boolean;
```

`resize()` re-reads `window.devicePixelRatio` (if `adaptToDeviceRatio` was set), measures `canvas.clientWidth`/`clientHeight` (or `getBoundingClientRect`), then calls `setSize(width / hardwareScalingLevel, height / hardwareScalingLevel)`. It also resets per-camera `_currentRenderId` so view/projection matrices get rebuilt, and notifies `onResizeObservable`.

Always wire it up to the window resize event:

```typescript
window.addEventListener("resize", () => engine.resize());
```

## Hardware scaling

`engine.setHardwareScalingLevel(level)` (`abstractEngine.ts:1998`) — `level=1` is native resolution, `level=2` halves the resolution (cheap), `level=0.5` super-samples. The setter calls `resize()` internally.

```typescript
// Cut GPU cost on mobile:
engine.setHardwareScalingLevel(window.devicePixelRatio > 1 ? 1.5 : 1);
```

## Capabilities and features

```typescript
// abstractEngine.ts:1894
public getCaps(): EngineCapabilities
```

`EngineCapabilities` lives at `packages/dev/core/src/Engines/engineCapabilities.ts:5` and exposes:

- `maxTexturesImageUnits`, `maxVertexTextureImageUnits`, `maxTextureSize`, `maxCubemapTextureSize`, `maxSamples`, `maxDrawBuffers`
- `textureFloat`, `textureHalfFloat`, `textureFloatLinearFiltering`, `textureFloatRender`, `textureHalfFloatRender`
- `instancedArrays`, `uintIndices`, `standardDerivatives`, `fragmentDepthSupported`, `texelFetch`, `drawBuffersExtension`, `depthTextureExtension`
- `s3tc`, `s3tc_srgb`, `pvrtc`, `etc1`, `etc2`, `astc`, `bptc` (compressed texture extension objects)
- `textureAnisotropicFilterExtension`, `maxAnisotropy`
- `supportOcclusionQuery`, `parallelShaderCompile`, `multiview`, `oculusMultiview`

Internal feature flags (used by Babylon code to branch backend behaviour) live at `engineFeatures.ts:3` and are accessed via `engine._features`. Examples: `supportRenderPasses`, `support3DTextures`, `supportSwitchCaseInShader`, `needToAlwaysBindUniformBuffers`.

```typescript
const caps = engine.getCaps();
if (caps.textureFloat && caps.textureFloatLinearFiltering) {
    // safe to use high-dynamic-range textures with linear sampling
}
```

## Lifecycle observables

Defined on `AbstractEngine`:

- `onBeginFrameObservable: Observable<AbstractEngine>` — `abstractEngine.ts:1142`
- `onEndFrameObservable: Observable<AbstractEngine>` — `abstractEngine.ts:1147`
- `onResizeObservable: Observable<AbstractEngine>` — `abstractEngine.ts:312`
- `onNewSceneAddedObservable: Observable<Scene>` — `abstractEngine.ts:307`
- `onContextLostObservable: Observable<AbstractEngine>` — `abstractEngine.ts:1863`
- `onContextRestoredObservable: Observable<AbstractEngine>` — `abstractEngine.ts:1867`
- `onCanvasBlurObservable`, `onCanvasFocusObservable`, `onCanvasPointerOutObservable` — `abstractEngine.ts:298–317`
- `onBeforeShaderCompilationObservable`, `onAfterShaderCompilationObservable` — `abstractEngine.ts:1132`
- `onDisposeObservable: Observable<AbstractEngine>` — `abstractEngine.ts:2676`
- `onReleaseEffectsObservable: Observable<AbstractEngine>` — `abstractEngine.ts:2681`

See `observables-and-events.md` for usage patterns.

## Instrumentation: `PerformanceMonitor`

`Engine` owns one (`engine.ts:355`):

```typescript
public override get performanceMonitor(): PerformanceMonitor;
```

Each frame, `_measureFps` (`engine.ts:349`) samples and exposes:

- `engine.getFps()` — averaged FPS (default window: 60 samples).
- `engine.getDeltaTime()` — last frame's instantaneous time in ms.
- `engine.performanceMonitor.averageFrameTime`, `averageFrameTimeVariance`, etc.

There is also an `EngineInstrumentation` class (in `packages/dev/core/src/Instrumentation/`) that adds dedicated `PerfCounter`s for GPU frame time, shader compile time, present time, etc.

`Engine._drawCalls` (`engine.ts:381`) is a `PerfCounter` available as `engine._drawCalls`. Use `engine.drawCalls` (getter inherited from `ThinEngine`) for the last frame's draw call count.

## Static getters / global state

- `Engine.LastCreatedEngine` (`engine.ts:311`) → most recently created engine.
- `Engine.LastCreatedScene` (`engine.ts:318`) → most recently created scene.
- `Engine.Instances` (`engine.ts:304`) → all live engines.
- Backed by `EngineStore` (`packages/dev/core/src/Engines/engineStore.ts:11`).

This is convenient for loaders that need a default scene context, but avoid reading it inside long-lived code paths in apps that create multiple engines.

## Dispose

```typescript
// abstractEngine.ts:2686
public dispose(): void
```

The dispose sequence:

1. `releaseEffects()` — drops cached shader effects.
2. `stopRenderLoop()` — clears `_activeRenderLoops` and cancels `_frameHandler`.
3. Releases the empty textures, the rendering canvas reference.
4. Clears `onBeforeTextureInitObservable`.
5. Disposes all post processes.
6. Disposes all scenes (`engine.scenes[0].dispose()` loop).
7. Disposes virtual scenes.
8. Releases compute effects, resets `Effect` cache.
9. Aborts pending requests in `_activeRequests`.
10. Notifies `onDisposeObservable`, then clears all engine-level observables.
11. Removes itself from `EngineStore.Instances`. If it was the last one, notifies `EngineStore.OnEnginesDisposedObservable`.

Context-lost handling lives at `thinEngine.ts:342` — when `webglcontextlost` fires Babylon sets `_contextWasLost = true` and stops the loop until `_restoreEngineAfterContextLost` runs on `webglcontextrestored`.

## Useful methods you'll touch often

| Method                                  | Source                                      | Purpose                                                            |
| --------------------------------------- | ------------------------------------------- | ------------------------------------------------------------------ |
| `runRenderLoop(fn)`                     | `abstractEngine.ts:1036`                    | Add a per-frame callback (usually `() => scene.render()`).         |
| `stopRenderLoop(fn?)`                   | `abstractEngine.ts:854`                     | Remove one callback, or all if omitted.                            |
| `resize(forceSetSize?)`                 | `abstractEngine.ts:2105`                    | Resync render-target dimensions to canvas size.                    |
| `setSize(w, h, force?)`                 | `abstractEngine.ts:2142`                    | Explicit override.                                                 |
| `setHardwareScalingLevel(level)`        | `abstractEngine.ts:1998`                    | Render at fractional resolution.                                   |
| `getRenderingCanvas()`                  | `abstractEngine.ts:1954`                    | Returns the bound canvas.                                          |
| `getHostWindow()`                       | `abstractEngine.ts:1103`                    | Returns the owning window (multi-document safe).                   |
| `enterFullscreen(requestPointerLock)`   | `engine.ts:444`                             | Promotes to fullscreen.                                            |
| `switchFullscreen(requestPointerLock)`  | `engine.ts:432`                             | Toggle.                                                            |
| `dispose()`                             | `abstractEngine.ts:2686`                    | See above.                                                         |
| `getFps()`, `getDeltaTime()`            | `Engine` / `ThinEngine` (instrumentation)   | FPS / delta in ms.                                                 |
| `flushFramebuffer()`                    | `abstractEngine.ts:1222`                    | Force any pending commands to the GPU.                             |

## Subtle behaviours and gotchas

- The render loop is **owned by the engine, not the scene**. Calling `scene.render()` outside `runRenderLoop` works, but the engine's frame heartbeat (`onBegin/EndFrameObservable`, draw-call counters, FPS smoothing) only fires inside `_processFrame`.
- `_renderLoop` re-queues a frame only if `_activeRenderLoops.length > 0 AND _frameHandler === 0` (`abstractEngine.ts:1005`). Calling `stopRenderLoop` then immediately `runRenderLoop` in the same tick won't double-schedule.
- `_frameId` increments inside `endFrame()` (`abstractEngine.ts:904`), *not* `beginFrame`. Use `engine.frameId` after the user code if you need a monotonically increasing per-frame counter.
- `renderEvenInBackground` defaults to `true`. Set it to `false` if you want the loop to skip frames when the tab is hidden.
- On WebGL, `Engine` honours `EngineOptions.preserveDrawingBuffer = false` by default (`thinEngine.ts:287`). Set it to `true` if you intend to call `canvas.toDataURL()`.
- `Engine.IsSupported` (inherited from `ThinEngine`) is `true` if `getContext("webgl2"|"webgl")` succeeds. For WebGPU you must use `WebGPUEngine.IsSupportedAsync` instead (which actually requests a `GPUAdapter`).
