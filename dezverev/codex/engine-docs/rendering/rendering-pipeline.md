## Table Of Contents

- [Scope](#scope)
- [Primary Source Map](#primary-source-map)
- [Render Loop To Scene Render](#render-loop-to-scene-render)
- [Scene Render Phases](#scene-render-phases)
- [Active Mesh Selection And Culling](#active-mesh-selection-and-culling)
- [Render Targets](#render-targets)
- [Rendering Groups](#rendering-groups)
- [Prepass And Geometry Buffer](#prepass-and-geometry-buffer)
- [Postprocess Pipeline](#postprocess-pipeline)
- [Backend Abstraction Touch Points](#backend-abstraction-touch-points)
- [Frame Graph Entry Point](#frame-graph-entry-point)
- [Practical Source Reading Order](#practical-source-reading-order)

# Rendering Pipeline Source Notes

## Scope

This document follows the classic Babylon.js scene rendering path from the engine render loop into `Scene.render`, then through render target rendering, active mesh dispatch, rendering groups, prepass/geometry-buffer hooks, and camera post-processing. It is source-oriented: paths below are local repository paths under `packages/dev/core/src`.

The frame graph and backend-specific WebGL/WebGPU details are summarized here and covered in more depth in `dezverev/codex/engine-docs/rendering/webgl-webgpu-framegraph.md`.

## Primary Source Map

| Area | Important classes and files |
| --- | --- |
| Engine loop | `AbstractEngine` in `packages/dev/core/src/Engines/abstractEngine.ts`; `Engine` in `packages/dev/core/src/Engines/engine.ts`; `ThinEngine` in `packages/dev/core/src/Engines/thinEngine.ts`; `WebGPUEngine` in `packages/dev/core/src/Engines/webgpuEngine.ts` |
| Scene render path | `Scene` in `packages/dev/core/src/scene.ts` |
| Rendering queues | `RenderingManager` in `packages/dev/core/src/Rendering/renderingManager.ts`; `RenderingGroup` in `packages/dev/core/src/Rendering/renderingGroup.ts` |
| Render target rendering | `RenderTargetTexture` in `packages/dev/core/src/Materials/Textures/renderTargetTexture.ts`; `MultiRenderTarget` in `packages/dev/core/src/Materials/Textures/multiRenderTarget.ts`; `ObjectRenderer` in `packages/dev/core/src/Rendering/objectRenderer.ts`; `RenderTargetWrapper` in `packages/dev/core/src/Engines/renderTargetWrapper.ts` |
| Culling | `BoundingInfo` in `packages/dev/core/src/Culling/boundingInfo.ts`; `BoundingBox` in `packages/dev/core/src/Culling/boundingBox.ts`; `BoundingSphere` in `packages/dev/core/src/Culling/boundingSphere.ts`; `Octree` in `packages/dev/core/src/Culling/Octrees/octree.ts`; `AbstractMesh` in `packages/dev/core/src/Meshes/abstractMesh.ts`; `SubMesh` in `packages/dev/core/src/Meshes/subMesh.ts` |
| Prepass and G-buffer | `PrePassRenderer` in `packages/dev/core/src/Rendering/prePassRenderer.ts`; `PrePassRendererSceneComponent` in `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`; `PrePassRenderTarget` in `packages/dev/core/src/Materials/Textures/prePassRenderTarget.ts`; `GeometryBufferRenderer` in `packages/dev/core/src/Rendering/geometryBufferRenderer.ts`; `GeometryBufferRendererSceneComponent` in `packages/dev/core/src/Rendering/geometryBufferRendererSceneComponent.ts` |
| Postprocesses | `PostProcess` in `packages/dev/core/src/PostProcesses/postProcess.ts`; `PostProcessManager` in `packages/dev/core/src/PostProcesses/postProcessManager.ts`; `PostProcessRenderPipeline` in `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipeline.ts`; `PostProcessRenderPipelineManager` in `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipelineManager.ts` |
| Shaders | GLSL files in `packages/dev/core/src/Shaders`; WGSL files in `packages/dev/core/src/ShadersWGSL`; `ShaderStore` in `packages/dev/core/src/Engines/shaderStore.ts`; `Effect` in `packages/dev/core/src/Materials/effect.ts`; `ShaderLanguage` in `packages/dev/core/src/Materials/shaderLanguage.ts` |
| Frame graph | `FrameGraph` in `packages/dev/core/src/FrameGraph/frameGraph.ts`; `FrameGraphTask` in `packages/dev/core/src/FrameGraph/frameGraphTask.ts`; `FrameGraphRenderContext` in `packages/dev/core/src/FrameGraph/frameGraphRenderContext.ts`; `NodeRenderGraph` in `packages/dev/core/src/FrameGraph/Node/nodeRenderGraph.ts` |

## Render Loop To Scene Render

The outer render loop is engine-owned. `AbstractEngine.runRenderLoop` in `packages/dev/core/src/Engines/abstractEngine.ts` registers render callbacks in `_activeRenderLoops` and queues the first frame. The queued function is `_boundRenderFunction`, which calls `_renderLoop`.

`AbstractEngine._renderLoop` delegates the real work to `_processFrame`. `_processFrame` checks context loss, max FPS throttling, disposal/background state, and `skipFrameRender`. If rendering should happen, it calls:

1. `beginFrame()`
2. `_renderViews()` for child views, or `_renderFrame()` for the main frame
3. `endFrame()`

`_renderFrame()` simply iterates `_activeRenderLoops` and invokes each registered callback. In applications, one of those callbacks normally calls `scene.render()`.

`Engine` in `packages/dev/core/src/Engines/engine.ts` overrides `_renderLoop` to support `customAnimationFrameRequester`, and overrides `beginFrame` to measure FPS. `WebGPUEngine` in `packages/dev/core/src/Engines/webgpuEngine.ts` also measures FPS, but its `endFrame` closes WebGPU render passes, submits command buffers, destroys deferred GPU resources, and advances WebGPU pipeline/bind-group frame counters.

## Scene Render Phases

The classic path starts in `Scene.render` in `packages/dev/core/src/scene.ts`.

High-level flow:

1. Early out if disposed, then update readiness and floating-origin state.
2. Increment scene frame counters and check camera output render targets.
3. Register transient scene components that were added late.
4. Reset per-frame counters and caches.
5. Run actions and animations unless ignored.
6. Update active cameras and rig cameras if requested.
7. If `customRenderFunction` is set, use it instead of the standard path.
8. Otherwise render custom render targets, clear the active framebuffer, gather component render targets, then render active cameras through `_processSubCameras`.
9. Run intersection checks, after-render stages, cleanup, and restore the default framebuffer.

The central camera path is `Scene._processSubCameras` and `Scene._renderForCamera`, both in `packages/dev/core/src/scene.ts`.

`_renderForCamera` is the useful reading anchor:

1. Set `_activeCamera` and viewport.
2. Bind the camera output render target or default framebuffer unless prepass owns the binding.
3. Update view/projection matrices.
4. Notify `onBeforeCameraRenderObservable`.
5. Set `engine.currentRenderPassId` before active mesh evaluation. This matters especially for WebGPU because instance data is stored per render pass id.
6. Call `_evaluateActiveMeshes`.
7. Render camera/material/environment/component render targets.
8. Rebind the camera framebuffer if render target work changed it.
9. Prepare the camera postprocess chain with `postProcessManager._prepareFrame`.
10. Run `_beforeCameraDrawStage`, where prepass and other scene components hook in.
11. Call `this._renderingManager.render(...)`.
12. Run `_afterCameraDrawStage`.
13. Finalize postprocesses with `postProcessManager._finalizeFrame`.
14. Run after-postprocess stage and reset the camera render target list.

The stage system is important. Components such as prepass, geometry buffer, depth renderer, layers, procedural textures, and effects insert themselves into named scene stages instead of hardcoding everything into `Scene.render`.

## Active Mesh Selection And Culling

`Scene._evaluateActiveMeshes` in `packages/dev/core/src/scene.ts` is responsible for building the render lists that later feed `RenderingManager`.

The active mesh path uses:

- `Scene.getActiveMeshCandidates` for candidate meshes. This can be backed by scene arrays or acceleration structures.
- `AbstractMesh.computeWorldMatrix` and `_updateBoundingInfo` in `packages/dev/core/src/Meshes/abstractMesh.ts`.
- `AbstractMesh.isInFrustum` and `SubMesh.isInFrustum`, which delegate to `BoundingInfo.isInFrustum`.
- `Scene._evaluateSubMesh`, which dispatches visible submeshes to `RenderingManager.dispatch`.

The culling data structures are:

- `BoundingInfo` in `packages/dev/core/src/Culling/boundingInfo.ts`, which owns a `BoundingBox` and `BoundingSphere`.
- `BoundingSphere.isInFrustum` in `packages/dev/core/src/Culling/boundingSphere.ts`, used as the fast rejection test.
- `BoundingBox.isInFrustum` in `packages/dev/core/src/Culling/boundingBox.ts`, used by the more accurate strategies.
- `Octree.select` in `packages/dev/core/src/Culling/Octrees/octree.ts`, which can preselect candidates against frustum planes.

`AbstractMesh` defines the culling strategies in `packages/dev/core/src/Meshes/abstractMesh.ts`: standard sphere-plus-box, sphere-only, optimistic inclusion, and optimistic inclusion then sphere-only. The default property is `cullingStrategy`, and the default value in the inspected source is `CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY`.

After culling, `_evaluateSubMesh` also collects material render target textures by checking `material.hasRenderTargetTextures` and `material.getRenderTargetTextures`, so material-owned targets enter the scene render target list before the main draw.

## Render Targets

The public texture-level entry point is `RenderTargetTexture` in `packages/dev/core/src/Materials/Textures/renderTargetTexture.ts`.

Construction creates a low-level engine `RenderTargetWrapper` by calling:

- `engine.createRenderTargetTexture(...)` for 2D render targets.
- `engine.createRenderTargetCubeTexture(...)` for cube targets.

Those methods are provided by engine extensions:

- WebGL: `packages/dev/core/src/Engines/Extensions/engine.renderTarget.ts`
- WebGPU: `packages/dev/core/src/Engines/WebGPU/Extensions/engine.renderTarget.ts`

`RenderTargetTexture.render()` calls a private `_render()` method. `_render()` prepares the `ObjectRenderer`, then renders one layer, one cube face, or the single target. `_renderToTarget()` performs the per-target sequence:

1. `_prepareFrame(...)` chooses between render-target postprocesses, camera postprocesses, or direct framebuffer binding.
2. `_objectRenderer.render(...)` draws the target's render list.
3. `_unbindFrameBuffer(...)` calls `engine.unBindFramebuffer`.
4. Cube targets generate cubemap mipmaps after face 5.

`ObjectRenderer` in `packages/dev/core/src/Rendering/objectRenderer.ts` is the reusable renderer behind render targets and frame graph object-renderer tasks. It owns a local `RenderingManager`, prepares a render list, dispatches submeshes/particles, then delegates the actual grouped draw to `RenderingManager.render`.

`MultiRenderTarget` in `packages/dev/core/src/Materials/Textures/multiRenderTarget.ts` extends `RenderTargetTexture` and creates multiple color attachments. It is the base for G-buffer and prepass targets.

Scene-level render target collection happens in several places:

- `Scene.customRenderTargets` are rendered near the start of `Scene.render`.
- Camera `customRenderTargets` and rig parent targets are added in `_renderForCamera`.
- Material render targets are collected during `_evaluateSubMesh`.
- Scene components add targets through `_gatherRenderTargetsStage` or `_gatherActiveCameraRenderTargetsStage`.

## Rendering Groups

`RenderingManager` in `packages/dev/core/src/Rendering/renderingManager.ts` owns up to four groups by default: ids `0` through `3`. `RenderingManager.dispatch` sends each submesh to `getRenderingGroup(mesh.renderingGroupId)`.

Each `RenderingGroup` in `packages/dev/core/src/Rendering/renderingGroup.ts` keeps separate queues:

- `_depthOnlySubMeshes`
- `_opaqueSubMeshes`
- `_alphaTestSubMeshes`
- `_transparentSubMeshes`
- `_particleSystems`
- `_spriteManagers`
- `_edgesRenderers`

`RenderingGroup.dispatch` classifies a submesh by material:

- `material.needAlphaBlendingForMesh(mesh)` -> transparent queue.
- `material.needAlphaTestingForMesh(mesh)` -> alpha-test queue, plus depth-only queue if the material requests a depth prepass.
- Otherwise -> opaque queue, plus depth-only queue if requested.

`RenderingManager.render` iterates rendering groups in id order. For each non-empty group, it optionally clears depth/stencil, notifies before/after observables, runs scene stage hooks, and calls `RenderingGroup.render`.

Default group draw order inside `RenderingGroup.render` is:

1. Depth-only meshes with color writes disabled.
2. Opaque meshes.
3. Alpha-test meshes.
4. Sprites.
5. Particles.
6. Transparent meshes.
7. Edge renderers.

Sorting is pluggable through `RenderingManager.setRenderingOrder`. If not customized, opaque and alpha-test queues use `RenderingGroup.PainterSortCompare`, while transparent meshes use `RenderingGroup.defaultTransparentSortCompare`, which sorts by alpha index and then back-to-front distance. Transparent materials with `needDepthPrePass` can force a depth-only draw before their blended draw.

Order independent transparency routes through `DepthPeelingRenderer` / `ThinDepthPeelingRenderer` in `packages/dev/core/src/Rendering/depthPeelingRenderer.ts` and `packages/dev/core/src/Rendering/thinDepthPeelingRenderer.ts`, called from `RenderingGroup.render` when `scene.useOrderIndependentTransparency` is active.

## Prepass And Geometry Buffer

The prepass is a scene component plus a multi render target layout manager.

`PrePassRendererSceneComponent` in `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts` installs hooks into these scene stages:

- `_beforeCameraDrawStage`
- `_afterCameraDrawStage`
- `_beforeRenderTargetDrawStage`
- `_afterRenderTargetDrawStage`
- `_beforeClearStage`
- `_beforeRenderTargetClearStage`
- `_beforeRenderingMeshStage`
- `_afterRenderingMeshStage`

`Scene.enablePrePassRenderer` is declared by that component and creates `PrePassRenderer` from `packages/dev/core/src/Rendering/prePassRenderer.ts`. The renderer creates a scene default `PrePassRenderTarget` named `sceneprePassRT`. `PrePassRenderTarget` lives in `packages/dev/core/src/Materials/Textures/prePassRenderTarget.ts` and extends `MultiRenderTarget`.

Prepass operation is split:

- Before clear/draw, prepass binds its `PrePassRenderTarget` and clears selected attachments.
- Before each mesh draw, `PrePassRenderer.bindAttachmentsForEffect(effect, subMesh)` chooses the MRT attachments compatible with the material/effect.
- After each mesh draw, `restoreAttachments` restores the default attachment layout.
- After the pass, prepass can run internal postprocesses and image-processing composition before camera postprocesses continue.

`PrePassRenderer.update()` decides whether the prepass is needed by asking materials, postprocesses, and depth peeling to configure themselves with `setPrePassRenderer`. If enabled, it updates MRT texture count, formats, attachment layouts, and material dirty flags.

`GeometryBufferRenderer` in `packages/dev/core/src/Rendering/geometryBufferRenderer.ts` is the conventional G-buffer path. The scene component in `packages/dev/core/src/Rendering/geometryBufferRendererSceneComponent.ts` registers a gather-render-targets step so the G-buffer `MultiRenderTarget` is rendered as part of the scene target phase.

The G-buffer can output depth, normals, position, velocity, reflectivity, screenspace depth, linear velocity, and irradiance. It creates a `MultiRenderTarget` named `gBuffer`, configures attachment layouts with `engine.buildTextureLayout`, and installs a custom render function on the MRT. That function renders depth-only, opaque, alpha-test, and optionally transparent submeshes through geometry-specific shaders.

Shader source selection for geometry buffer is backend-aware. `GeometryBufferRenderer._initShaderSourceAsync` imports `packages/dev/core/src/ShadersWGSL/geometry.vertex` and `packages/dev/core/src/ShadersWGSL/geometry.fragment` on WebGPU unless `GeometryBufferRenderer.ForceGLSL` is true; otherwise it imports the GLSL versions under `packages/dev/core/src/Shaders`.

## Postprocess Pipeline

Camera postprocess execution is coordinated by `PostProcessManager` in `packages/dev/core/src/PostProcesses/postProcessManager.ts`.

`Scene._renderForCamera` calls `_prepareFrame()` before drawing the scene. `_prepareFrame` finds the active camera postprocess list and activates the first postprocess. Activation binds the render target that will receive the scene color.

After the scene draw, `_finalizeFrame()` walks the postprocess chain:

- For every postprocess except the last, it activates the next postprocess as the output target.
- For the last postprocess, it binds the camera output render target or restores the default framebuffer.
- It calls `PostProcess.apply()`, binds the fullscreen quad buffers, and draws six indices.
- It restores depth, depth write, and alpha state after the chain.

`PostProcess` in `packages/dev/core/src/PostProcesses/postProcess.ts` owns the intermediate render target cache. `activate(...)` computes the desired size, creates or reuses `RenderTargetWrapper` instances with `engine.createRenderTargetTexture`, binds the target framebuffer, clears it if needed, and returns the output wrapper.

Render-target-local postprocesses use the same manager. `RenderTargetTexture.addPostProcess` creates a `PostProcessManager` for that target, and `_prepareFrame` in `RenderTargetTexture` decides whether to use target postprocesses, camera postprocesses, or direct framebuffer binding.

Named postprocess pipelines are managed by:

- `PostProcessRenderPipeline` in `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipeline.ts`
- `PostProcessRenderEffect` in `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderEffect.ts`
- `PostProcessRenderPipelineManager` in `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipelineManager.ts`
- `PostProcessRenderPipelineManagerSceneComponent` in `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipelineManagerSceneComponent.ts`

Pipeline implementations such as default rendering, SSAO, SSR, TAA, lens, and standard rendering live under `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines`.

## Backend Abstraction Touch Points

Most scene/rendering code talks to `AbstractEngine` and does not branch directly on WebGL or WebGPU. The common methods include:

- `bindFramebuffer` / `unBindFramebuffer`
- `restoreDefaultFramebuffer`
- `createRenderTargetTexture`
- `createMultipleRenderTarget`
- `bindAttachments` / `buildTextureLayout`
- `createEffect`
- `createPipelineContext`
- `enableEffect`
- state methods such as `setDepthBuffer`, `setDepthWrite`, `setAlphaMode`, and `setState`

The shared shader abstraction is `Effect` in `packages/dev/core/src/Materials/effect.ts`. `Effect._processShaderCodeAsync` asks the engine for a shader processor and shader processing context based on `ShaderLanguage`, then uses `ShaderStore` in `packages/dev/core/src/Engines/shaderStore.ts` to resolve GLSL or WGSL repositories and include stores.

GLSL shader files live in `packages/dev/core/src/Shaders`, for example:

- `packages/dev/core/src/Shaders/default.vertex.fx`
- `packages/dev/core/src/Shaders/default.fragment.fx`
- `packages/dev/core/src/Shaders/geometry.vertex.fx`
- `packages/dev/core/src/Shaders/geometry.fragment.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/prePassDeclaration.fx`

WGSL counterparts live in `packages/dev/core/src/ShadersWGSL`, for example:

- `packages/dev/core/src/ShadersWGSL/default.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/default.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/geometry.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/geometry.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/ShadersInclude/prePassDeclaration.fx`

## Frame Graph Entry Point

`Scene.frameGraph` is defined in `packages/dev/core/src/scene.ts`. Assigning it replaces the scene `customRenderFunction` with `Scene._renderWithFrameGraph`.

`_renderWithFrameGraph` keeps the scene-level work that must still happen outside the graph: camera updates, before-render observables, custom render targets, pre-clear stage actions, basic mesh world-matrix processing, particle animation, and frozen active mesh handling. It then calls `this.frameGraph?.execute()`.

This means frame graph rendering does not call the standard `_renderForCamera` path. Object rendering inside the graph is represented by tasks such as `FrameGraphObjectRendererTask` in `packages/dev/core/src/FrameGraph/Tasks/Rendering/objectRendererTask.ts`, which wraps `ObjectRenderer` and uses frame graph texture handles for render targets.

## Practical Source Reading Order

For the classic renderer:

1. `packages/dev/core/src/Engines/abstractEngine.ts`
2. `packages/dev/core/src/scene.ts`
3. `packages/dev/core/src/Rendering/renderingManager.ts`
4. `packages/dev/core/src/Rendering/renderingGroup.ts`
5. `packages/dev/core/src/Materials/Textures/renderTargetTexture.ts`
6. `packages/dev/core/src/Rendering/objectRenderer.ts`
7. `packages/dev/core/src/PostProcesses/postProcessManager.ts`
8. `packages/dev/core/src/PostProcesses/postProcess.ts`
9. `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`
10. `packages/dev/core/src/Rendering/prePassRenderer.ts`
11. `packages/dev/core/src/Rendering/geometryBufferRendererSceneComponent.ts`
12. `packages/dev/core/src/Rendering/geometryBufferRenderer.ts`

For backend and frame graph details, continue with `dezverev/codex/engine-docs/rendering/webgl-webgpu-framegraph.md`.
