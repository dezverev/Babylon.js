# Performance & Instrumentation

Three layers of perf tooling in Babylon, and a pile of optimization knobs scattered across the engine.

| Layer | What it gives you | Files |
|---|---|---|
| `EngineInstrumentation` | GPU frame time, shader compilation time | `packages/dev/core/src/Instrumentation/engineInstrumentation.ts:10` |
| `SceneInstrumentation` | Active-mesh eval, render time, frame time, particles, sprites, physics, camera, animations, RTT time | `packages/dev/core/src/Instrumentation/sceneInstrumentation.ts:12` |
| `PerformanceViewer` | Collector + UI graphs (used by Inspector v2) | `packages/dev/core/src/Misc/PerformanceViewer/performanceViewerCollector.ts`, `performanceViewerCollectionStrategies.ts` |

The principle behind all of them: opt-in. Each counter is gated by a `capture*` boolean. Off by default, so they don't slow anything down. Turn on only what you're measuring.

## Reading order

1. **[engine-instrumentation.md](engine-instrumentation.md)** — GPU frame time, shader compile time
2. **[scene-instrumentation.md](scene-instrumentation.md)** — per-phase scene timings
3. **[perf-collector.md](perf-collector.md)** — performance viewer strategies, hooking into Inspector
4. **[hardware-scaling.md](hardware-scaling.md)** — dynamic resolution scaling
5. **[materials-and-meshes-perf.md](materials-and-meshes-perf.md)** — freeze patterns, dirty-flag suppression
6. **[profiling-recipes.md](profiling-recipes.md)** — checklist for diagnosing CPU vs GPU bottlenecks

## Quick reference: counters

`SceneInstrumentation` capture flags (all opt-in, default false):

| Flag | Counter | Measures |
|---|---|---|
| `captureActiveMeshesEvaluationTime` | `activeMeshesEvaluationTimeCounter` | CPU time spent picking active meshes for frame |
| `captureRenderTargetsRenderTime` | `renderTargetsRenderTimeCounter` | All RTT rendering |
| `captureFrameTime` | `frameTimeCounter` | Full frame (animations + render + post) |
| `captureRenderTime` | `renderTimeCounter` | Just the render pass |
| `captureInterFrameTime` | `interFrameTimeCounter` | Wall-clock between `endFrame` and next `beginFrame` |
| `captureParticlesRenderTime` | `particlesRenderTimeCounter` | Particle render time |
| `captureSpritesRenderTime` | `spritesRenderTimeCounter` | Sprite render time |
| `capturePhysicsTime` | `physicsTimeCounter` | Physics step time |
| `captureAnimationsTime` | `animationsTimeCounter` | Animation eval |
| `captureCameraRenderTime` | `cameraRenderTimeCounter` | Per-camera render time |

`EngineInstrumentation` capture flags:

| Flag | Counter | Measures |
|---|---|---|
| `captureGPUFrameTime` | `gpuFrameTimeCounter` | GPU queue execution (via GL/WebGPU timer queries) |
| `captureShaderCompilationTime` | `shaderCompilationTimeCounter` | Cumulative compile time |

Every counter is a `PerfCounter` (`packages/dev/core/src/Misc/perfCounter.ts`). Common methods:
- `.lastSecAverage` — average over the last second
- `.current` — last sample
- `.average` — average over all samples since enabling
- `.min` / `.max` / `.count`

## Quick start

```ts
import { SceneInstrumentation, EngineInstrumentation } from "@babylonjs/core";

const si = new SceneInstrumentation(scene);
si.captureFrameTime = true;
si.captureRenderTime = true;
si.captureActiveMeshesEvaluationTime = true;

const ei = new EngineInstrumentation(engine);
ei.captureGPUFrameTime = true;
ei.captureShaderCompilationTime = true;

// Read in your HUD or stats panel:
scene.onAfterRenderObservable.add(() => {
    document.getElementById("hud")!.innerText =
        `Frame: ${si.frameTimeCounter.lastSecAverage.toFixed(2)}ms  ` +
        `Render: ${si.renderTimeCounter.lastSecAverage.toFixed(2)}ms  ` +
        `GPU: ${(ei.gpuFrameTimeCounter.lastSecAverage / 1e6).toFixed(2)}ms`;   // ns → ms
});

// Cleanup:
si.dispose();
ei.dispose();
```

`gpuFrameTimeCounter` reports nanoseconds; divide by 1e6 for ms.

## Mental model

```
+-----------------------------+
|        engine.runRenderLoop |
| +---- scene._animate() -----+   <- animationsTime
| +---- onBeforeRender -------+
| +---- activeMeshes eval ----+   <- activeMeshesEvaluationTime
| +---- physics step ---------+   <- physicsTime
| +---- shadow gen RTTs ------+   <- renderTargetsRenderTime
| +---- main camera render ---+   <- renderTime / cameraRenderTime
| |    +-- opaque pass        |
| |    +-- transparent pass   |
| |    +-- sprites/particles  |   <- spritesRenderTime / particlesRenderTime
| +---- post-processes -------+
| +---- onAfterRender --------+
+-----------------------------+   <- frameTime (whole thing)
   <- interFrameTime: between this and the next render
```

## Two thirty-second rules

1. **Measure before guessing.** "Materials are slow" → enable `captureRenderTime`. "Bones cost a lot" → use a Chrome devtools profile. Don't optimize from intuition.
2. **CPU and GPU run in parallel.** If `frameTime` is fine but the screen still tears, you're probably display-refresh limited, not engine-limited. If `frameTime` is high but `gpuFrameTime` is low, the bottleneck is CPU.
