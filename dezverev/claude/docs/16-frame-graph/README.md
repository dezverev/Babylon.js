# Frame Graph

Declarative, multi-pass rendering subsystem for Babylon.js. A `FrameGraph` is a directed graph of high-level **tasks** (clear, render objects, post-process, copy, compute, etc.) whose **texture handles** describe data flow. The graph is **built** once (during which the texture manager allocates and aliases GPU textures based on lifetime analysis) and then `execute()` is called every frame instead of the regular scene render path.

Implementation root: `packages/dev/core/src/FrameGraph/` (entry point `frameGraph.ts:31` — `class FrameGraph implements IDisposable`).

## Why it exists

Babylon's classical rendering path (`engine.runRenderLoop` → `scene.render` → `Camera._renderForCamera` → post-process render pipelines) is **imperative** and largely opaque:

- Render-target textures created by `RenderTargetTexture`, `PostProcessRenderPipeline` and friends each manage their own GPU memory; there is no global reuse across the frame.
- Post-process effects rely on a built-in ping-pong (`PostProcess._outputTexture`) coupled to the active camera; injecting new passes between/around stock effects (e.g. inserting a custom AO between SSR and tone mapping) requires monkey-patching or sub-classing.
- The lifetime of intermediate textures is tied to JS object lifetime, not to per-frame data flow.
- MRT, depth re-projection, history (TAA) textures, MSAA resolve points, and shadow map dependencies all have to be wired manually.

`FrameGraph` replaces this with a **declarative** model:

1. You enumerate tasks. Each task exposes typed inputs (`sourceTexture`, `depthTexture`, `objectList`, `camera`, …) and stable output handles (`outputTexture`, `outputDepthAttachmentTexture`, `outputObjectList`).
2. Connecting outputs of one task into inputs of another **is** the dependency graph.
3. `buildAsync()` calls `task.record()` for each task in order; tasks add **passes** (`FrameGraphPass`, `FrameGraphRenderPass`, `FrameGraphObjectListPass`) that capture the actual GPU work.
4. `FrameGraphTextureManager` walks all passes, computes a `[firstTask, lastTask]` lifespan per transient texture, and **aliases** textures whose lifetimes don't overlap onto a shared GPU allocation (`_optimizeTextureAllocation`, `frameGraphTextureManager.ts:942`).
5. `execute()` walks the (already topologically-correct) task list and calls each pass's `_execute` closure, binding the resolved `RenderTargetWrapper` on demand.

Concrete benefits:

- **Automatic resource lifetime.** Intermediate textures are freed at the end of the graph and reused across non-overlapping passes — `optimizeTextureAllocation` defaults to `true` (`frameGraph.ts:60`).
- **Easier multi-pass setup.** Adding e.g. a bloom + FXAA + AO chain is a few `addTask` calls plus a few field assignments; no need to subclass `PostProcess` or to plug into the render pipeline manager.
- **Backbuffer abstraction.** The backbuffer color and depth have fixed handles (`backbufferColorTextureHandle = 0`, `backbufferDepthStencilTextureHandle = 1`, `frameGraphTypes.ts:12`); any task can write to them.
- **History (ping-pong) textures are first-class.** Set `isHistoryTexture: true` on a `createRenderTargetTexture` call and the texture manager creates two physical textures and flips them each frame via `_updateHistoryTextures` (`frameGraphTextureManager.ts:765`) — used by `FrameGraphTAATask` and motion blur.
- **WebGL & WebGPU parity.** Both backends are driven through the same task API; `FrameGraph._importPromise` lazily loads the right `engine.multiRender` extension.
- **Debugging.** When `debugTextures = true`, every transient handle is wrapped in a `Texture` visible in the inspector (`frameGraphTextureManager.ts:825`).

## Comparison vs `PostProcessRenderPipeline`

| Aspect | `PostProcessRenderPipeline` (e.g. `DefaultRenderingPipeline`) | `FrameGraph` |
|---|---|---|
| Style | Imperative; pipeline mounts `PostProcess` objects on a `Camera`. | Declarative; tasks operate on texture handles, not cameras. |
| Texture allocation | Each `PostProcess` allocates its own RT(s) via `_outputTexture`; no global reuse. | Single `FrameGraphTextureManager`; transient textures aliased by lifetime. |
| Insertion point | Limited to documented hooks (`addEffect`/`_addEffect` or subclassing). | Insert any `FrameGraphTask` at any point in the chain. |
| Scene render | Implicit (camera path). | Explicit: `FrameGraphObjectRendererTask` (`Tasks/Rendering/objectRendererTask.ts`). |
| MRT / G-buffer | Manual via `MultiRenderTarget` + custom material plumbing. | `FrameGraphGeometryRendererTask` produces the requested set of textures. |
| Shadow generation | `Light.shadowGenerator` wired into the main render. | `FrameGraphShadowGeneratorTask`/`FrameGraphCsmShadowGeneratorTask` participate in the dependency graph. |
| History textures | Hand-rolled per effect. | `isHistoryTexture: true` flag, automatic ping-pong. |
| Node-graph authoring | None. | `NodeRenderGraph` (`Node/nodeRenderGraph.ts`) — serializable, editable in the [NRGE](https://nrge.babylonjs.com). |
| Integration | `scene.postProcessRenderPipelineManager.attachCamerasToRenderPipeline`. | `scene.frameGraph = fg` swaps the render path to `_renderWithFrameGraph` (`scene.ts:1559`, `scene.ts:5376`). |
| Maturity | Stable, broadly used. | Newer; covers most stock pipeline effects via `Tasks/PostProcesses/` mirrors. |

Use `FrameGraph` when you need MRT, custom multi-pass effects, deterministic resource lifetimes, deferred or visibility-buffer-style pipelines, or visual editor workflow. Stick with `PostProcessRenderPipeline` when an out-of-the-box `DefaultRenderingPipeline` already does what you need.

## Document map

| File | Topic |
|---|---|
| `core-concepts.md` | `FrameGraph`, `FrameGraphTask`, `FrameGraphPass`/`FrameGraphRenderPass`/`FrameGraphObjectListPass`, `FrameGraphTextureHandle`, `FrameGraphContext`/`FrameGraphRenderContext`, build & execute lifecycle. |
| `texture-manager.md` | `FrameGraphTextureManager`: importing, transient creation, percentage sizes, MRT, dangling handles, history textures, alias optimisation. |
| `tasks-catalog.md` | Every built-in `FrameGraphTask` with inputs/outputs. |
| `building-a-graph.md` | Step-by-step scene → bloom → FXAA → backbuffer worked example. |
| `node-frame-graph.md` | `NodeRenderGraph` visual variant: blocks, build/parse/serialise, editor. |
| `custom-task.md` | Writing your own `FrameGraphTask` subclass (record, dependencies, ready state, disabled passes). |
| `comparison-vs-pipelines.md` | Detailed `FrameGraph` vs `PostProcessRenderPipeline` vs raw imperative. |
| `gotchas.md` | WebGL/WebGPU quirks, MSAA, depth reuse, history textures, backbuffer override, build-order constraints. |
