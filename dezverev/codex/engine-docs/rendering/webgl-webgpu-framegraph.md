## Table Of Contents

- [Scope](#scope)
- [Backend Abstraction Map](#backend-abstraction-map)
- [Shared Engine Contracts](#shared-engine-contracts)
- [WebGL Rendering Path](#webgl-rendering-path)
- [WebGPU Rendering Path](#webgpu-rendering-path)
- [Shader Language And Effect Flow](#shader-language-and-effect-flow)
- [Render Target Equivalence](#render-target-equivalence)
- [Frame Graph Execution Model](#frame-graph-execution-model)
- [Frame Graph Textures And Render Targets](#frame-graph-textures-and-render-targets)
- [Frame Graph Rendering Tasks](#frame-graph-rendering-tasks)
- [Node Render Graph](#node-render-graph)
- [End-To-End Graph-To-GPU Flow](#end-to-end-graph-to-gpu-flow)
- [Source Reading Checklist](#source-reading-checklist)

# WebGL, WebGPU, And Frame Graph Source Notes

## Scope

This document focuses on two source layers:

- How the shared rendering API maps to WebGL and WebGPU implementations.
- How `FrameGraph` and `NodeRenderGraph` express rendering as task/pass graphs that still execute through the same engine abstraction.

The conventional `Scene.render` pipeline is covered in `dezverev/codex/engine-docs/rendering/rendering-pipeline.md`.

## Backend Abstraction Map

| Layer | WebGL source | WebGPU source | Shared caller |
| --- | --- | --- | --- |
| Engine class | `Engine` in `packages/dev/core/src/Engines/engine.ts`; `ThinEngine` in `packages/dev/core/src/Engines/thinEngine.ts` | `WebGPUEngine` in `packages/dev/core/src/Engines/webgpuEngine.ts`; `ThinWebGPUEngine` in `packages/dev/core/src/Engines/thinWebGPUEngine.ts` | `AbstractEngine` in `packages/dev/core/src/Engines/abstractEngine.ts` |
| Render target creation | `packages/dev/core/src/Engines/Extensions/engine.renderTarget.ts`; `packages/dev/core/src/Engines/Extensions/engine.multiRender.ts` | `packages/dev/core/src/Engines/WebGPU/Extensions/engine.renderTarget.ts`; `packages/dev/core/src/Engines/WebGPU/Extensions/engine.multiRender.ts` | `RenderTargetTexture`, `MultiRenderTarget`, `FrameGraphRenderTarget` |
| Framebuffer binding | `ThinEngine.bindFramebuffer` in `packages/dev/core/src/Engines/thinEngine.ts` | `WebGPUEngine.bindFramebuffer` in `packages/dev/core/src/Engines/webgpuEngine.ts` | Scene, postprocesses, render targets, frame graph context |
| Pipeline context | `WebGLPipelineContext` under `packages/dev/core/src/Engines/WebGL`; `ThinEngine.createPipelineContext` | `WebGPUPipelineContext` in `packages/dev/core/src/Engines/WebGPU/webgpuPipelineContext.ts`; `WebGPUEngine.createPipelineContext` | `Effect` |
| Pipeline cache | WebGL program and state caches in `ThinEngine` and helpers | `WebGPUCacheRenderPipeline` in `packages/dev/core/src/Engines/WebGPU/webgpuCacheRenderPipeline.ts`; `WebGPUCacheBindGroups` in `packages/dev/core/src/Engines/WebGPU/webgpuCacheBindGroups.ts` | `enableEffect`, draw calls, material binding |
| Shader stores | `packages/dev/core/src/Shaders` and `ShaderStore.ShadersStore` | `packages/dev/core/src/ShadersWGSL` and `ShaderStore.ShadersStoreWGSL` | `Effect`, shader processors |
| Frame graph | Same graph code; imports WebGL multi-render extension | Same graph code; imports WebGPU multi-render extension | `FrameGraph` in `packages/dev/core/src/FrameGraph/frameGraph.ts` |

## Shared Engine Contracts

Most rendering code is written against `AbstractEngine` in `packages/dev/core/src/Engines/abstractEngine.ts`. The abstract contract includes framebuffer binding, render target creation, effect creation, pipeline-context creation, and state management. Scene code, postprocesses, prepass, G-buffer, and frame graph tasks call these methods without owning backend-specific objects directly.

Important shared objects:

- `RenderTargetWrapper` in `packages/dev/core/src/Engines/renderTargetWrapper.ts` is the backend-independent owner of color textures, depth/stencil textures, sample counts, layer/face state, and render target metadata.
- `InternalTexture` in `packages/dev/core/src/Materials/Textures/internalTexture.ts` is the texture resource wrapper used above the backend hardware texture.
- `Effect` in `packages/dev/core/src/Materials/effect.ts` is the compiled shader/effect abstraction.
- `DrawWrapper` and engine draw contexts let WebGPU attach extra per-draw state while WebGL can keep simpler contexts.

The engine extensions are source-level mixins. They augment `AbstractEngine`/engine prototypes with methods such as `createRenderTargetTexture`, `createMultipleRenderTarget`, `bindAttachments`, and `buildTextureLayout`. This is why some important render-target methods are not declared directly in `thinEngine.ts` or `webgpuEngine.ts`.

## WebGL Rendering Path

The WebGL path is immediate-framebuffer oriented.

`ThinEngine.bindFramebuffer` in `packages/dev/core/src/Engines/thinEngine.ts`:

- Resolves/generates mipmaps for the previously bound render target.
- Sets `_currentRenderTarget`.
- Binds the WebGL framebuffer object through `_bindUnboundFramebuffer`.
- Reattaches 2D array, 3D, cube face, or mip-level targets when needed.
- Attaches depth/stencil textures if present.
- Switches to an MSAA framebuffer when the wrapper owns one.
- Sets viewport and wipes engine caches.

`ThinEngine.unBindFramebuffer` resolves MSAA, generates mipmaps if allowed, runs the optional unbind callback, and returns to the default framebuffer.

WebGL render target creation is in `packages/dev/core/src/Engines/Extensions/engine.renderTarget.ts`. It creates a `WebGLRenderTargetWrapper`, creates an FBO, sets depth/stencil renderbuffers/textures, attaches the color texture, and configures MSAA renderbuffers when requested.

Multiple render targets are in `packages/dev/core/src/Engines/Extensions/engine.multiRender.ts`. The important abstraction point is:

- `buildTextureLayout(textureStatus)` returns WebGL draw buffer enums such as `gl.COLOR_ATTACHMENT0` or `gl.NONE`.
- `bindAttachments(attachments)` calls `gl.drawBuffers`.
- `createMultipleRenderTarget` allocates a multi-texture wrapper and attaches each color target.

Shader programs are created through `ThinEngine.createEffect`, `createPipelineContext`, `createShaderProgram`, and `_preparePipelineContextAsync` in `packages/dev/core/src/Engines/thinEngine.ts`, with lower-level helper functions in `packages/dev/core/src/Engines/thinEngine.functions.ts`.

## WebGPU Rendering Path

The WebGPU path is command-encoder and render-pass oriented.

`ThinWebGPUEngine` in `packages/dev/core/src/Engines/thinWebGPUEngine.ts` owns per-frame command encoders:

- `_uploadEncoder`
- `_renderEncoder`
- `_currentRenderPass`

It also owns the WebGPU render pipeline cache, texture manager, timestamp query object, debug marker stacks, and bundle list. `_endCurrentRenderPass` closes the active pass, optionally replays bundles, ends timestamp queries, and clears `_currentRenderPass`.

`WebGPUEngine.endFrame` in `packages/dev/core/src/Engines/webgpuEngine.ts` closes the current pass, ends snapshot/timestamp work, calls `flushFramebuffer(true)`, destroys deferred textures/buffers, updates counters, and then calls `super.endFrame()`.

`flushFramebuffer` finishes upload/render command encoders, submits command buffers to the GPU queue, creates fresh encoders, restarts timestamp tracking, and resets the bundle list.

`WebGPUEngine.bindFramebuffer` does not immediately have to create a render pass. It:

- Ends an existing target/pass if required.
- Stores `_currentRenderTarget`.
- Configures color and depth attachment view descriptors on `_rttRenderPassWrapper`.
- Updates pipeline-cache color/depth formats.
- Creates the render pass immediately only for snapshot rendering modes; otherwise render pass creation is lazy and can happen at clear/draw time.
- Sets viewport and wipes caches.

`WebGPUEngine.unBindFramebuffer` calls the unbind callback while `_currentRenderTarget` is temporarily null for compatibility, ends the active pass, resolves/generates mipmaps, clears MRT attachment state, and updates the pipeline cache.

The WebGPU render target extension in `packages/dev/core/src/Engines/WebGPU/Extensions/engine.renderTarget.ts` creates `WebGPURenderTargetWrapper`, creates GPU textures through the WebGPU texture helper, and creates depth/stencil textures through `createDepthStencilTexture`.

The WebGPU MRT extension in `packages/dev/core/src/Engines/WebGPU/Extensions/engine.multiRender.ts` maps attachment layouts to small integer arrays instead of WebGL enums. `bindAttachments` updates `_mrtAttachments` and, if a render pass already exists, updates the render pipeline cache state.

`WebGPUCacheRenderPipeline` in `packages/dev/core/src/Engines/WebGPU/webgpuCacheRenderPipeline.ts` builds cache keys from shader stage, texture state, vertex state, color formats, MRT attachments, rasterization, depth/stencil, and blend state. On a miss, it creates a `GPURenderPipeline`.

## Shader Language And Effect Flow

`ShaderLanguage` in `packages/dev/core/src/Materials/shaderLanguage.ts` defines `GLSL` and `WGSL`.

`ShaderStore` in `packages/dev/core/src/Engines/shaderStore.ts` keeps separate repositories and stores:

- GLSL: `ShadersRepository`, `ShadersStore`, `IncludesShadersStore`
- WGSL: `ShadersRepositoryWGSL`, `ShadersStoreWGSL`, `IncludesShadersStoreWGSL`

`Effect._processShaderCodeAsync` in `packages/dev/core/src/Materials/effect.ts` asks the engine for:

- shader processing context for the selected language
- shader processor for the selected language
- shader repository and include store from `ShaderStore`
- engine-specific options such as NDC half-Z range and reverse depth buffer

WebGL uses GLSL shader compilation into `WebGLProgram`. WebGPU can use WGSL directly or compile GLSL to SPIR-V and convert through Tint when the GLSL path is used. The WebGPU stage creation flow is in `WebGPUEngine._compilePipelineStageDescriptor` and `_createPipelineStageDescriptor` in `packages/dev/core/src/Engines/webgpuEngine.ts`.

Representative source files:

- GLSL default material shaders: `packages/dev/core/src/Shaders/default.vertex.fx`, `packages/dev/core/src/Shaders/default.fragment.fx`
- WGSL default material shaders: `packages/dev/core/src/ShadersWGSL/default.vertex.fx`, `packages/dev/core/src/ShadersWGSL/default.fragment.fx`
- GLSL geometry buffer shaders: `packages/dev/core/src/Shaders/geometry.vertex.fx`, `packages/dev/core/src/Shaders/geometry.fragment.fx`
- WGSL geometry buffer shaders: `packages/dev/core/src/ShadersWGSL/geometry.vertex.fx`, `packages/dev/core/src/ShadersWGSL/geometry.fragment.fx`
- Prepass includes: `packages/dev/core/src/Shaders/ShadersInclude/prePassDeclaration.fx`, `packages/dev/core/src/ShadersWGSL/ShadersInclude/prePassDeclaration.fx`

## Render Target Equivalence

The same high-level call can mean different backend work.

For `RenderTargetTexture` in `packages/dev/core/src/Materials/Textures/renderTargetTexture.ts`, `_bindFrameBuffer` calls `engine.bindFramebuffer(this._renderTarget, ...)`.

On WebGL, this means a concrete FBO bind and attachment update. On WebGPU, this configures a render target wrapper and may lazily start a `GPURenderPassEncoder` later.

For `MultiRenderTarget` in `packages/dev/core/src/Materials/Textures/multiRenderTarget.ts`, attachment layouts are backend-specific:

- WebGL layouts are `gl.drawBuffers` arrays.
- WebGPU layouts are encoded attachment indices that feed `_mrtAttachments` and the render pipeline cache.

For postprocesses, `PostProcess.activate` in `packages/dev/core/src/PostProcesses/postProcess.ts` always returns a `RenderTargetWrapper`, but the wrapper may own WebGL framebuffer resources or WebGPU textures/render-pass descriptors.

For frame graph, `FrameGraphRenderTarget` in `packages/dev/core/src/FrameGraph/frameGraphRenderTarget.ts` creates a `RenderTargetWrapper` through `engine.createMultipleRenderTarget(..., dontCreateTextures: true)` and then points that wrapper at frame graph-managed textures.

## Frame Graph Execution Model

`FrameGraph` in `packages/dev/core/src/FrameGraph/frameGraph.ts` is a task/pass executor.

Construction:

- Stores the scene and engine.
- Imports the correct multi-render extension based on `engine.isWebGPU`.
- Creates `FrameGraphTextureManager`.
- Creates a generic `FrameGraphContext`.
- Creates a render-specific `FrameGraphRenderContext`.
- Registers itself with `scene.addFrameGraph`.

Build path in `FrameGraph.buildAsync`:

1. Release previous non-external textures.
2. Pause execution.
3. Await backend multi-render extension import.
4. Await task `initAsync` promises.
5. Reset each task.
6. Mark texture manager as recording, call each task's `record()`, then stop recording.
7. Allocate textures, optionally with alias optimization.
8. Validate enabled/disabled pass outputs.
9. Notify `onTexturesAllocatedObservable`.
10. Initialize passes.
11. Notify `onBuildObservable`.
12. Optionally wait for readiness.

Execution path in `FrameGraph.execute`:

1. Return if execution is paused.
2. Restore default framebuffer through the render context.
3. Flip history textures through `textureManager._updateHistoryTextures`.
4. Execute each task.
5. Restore default framebuffer again.

`FrameGraphTask` in `packages/dev/core/src/FrameGraph/frameGraphTask.ts` owns enabled passes and disabled fallback passes. `_execute()` chooses the pass list based on `task.disabled`, pushes an engine debug group, executes passes, and notifies before/after task observables.

`FrameGraphPass` in `packages/dev/core/src/FrameGraph/Passes/pass.ts` is a generic callback pass. `FrameGraphRenderPass` in `packages/dev/core/src/FrameGraph/Passes/renderPass.ts` adds render target handles, depth handles, dependencies, read-only depth/stencil flags, and automatic bind/restore around execution.

## Frame Graph Textures And Render Targets

`FrameGraphTextureManager` in `packages/dev/core/src/FrameGraph/frameGraphTextureManager.ts` is the handle-to-texture layer.

Key concepts:

- Handles are numbers. `0` and `1` are reserved by `backbufferColorTextureHandle` and `backbufferDepthStencilTextureHandle` from `packages/dev/core/src/FrameGraph/frameGraphTypes.ts`.
- `createRenderTargetTexture` creates a handle entry, not necessarily an immediate GPU texture.
- `createDanglingHandle` and `resolveDanglingHandle` let tasks expose outputs before final source/target handles are known.
- `importTexture` wraps external `InternalTexture` resources.
- History textures allocate ping/pong handles and flip read/write indices every frame.
- `_allocateTextures` creates missing `InternalTexture` resources after all tasks have recorded their needs.
- `_optimizeTextureAllocation` aliases compatible textures whose lifetimes do not overlap.

`FrameGraphRenderTarget` in `packages/dev/core/src/FrameGraph/frameGraphRenderTarget.ts` turns texture handles into a backend render target wrapper. If the handle points to the backbuffer, `renderTargetWrapper` returns `undefined`; otherwise it creates a multiple render target wrapper and assigns frame graph textures into its attachment slots.

`FrameGraphRenderContext` in `packages/dev/core/src/FrameGraph/frameGraphRenderContext.ts` is the runtime helper. It can:

- Create render target wrappers from handles.
- Lazily bind render targets.
- Clear color/depth/stencil and selected MRT attachments.
- Bind texture handles to effects, resolving history textures correctly.
- Apply fullscreen effects.
- Copy color/depth textures.
- Render unmanaged components or `ObjectRenderer` instances.

The lazy binding in `FrameGraphRenderContext.bindRenderTarget` is intentional. A pass can select a target, and the context applies it only when a clear, copy, fullscreen effect, or render call actually needs it.

## Frame Graph Rendering Tasks

Important task classes:

- `FrameGraphObjectRendererTask` in `packages/dev/core/src/FrameGraph/Tasks/Rendering/objectRendererTask.ts`
- `FrameGraphGeometryRendererTask` in `packages/dev/core/src/FrameGraph/Tasks/Rendering/geometryRendererTask.ts`
- `FrameGraphPostProcessTask` in `packages/dev/core/src/FrameGraph/Tasks/PostProcesses/postProcessTask.ts`
- `FrameGraphCullObjectsTask` in `packages/dev/core/src/FrameGraph/Tasks/Misc/cullObjectsTask.ts`
- Texture tasks under `packages/dev/core/src/FrameGraph/Tasks/Texture`
- Layer tasks under `packages/dev/core/src/FrameGraph/Tasks/Layers`

`FrameGraphObjectRendererTask` wraps `ObjectRenderer` from `packages/dev/core/src/Rendering/objectRenderer.ts`. During `record()` it validates target/depth compatibility, resolves dangling outputs, creates a render pass, sets target/depth handles, and executes by binding the graph render target then calling `context.render(this._renderer, ...)`.

The task exposes switches for meshes, depth-only, opaque, alpha-test, transparent, particles, sprites, bounding boxes, outlines, shadows, image processing, and OIT. OIT uses `ThinDepthPeelingRenderer` from `packages/dev/core/src/Rendering/thinDepthPeelingRenderer.ts` with graph-specific render target wrappers.

`FrameGraphGeometryRendererTask` extends the object renderer task but configures geometry-output textures using `MaterialHelperGeometryRendering` from `packages/dev/core/src/Materials/materialHelper.geometryrendering.ts`. It is the frame graph equivalent of a source-oriented G-buffer pass.

`FrameGraphPostProcessTask` uses an `EffectWrapper` and `FrameGraphRenderContext.applyFullScreenEffect`. It resolves the output handle from either `targetTexture` or source texture creation options, adds source texture dependencies, binds `textureSampler`, and optionally creates a disabled pass that copies source to output.

`FrameGraphCullObjectsTask` executes as an object-list pass. It updates camera frustum planes, filters meshes by readiness, enablement, visibility, layer mask, and `mesh.isInFrustum`, and outputs a `FrameGraphObjectList` for downstream object renderer tasks.

## Node Render Graph

`NodeRenderGraph` in `packages/dev/core/src/FrameGraph/Node/nodeRenderGraph.ts` is a node-authoring layer over `FrameGraph`. It does not replace the frame graph executor. It builds frame graph tasks from connected blocks.

Construction creates an internal `FrameGraph` and optionally rebuilds the graph on engine resize.

`NodeRenderGraph.buildAsync`:

1. Requires an `outputBlock`.
2. Optionally assigns the internal frame graph to `scene.frameGraph`.
3. Initializes connected blocks starting from the output block.
4. Clears the underlying frame graph.
5. Creates `NodeRenderGraphBuildState`.
6. Auto-fills external camera, object list, and shadow-light inputs if enabled.
7. Ensures one object renderer block is marked as the main object renderer.
8. Builds from the output block backward through connected inputs.
9. Calls `FrameGraph.buildAsync`.

`NodeRenderGraphBlock` in `packages/dev/core/src/FrameGraph/Node/nodeRenderGraphBlock.ts` is the base block. Its `build()` method recursively builds upstream blocks, calls the block-specific `_buildBlock`, gathers dependency input handles, and adds the block-owned frame graph task to the frame graph.

`NodeRenderGraphInputBlock` in `packages/dev/core/src/FrameGraph/Node/Blocks/inputBlock.ts` maps graph inputs to values:

- Backbuffer inputs become `backbufferColorTextureHandle` or `backbufferDepthStencilTextureHandle`.
- Camera/object-list/shadow-light inputs expose scene objects.
- External texture inputs import `InternalTexture` resources.
- Non-external texture inputs call `frameGraph.textureManager.createRenderTargetTexture`.

`NodeRenderGraphOutputBlock` in `packages/dev/core/src/FrameGraph/Node/Blocks/outputBlock.ts` owns `FrameGraphCopyToBackbufferColorTask` from `packages/dev/core/src/FrameGraph/Tasks/Texture/copyToBackbufferColorTask.ts` and uses the connected texture input as the source copied to the backbuffer.

Rendering blocks and postprocess blocks are thin adapters over frame graph tasks:

- `NodeRenderGraphBaseObjectRendererBlock` in `packages/dev/core/src/FrameGraph/Node/Blocks/Rendering/baseObjectRendererBlock.ts` owns a `FrameGraphObjectRendererTask`.
- `NodeRenderGraphObjectRendererBlock` in `packages/dev/core/src/FrameGraph/Node/Blocks/Rendering/objectRendererBlock.ts` uses the base object renderer behavior.
- `NodeRenderGraphGeometryRendererBlock` in `packages/dev/core/src/FrameGraph/Node/Blocks/Rendering/geometryRendererBlock.ts` maps to `FrameGraphGeometryRendererTask`.
- `NodeRenderGraphBasePostProcessBlock` in `packages/dev/core/src/FrameGraph/Node/Blocks/PostProcesses/basePostProcessBlock.ts` maps source/target pins to postprocess task source/target handles.

## End-To-End Graph-To-GPU Flow

The frame graph path from node editor to GPU commands is:

1. A node graph connects input, cull, object renderer, postprocess, and output blocks.
2. `NodeRenderGraph.buildAsync` walks upstream from `NodeRenderGraphOutputBlock`.
3. Each block sets values on a `FrameGraphTask` and adds it to `FrameGraph`.
4. `FrameGraph.buildAsync` records tasks into passes and allocates textures.
5. `Scene.frameGraph` causes `Scene.render` to call `_renderWithFrameGraph`.
6. `_renderWithFrameGraph` updates scene-level data and calls `FrameGraph.execute`.
7. `FrameGraphRenderPass._execute` asks `FrameGraphRenderContext` to bind the pass render target.
8. `FrameGraphRenderContext._applyRenderTarget` calls `engine.bindFramebuffer` for graph-owned render targets or restores the default framebuffer for backbuffer output.
9. WebGL binds FBOs and uses `gl.drawBuffers`; WebGPU configures render pass descriptors and pipeline-cache attachment state.
10. Object renderer tasks call `ObjectRenderer.render`, which dispatches into `RenderingManager` and `RenderingGroup`.
11. Postprocess tasks call `applyFullScreenEffect`, which binds an effect and draws a fullscreen quad.
12. Engine draw calls reach either WebGL program/FBO state or WebGPU render pass/pipeline/bind-group state.

## Source Reading Checklist

Backend abstraction:

1. `packages/dev/core/src/Engines/abstractEngine.ts`
2. `packages/dev/core/src/Engines/thinEngine.ts`
3. `packages/dev/core/src/Engines/engine.ts`
4. `packages/dev/core/src/Engines/thinWebGPUEngine.ts`
5. `packages/dev/core/src/Engines/webgpuEngine.ts`
6. `packages/dev/core/src/Engines/Extensions/engine.renderTarget.ts`
7. `packages/dev/core/src/Engines/Extensions/engine.multiRender.ts`
8. `packages/dev/core/src/Engines/WebGPU/Extensions/engine.renderTarget.ts`
9. `packages/dev/core/src/Engines/WebGPU/Extensions/engine.multiRender.ts`
10. `packages/dev/core/src/Engines/WebGPU/webgpuCacheRenderPipeline.ts`

Shader and effect flow:

1. `packages/dev/core/src/Materials/shaderLanguage.ts`
2. `packages/dev/core/src/Engines/shaderStore.ts`
3. `packages/dev/core/src/Materials/effect.ts`
4. `packages/dev/core/src/Engines/Processors/shaderProcessor.ts`
5. `packages/dev/core/src/Engines/WebGPU/webgpuShaderProcessor.ts`
6. `packages/dev/core/src/Engines/WebGPU/webgpuShaderProcessorsWGSL.ts`
7. `packages/dev/core/src/Engines/WebGPU/webgpuShaderProcessorsGLSL.ts`

Frame graph:

1. `packages/dev/core/src/FrameGraph/frameGraph.ts`
2. `packages/dev/core/src/FrameGraph/frameGraphTask.ts`
3. `packages/dev/core/src/FrameGraph/Passes/pass.ts`
4. `packages/dev/core/src/FrameGraph/Passes/renderPass.ts`
5. `packages/dev/core/src/FrameGraph/frameGraphTextureManager.ts`
6. `packages/dev/core/src/FrameGraph/frameGraphRenderTarget.ts`
7. `packages/dev/core/src/FrameGraph/frameGraphRenderContext.ts`
8. `packages/dev/core/src/FrameGraph/Tasks/Rendering/objectRendererTask.ts`
9. `packages/dev/core/src/FrameGraph/Tasks/Rendering/geometryRendererTask.ts`
10. `packages/dev/core/src/FrameGraph/Tasks/PostProcesses/postProcessTask.ts`
11. `packages/dev/core/src/FrameGraph/Tasks/Misc/cullObjectsTask.ts`
12. `packages/dev/core/src/FrameGraph/Node/nodeRenderGraph.ts`
13. `packages/dev/core/src/FrameGraph/Node/nodeRenderGraphBlock.ts`
14. `packages/dev/core/src/FrameGraph/Node/Blocks/inputBlock.ts`
15. `packages/dev/core/src/FrameGraph/Node/Blocks/outputBlock.ts`
