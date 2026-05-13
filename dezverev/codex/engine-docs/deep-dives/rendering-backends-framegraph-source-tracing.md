# Table of Contents

1. [Purpose and Reading Model](#purpose-and-reading-model)
2. [Source Tracing Walkthrough](#source-tracing-walkthrough)
3. [Classic Scene Render Traversal](#classic-scene-render-traversal)
4. [Active Mesh Selection and Culling](#active-mesh-selection-and-culling)
5. [Rendering Groups and Queue Semantics](#rendering-groups-and-queue-semantics)
6. [Render Targets and ObjectRenderer](#render-targets-and-objectrenderer)
7. [Draw Submission](#draw-submission)
8. [WebGL vs WebGPU Abstraction](#webgl-vs-webgpu-abstraction)
9. [Shader and Effect Compile Path](#shader-and-effect-compile-path)
10. [Uniform Buffers and WebGPU Bind Groups](#uniform-buffers-and-webgpu-bind-groups)
11. [Prepass and Geometry Buffer](#prepass-and-geometry-buffer)
12. [Postprocess Render Pipeline](#postprocess-render-pipeline)
13. [Frame Graph Task Model](#frame-graph-task-model)
14. [Node Render Graph](#node-render-graph)
15. [Snapshot Rendering](#snapshot-rendering)
16. [Performance and Debugging Hooks](#performance-and-debugging-hooks)
17. [Hot Paths](#hot-paths)
18. [Backend Boundary Rules](#backend-boundary-rules)
19. [Extension Points](#extension-points)
20. [Failure Modes](#failure-modes)
21. [Code Review Checklist](#code-review-checklist)
22. [Source Files to Read First](#source-files-to-read-first)

# Purpose and Reading Model

This note is for a senior SDE joining the Babylon.js engine team who needs to reason from local source, not from the public API surface. It follows the two major frame orchestration paths in this repository:

- The classic `Scene.render()` path, where `Scene` evaluates active meshes, builds rendering groups, renders render targets, draws the main camera, and finalizes camera postprocesses.
- The frame graph path, where `Scene.frameGraph` replaces the scene's custom render function with `_renderWithFrameGraph`, and tasks record passes against typed texture/object-list handles before execution.

The important architectural pattern is that high-level orchestration is mostly backend-neutral until it reaches engine methods such as `bindFramebuffer`, `enableEffect`, `drawElementsType`, `drawArraysType`, `bindUniformBufferBase`, and texture/MRT creation. The WebGL backend executes those through GL state and immediate draw calls; the WebGPU backend translates the same logical draw into pipeline lookup, bind-group caching, render-pass management, and optional render-bundle/snapshot behavior.

Local docs used as orientation:

- `dezverev/codex/engine-docs/rendering/webgl-webgpu-framegraph.md`
- `dezverev/codex/engine-docs/rendering/rendering-pipeline.md`
- `dezverev/claude/docs/17-rendering-and-layers/README.md`
- `dezverev/claude/docs/17-rendering-and-layers/depth-and-prepass.md`

# Source Tracing Walkthrough

Start at `packages/dev/core/src/scene.ts`.

`Scene.frameGraph` is the switch between normal scene orchestration and graph-driven orchestration. The setter stores any previous `customRenderFunction` and assigns `_renderWithFrameGraph` while a graph is active. That means most callers still enter through `Scene.render()`, but the body can be diverted through the same custom-render escape hatch used elsewhere.

The classic trace is:

1. `Scene.render()` validates scene readiness, updates frame counters, processes animations/actions/components, and sets up active camera rendering.
2. `_processSubCameras()` expands camera rigs/multiview into one or more `_renderForCamera()` calls.
3. `_renderForCamera()` sets the active camera, viewport, render pass id, transform matrix, and camera observers; calls `_evaluateActiveMeshes()`; gathers render target textures; renders those targets; prepares camera postprocesses; dispatches rendering groups through `RenderingManager.render()`; then finalizes postprocesses.
4. `_evaluateActiveMeshes()` filters scene mesh candidates by readiness, enabled/visibility state, layer mask, LOD, and frustum status, then dispatches visible submeshes to the scene `RenderingManager`.
5. `RenderingManager.render()` visits rendering group ids, clears depth/stencil according to group settings, and calls `RenderingGroup.render()`.
6. `RenderingGroup.render()` drains the depth-only, opaque, alpha-test, transparent, edge, particle, and sprite queues in the ordering encoded by `packages/dev/core/src/Rendering/renderingGroup.ts`.
7. `SubMesh.render()` delegates to `Mesh.render()`.
8. `Mesh.render()` checks occlusion/material readiness, binds material and geometry, and calls `_processRendering()`.
9. `_processRendering()` handles hardware instances/thin instances/visible instances and eventually reaches `_draw()`.
10. `_draw()` calls `engine.drawElementsType()` or `engine.drawArraysType()`, which is where backend-specific command submission starts.

The frame graph trace is:

1. `NodeRenderGraph.buildAsync()` or direct `FrameGraph.buildAsync()` assembles tasks.
2. Each `FrameGraphTask.record()` creates one or more `FrameGraphPass`, `FrameGraphRenderPass`, or `FrameGraphObjectListPass` instances.
3. `FrameGraphTextureManager` records handles, allocates internal textures, resolves dangling output handles, manages history textures, and can alias compatible non-overlapping textures.
4. `FrameGraph.execute()` restores the default framebuffer, flips history textures, executes tasks in recorded order, then restores the default framebuffer again.
5. Rendering tasks usually delegate to `FrameGraphRenderContext.render(ObjectRenderer, ...)`, which reuses the same object-rendering path as render targets but uses frame-graph-owned render target wrappers.

# Classic Scene Render Traversal

The central source file is `packages/dev/core/src/scene.ts`.

`Scene.render()` is not just "draw the scene." It coordinates:

- frame id / render id movement;
- animation/action evaluation;
- component registration and per-stage hooks;
- active camera selection;
- custom render targets before active cameras;
- active camera or rig camera rendering;
- before/after render observables;
- final framebuffer restoration.

Inside `_renderForCamera()`, note the order:

- The camera and viewport become current.
- Cached material state is reset.
- `scene.incrementRenderId()` is called.
- Camera transform matrices are updated.
- `engine.currentRenderPassId` is assigned from the camera output render target, the camera render pass id, or `Constants.RENDERPASS_MAIN`.
- `_evaluateActiveMeshes()` runs before render targets and the draw phase.
- Render targets gathered from materials, camera output, environment texture, and components are rendered.
- Camera postprocesses are prepared through `PostProcessManager._prepareFrame()`.
- `_beforeCameraDrawStage` and `_afterCameraDrawStage` hooks bracket `RenderingManager.render()`.
- `PostProcessManager._finalizeFrame()` writes the final camera chain to the configured target or backbuffer.

The key point for engine work is that render target rendering is interleaved after active mesh evaluation but before the main group draw. Material render targets discovered during `_evaluateSubMesh()` are pushed into `scene._renderTargets`, so changing active mesh evaluation can indirectly change which offscreen passes occur this frame.

# Active Mesh Selection and Culling

Primary files:

- `packages/dev/core/src/scene.ts`
- `packages/dev/core/src/Culling/boundingInfo.ts`
- `packages/dev/core/src/Culling/boundingSphere.ts`
- `packages/dev/core/src/Culling/boundingBox.ts`
- `packages/dev/core/src/Culling/Octrees/octree.ts`
- `packages/dev/core/src/Meshes/abstractMesh.ts`
- `packages/dev/core/src/Meshes/subMesh.ts`

`Scene._evaluateActiveMeshes()` resets active mesh state and the scene `RenderingManager`, then walks `getActiveMeshCandidates()`. The candidate source can be backed by scene data structures such as octrees; `Octree.select(frustumPlanes)` is the relevant optimized path in `packages/dev/core/src/Culling/Octrees/octree.ts`.

The per-mesh filter is intentionally layered:

- skip blocked, not-ready, disabled, or zero-scale meshes;
- compute/update world matrix;
- select LOD through `customLODSelector` or `mesh.getLOD`;
- apply visibility, `visibility > 0`, camera layer mask, and frustum tests;
- respect `scene.skipFrustumClipping` and `mesh.alwaysSelectAsActiveMesh`;
- push active meshes and then activate/evaluate submeshes.

Submesh culling is separate. `_activeMesh()` computes a `forcePush` condition for cases such as all submeshes, skipped frustum clipping, or always-active meshes, then `_evaluateSubMesh()` calls `subMesh.isInFrustum()` unless forced. `SubMesh.isInFrustum()` delegates to `BoundingInfo.isInFrustum()`.

`BoundingInfo.isInFrustum()` first handles bounding sphere shortcuts/rejection and then, depending on culling strategy, checks the bounding box. The default on `AbstractMesh` is `CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY`, so do not assume every visible mesh has paid the box test cost unless the strategy or source says so.

Frame graph has its own object-list culling task in `packages/dev/core/src/FrameGraph/Tasks/Misc/cullObjectsTask.ts`. It applies the same broad tests for readiness, enabled state, visibility, layer mask, `skipFrustumClipping`, `alwaysSelectAsActiveMesh`, and frustum inclusion. It does not cull particle systems. If active meshes are frozen, it preserves the previous output list.

# Rendering Groups and Queue Semantics

Primary files:

- `packages/dev/core/src/Rendering/renderingManager.ts`
- `packages/dev/core/src/Rendering/renderingGroup.ts`

`RenderingManager.dispatch()` classifies submeshes into rendering groups. `RenderingGroup.dispatch()` uses material state to place submeshes into:

- `_depthOnlySubMeshes` when depth prepass/depth-only conditions apply;
- `_opaqueSubMeshes`;
- `_alphaTestSubMeshes`;
- `_transparentSubMeshes`;
- edge-rendering tracking when edges are enabled.

`RenderingManager.render()` loops group ids from the configured min to max range. For each non-empty group it:

- notifies scene rendering-group observables;
- optionally clears depth and stencil according to automatic clear settings;
- runs before/after group draw stages;
- calls `RenderingGroup.render()`.

`RenderingGroup.render()` is ordered and stateful:

- optional custom render function can replace the default queue order;
- depth-only submeshes render with color writes disabled;
- opaque submeshes render next;
- alpha-test submeshes follow;
- sprites and particles are integrated with stencil state changes;
- transparent submeshes are sorted by alpha index and camera distance unless a custom comparator is installed;
- OIT/depth peeling can take over transparent rendering;
- edges render after the main queues.

This ordering matters for changes touching material alpha classification, prepass, OIT, or render group auto-clear. A change that looks local to material flags can move a submesh between queues and alter depth contents for all later queues.

# Render Targets and ObjectRenderer

Primary files:

- `packages/dev/core/src/Materials/Textures/renderTargetTexture.ts`
- `packages/dev/core/src/Rendering/objectRenderer.ts`
- `packages/dev/core/src/Engines/Extensions/engine.renderTarget.ts`
- `packages/dev/core/src/Engines/WebGPU/Extensions/engine.renderTarget.ts`
- `packages/dev/core/src/Engines/Extensions/engine.multiRender.ts`
- `packages/dev/core/src/Engines/WebGPU/Extensions/engine.multiRender.ts`

`RenderTargetTexture` owns an `ObjectRenderer`. The texture object handles texture/FBO-level lifecycle, while `ObjectRenderer` handles rendering a mesh/object list into the target.

The `RenderTargetTexture._render()` path:

- prepares the render list through `ObjectRenderer.prepareRenderList()`;
- calls `ObjectRenderer.initRender()`;
- iterates cube faces, array layers, or a single target;
- binds the framebuffer through `engine.bindFramebuffer()`;
- renders through `ObjectRenderer.render()`;
- unbinds and resolves/generates mipmaps as appropriate.

`ObjectRenderer` is the reusable bridge between classic render targets and frame graph object renderer tasks. It has its own `RenderingManager`, render pass ids, render list/predicate support, particle/sprite toggles, bounding box/outline toggles, and before/after observables.

A subtle source rule is in `ObjectRenderer._prepareRenderingManager()`: if no explicit render list is supplied, the default list is `scene.frameGraph ? scene.meshes : scene.getActiveMeshes().data`. The comment explains the WebGPU implication: default render-list preparation cannot be reused across passes because instance data is keyed by render pass id. This is why frame graph rendering tasks supply object lists explicitly, commonly from a cull task.

`ObjectRenderer.shouldRender()` also special-cases snapshot rendering: when `engine.snapshotRendering` is true, it returns true so the render pass topology stays stable during recording/replay.

# Draw Submission

Primary files:

- `packages/dev/core/src/Meshes/subMesh.ts`
- `packages/dev/core/src/Meshes/mesh.ts`
- `packages/dev/core/src/Materials/drawWrapper.ts`
- `packages/dev/core/src/Engines/thinEngine.ts`
- `packages/dev/core/src/Engines/webgpuEngine.ts`

`SubMesh.render()` is intentionally thin: it delegates to the rendering mesh. `Mesh.render()` is where most per-draw policy lives:

- occlusion query checks;
- instance batch lookup;
- geometry and material readiness checks;
- draw wrapper selection;
- material pre-bind and bind;
- geometry buffer/index buffer binding;
- side-orientation/culling handling;
- instancing/thin-instancing loops;
- material unbind and rendering observables.

Geometry binding in `Mesh._bind()` chooses index buffers based on fill mode. It can bind wireframe line indices, point/unindexed modes, triangle indices, morph target state, and per-render-pass user instanced buffers.

`Mesh._draw()` maps mesh state to engine draw calls:

- unindexed or point paths call `engine.drawArraysType()`;
- wireframe indexed paths call `engine.drawElementsType()` with line mode;
- vertex pulling can force array draws;
- the normal indexed path calls `engine.drawElementsType()`.

On WebGL, `ThinEngine.drawElementsType()` and `ThinEngine.drawArraysType()` call `applyStates()`, report a draw, map Babylon fill modes to GL modes, and issue `gl.drawElements`, `gl.drawElementsInstanced`, `gl.drawArrays`, or `gl.drawArraysInstanced`.

On WebGPU, `WebGPUEngine._draw()` is the real boundary. It lazily starts or retrieves a render pass, applies states, binds engine internals UBOs, updates vertex pulling state, updates leftover uniforms, handles snapshot play/record, gets a render pipeline from `WebGPUCacheRenderPipeline`, gets bind groups from `WebGPUCacheBindGroups`, sets pipeline/index/vertex buffers/bind groups, and issues direct or indirect WebGPU draws. In non-compatibility mode it can record/reuse render bundles.

# WebGL vs WebGPU Abstraction

The high-level rendering code depends on engine contracts, not backend classes. The important boundary methods are:

- `createPipelineContext()`
- `_preparePipelineContextAsync()`
- `enableEffect()`
- `bindFramebuffer()` / `unBindFramebuffer()` / `restoreDefaultFramebuffer()`
- `createRenderTargetTexture()` / `createMultipleRenderTarget()`
- `drawElementsType()` / `drawArraysType()`
- uniform buffer and texture binding APIs.

WebGL source:

- `packages/dev/core/src/Engines/thinEngine.ts`
- `packages/dev/core/src/Engines/engine.ts`
- `packages/dev/core/src/Engines/Extensions/engine.renderTarget.ts`
- `packages/dev/core/src/Engines/Extensions/engine.multiRender.ts`
- `packages/dev/core/src/Engines/Extensions/engine.uniformBuffer.ts`

WebGPU source:

- `packages/dev/core/src/Engines/webgpuEngine.ts`
- `packages/dev/core/src/Engines/thinWebGPUEngine.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuCacheRenderPipeline.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuCacheBindGroups.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuDrawContext.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuMaterialContext.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuPipelineContext.ts`
- `packages/dev/core/src/Engines/WebGPU/Extensions/engine.renderTarget.ts`
- `packages/dev/core/src/Engines/WebGPU/Extensions/engine.multiRender.ts`

Conceptually:

- WebGL treats the current program, VAO/buffers, textures, framebuffer, and GL state as the execution state. The engine methods update GL state and issue immediate commands.
- WebGPU must build a valid render pass, pipeline, bind groups, and vertex/index buffer bindings before issuing commands. Much of the backend work is cache-key construction and invalidation.
- `DrawWrapper` bridges these worlds. In WebGL, draw contexts/material contexts are not needed in the same way. In WebGPU, `DrawWrapper` carries `WebGPUDrawContext` and `WebGPUMaterialContext` so per-draw resources can be cached and dirtied independently.

Frame graph also imports backend MRT support dynamically in `packages/dev/core/src/FrameGraph/frameGraph.ts`: WebGPU imports `../Engines/WebGPU/Extensions/engine.multiRender`, while WebGL imports `../Engines/Extensions/engine.multiRender`.

# Shader and Effect Compile Path

Primary files:

- `packages/dev/core/src/Materials/effect.ts`
- `packages/dev/core/src/Engines/shaderStore.ts`
- `packages/dev/core/src/Engines/Processors/shaderProcessor.ts`
- `packages/dev/core/src/Engines/thinEngine.ts`
- `packages/dev/core/src/Engines/webgpuEngine.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuShaderProcessor.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuShaderProcessorsWGSL.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuShaderProcessorsGLSL.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuPipelineContext.ts`
- `packages/dev/core/src/Shaders`
- `packages/dev/core/src/ShadersWGSL`

`Effect` owns the compile lifecycle. `_processShaderCodeAsync()` asks the engine for a shader processing context and processor, selects shader stores/includes through `ShaderStore` based on `ShaderLanguage`, and runs the common shader processor. The options passed into processing include backend/platform capabilities such as uniform buffer support, half-Z NDC, reverse depth, and shader language.

`ShaderProcessor` handles define preprocessing, include expansion, declaration replacement, migration hooks, and shader processor pre/post steps. The include and shader bodies come from `packages/dev/core/src/Shaders` for GLSL and `packages/dev/core/src/ShadersWGSL` for WGSL.

`Effect._prepareEffect()` then creates a pipeline context and calls the engine-specific `_preparePipelineContextAsync()`. On success, `_onRenderingStateCompiled()` queries uniforms/samplers/attributes, binds samplers, marks the effect ready, and notifies compile observables. On failure, `Effect` logs shader code/defines/uniforms/attributes according to flags and error path.

Backend distinction:

- WebGL creates/links WebGL shader programs in the thin engine path.
- WebGPU compiles pipeline stage descriptors in `WebGPUEngine._compilePipelineStageDescriptor()`. The source can be GLSL translated through the WebGPU path or direct WGSL; the final module is created by `device.createShaderModule()`.
- WebGPU shader processors populate binding metadata used later by `WebGPUCacheBindGroups` and `WebGPUCacheRenderPipeline`.

# Uniform Buffers and WebGPU Bind Groups

Primary files:

- `packages/dev/core/src/Materials/uniformBuffer.ts`
- `packages/dev/core/src/Engines/Extensions/engine.uniformBuffer.ts`
- `packages/dev/core/src/Engines/webgpuEngine.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuCacheBindGroups.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuDrawContext.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuMaterialContext.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuPipelineContext.ts`

At the material/scene level, `UniformBuffer` abstracts layout and updates. It supports UBO-backed operation and a fallback path when uniform buffers are not available. Scene/material code generally updates named buffers and lets the engine bind them.

On WebGL, `engine.uniformBuffer.ts` maps UBO binding to GL buffer base/range APIs where supported. The main state model is still "bind the program, bind buffers/textures/samplers, draw."

On WebGPU, binding is split:

- `WebGPUPipelineContext` stores shader processing output, bind group layouts, and leftover uniform buffer layout.
- `WebGPUDrawContext` stores per-draw buffer bindings, bind groups, fast bundle state, indirect draw state, and vertex pulling buffers.
- `WebGPUMaterialContext` stores samplers/textures and tracks dirty/update state plus texture categories such as external, float, and depth textures.
- `WebGPUCacheBindGroups.getBindGroups()` reads shader binding layout entries and current draw/material contexts. It reuses cached groups when buffer ids, sampler hashes, texture ids, and texture state still match; otherwise it creates new bind groups.

The conceptual rule is that WebGPU bind groups are not a material object alone and not a mesh object alone. They are the product of shader layout plus current draw buffers plus current material textures/samplers plus texture state. That is why effect compilation, material binding, uniform buffer binding, texture binding, and draw submission are coupled by context objects even though the public code appears to call simple engine methods.

# Prepass and Geometry Buffer

Primary files:

- `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/prePassRenderer.ts`
- `packages/dev/core/src/Materials/Textures/prePassRenderTarget.ts`
- `packages/dev/core/src/Rendering/geometryBufferRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/geometryBufferRenderer.ts`
- `packages/dev/core/src/Materials/prePassConfiguration.ts`
- `packages/dev/core/src/FrameGraph/Tasks/Rendering/geometryRendererTask.ts`
- `packages/dev/core/src/FrameGraph/Node/Blocks/Rendering/geometryRendererBlock.ts`

Prepass is inserted through scene stages. `prePassRendererSceneComponent.ts` registers hooks before/after camera draws, render target draws, clears, and mesh rendering. The mesh hook calls `scene.prePassRenderer.bindAttachmentsForEffect(effect, subMesh)` before rendering and restores attachments afterward.

`PrePassRenderer` owns the MRT target, attachment layouts, default attachments, texture type/format mapping, and effect-configuration update flow. It asks materials/postprocesses/depth peeling what prepass textures they require, updates render target count/layout, marks materials dirty, and binds either the full MRT attachment set or a default/single attachment when the effect is not prepass-capable.

Geometry buffer is separate but can link to prepass. `geometryBufferRendererSceneComponent.ts` gathers the G-buffer MRT as a render target. `geometryBufferRenderer.ts` supports depth, normals, positions, velocity, reflectivity, screen-space depth, and irradiance texture outputs. For WebGPU it imports WGSL shader variants unless the engine is forced to GLSL. Its custom MRT render function draws the same rendering-group categories, with optional transparent support.

Frame graph geometry rendering uses `FrameGraphGeometryRendererTask`. It extends object rendering, disables particles/sprites/bounding boxes/outlines, defaults `disableDepthPrePass` to true because material depth prepass does not work with geometry renderer outputs, builds MRT texture descriptions from `Constants.PREPASS_*_TEXTURE_TYPE`, clears attachments by geometry clear type, registers `MaterialHelperGeometryRendering` configuration by render pass id, and resolves output handles for each requested geometry texture.

# Postprocess Render Pipeline

Primary files:

- `packages/dev/core/src/PostProcesses/postProcessManager.ts`
- `packages/dev/core/src/PostProcesses/postProcess.ts`
- `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipelineManager.ts`
- `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipeline.ts`
- `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderEffect.ts`
- `packages/dev/core/src/Materials/effectRenderer.ts`
- `packages/dev/core/src/FrameGraph/Tasks/PostProcesses/postProcessTask.ts`
- `packages/dev/core/src/FrameGraph/Node/Blocks/PostProcesses/basePostProcessBlock.ts`

Classic camera postprocesses are coordinated by `PostProcessManager`.

`_prepareFrame()` collects active camera postprocesses and activates the first one, which creates/binds the needed intermediate render target through `PostProcess.activate()`. `PostProcess.activate()` computes size, power-of-two/mipmap behavior, render target reuse, framebuffer binding, debug marker insertion, optional auto-clear, and reusable texture index flipping.

`PostProcessManager._finalizeFrame()` and `directRender()` draw full-screen quads. For each postprocess, the next postprocess or final target is activated/bound, `PostProcess.apply()` enables the effect, binds the previous output as `textureSampler`, sets scale, invokes `onApply`, binds wrapper state, and the manager draws six indices.

The render pipeline manager is a camera-facing composition layer. `postProcessRenderPipelineManager.ts` owns pipeline registration and camera attach/detach/enable/disable operations. `postProcessRenderPipeline.ts` owns named effects. `postProcessRenderEffect.ts` lazily creates and attaches actual `PostProcess` instances per camera.

Frame graph postprocesses use `FrameGraphPostProcessTask`. It records a render pass, resolves an output texture from the target or by cloning the source creation options, adds the source as a dependency, binds source sampling mode, and calls `FrameGraphRenderContext.applyFullScreenEffect()`. Disabled postprocess tasks can copy the source to the output when alpha mode is disabled.

# Frame Graph Task Model

Primary files:

- `packages/dev/core/src/FrameGraph/frameGraph.ts`
- `packages/dev/core/src/FrameGraph/frameGraphTask.ts`
- `packages/dev/core/src/FrameGraph/Passes/pass.ts`
- `packages/dev/core/src/FrameGraph/Passes/renderPass.ts`
- `packages/dev/core/src/FrameGraph/Passes/objectListPass.ts`
- `packages/dev/core/src/FrameGraph/frameGraphRenderContext.ts`
- `packages/dev/core/src/FrameGraph/frameGraphRenderTarget.ts`
- `packages/dev/core/src/FrameGraph/frameGraphTextureManager.ts`
- `packages/dev/core/src/FrameGraph/Tasks/Rendering/objectRendererTask.ts`
- `packages/dev/core/src/FrameGraph/Tasks/Rendering/geometryRendererTask.ts`
- `packages/dev/core/src/FrameGraph/Tasks/PostProcesses/postProcessTask.ts`
- `packages/dev/core/src/FrameGraph/Tasks/Misc/cullObjectsTask.ts`

`FrameGraph` is a pass recorder/executor with texture handle management. Tasks are added explicitly, then `buildAsync()`:

- releases old non-external textures;
- pauses execution;
- awaits backend MRT extension import and task async initialization;
- resets each task;
- marks the texture manager as recording task-local handles;
- calls `task.record()`;
- allocates textures, optionally with alias optimization;
- validates task enabled/disabled outputs;
- notifies task texture allocation observers;
- initializes passes;
- optionally waits for readiness.

`FrameGraph.execute()` is simple by design: restore default framebuffer, update history texture ping/pong references, execute each task, restore default framebuffer.

Pass types:

- `FrameGraphPass` is generic and only requires an execute callback.
- `FrameGraphRenderPass` binds a frame graph render target before executing and restores the default framebuffer afterward. It tracks color handles, depth handles, read-only depth/stencil flags, dependencies, and layer/face output indices.
- `FrameGraphObjectListPass` is used for culling/object-list production.

`FrameGraphTextureManager` is the core correctness component. Handles can be normal textures, external/imported textures, graph-level textures, task-level textures, backbuffer aliases, dangling output handles, or history textures. Allocation can alias textures with the same description hash when their computed task/pass lifetimes do not overlap. History textures keep ping/pong handles and update render target wrapper references each frame.

`FrameGraphRenderContext` lazily applies render targets. `bindRenderTarget()` records intent; `_applyRenderTarget()` actually binds when a clear, draw, copy, or render call needs it. It also centralizes full-screen effect application, texture-handle binding with history read/write protection, copy operations, and `ObjectRenderer` rendering.

# Node Render Graph

Primary files:

- `packages/dev/core/src/FrameGraph/Node/nodeRenderGraph.ts`
- `packages/dev/core/src/FrameGraph/Node/nodeRenderGraphBlock.ts`
- `packages/dev/core/src/FrameGraph/Node/nodeRenderGraphBlockConnectionPoint.ts`
- `packages/dev/core/src/FrameGraph/Node/nodeRenderGraphBuildState.ts`
- `packages/dev/core/src/FrameGraph/Node/Types/nodeRenderGraphTypes.ts`
- `packages/dev/core/src/FrameGraph/Node/Blocks/inputBlock.ts`
- `packages/dev/core/src/FrameGraph/Node/Blocks/outputBlock.ts`
- `packages/dev/core/src/FrameGraph/Node/Blocks/cullObjectsBlock.ts`
- `packages/dev/core/src/FrameGraph/Node/Blocks/Textures/clearBlock.ts`
- `packages/dev/core/src/FrameGraph/Node/Blocks/Rendering/baseObjectRendererBlock.ts`
- `packages/dev/core/src/FrameGraph/Node/Blocks/Rendering/objectRendererBlock.ts`
- `packages/dev/core/src/FrameGraph/Node/Blocks/Rendering/geometryRendererBlock.ts`
- `packages/dev/core/src/FrameGraph/Node/Blocks/PostProcesses/basePostProcessBlock.ts`

Node render graph is an authoring and serialization layer over `FrameGraph`. It does not replace task execution semantics; it builds tasks and connections.

`NodeRenderGraph.buildAsync()` requires `outputBlock`, optionally assigns the underlying frame graph to `scene.frameGraph`, initializes blocks reachable from the output, clears the frame graph, optionally auto-fills external inputs, ensures there is a main object renderer, builds from the output block backward through connected inputs, and then calls `FrameGraph.buildAsync()`.

`NodeRenderGraphBlock.build()` recursively builds parent blocks, runs custom build logic, calls `_buildBlock()`, applies texture dependencies from a `dependencies` input, and adds the associated `FrameGraphTask` to the frame graph.

Connection point types in `nodeRenderGraphTypes.ts` are bitmasks. They encode texture classes, backbuffer handles, geometry texture semantics, resource containers, shadow generators/lights, cameras, object lists, auto-detect, based-on-input, and custom object outputs. This type system is used by editor compatibility and by build-time value propagation.

Representative blocks:

- `NodeRenderGraphInputBlock` maps external values to cameras/object lists/backbuffer handles/imported textures, or creates frame graph render target textures from creation options.
- `NodeRenderGraphClearBlock` builds a `FrameGraphClearTextureTask` and forwards color/depth outputs.
- `NodeRenderGraphCullObjectsBlock` builds a `FrameGraphCullObjectsTask`.
- `NodeRenderGraphBaseObjectRendererBlock` owns a `FrameGraphObjectRendererTask`, exposes render toggles and OIT/shadow/depth options, and outputs a custom object renderer connection.
- `NodeRenderGraphGeometryRendererBlock` swaps in `FrameGraphGeometryRendererTask` and exposes geometry texture outputs.
- `NodeRenderGraphOutputBlock` uses `FrameGraphCopyToBackbufferColorTask` to make the final graph result visible on the backbuffer.

The default graph in `NodeRenderGraph.setToDefault()` is a useful mental model: color/depth inputs, clear, camera/object-list inputs, cull, main object rendering, output copy.

# Snapshot Rendering

Primary files:

- `packages/dev/core/src/Engines/abstractEngine.ts`
- `packages/dev/core/src/Engines/thinEngine.ts`
- `packages/dev/core/src/Engines/webgpuEngine.ts`
- `packages/dev/core/src/Engines/thinWebGPUEngine.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuSnapshotRendering.ts`
- `packages/dev/core/src/scene.ts`
- `packages/dev/core/src/Rendering/objectRenderer.ts`

In this source tree, snapshot rendering is implemented for WebGPU. `AbstractEngine` exposes default `snapshotRendering` and `snapshotRenderingMode` behavior, while `WebGPUEngine` delegates to `WebGPUSnapshotRendering`.

`WebGPUSnapshotRendering` has two phases:

- record: bundle lists are cloned at render pass end and stored;
- play: stored bundle lists are run for subsequent frames.

When enabled, the class temporarily sets mode to `Constants.SNAPSHOTRENDERING_STANDARD` for the recording frame so code paths that would be skipped in fast mode still execute and record the full pass topology. At `endFrame()`, it switches from record to play and restores the requested mode.

Classic scene code has fast-mode branches. `Scene._evaluateActiveMeshes()` can skip active mesh recomputation in fast snapshot mode. `_renderForCamera()` suppresses some dynamic work such as sprite rendering through the fast snapshot flag. `ObjectRenderer.shouldRender()` returns true under snapshot rendering to keep render pass topology consistent.

WebGPU draw submission also has snapshot branches in `WebGPUEngine._draw()`: play mode can return after reporting draw calls from stored bundles, and record mode records bundles instead of using the normal non-compatibility bundle reuse path.

Review rule: any change that conditionally skips render targets, object renderers, or passes must be checked against snapshot recording. Playback assumes the same render pass structure that recording captured.

# Performance and Debugging Hooks

Primary files:

- `packages/dev/core/src/scene.ts`
- `packages/dev/core/src/Rendering/renderingManager.ts`
- `packages/dev/core/src/Rendering/objectRenderer.ts`
- `packages/dev/core/src/PostProcesses/postProcess.ts`
- `packages/dev/core/src/PostProcesses/postProcessManager.ts`
- `packages/dev/core/src/Materials/effect.ts`
- `packages/dev/core/src/Engines/Extensions/engine.debugging.ts`
- `packages/dev/core/src/Engines/WebGPU/Extensions/engine.debugging.ts`
- `packages/dev/core/src/FrameGraph/frameGraphContext.ts`
- `packages/dev/core/src/FrameGraph/frameGraphTask.ts`
- `packages/dev/core/src/Engines/webgpuEngine.ts`
- `packages/dev/core/src/Engines/WebGPU/webgpuCacheBindGroups.ts`

Scene observables are the first debugging surface:

- `onBeforeRenderObservable` / `onAfterRenderObservable`
- `onBeforeActiveMeshesEvaluationObservable` / `onAfterActiveMeshesEvaluationObservable`
- `onBeforeRenderTargetsRenderObservable` / `onAfterRenderTargetsRenderObservable`
- `onBeforeDrawPhaseObservable` / `onAfterDrawPhaseObservable`
- `onBeforeCameraRenderObservable` / `onAfterCameraRenderObservable`
- `onBeforeRenderingGroupObservable` / `onAfterRenderingGroupObservable`

`Scene.render()` also wraps custom render target work and render target work with `Tools.StartPerformanceCounter()` / `Tools.EndPerformanceCounter()`.

`ObjectRenderer` has render-target-specific observables for before/after render and before/after its internal rendering manager. Frame graph rendering tasks use these to temporarily alter shadow state or geometry helper state.

Debug markers are engine-level no-ops by default in `engine.debugging.ts`. WebGPU implements them in `Engines/WebGPU/Extensions/engine.debugging.ts` with careful handling for groups pushed on the command encoder versus groups pushed inside a render pass. `FrameGraphContext` exposes `pushDebugGroup`, `popDebugGroup`, and `insertDebugMarker`, and `FrameGraphTask` wraps task initialization/execution in debug groups.

WebGPU also exposes counters and diagnostic flags:

- `WebGPUEngine.countersLastFrame`
- `dbgShowShaderCode`
- `dbgSanityChecks`
- `dbgLogIfNotDrawWrapper`
- `dbgShowEmptyEnableEffectCalls`
- sanity logs in `WebGPUCacheBindGroups` for missing/null resources.

# Hot Paths

- `Scene._evaluateActiveMeshes()` in `packages/dev/core/src/scene.ts`: every non-frozen classic frame pays this path. Avoid allocation-heavy work or repeated material queries here.
- `Scene._evaluateSubMesh()` in `packages/dev/core/src/scene.ts`: submesh frustum checks, material render target discovery, and rendering manager dispatch happen here.
- `RenderingGroup.dispatch()` and `RenderingGroup.render()` in `packages/dev/core/src/Rendering/renderingGroup.ts`: material alpha/depth flags determine queue movement and sorting cost.
- `Mesh.render()`, `_bind()`, `_processRendering()`, and `_draw()` in `packages/dev/core/src/Meshes/mesh.ts`: per-visible-submesh draw path, instancing, material binding, and geometry binding.
- `Effect._processShaderCodeAsync()` and `_prepareEffect()` in `packages/dev/core/src/Materials/effect.ts`: shader compile stalls and error reporting start here.
- `WebGPUEngine._draw()` in `packages/dev/core/src/Engines/webgpuEngine.ts`: render pass, pipeline, bind group, bundle, and draw command hot path for WebGPU.
- `WebGPUCacheBindGroups.getBindGroups()` in `packages/dev/core/src/Engines/WebGPU/webgpuCacheBindGroups.ts`: bind group churn shows up here.
- `FrameGraph.buildAsync()` and `FrameGraphTextureManager._allocateTextures()` in `packages/dev/core/src/FrameGraph`: graph rebuilds and resize-triggered rebuilds pay texture allocation/alias analysis.
- `FrameGraphObjectRendererTask.record()` and `FrameGraphRenderContext.render()` in `packages/dev/core/src/FrameGraph`: graph object rendering re-enters the `ObjectRenderer`/`RenderingManager` path.

# Backend Boundary Rules

- Keep scene, mesh, material, rendering group, and frame graph orchestration expressed through `AbstractEngine`/`ThinEngine` contracts unless the source already branches on `engine.isWebGPU`.
- Do not assume a WebGL state mutation has a one-to-one WebGPU equivalent. WebGPU changes often require pipeline cache keys, bind group layout data, or render pass descriptors to change.
- Do not add WebGPU-only bind group state from material code without updating shader processing metadata. `WebGPUCacheBindGroups` depends on `shaderProcessingContext.bindGroupLayoutEntries`.
- Do not bind a texture that is currently the frame graph write target. Use `FrameGraphRenderContext.bindTextureHandle()` so history textures and write/read hazards are resolved correctly.
- Treat render pass id as part of rendering state. Instances, material helper configurations, geometry rendering, and object renderers can key data by render pass id.
- Be explicit about depth/stencil attachment semantics. Frame graph postprocess read-only depth/stencil flags are documented in source as useful for WebGPU and not supported by WebGL.
- When adding MRT behavior, update both WebGL and WebGPU extension paths or clearly gate the feature.
- Shader language support must account for both `packages/dev/core/src/Shaders` and `packages/dev/core/src/ShadersWGSL` if the feature is available on WebGPU without forced GLSL.

# Extension Points

- Scene stages in `scene.ts` and scene components, especially prepass/geometry buffer registration.
- `RenderingManager.setRenderingOrder()` and `setRenderingAutoClearDepthStencil()` for group ordering and clearing customization.
- `RenderingGroup` custom render functions and custom transparent sorting.
- `ObjectRenderer` render list, render list predicate, custom readiness, custom transparent rendering, render toggles, and observables.
- `RenderTargetTexture` callbacks and render target postprocess hooks.
- Material `isReadyForSubMesh`, `bindForSubMesh`, prepass configuration, geometry rendering helper configuration, and render target textures.
- Engine extensions under `packages/dev/core/src/Engines/Extensions` and `packages/dev/core/src/Engines/WebGPU/Extensions`.
- Shader processors and shader stores for backend-specific shader code generation.
- `FrameGraphTask.record()` for new graph tasks.
- `FrameGraphRenderContext` for common render/copy/fullscreen operations used by tasks.
- Node render graph blocks under `packages/dev/core/src/FrameGraph/Node/Blocks` for editor/serialization-facing graph features.

# Failure Modes

- Active mesh freeze/snapshot paths skip work. A bug may reproduce only when active meshes are not frozen, or only when fast snapshot mode is active.
- Material alpha/depth flags can move submeshes between rendering queues and change depth contents before transparent rendering.
- Render target lists depend on active submesh evaluation. Missing active evaluation can mean missing material RTTs.
- WebGPU bind group cache misses can come from texture/sampler update ids, leftover UBO changes, or shader processing layout changes.
- WebGPU validation errors can come from debug groups crossing encoder/pass boundaries, invalid read/write texture usage, or render pass descriptors inconsistent with attachments.
- Frame graph disabled passes must produce the same output texture/depth/object-list identity as enabled passes, except allowed history texture cases. `FrameGraphTask._checkTask()` enforces this.
- Frame graph target/depth sample count and dimensions must match. `FrameGraphObjectRendererTask` and `FrameGraphGeometryRendererTask` throw when they do not.
- Backbuffer color targets can only pair with the backbuffer depth/stencil handle in frame graph object rendering.
- Geometry renderer tasks do not support material depth prepass by default. Enabling it without understanding `disableDepthPrePass` and material helper configuration is risky.
- Shader compile failures can be caused by missing includes, mismatched shader language stores, stale defines, or binding metadata not matching actual shader resources.
- Snapshot playback can desynchronize if conditional rendering changes the number/order of render passes between recording and playback.

# Code Review Checklist

- Does the change affect both classic `Scene.render()` and frame graph execution, or only one path?
- If it touches active mesh evaluation, does it preserve culling strategy, LOD selection, layer masks, frozen active meshes, and snapshot fast mode?
- If it changes material flags, did you check rendering group classification for depth-only, opaque, alpha-test, and transparent queues?
- If it changes render targets, are `ObjectRenderer`, `RenderTargetTexture`, and frame graph object renderer tasks still consistent?
- If it changes draw submission, did you inspect both `ThinEngine` and `WebGPUEngine._draw()` behavior?
- If it adds shader resources, are GLSL/WGSL shader stores, shader processors, UBO layouts, and WebGPU bind group metadata aligned?
- If it changes UBO or texture binding, will WebGPU draw/material contexts be dirtied correctly?
- If it adds an MRT/depth/stencil feature, are WebGL and WebGPU extension implementations handled or explicitly gated?
- If it touches prepass or geometry buffer, are attachment layouts, material helper configuration, and render pass ids correct?
- If it adds a frame graph task, are outputs resolved through dangling handles, dependencies recorded, disabled pass outputs valid, and readiness implemented?
- If it adds a node render graph block, are connection point types, serialization, code generation, and task property forwarding correct?
- If it changes snapshot-sensitive code, does recording still visit the same render pass topology as playback?
- Are observables and debug markers preserved around user-extensible boundaries?

# Source Files to Read First

Read these in order when debugging a frame issue:

1. `packages/dev/core/src/scene.ts`
2. `packages/dev/core/src/Rendering/renderingManager.ts`
3. `packages/dev/core/src/Rendering/renderingGroup.ts`
4. `packages/dev/core/src/Rendering/objectRenderer.ts`
5. `packages/dev/core/src/Materials/Textures/renderTargetTexture.ts`
6. `packages/dev/core/src/Meshes/mesh.ts`
7. `packages/dev/core/src/Meshes/subMesh.ts`
8. `packages/dev/core/src/Materials/effect.ts`
9. `packages/dev/core/src/Materials/uniformBuffer.ts`
10. `packages/dev/core/src/Engines/thinEngine.ts`
11. `packages/dev/core/src/Engines/webgpuEngine.ts`
12. `packages/dev/core/src/Engines/WebGPU/webgpuCacheRenderPipeline.ts`
13. `packages/dev/core/src/Engines/WebGPU/webgpuCacheBindGroups.ts`
14. `packages/dev/core/src/Engines/WebGPU/webgpuDrawContext.ts`
15. `packages/dev/core/src/Engines/WebGPU/webgpuMaterialContext.ts`
16. `packages/dev/core/src/Engines/WebGPU/webgpuPipelineContext.ts`
17. `packages/dev/core/src/Engines/WebGPU/webgpuSnapshotRendering.ts`
18. `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`
19. `packages/dev/core/src/Rendering/prePassRenderer.ts`
20. `packages/dev/core/src/Rendering/geometryBufferRenderer.ts`
21. `packages/dev/core/src/PostProcesses/postProcessManager.ts`
22. `packages/dev/core/src/PostProcesses/postProcess.ts`
23. `packages/dev/core/src/FrameGraph/frameGraph.ts`
24. `packages/dev/core/src/FrameGraph/frameGraphTask.ts`
25. `packages/dev/core/src/FrameGraph/frameGraphTextureManager.ts`
26. `packages/dev/core/src/FrameGraph/frameGraphRenderContext.ts`
27. `packages/dev/core/src/FrameGraph/Tasks/Rendering/objectRendererTask.ts`
28. `packages/dev/core/src/FrameGraph/Tasks/Rendering/geometryRendererTask.ts`
29. `packages/dev/core/src/FrameGraph/Tasks/PostProcesses/postProcessTask.ts`
30. `packages/dev/core/src/FrameGraph/Tasks/Misc/cullObjectsTask.ts`
31. `packages/dev/core/src/FrameGraph/Node/nodeRenderGraph.ts`
32. `packages/dev/core/src/FrameGraph/Node/nodeRenderGraphBlock.ts`
33. `packages/dev/core/src/FrameGraph/Node/Types/nodeRenderGraphTypes.ts`
34. `packages/dev/core/src/FrameGraph/Node/Blocks/inputBlock.ts`
35. `packages/dev/core/src/FrameGraph/Node/Blocks/outputBlock.ts`
36. `packages/dev/core/src/FrameGraph/Node/Blocks/Rendering/baseObjectRendererBlock.ts`
37. `packages/dev/core/src/FrameGraph/Node/Blocks/Rendering/geometryRendererBlock.ts`
38. `packages/dev/core/src/Culling/boundingInfo.ts`
39. `packages/dev/core/src/Culling/Octrees/octree.ts`
40. `packages/dev/core/src/Shaders`
41. `packages/dev/core/src/ShadersWGSL`
