# Debugging and Performance Source Tracing

## Table of Contents

1. [Audience and Scope](#audience-and-scope)
2. [Performance Mental Model](#performance-mental-model)
3. [Source Tracing Walkthrough](#source-tracing-walkthrough)
4. [Instrumentation Layers](#instrumentation-layers)
5. [Frame-Time Decomposition](#frame-time-decomposition)
6. [DebugLayer and Inspector](#debuglayer-and-inspector)
7. [Common Investigation Playbooks](#common-investigation-playbooks)
8. [Hot Paths](#hot-paths)
9. [Failure Modes](#failure-modes)
10. [Code Review Checklist](#code-review-checklist)
11. [Source Files to Read First](#source-files-to-read-first)

## Audience and Scope

This page is for senior engineers diagnosing frame time, memory churn, render correctness, or inspector/debugger behavior in Babylon.js. It focuses on where the engine exposes measurements, how those measurements relate to source paths, and how to avoid mistaking a symptom for the system boundary that caused it.

## Performance Mental Model

Each rendered frame can spend time in:

- Engine frame loop and requestAnimationFrame scheduling.
- Scene before-render observers.
- Active mesh evaluation.
- Animation evaluation.
- Physics step.
- Particle and sprite updates.
- Render target rendering.
- Main camera render.
- Material/effect readiness and shader compilation.
- Draw submission and GPU execution.
- Postprocesses.
- GUI dynamic texture updates.
- Scene after-render observers.

A single visible stall can be caused by CPU work, GPU work, shader compilation, asset upload, garbage collection, or application observers.

## Source Tracing Walkthrough

Start at `packages/dev/core/src/Engines/abstractEngine.ts` and `packages/dev/core/src/Engines/engine.ts`.

Key frame-loop anchors:

- `AbstractEngine._renderLoop(...)`
- `Engine._renderLoop(...)`
- engine `performanceMonitor`
- engine `_drawCalls`

Then trace into `packages/dev/core/src/scene.ts`:

- `onBeforeRenderObservable`
- active mesh storage and freezing flags.
- perf counters for vertices, active indices, particles, and bones.
- render camera path.
- `onAfterRenderObservable`
- active request disposal behavior.

For instrumentation:

- `packages/dev/core/src/Instrumentation/sceneInstrumentation.ts`
- `packages/dev/core/src/Instrumentation/engineInstrumentation.ts`
- `packages/dev/core/src/Misc/perfCounter.ts`
- `packages/dev/core/src/Misc/performanceMonitor.ts`
- `packages/dev/core/src/Misc/PerformanceViewer`

For inspector:

- `packages/dev/core/src/Debug/debugLayer.ts`
- `packages/dev/inspector/src`

## Instrumentation Layers

### PerfCounter

`PerfCounter` is the small numeric counter used throughout scene and instrumentation code. It supports per-frame and accumulated measurement patterns.

### PerformanceMonitor

`PerformanceMonitor` samples frame timing and computes FPS/frame-time style values. `Engine` uses it to update `_fps` and `_deltaTime`.

### SceneInstrumentation

`SceneInstrumentation` exposes focused counters:

- Active mesh evaluation time.
- Render targets time.
- Frame time.
- Render time.
- Inter-frame time.
- Particles render time.
- Sprites render time.
- Physics time.
- Animations time.
- Camera render time.
- Draw calls through engine `_drawCalls`.

### EngineInstrumentation

`EngineInstrumentation` exposes GPU frame time and shader compilation time when supported.

### PerformanceViewer

`packages/dev/core/src/Misc/PerformanceViewer` adds collection strategies and data structures for inspector/performance UI. It hooks into scene observables and instrumentation classes.

## Frame-Time Decomposition

Use this decomposition before changing code:

1. CPU scene traversal: active mesh evaluation, observer callbacks, animations, physics, particles.
2. CPU render setup: material readiness, effect binding, uniform buffer updates, render target orchestration.
3. GPU workload: draw calls, shader cost, render target/postprocess passes, shadow maps, particles, overdraw.
4. Asset stalls: texture upload, shader compilation, geometry buffer creation.
5. Allocation/GC: per-frame object creation in observers, controls, inputs, particles, or app code.

Most false diagnoses come from skipping step 1 and assuming the GPU is slow because rendering is visibly slow.

## DebugLayer and Inspector

`DebugLayer` is defined in `packages/dev/core/src/Debug/debugLayer.ts`. It lazily attaches to `Scene` through `scene.debugLayer`, loads or references the inspector UI, and exposes options for overlay/embed mode, explorer/property panes, context menus, initial tab, custom nodes, and extensibility.

Inspector UI lives under `packages/dev/inspector/src`.

Important distinction:

- Core debug layer is the runtime bridge.
- Inspector package is the UI implementation.
- Property grids and scene explorer components are editor/debug tooling.

Do not introduce inspector dependencies into core runtime paths. Keep runtime metadata and UI rendering separate.

## Common Investigation Playbooks

### Frame Rate Regression

1. Reproduce with inspector closed.
2. Capture baseline FPS and frame time.
3. Enable `SceneInstrumentation` counters.
4. Check active mesh evaluation time, render target time, particles, sprites, physics, animation, and camera render time.
5. Check draw calls and active vertices.
6. If GPU-bound is suspected, enable engine GPU frame timing where supported.
7. Disable major features one at a time: shadows, postprocesses, particles, GUI, physics, skeletons.
8. Inspect recent changes to observers and per-frame allocations.

### Shader Compile Stall

1. Check `EngineInstrumentation.shaderCompilationTimeCounter`.
2. Identify new material/defines/texture combinations.
3. Check material readiness and `Effect` creation paths.
4. Prewarm or stage material activation if the stall happens during interaction.

### Picking Lag

1. Confirm pointer move frequency.
2. Check whether picking runs on every move.
3. Restrict pick predicates, layer masks, or pickable meshes.
4. Inspect bounding info validity and thin instance behavior.
5. Avoid app-side full-scene scans in pointer observers.

### GUI Cost

1. Add GUI instrumentation.
2. Check control invalidation and dynamic texture redraw frequency.
3. Remove per-frame control creation.
4. Cache text/layout where possible.
5. Separate DOM UI needs from Babylon GUI needs.

### Asset-Driven Hitch

1. Check whether geometry, texture, shader, and material creation happen during an interactive frame.
2. Stage with `AssetContainer`.
3. Activate in smaller batches.
4. Reuse assets and materials where possible.

## Hot Paths

- `AbstractEngine._renderLoop`
- `Scene.render`
- Active mesh evaluation in `scene.ts`
- Material/effect readiness and binding.
- Rendering groups and submesh dispatch.
- Shadow map render passes.
- Render target render passes.
- Postprocess chains.
- Particle updates and renders.
- Physics and animation observers.
- GUI dynamic texture redraws.
- Inspector/performance viewer observers when enabled.

## Failure Modes

- Inspector itself changes performance during measurement.
- A counter is read without enabling the instrumentation that feeds it.
- GPU timing is unavailable or not supported in the active backend.
- Snapshot rendering is enabled and dynamic behavior silently stops updating as expected.
- Active meshes are frozen, hiding culling or visibility changes.
- Debug helpers allocate each frame.
- App observers dominate frame time but are attributed to engine render.
- Shader compilation is diagnosed as draw-call cost.
- Large asset activation is diagnosed as loader parse time.

## Code Review Checklist

- Does new per-frame code allocate objects or closures?
- Does it run inside pointer move, render, active mesh evaluation, or material bind paths?
- Does it add observers and remove them on dispose?
- Does it preserve instrumentation semantics?
- Does it avoid making inspector/debug code part of runtime hot paths?
- Are counters read only after the relevant instrumentation is enabled?
- Does rendering code work with WebGL, WebGPU, and snapshot rendering expectations?
- Are asset uploads or shader compiles moved away from latency-sensitive frames where possible?
- Is there a focused repro or measurement strategy for performance-sensitive changes?

## Source Files to Read First

- `packages/dev/core/src/Engines/abstractEngine.ts`
- `packages/dev/core/src/Engines/engine.ts`
- `packages/dev/core/src/Engines/webgpuEngine.ts`
- `packages/dev/core/src/Engines/constants.ts`
- `packages/dev/core/src/scene.ts`
- `packages/dev/core/src/Misc/perfCounter.ts`
- `packages/dev/core/src/Misc/performanceMonitor.ts`
- `packages/dev/core/src/Instrumentation/sceneInstrumentation.ts`
- `packages/dev/core/src/Instrumentation/engineInstrumentation.ts`
- `packages/dev/core/src/Misc/PerformanceViewer/performanceViewerCollector.ts`
- `packages/dev/core/src/Misc/PerformanceViewer/performanceViewerCollectionStrategies.ts`
- `packages/dev/core/src/Debug/debugLayer.ts`
- `packages/dev/inspector/src`
