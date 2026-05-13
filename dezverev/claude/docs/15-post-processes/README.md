# Post-Processes — Overview

This section documents the post-processing subsystem under `packages/dev/core/src/PostProcesses/`. It covers individual post-processes that hang off cameras, the higher-level *render pipelines* that orchestrate them, and the `PostProcessRenderPipelineManager` that owns them at scene scope.

The separate `packages/dev/postProcesses` is a *library* (a smaller redistributable set of extras such as AsciiArt, Digital Rain, Tile, BlackAndWhite extras); it is documented elsewhere. Here we focus on the core post-processes that ship with `@babylonjs/core`.

## Two kinds of objects

| Concept | Class | Granularity |
|---|---|---|
| Single fragment-shader pass | `PostProcess` | one shader pass that runs on the GPU between scene render and final blit |
| Composite of passes | `PostProcessRenderEffect` | wraps one or more `PostProcess` instances sharing a render-effect name |
| Named bundle of effects, scene-attached | `PostProcessRenderPipeline` | adds itself to `scene.postProcessRenderPipelineManager`; can be attached/detached on cameras by name |
| Per-scene registry of pipelines | `PostProcessRenderPipelineManager` | lookup by name, attach cameras, enable/disable individual effects |

In practice you almost always work through a pipeline (e.g. `DefaultRenderingPipeline`, `SSAO2RenderingPipeline`, `SSRRenderingPipeline`) and only build raw `PostProcess` chains when writing custom effects or driving things by hand.

## Files in this doc set

- `post-process-base.md` — the `PostProcess` base class, all its options, observables, ordering rules.
- `built-in-post-processes.md` — the core post-process catalogue (Blur, FXAA, Sharpen, Grain, Bloom, MotionBlur, DOF, Tonemap, ImageProcessing, SSS, VLS, ...).
- `default-rendering-pipeline.md` — the all-in-one `DefaultRenderingPipeline`.
- `ssao-and-ssao2.md` — `SSAORenderingPipeline` (legacy) and `SSAO2RenderingPipeline`.
- `ssr-pipeline.md` — `SSRRenderingPipeline` (screen-space reflections).
- `taa.md` — `TAARenderingPipeline` (Temporal AA).
- `lens-rendering-pipeline.md` — `LensRenderingPipeline` (cinematic lens effects).
- `ibl-shadows.md` — `IblShadowsRenderPipeline` (voxel + screen-space IBL shadows).
- `render-pipeline-manager.md` — `PostProcessRenderPipelineManager` and `PostProcessRenderEffect`.
- `writing-custom-post-process.md` — how to write a custom shader-based `PostProcess` in GLSL and WGSL.
- `gotchas.md` — HDR/LDR formats, FXAA before/after tonemap, MSAA + post-fx, mobile perf.

## Post-process pipeline (frame flow)

For each camera being rendered the engine calls `PostProcessManager._finalizeFrame()` (file `packages/dev/core/src/PostProcesses/postProcessManager.ts:179`). That walks `camera._postProcesses` and for each non-null entry:

1. Activates the *next* post-process to bind its render target as our output (or the back-buffer / a user target if we are the last).
2. Calls `pp.apply()` to bind uniforms, samples, and the input texture.
3. Notifies `onBeforeRenderObservable`, draws a full-screen quad with two triangles (`drawElementsType(MATERIAL_TriangleFillMode, 0, 6)`), then notifies `onAfterRenderObservable`.
4. After the last pass, restores depth state and `ALPHA_DISABLE`.

The two triangles are built in `PostProcessManager._prepareBuffers()` (`postProcessManager.ts:29`) as a single quad with corners at (±1, ±1).

The `PassPostProcess` (just samples its input) is a useful no-op separator that is often inserted by pipelines as a stable head-of-chain so the actual scene render goes through a known RTT.

## How a `PostProcess` is attached

Attachment can be done in three ways, and they coexist:

1. **Per-camera direct attach.** The simplest path. Passing a `camera` to the `PostProcess` constructor calls `camera.attachPostProcess(this)` internally (`postProcess.ts:681`). Detach with `camera.detachPostProcess(pp)` (`packages/dev/core/src/Cameras/camera.ts:845`). Order on the camera matches the order of the `_postProcesses` array (`camera.ts:447`).
2. **Pipeline attach.** A `PostProcessRenderPipeline` registers itself with `scene.postProcessRenderPipelineManager.addPipeline(this)`, then `attachCamerasToRenderPipeline(name, cameras)` wires each contained `PostProcessRenderEffect` onto every passed camera in the pipeline's internal order (`postProcessRenderPipelineManager.ts:80`). Detach with `detachCamerasFromRenderPipeline`.
3. **Manual / direct render.** `PostProcessManager.directRender(postProcesses, targetTexture)` runs a chain off any RTT, used by helpers like `BloomEffect`, `DepthOfFieldEffect`, refraction probes, and procedural textures (`postProcessManager.ts:125`).

A camera can have multiple pipelines attached at once — the pipeline manager just appends each pipeline's effects to `camera._postProcesses` in attach order. Ordering between pipelines is therefore "first attached, first applied". Inside a pipeline, ordering is the order in which `addEffect()` was called (see `DefaultRenderingPipeline._buildPipeline()` for an example: DOF → Bloom → ImageProcessing → Sharpen → Grain → ChromaticAberration → FXAA).

## Toggle at scene scope

`scene.postProcessesEnabled = false` turns off the whole subsystem globally. The check is in `PostProcessManager._prepareFrame()` (`postProcessManager.ts:106`).

`PostProcess.ForceGLSL = true` (`postProcess.ts:170`) forces GLSL on WebGPU. This is a backward-compat hatch; most built-ins now ship WGSL variants under `packages/dev/core/src/ShadersWGSL/` and pick the right one at construction time via `_gatherImports()`.

## When to write what

- One shader, one input → write a `PostProcess` directly (see `writing-custom-post-process.md`).
- A few passes that share state (e.g. ping-pong blur, downscale-then-merge) → wrap in a `PostProcessRenderEffect` or a small subclass of `PostProcessRenderPipeline`.
- Full screen-effect stack with multiple toggles → consume `DefaultRenderingPipeline` and tweak its booleans, or extend it.
