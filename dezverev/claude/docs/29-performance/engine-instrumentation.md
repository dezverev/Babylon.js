# EngineInstrumentation

`packages/dev/core/src/Instrumentation/engineInstrumentation.ts:10`

```ts
export class EngineInstrumentation implements IDisposable {
    public engine: Engine;

    public get gpuFrameTimeCounter(): PerfCounter;
    public get captureGPUFrameTime(): boolean;
    public set captureGPUFrameTime(value: boolean);

    public get shaderCompilationTimeCounter(): PerfCounter;
    public get captureShaderCompilationTime(): boolean;
    public set captureShaderCompilationTime(value: boolean);

    constructor(engine: Engine);
    public dispose(): void;
}
```

Two counters, both opt-in. Engine-level: the timings are not tied to any scene.

## GPU frame time

```ts
const ei = new EngineInstrumentation(engine);
ei.captureGPUFrameTime = true;

scene.onAfterRenderObservable.add(() => {
    const gpuMs = ei.gpuFrameTimeCounter.lastSecAverage / 1_000_000;   // ns → ms
});
```

How it works: uses GL's `EXT_disjoint_timer_query_webgl2` / WebGPU timer queries to bracket the GPU work for a frame, then reads back the elapsed time asynchronously. Results lag by 1-2 frames because the query result has to round-trip from GPU to CPU.

**Units**: nanoseconds (1e9 per second).

**Caveats**:

- **Hardware support varies.** On many integrated GPUs and locked-down browsers (Safari mobile), the timer query extension is unavailable. The counter will sit at 0. Check `engine.getCaps().timerQuery`.
- **Frame fences.** The counter reports the elapsed GPU time, not the CPU wall-clock — useful for "am I GPU-bound" diagnosis.
- **VSync.** The GPU may finish a frame quickly and then sleep waiting for vsync. `gpuFrameTime` reports just the active GPU time, not the wait.

## Shader compilation time

```ts
ei.captureShaderCompilationTime = true;

// Cumulative since enabling:
console.log("Total shader compile (ms):", ei.shaderCompilationTimeCounter.lastSecAverage);
```

Each time a new shader variant (different `#define` permutation) compiles, the time spent in `compileShader` is accumulated.

Useful for:
- Detecting first-frame stalls. Babylon compiles many shaders lazily on first use; you'll see a spike in this counter.
- Verifying that material defines don't churn. If `shaderCompilationTimeCounter.current` keeps incrementing every frame, something is dirty-flagging materials repeatedly.

To eliminate first-frame stalls, pre-warm shaders:

```ts
// For Material:
material.forceCompilation(mesh, () => console.log("shader ready"));

// For NodeMaterial:
nodeMat.forceCompilationAsync(mesh).then(() => console.log("ready"));

// For PostProcess: assemble + bind once during loading screen.
```

## WebGPU shader snapshots

For WebGPU (and only WebGPU), there's a more powerful pre-warm mechanism:

```ts
import { Constants } from "@babylonjs/core/Engines/constants";

engine.snapshotRendering = true;
engine.snapshotRenderingMode = Constants.SNAPSHOTRENDERING_FAST;
// Run scene once. Engine records every pipeline state and bind group.
// Subsequent frames replay the recorded list — near-zero per-frame CPU.
```

This bypasses validation entirely once the snapshot is taken — extremely cheap per-frame CPU cost, at the price of any scene topology change (new material, new mesh visibility flip) invalidating the snapshot.

Use for snapshot-friendly content: scenes where camera moves and animations play but nothing structurally changes. Cinematics, fixed-camera puzzle games, photo modes.

## Dispose

```ts
ei.dispose();
```

Detaches observers. Always dispose; otherwise capturing keeps firing and accumulating in the counter even when you stop reading it.

## Combining with Chrome devtools

`EngineInstrumentation` gives you the GPU view. For the CPU view, Chrome's `Performance` panel + the User Timing API (Babylon calls `performance.mark` in many places when `Tools.PerformanceLogLevel` is set) is unmatched.

```ts
import { Tools } from "@babylonjs/core/Misc/tools";
Tools.PerformanceLogLevel = Tools.PerformanceFullTrace;
// Now the Performance tab shows "Active meshes evaluation", "Render targets render", etc.
```

Use this in combination with `captureRenderTime` (scene level) to correlate the engine's internal phases with the browser's timeline.

## A note on first-frame metrics

The first 30 frames of any Babylon app are atypical:

- Many shaders compile on first use.
- Texture uploads hit the GPU.
- Buffer allocations spike.

Don't draw conclusions from the first second of `gpuFrameTimeCounter.lastSecAverage`. Wait 2–3 seconds before reading.
