# Table of Contents

- [Orientation](#orientation)
- [Source Tracing Walkthrough](#source-tracing-walkthrough)
- [Particles](#particles)
- [Sprites and Sprite Maps](#sprites-and-sprite-maps)
- [Layers, Effect Layers, and Lens Flares](#layers-effect-layers-and-lens-flares)
- [Lights and Shadows](#lights-and-shadows)
- [Reflection Probes](#reflection-probes)
- [Prepass Effects](#prepass-effects)
- [IBL Shadows](#ibl-shadows)
- [RSM Global Illumination](#rsm-global-illumination)
- [Postprocess Manager and Pipelines](#postprocess-manager-and-pipelines)
- [GPU/CPU Split](#gpucpu-split)
- [Hot Paths](#hot-paths)
- [Extension Points](#extension-points)
- [Failure Modes](#failure-modes)
- [Code Review Checklist](#code-review-checklist)
- [Source Files to Read First](#source-files-to-read-first)

# Effects, Lighting, and Particles Source Tracing

## Orientation

This note is for a senior SDE joining engine work around visual effects, lighting, shadows, probes, postprocesses, and GI. It is source-driven and intentionally focuses on how the engine executes, where state is cached, which code owns GPU resources, and which review risks show up repeatedly.

Repository root used for all paths: `E:\engines_fork\Babylon.js`.

Existing local docs inspected before writing this deep dive:

- `dezverev/codex/engine-docs/effects/particles-sprites-layers-postprocesses.md`
- `dezverev/codex/engine-docs/effects/lighting-shadows-gi.md`
- `dezverev/codex/node-particle-editor-docs/README.md`

Primary source areas:

- `packages/dev/core/src/Particles`
- `packages/dev/core/src/Particles/Node`
- `packages/dev/core/src/Sprites`
- `packages/dev/core/src/Layers`
- `packages/dev/core/src/LensFlares`
- `packages/dev/core/src/Lights`
- `packages/dev/core/src/Lights/Shadows`
- `packages/dev/core/src/Lights/Clustered`
- `packages/dev/core/src/Lights/IES`
- `packages/dev/core/src/Probes`
- `packages/dev/core/src/Rendering`
- `packages/dev/core/src/Rendering/IBLShadows`
- `packages/dev/core/src/Rendering/GlobalIllumination`
- `packages/dev/core/src/PostProcesses`
- `packages/dev/postProcesses/src`
- `packages/tools/nodeParticleEditor`

## Source Tracing Walkthrough

Start from frame order, not feature folders. Most systems here are not isolated renderers. They attach to scene stages, render target stages, material plugins, camera postprocess chains, or custom render targets.

1. Scene and render target collection

   - Shadow generators are gathered by `packages/dev/core/src/Lights/Shadows/shadowGeneratorSceneComponent.ts`.
   - Clustered lighting adds a render target for its light-mask pass from `packages/dev/core/src/Lights/Clustered/clusteredLightingSceneComponent.ts`.
   - Prepass stages are registered by `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`.
   - Reflection probes own a cube `RenderTargetTexture` in `packages/dev/core/src/Probes/reflectionProbe.ts`; the render target hooks replace the scene view/projection per face.
   - RSM GI registers a `MultiRenderTarget` through `scene.customRenderTargets` in `packages/dev/core/src/Rendering/reflectiveShadowMap.ts`.

2. Rendering groups dispatch sprites and particles

   `packages/dev/core/src/Rendering/renderingManager.ts` dispatches sprite managers before rendering groups are drawn. `packages/dev/core/src/Rendering/renderingGroup.ts` draws depth-only, opaque, alpha-test, then disables stencil while rendering sprites and particles, then restores stencil before transparent rendering. Particle systems and sprite managers are grouped by `renderingGroupId`.

   Important local paths:

   - `packages/dev/core/src/Rendering/renderingManager.ts`
   - `packages/dev/core/src/Rendering/renderingGroup.ts`
   - `packages/dev/core/src/Rendering/objectRenderer.ts`

3. CPU particles enter through `ParticleSystem.render()`

   The CPU path is implemented in `packages/dev/core/src/Particles/thinParticleSystem.ts` and extended by `packages/dev/core/src/Particles/particleSystem.ts`. `render()` checks readiness, updates vertex data when needed, binds the particle effect, then draws quads. The per-particle lifecycle is not hidden in shader code: the processing queues are ordinary JavaScript arrays of functions from `packages/dev/core/src/Particles/thinParticleSystem.function.ts`.

4. Node particle graphs build into CPU particle systems

   `NodeParticleSystemSet.buildAsync(scene)` in `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.ts` walks root `SystemBlock`s, recursively builds connected blocks, and returns a `ParticleSystemSet`. Graph blocks install the same kind of creation and update queue work as the classic CPU path. The editor in `packages/tools/nodeParticleEditor` is an authoring surface over that runtime graph, not a separate renderer.

5. GPU particles split at construction

   `packages/dev/core/src/Particles/gpuParticleSystem.ts` selects a platform implementation by checking `engine.getCaps().supportComputeShaders`. WebGPU compute uses `packages/dev/core/src/Particles/computeShaderParticleSystem.ts`; WebGL2 transform feedback uses `packages/dev/core/src/Particles/webgl2ParticleSystem.ts`. Both feed a render shader, but the update pass differs completely.

6. Lights bind through material compilation and draw binding

   Base light state lives in `packages/dev/core/src/Lights/light.ts`. Concrete lights fill UBO layouts and type-specific uniforms. During material binding, `Light._bindLight` updates light color/range/specular UBO fields, calls the concrete `transferToEffect`, binds light textures, and delegates shadow fields to `ShadowGenerator.bindShadowLight`.

7. Shadow maps are render targets with custom render functions

   `packages/dev/core/src/Lights/Shadows/shadowGenerator.ts` creates a `RenderTargetTexture`, installs `customRenderFunction`, swaps the scene transform to the light view/projection during `onBeforeRenderObservable`, and restores camera matrices in `onAfterUnbindObservable`. `packages/dev/core/src/Lights/Shadows/cascadedShadowGenerator.ts` overrides this with layered render targets and per-cascade scene UBOs.

8. Effect layers and lens flares draw after scene content

   Effect layers render selected meshes into a private main RTT, optionally blur it, then compose a screen quad. The scheduling code is in `packages/dev/core/src/Layers/effectLayerSceneComponent.ts`, while mesh rendering and composition live in `packages/dev/core/src/Layers/effectLayer.ts` and `packages/dev/core/src/Layers/thinEffectLayer.ts`. Lens flares are scheduled after camera draw by `packages/dev/core/src/LensFlares/lensFlareSystemSceneComponent.ts`.

9. Prepass rewires MRT attachments during mesh rendering

   `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts` calls `PrePassRenderer.bindAttachmentsForEffect` before each mesh and `restoreAttachments` after. Whether a material/postprocess asks for prepass is negotiated through `setPrePassRenderer`.

10. Postprocess chains own final screen-space passes

   `packages/dev/core/src/PostProcesses/postProcessManager.ts` renders full-screen quads. Camera chains use `_prepareFrame` and `_finalizeFrame`; manual passes use `directRender`. Pipelines are mostly camera attachment managers over postprocess lists, implemented in `packages/dev/core/src/PostProcesses/RenderPipeline`.

## Particles

### CPU Particle Update and Render

The CPU particle core is `packages/dev/core/src/Particles/thinParticleSystem.ts`. `packages/dev/core/src/Particles/particleSystem.ts` adds higher-level features such as sub-emitters, flow maps, attractors, parsing, serialization, and cloning.

The update model is queue-based:

- The constructor creates `_creationQueue` for lifetime, position, direction, emit power, size, angle, color, and dead color initialization.
- It creates `_updateQueue` for color, angular speed, direction, position, gravity, plus optional queue entries inserted by gradient, noise, flow map, and attractor APIs.
- The actual functions are in `packages/dev/core/src/Particles/thinParticleSystem.function.ts`.

`ThinParticleSystem.updateFunction` is the central CPU loop. For each particle it:

- Advances `particle.age` by `_scaledUpdateSpeed`.
- Clamps the final update step if this tick crosses `particle.lifeTime`.
- Computes `ratio = age / lifeTime`.
- Runs every function in `_updateQueue`.
- Updates sprite-sheet cell index if sheet animation is enabled.
- Updates attached sub-emitters.
- Recycles dead particles through `recycleParticle`.

`ThinParticleSystem.animate` is the frame-level wrapper. It computes `_scaledUpdateSpeed`, handles `manualEmitCount`, `emitRate`, `_newPartsExcess`, `targetStopDuration`, stop/dispose behavior, and calls `_update`. Unless prewarming, it uploads the backing vertex buffer after the CPU simulation.

The CPU render path packs one expanded quad per particle into a `Float32Array`. `_appendParticleVertex` writes position, color, angle, size, cell information, direction, remap data, and custom offsets. `render()` checks `isReady`, sets engine state, and calls `_render`. `_render` binds the particle effect, world/view/projection state, clip/fog/log depth/image processing/ramp uniforms, vertex buffers or VAOs, alpha mode, and finally draws arrays or indexed geometry.

The key operational detail is that CPU particles are not a mesh. Their lifecycle state is owned by `Particle` instances from `packages/dev/core/src/Particles/particle.ts`, while render data is rebuilt into buffers owned by the particle system.

### Node Particle Graphs and Editor

Node particles live under `packages/dev/core/src/Particles/Node`. They are a graph authoring layer that builds CPU `ParticleSystem` instances, not a GPU simulation path.

The root object is `NodeParticleSystemSet` in `nodeParticleSystemSet.ts`. It owns `systemBlocks`, `attachedBlocks`, optional `editorData`, snippet helpers, parse/serialize helpers, `setToDefault`, and `buildAsync(scene)`. `buildAsync` creates a `ParticleSystemSet`, initializes connected ancestor blocks for every root `SystemBlock`, builds each root through a `NodeParticleBuildState`, emits missing-input errors, waits for async build promises, and returns the built set.

`NodeParticleBlock` in `nodeParticleBlock.ts` is the base class for every graph block. Blocks register typed inputs and outputs through `NodeParticleConnectionPoint` from `nodeParticleBlockConnectionPoint.ts`. Connections enforce type compatibility, hierarchy checks, `AutoDetect`, and `BasedOnInput` rules. Serialization stores connections on input ports by source block id and output name, so raw JSON generation is brittle unless the graph has already been built through real block instances.

The standard particle flow is:

- `CreateParticleBlock` creates the backing `ParticleSystem` and installs lifetime, emit-power, color, dead-color, size, scale, and angle creation functions.
- Shape blocks install initial position and direction creation functions.
- Update blocks append update queue items.
- `SystemBlock.createSystem` applies system-level settings such as capacity, emit rate, texture, blend mode, billboard mode, local space, target stop duration, custom shader metadata, and start/end sub-system hooks.

Value blocks provide procedural authoring: `ParticleInputBlock` can be a literal, contextual particle source, or system source; `ParticleRandomBlock` supplies typed random values with lock modes; math, condition, interpolation, converter, and gradient blocks compute values for creation/update inputs.

The Node Particle Editor in `packages/tools/nodeParticleEditor` mounts a React graph over the runtime graph. `nodeParticleEditor.ts` registers display managers, property managers, and type-ledger adapters. `graphEditor.tsx` creates graph nodes from actual `NodeParticleBlock`s, updates `attachedBlocks`, rebuilds the preview, stores editor locations, and serializes through `SerializationTools`. `components/preview/previewManager.ts` validates the current set by building it in an isolated scene and starting the returned `ParticleSystemSet`.

The source file `nodeParticleSystemSet.helper.ts` is a practical cookbook. `ConvertToNodeParticleSystemSetAsync` lowers classic `ParticleSystem` settings into graph fragments for creation, shapes, gradients, velocity, drag, gravity, noise, flow maps, attractors, sprite sheets, and system-level settings. When generating new effects programmatically, prefer this pattern: construct block instances, connect ports with `connectTo`, call `buildAsync(scene)`, then serialize.

Detailed block catalog and Codex generation guidance live in `dezverev/codex/node-particle-editor-docs/README.md`.

### GPU Particle Paths

GPU particles are implemented by `packages/dev/core/src/Particles/gpuParticleSystem.ts`. The class owns high-level particle settings and delegates simulation to an `IGPUParticleSystemPlatform` implementation from `packages/dev/core/src/Particles/IGPUParticleSystemPlatform.ts`.

Platform selection:

- WebGPU compute path: `packages/dev/core/src/Particles/computeShaderParticleSystem.ts`
- WebGL2 transform feedback path: `packages/dev/core/src/Particles/webgl2ParticleSystem.ts`

The constructor chooses compute shaders when `engine.getCaps().supportComputeShaders` is true and the compute implementation is available. Otherwise it uses WebGL2 transform feedback.

`GPUParticleSystem._initialize` creates two simulation buffers plus a sprite buffer. The dynamic stride is assembled from enabled features. Base attributes include position, age, size, life, seed, and direction. Optional data includes custom initial position, color when color gradients are not texture-backed, initial direction for stretched local and non-billboard modes, noise coordinates, angular state, and sheet cell index.

`GPUParticleSystem._recreateUpdateEffect` builds gradient textures, mesh emitter textures, and shader defines. Defines cover emitter type, billboard mode, color/size/angular/velocity/limit-velocity/drag gradients, flow maps, animated sheets, noise, local coordinates, attractors, emit-rate control, start-size gradients, lifetime gradients, and mesh emitter data.

The simulation step is `GPUParticleSystem._update`:

- It binds simulation uniforms: active count, time delta, stop factor, emit index/count, lifetime, emit power, colors, size/scale, angle, gravity, limit velocity, cell info, noise, flow map, emitter world matrix, attractors, target-stop-duration data, and mesh-emitter textures.
- It calls the selected platform update.
- It swaps source and target particle buffers.

The GPU render step uses a separate render effect, `gpuRenderParticles`, and still goes through scene fog, clip planes, log depth, and image processing hooks.

Feature mismatch to remember: GPU particles support texture-backed gradients for color, size, angular speed, velocity, limit velocity, drag, emit rate, start size, and lifetime. In this source, GPU ramp, color remap, and alpha remap gradient APIs are no-op or unsupported, unlike the CPU path.

### Compute Shader Particles

`packages/dev/core/src/Particles/computeShaderParticleSystem.ts` is the WebGPU simulation path. It uses:

- `StorageBuffer` instances created with read-write and vertex flags.
- A `ComputeShader` named `gpuUpdateParticles`.
- A uniform buffer for simulation parameters.
- Dynamic bindings for gradient, noise, flow, and mesh emitter textures.

The dispatch size is `ceil(currentActiveCount / 64)`, matching the WGSL update shader in `packages/dev/core/src/ShadersWGSL/gpuUpdateParticles.compute.fx`.

The compute path sets `alignDataInBuffer = true`, so any change to particle attributes or stride must be reviewed against buffer layout and shader expectations.

### WebGL2 Transform Feedback Particles

`packages/dev/core/src/Particles/webgl2ParticleSystem.ts` uses transform feedback. It creates an update effect named `gpuUpdateParticles` with transform feedback varyings, prepares source VAOs and target transform feedback buffers, disables rasterization during update, draws points, and later renders quads from the updated buffer.

The GLSL update shader is `packages/dev/core/src/Shaders/gpuUpdateParticles.vertex.fx`.

Review risk is high around dynamic varyings. Adding or removing an attribute must update:

- CPU-side stride construction in `gpuParticleSystem.ts`
- Transform feedback varying lists in `webgl2ParticleSystem.ts`
- Storage buffer or varying layout in `computeShaderParticleSystem.ts`
- GLSL and WGSL shader variants

### Emitter Hierarchy

Emitter contracts are in `packages/dev/core/src/Particles/EmitterTypes/IParticleEmitterType.ts`. Emitters expose CPU functions and GPU shader hooks:

- `startPositionFunction`
- `startDirectionFunction`
- `applyToShader`
- `buildUniformLayout`
- `getEffectDefines`
- clone/serialize/parse hooks

Concrete emitters include box, point, sphere, hemispheric, cylinder, cone, mesh, and custom emitters. Mesh emitters in `packages/dev/core/src/Particles/EmitterTypes/meshParticleEmitter.ts` sample random triangles using barycentric coordinates. The GPU mesh emitter path packs mesh position and normal data into textures inside `GPUParticleSystem`.

Sub-emitters are in:

- `packages/dev/core/src/Particles/subEmitter.ts`
- `packages/dev/core/src/Particles/particle.ts`
- `packages/dev/core/src/Particles/particleSystem.ts`

`SubEmitterType.ATTACHED` systems live with a particle while it is alive. `SubEmitterType.END` systems are started when a particle dies. `Particle._inheritParticleInfoToSubEmitter` copies inherited direction and velocity data into sub-emitters.

### Gradient Evaluation

Gradient helpers are in `packages/dev/core/src/Misc/gradients.ts`; particle-specific gradient arrays live in `packages/dev/core/src/Particles/baseParticleSystem.ts`. `GradientHelper.GetCurrentGradient` clamps before the first gradient and after the last, and interpolates between the current and next gradients. It does not sort the gradient list itself; callers that mutate gradient lists must keep ordering correct.

CPU gradient functions in `thinParticleSystem.function.ts` cache current gradient state on the particle where needed. Examples:

- Color gradients use `ColorGradient.getColorToRef`.
- Factor gradients use `FactorGradient.getFactor`.
- Lifetime/start-size gradients are creation-time values.
- Velocity/limit/drag gradients are update-time values.

GPU gradients are texture-backed. `GPUParticleSystem` builds small float or color textures and shader defines so the update shader can sample the current ratio.

### Noise, Flow Maps, and Attractors

The CPU flow map path lives in:

- `packages/dev/core/src/Particles/flowMap.ts`
- `packages/dev/core/src/Particles/particleSystem.ts`

Flow map processing projects particle position to screen or transform-space UVs, reads RGBA data, maps RGB from `[0, 1]` to `[-1, 1]`, and applies alpha as local strength. CPU noise reads procedural texture content with `_fetchR`, so reviewers should treat it as CPU-side texture readback sensitive.

Attractors are inserted after direction processing in the particle update queue. Review changes to queue insertion order carefully because force composition depends on it.

### Solid Particle System Mesh Rebuild and Update Model

`packages/dev/core/src/Particles/solidParticleSystem.ts` is a different model from `ParticleSystem`. It is a mesh builder/updater, not a billboarding particle renderer.

`addShape` reads vertex data from a source mesh, normalizes vertex colors to RGBA if needed, creates `ModelShape` metadata, inserts `SolidParticle` records, and marks the system as not built.

`buildMesh` creates or updates a backing `Mesh`, allocates typed arrays, writes vertex/index data through `VertexData.applyToMesh`, creates picking data, sets up multi-material support, and can free builder arrays or particle metadata depending on `isPickable`, `updatable`, and `expandable`.

`setParticles` is the per-frame update path. It:

- Returns early if the system is non-updatable or the mesh is not built.
- Calls `beforeUpdateParticles`.
- Handles billboard and depth-sort camera transforms.
- Updates particle age/lifetime.
- Calls `updateParticle`.
- Applies `parentId` transform hierarchy.
- Writes updated positions, colors, UVs, normals, and visibility into typed arrays.
- Hides invisible particles by zeroing positions/normals.
- Optionally updates bounding/intersection data.
- Uploads changed vertex buffers, using direct updates where possible.
- Recomputes normals if requested.
- Rebuilds sorted indices for depth sorting, material sorting, and fixed face orientation.
- Updates bounding boxes and submeshes.
- Calls `afterUpdateParticles`.

The key review constraint is that an SPS change is usually a mesh/VBO change. It should be evaluated like dynamic mesh code: buffer ownership, sorting, bounds, pick data, and material index behavior matter as much as particle logic.

## Sprites and Sprite Maps

Thin sprite state is in `packages/dev/core/src/Sprites/thinSprite.ts`. A sprite has cell index, position, color, width, height, angle, invert flags, and visibility. Animation is cell-index based; `_animate` advances cells according to delay and loop direction.

`packages/dev/core/src/Sprites/spriteManager.ts` owns sprite lists, packed sheet metadata, picking, and renderer delegation. Picking transforms the ray into camera space and tests a sprite-space AABB. If alpha precision is requested, it reads texture content for hit testing.

`packages/dev/core/src/Sprites/spriteRenderer.ts` owns the GPU draw path. It builds a vertex buffer with per-sprite position, angle, size, invert flags, atlas cell data, and color. It supports a depth pre-pass path by drawing with alpha test and color write disabled when depth write is enabled, then performs the blended draw. Defines include fog, log depth, and pixel-perfect rendering.

`packages/dev/core/src/Sprites/spritePackedManager.ts` is a thin manager variant for packed sheet JSON and a fixed default cell size.

`packages/dev/core/src/Sprites/spriteMap.ts` is tile-map oriented. It creates raw textures for frames, tile maps, and animation maps, creates a shader material using the sprite-map shader, and renders through an output plane. It also patches shader source for layer switching when the engine cannot support the original switch-based approach.

Sprite scene integration is in `packages/dev/core/src/Sprites/spriteSceneComponent.ts`. The component registers pointer move/down/up stages for sprite picking and pointer action dispatch. Rendering is done from `RenderingGroup._renderSprites`, not from the pointer component.

## Layers, Effect Layers, and Lens Flares

### Layers

`packages/dev/core/src/Layers/layer.ts` is the simplest layer path: it renders a full-screen quad with a texture, color, scale, offset, alpha blending, and optional alpha test. The scene component in `packages/dev/core/src/Layers/layerSceneComponent.ts` schedules background and foreground layers around camera and render-target draw stages.

### Effect Layers

The public wrapper is `packages/dev/core/src/Layers/effectLayer.ts`; the lower-level renderer is `packages/dev/core/src/Layers/thinEffectLayer.ts`; scheduling is in `packages/dev/core/src/Layers/effectLayerSceneComponent.ts`.

An effect layer owns a main `RenderTargetTexture`. `ThinEffectLayer._createObjectRenderer` installs a custom render function for submesh queues. `_renderSubMesh` handles readiness, culling, instances, emissive color/texture, custom material replacement, clip planes, bones, morph targets, baked vertex animations, alpha, and draw. `compose` later binds a screen quad, sets alpha blending, and calls layer-specific composition.

The scene component:

- Renders each effect layer main texture for matching cameras.
- Tracks whether stencil is needed.
- Enables/restores stencil state around rendering groups.
- Draws the effect layer by rendering group id or for the whole camera.

Glow and highlight are concrete effect-layer families:

- `packages/dev/core/src/Layers/glowLayer.ts`
- `packages/dev/core/src/Layers/thinGlowLayer.ts`
- `packages/dev/core/src/Layers/highlightLayer.ts`
- `packages/dev/core/src/Layers/thinHighlightLayer.ts`

Glow renders emissive contribution, applies blur passes, and merges through `glowMapMerge`. Mesh include/exclude lists and custom emissive selectors are handled in `thinGlowLayer.ts`.

Highlight relies on stencil. `addMesh` registers mesh observers that write stencil references around mesh rendering. Composition uses different stencil funcs for outer and inner glow.

Selection outlines are present in `packages/dev/core/src/Layers/selectionOutlineLayer.ts` and the corresponding thin layer. The wrapper lazily enables a depth renderer and merges mask/depth textures.

### Lens Flares

Lens flares are implemented by:

- `packages/dev/core/src/LensFlares/lensFlareSystem.ts`
- `packages/dev/core/src/LensFlares/lensFlare.ts`
- `packages/dev/core/src/LensFlares/lensFlareSystemSceneComponent.ts`

The system projects an emitter to viewport space with `computeEffectivePosition`. `_isVisible` casts a ray from the active camera to the emitter and tests blockers with `pickWithRay`. `render` computes intensity from distance to viewport borders, disables depth buffer, draws textured quads along the line from screen center to emitter, and restores state.

Lens flare review risks are mostly state restoration and visibility. Changes should verify layer masks, viewport border handling, active camera use, blocker predicates, and handedness/depth checks.

## Lights and Shadows

### Base Light Data

`packages/dev/core/src/Lights/light.ts` owns common light state: diffuse, specular, intensity, range, falloff, photometric scaling, radius, render priority, shadow enablement, lightmap mode, include/exclude mesh lists, layer masks, and a uniform buffer.

The constructor adds the light to the scene unless requested otherwise, creates a `UniformBuffer`, and calls the concrete `_buildUniformLayout`.

`Light._bindLight` is the binding hot path. It:

- Binds the light UBO as `Light${i}`.
- Calls `transferToEffect`.
- Updates `vLightDiffuse` with scaled intensity and range.
- Updates `vLightSpecular` with specular color and radius when specular is enabled.
- Calls `transferTexturesToEffect`.
- If scene shadows and light shadows are enabled, asks the default or camera-specific shadow generator to bind shadow data.
- Updates or binds the UBO.

Concrete light paths:

- `packages/dev/core/src/Lights/directionalLight.ts`
- `packages/dev/core/src/Lights/pointLight.ts`
- `packages/dev/core/src/Lights/spotLight.ts`
- `packages/dev/core/src/Lights/hemisphericLight.ts`
- `packages/dev/core/src/Lights/areaLight.ts`
- `packages/dev/core/src/Lights/rectAreaLight.ts`
- `packages/dev/core/src/Lights/Clustered/clusteredLightContainer.ts`

`packages/dev/core/src/Lights/shadowLight.ts` provides base behavior for shadow-casting lights: position/direction transforms, shadow min/max Z, custom projection builders, view matrix computation, projection matrix computation, and cube-shadow signaling.

### Directional, Point, Spot, Hemispheric

Directional lights use orthographic shadow projection. `DirectionalLight._setDefaultShadowProjectionMatrix` either uses fixed `shadowFrustumSize` or computes ortho extents from shadow casters. `autoCalcShadowZBounds` can tighten depth bounds when auto extents are enabled.

Point lights use cube shadows unless a direction is set; when directed, they fall back to a spot-like projection governed by `shadowAngle`.

Spot lights bind position, exponent, normalized direction, cone angle data, falloff data, projection texture matrices, and IES profile textures. Projection texture state is lazily recomputed when position, direction, angle, near/far, up direction, or texture changes.

Hemispheric lights bind direction and ground color, do not cast shadows, and return null from `getShadowGenerator`.

### Area, Rect Area, and IES

Area lights are present as LTC-backed lights:

- `packages/dev/core/src/Lights/areaLight.ts`
- `packages/dev/core/src/Lights/rectAreaLight.ts`
- `packages/dev/core/src/Lights/LTC/ltcTextureTool.ts`

`AreaLight` creates scene-level LTC textures if missing and binds them as `areaLightsLTC1Sampler` and `areaLightsLTC2Sampler`. `RectAreaLight` adds width/height vectors, optional preprocessed emission texture, and transformed position/axis data. The define path marks `AREALIGHT{X}` and `AREALIGHTUSED`.

IES support is present for spot lights:

- `packages/dev/core/src/Lights/spotLight.ts`
- `packages/dev/core/src/Lights/IES/iesLoader.ts`

`LoadIESData` parses IES files into a normalized float texture. In the current source, `SpotLight.transferTexturesToEffect` binds `iesLightTexture{X}` when `iesProfileTexture` is ready, and `prepareLightSpecificDefines` emits `IESLIGHTTEXTURE{X}`.

### Clustered Lights

Clustered lighting is implemented by:

- `packages/dev/core/src/Lights/Clustered/clusteredLightContainer.ts`
- `packages/dev/core/src/Lights/Clustered/clusteredLightingSceneComponent.ts`

`ClusteredLightContainer` is itself a `Light`. It removes owned point/spot child lights from `scene.lights`, packs their data into a float `RawTexture`, renders proxy instances into a tile mask, and binds clustered textures/buffers to materials as one light slot.

Support is intentionally constrained in source:

- Engine must support the needed texture/floating blend/storage features.
- Only point and spot lights are accepted.
- Shadows are not supported for clustered child lights.
- Non-default falloff is rejected.
- Spot projection textures and IES textures are rejected for clustered lights.

The container sorts child lights by camera-space depth and computes logarithmic depth slices. It writes `vSliceData` and `vSliceRanges` into the light UBO. WebGPU uses a storage buffer for the tile mask; WebGL2 uses float additive blending into a red texture.

### Shadow Generators

`packages/dev/core/src/Lights/Shadows/shadowGenerator.ts` is the regular shadow map implementation. It supports:

- No filtering
- Exponential shadow map
- Close exponential shadow map
- Blurred ESM and blurred close ESM
- Poisson sampling
- PCF
- PCSS/contact hardening

Filter setters validate engine and light constraints. Cube shadows avoid blurred ESM and PCF/PCSS, falling back to cheaper supported modes. WebGL1-style engines without shadow samplers fall back from PCF/PCSS to Poisson.

Construction creates the shadow map render target, picks a texture type from engine capabilities, registers the scene shadow component, creates scene UBOs when supported, and initializes filter state.

The shadow map render target installs:

- `customRenderFunction` for depth-only, opaque, alpha-test, and optionally transparent shadow casters.
- `customIsReadyFunction` so prewarm compiles relevant submesh variants.
- `onBeforeRenderObservable` to swap the scene transform to the light view/projection.
- `onAfterUnbindObservable` to restore scene transform and run blur postprocesses when required.
- `onClearObservable` with filter-specific clear values.
- `onResizeObservable` to recreate shadow resources.

`_renderSubMeshForShadowMap` is the draw hot path. It computes culling orientation, handles instances and thin instances, checks custom allow rendering, compiles or reuses a depth effect, binds bias and depth values, binds alpha test or opacity textures, binds bones/morph/baked vertex animation/clip planes, updates scene and mesh UBOs, optionally forces back-faces-only rendering, notifies observables, and draws through `_processRendering`.

`prepareDefines` marks material defines for shadow type. `bindShadowLight` binds shadow map textures, light matrices, darkness, map size, blur scale, depth scale, PCSS light size data, and depth ranges.

Shadow shaders worth reading:

- `packages/dev/core/src/Shaders/ShadersInclude/shadowMapVertexMetric.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/shadowMapVertexNormalBias.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/shadowMapFragment.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/shadowsFragmentFunctions.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/shadowsVertex.fx`
- `packages/dev/core/src/ShadersWGSL/ShadersInclude/shadowsFragmentFunctions.fx`

### Cascaded Shadows

`packages/dev/core/src/Lights/Shadows/cascadedShadowGenerator.ts` extends `ShadowGenerator` for directional lights.

The class clamps cascade count between source-defined min and max, validates filters to none/PCF/PCSS, and uses a layered render target sized `{ width, height, layers: numCascades }`.

Frustum split logic:

- `splitFrustum` marks breaks dirty.
- `_splitFrustum` combines uniform and logarithmic split with `lambda`.
- `shadowMaxZ`, min/max distance, and camera min/max determine usable camera range.
- `_viewSpaceFrustumsZ` and `_frustumLengths` are updated for shader binding.

Matrix logic:

- `_computeFrustumInWorldSpace` computes cascade frustum corners.
- `_computeCascadeFrustum` computes extents and center, optionally stabilizing cascades with a bounding sphere.
- `_computeMatrices` computes per-cascade view/projection/transform matrices, tightens Z ranges against shadow-caster bounding info, and applies texel snapping to reduce shimmering.

Rendering:

- `onBeforeBindObservable` computes splits and matrices.
- `onBeforeRenderObservable` switches the scene UBO and transform for the current layer.
- `_bindCustomEffectForRenderSubMeshForShadowMap` binds the current cascade transform.
- `bindShadowLight` binds arrays of matrices, frustum Z, frustum lengths, cascade blend factor, and PCF/PCSS data.

Review cascaded shadow changes as camera-dependent, light-dependent, and caster-dependent at the same time. Regressions often show as shimmer, wrong cascade selection, incorrect depth range, or stale bounds.

## Reflection Probes

`packages/dev/core/src/Probes/reflectionProbe.ts` builds a cube `RenderTargetTexture`. Each face render:

- Sets a per-face scene UBO if UBOs are supported.
- Chooses a face direction, accounting for `invertYAxis` and right-handed systems.
- Copies position from an attached mesh if present.
- Builds a look-at matrix from probe position to face target.
- Builds a 90-degree perspective projection from the active camera min/max Z.
- Sets the scene transform matrix.
- Sets `scene._forcedViewPosition` to the probe position.

On bind/unbind, it saves/restores the scene UBO and image processing mode, restores camera transforms, clears forced view position, and manages debug markers.

The important limitation in source is that the probe uses the active camera's near/far values for projection. Probe bugs that only reproduce with unusual camera near/far should be reviewed against this path.

## Prepass Effects

Prepass renderer source:

- `packages/dev/core/src/Rendering/prePassRenderer.ts`
- `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/prePassEffectConfiguration.ts`

The prepass renderer owns a `PrePassRenderTarget` per scene/default pass and per eligible render target. It manages MRT layout, attachment masks, clear masks, image-processing composition, and geometry-buffer fallback.

Texture types are defined in `PrePassRenderer.TextureFormats`, including color, depth, normal, world normal, position, local position, reflectivity, velocity, linear velocity, irradiance, albedo sqrt, and screen-space depth.

The scene component registers these stage hooks:

- Before camera draw
- After camera draw
- Before render target draw
- After render target draw
- Before clear
- Before render target clear
- Before rendering mesh
- After rendering mesh

Before a mesh draw, `bindAttachmentsForEffect` checks whether the current effect is multi-target and whether the material is prepass capable. If so, it binds the MRT attachments. Otherwise it restores the default attachment and may push the mesh into a geometry buffer fallback list.

Prepass activation is demand-driven. `PrePassRenderer._update` disables current state, asks scene materials and postprocesses through `setPrePassRenderer`, enables required MRT texture types from effect configurations, updates render target counts, creates prepass postprocesses, and marks all materials dirty with `Material.PrePassDirtyFlag`.

Effect configurations inspected:

- `packages/dev/core/src/Rendering/ssao2Configuration.ts`: normal and depth.
- `packages/dev/core/src/Rendering/screenSpaceReflectionsConfiguration.ts`: normal, reflectivity, position.
- `packages/dev/core/src/Rendering/screenSpaceReflections2Configuration.ts`: normal, reflectivity, plus screen-space or linear depth.
- `packages/dev/core/src/Rendering/motionBlurConfiguration.ts`: velocity.
- `packages/dev/core/src/Rendering/subSurfaceConfiguration.ts`: depth, albedo sqrt, color, irradiance legacy, plus a subsurface postprocess and diffusion profiles.

## IBL Shadows

IBL shadow source:

- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsRenderPipeline.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsVoxelRenderer.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsVoxelTracingPass.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsSpatialBlurPass.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsAccumulationPass.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsPluginMaterial.ts`
- `packages/dev/core/src/Rendering/iblCdfGenerator.ts`

`IblShadowsRenderPipeline` extends `PostProcessRenderPipeline`, but most of the work is driven by render targets and geometry-buffer callbacks, not by a simple camera postprocess list.

Construction:

- Creates dummy 2D/3D textures used before real data is ready.
- Enables geometry buffer rendering with screen-space depth, linear velocity, world position, and world normal.
- Enables the IBL CDF generator.
- Creates the voxel renderer, voxel tracing pass, spatial blur pass, and accumulation pass.
- Loads blue-noise texture.
- Registers the pipeline with `scene.postProcessRenderPipelineManager`.
- Hooks active camera changes, before-render debug updates, engine resize, and CDF generated events.

Voxelization:

- `IblShadowsRenderPipeline.addShadowCastingMesh` tracks meshes to voxelize.
- `updateSceneBounds` computes a cubic world-space bound for shadow casters and sets inverse world-scale matrices on voxel renderer and tracing pass.
- `updateVoxelization` asks `_IblShadowsVoxelRenderer.updateVoxelGrid` to render caster meshes into a voxel grid.

`_IblShadowsVoxelRenderer` supports WebGPU single-pass voxelization and WebGL MRT slab voxelization. On WebGL, tri-planar voxelization renders X/Y/Z grids and combines them through a procedural texture. The renderer disables particles and sprites for voxel RTTs and replaces mesh materials with voxel materials through `setMaterialForRendering`. There is a custom path for Gaussian splatting meshes.

Voxel tracing:

- `_IblShadowsVoxelTracingPass` renders after the geometry buffer.
- It binds voxel grid, blue noise, IBL inverse CDF, geometry-buffer textures, sample direction count, frame id, environment rotation, screen-space shadow parameters, and color-shadow mode.
- It outputs a screen-space shadow texture.

Spatial blur:

- `_IblShadowsSpatialBlurPass` consumes the voxel tracing texture plus geometry-buffer depth and world normal.
- It scales blur radius by voxel world size.

Accumulation:

- `_IblShadowsAccumulationPass` consumes spatial blur, previous accumulation, previous position, current position, and velocity.
- It uses remanence, reset state, and camera movement to stabilize shadows temporally.

Material application:

- `IBLShadowsPluginMaterial` injects shader code into PBR, OpenPBR, and Standard materials.
- It binds the accumulated shadow texture and opacity.
- For PBR, it modulates indirect irradiance and radiance. For OpenPBR, it clamps ambient occlusion/specular ambient occlusion. For Standard, it modulates final color.

Source-enforced constraints worth remembering:

- `IblShadowsRenderPipeline.IsSupported` checks `engine._features.supportIBLShadows`.
- Geometry buffer support is required.
- CDF generation must be ready before tracing is ready.
- Voxel resolution changes are rejected while voxelization is in progress.

## RSM Global Illumination

RSM has two layers:

- RSM texture generation: `packages/dev/core/src/Rendering/reflectiveShadowMap.ts`
- GI management and material injection: `packages/dev/core/src/Rendering/GlobalIllumination/giRSM.ts` and `packages/dev/core/src/Rendering/GlobalIllumination/giRSMManager.ts`

`ReflectiveShadowMap` creates a 3-target MRT:

- World position
- World normal
- Flux

It supports directional and spot lights. The MRT is added to `scene.customRenderTargets` when enabled. On bind, it temporarily disables shadows on the light because rendering is from the light point of view. On each render, it sets scene view/projection from the light, then restores the scene transform on unbind.

Meshes are added with `ReflectiveShadowMap.addMesh`. For each mesh material, the class clones the material, disables prepass participation on the clone, disables lighting, enables `RSMCreatePluginMaterial`, and sets the cloned material as the MRT replacement material.

`RSMCreatePluginMaterial` writes MRT outputs through shader injection. It computes flux from albedo and light color. For spot lights, it can include projection texture contribution and cone checks.

`GIRSM` is a parameter object around one RSM. It stores sample count, sample radius, intensity, edge artifact correction, sample rotation, noise factor, and a full-texture mode.

`GIRSMManager` owns screen-space GI generation:

- Generates a random sample texture.
- Enables geometry buffer rendering with depth, normal, and position.
- Creates one `PostProcess` per `GIRSM` using `rsmGlobalIllumination` or `rsmFullGlobalIllumination`.
- Adds multiple RSM contributions by sharing the first output and using additive alpha on subsequent passes.
- Optionally runs bilateral blur and upsampling postprocesses.
- Injects the resulting GI texture into materials through `GIRSMRenderPluginMaterial`.

The manager renders GI from `scene.onBeforeDrawPhaseObservable`, before the main draw phase uses the injected material plugin result. If `pause` is true, it keeps the last GI contribution and avoids recomputing.

## Postprocess Manager and Pipelines

### PostProcess

`packages/dev/core/src/PostProcesses/postProcess.ts` is the core full-screen pass abstraction. It wraps an `EffectWrapper`, owns render target wrappers, caches compatible textures, supports reusable double-buffering, and binds `textureSampler` plus the default `scale` uniform.

Important methods:

- Constructor: attaches to a camera or engine, creates the effect wrapper, collects uniforms/samplers, and imports GLSL/WGSL shader modules.
- `resize`: creates render target textures with depth/stencil only when needed.
- `activate`: computes desired size from source texture, scale, viewport adaptation, POT requirements, and forced output; binds framebuffer and clears if needed.
- `apply`: checks readiness, disables depth, sets alpha mode, binds source texture unless `externalTextureSamplerBinding` is true, notifies `onApplyObservable`, and binds wrapper state.
- `shareOutputWith`: lets another postprocess own the output texture.
- `setPrePassRenderer`: enables a stored prepass effect configuration if present.

### PostProcessManager

`packages/dev/core/src/PostProcesses/postProcessManager.ts` owns the screen quad vertex/index buffers and executes chains.

`_prepareFrame` activates the first postprocess for the active camera. `_finalizeFrame` walks the camera chain, activates the next target for intermediate passes, binds the final target/default framebuffer for the last pass, calls `apply`, draws the quad, and restores depth/alpha state.

`directRender` is the manual path used heavily by effects, shadow blur, prepass composition, IBL shadows, and RSM GI. It renders a supplied array of postprocesses to a target render wrapper without necessarily unbinding the framebuffer afterward.

### Render Pipelines

Pipeline classes live under `packages/dev/core/src/PostProcesses/RenderPipeline`:

- `postProcessRenderPipelineManager.ts`
- `postProcessRenderPipeline.ts`
- `postProcessRenderEffect.ts`
- `postProcessRenderPipelineManagerSceneComponent.ts`

`PostProcessRenderPipelineManager` stores named pipelines, attaches/detaches cameras, enables/disables effects, removes unsupported pipelines, and calls each pipeline `_update`.

`PostProcessRenderPipeline` stores render effects and camera lists. It delegates camera attachment and effect toggling to `PostProcessRenderEffect`. It also exposes `setPrePassRenderer` for pipeline-specific prepass requirements.

`PostProcessRenderEffect` lazily creates postprocess instances per camera or as a single shared instance, tracks attachment indices, and enables/disables effects by attaching or detaching postprocesses on cameras.

### Packages/dev Postprocesses

`packages/dev/postProcesses/src` contains packaged postprocess extensions:

- `packages/dev/postProcesses/src/asciiArt/asciiArtPostProcess.ts`
- `packages/dev/postProcesses/src/digitalRain/digitalRainPostProcess.ts`
- `packages/dev/postProcesses/src/edgeDetection/edgeDetectionPostProcess.ts`

Ascii and digital rain create dynamic font textures on a canvas and bind font metadata during `onApply`. Edge detection requires the geometry buffer renderer, binds normal/depth textures, and supports render modes for general edge output, normal view, depth view, and outline-only output.

## GPU/CPU Split

CPU-owned simulation and rendering:

- CPU particles: state in `Particle` objects, update queues in JavaScript, per-frame vertex buffer upload in `ThinParticleSystem`.
- Solid particle system: CPU transforms model vertices into typed mesh buffers, then uploads mesh VBOs.
- Sprites: CPU sprite metadata is expanded to buffers by `SpriteRenderer`.
- Lens flares: CPU projection/visibility/intensity, GPU quad draw.
- Reflection probes and shadow generators: CPU drives render target scheduling and matrices; mesh draw remains normal material/shadow shader work.

GPU-owned simulation or postprocessing:

- GPU particles: simulation in transform feedback or compute shader, render through GPU particle render shader.
- Effect layers: mesh rendering to RTT plus GPU blur/merge.
- Prepass: MRT draw and screen-space composition.
- IBL shadows: voxel render targets, voxel tracing, spatial blur, temporal accumulation.
- RSM GI: RSM MRT generation plus postprocess GI/blur/upsampling.
- Postprocess pipelines: full-screen shader chains.

Hybrid paths:

- GPU particle emitter/gradient setup is CPU-authored but sampled on GPU.
- Clustered lights pack child lights on CPU, render proxy/tile mask on GPU, then shade materials with cluster resources.
- Reflection probes and shadows are CPU-scheduled render target renders that use normal GPU draw submission.
- Prepass activation is CPU-negotiated by materials/postprocesses but implemented by GPU MRT attachment switching.

## Hot Paths

Highest-risk hot paths:

- `ThinParticleSystem.updateFunction` and `ThinParticleSystem._appendParticleVertex` in `packages/dev/core/src/Particles/thinParticleSystem.ts`
- Gradient/noise/flow/force update functions in `packages/dev/core/src/Particles/thinParticleSystem.function.ts`
- GPU particle `_initialize`, `_recreateUpdateEffect`, `_update`, and `_render` in `packages/dev/core/src/Particles/gpuParticleSystem.ts`
- Transform feedback update in `packages/dev/core/src/Particles/webgl2ParticleSystem.ts`
- Compute dispatch and storage buffer setup in `packages/dev/core/src/Particles/computeShaderParticleSystem.ts`
- SPS `setParticles` in `packages/dev/core/src/Particles/solidParticleSystem.ts`
- Sprite buffer assembly and draw in `packages/dev/core/src/Sprites/spriteRenderer.ts`
- Effect layer `_renderSubMesh` and `compose` in `packages/dev/core/src/Layers/thinEffectLayer.ts`
- `Light._bindLight` in `packages/dev/core/src/Lights/light.ts`
- Shadow map `_renderSubMeshForShadowMap` and `bindShadowLight` in `packages/dev/core/src/Lights/Shadows/shadowGenerator.ts`
- CSM `_splitFrustum`, `_computeMatrices`, and `bindShadowLight` in `packages/dev/core/src/Lights/Shadows/cascadedShadowGenerator.ts`
- Clustered `_updateLightData`, `_updateBatches`, and `transferTexturesToEffect` in `packages/dev/core/src/Lights/Clustered/clusteredLightContainer.ts`
- Prepass `bindAttachmentsForEffect`, `_update`, and `_setupOutputForThisPass` in `packages/dev/core/src/Rendering/prePassRenderer.ts`
- IBL voxelization and tracing in `packages/dev/core/src/Rendering/IBLShadows`
- RSM GI `onBeforeDrawPhaseObservable` work and postprocess creation in `packages/dev/core/src/Rendering/GlobalIllumination/giRSMManager.ts`
- Postprocess `activate`, `apply`, and manager `_finalizeFrame` in `packages/dev/core/src/PostProcesses`

## Extension Points

Particles:

- Add CPU particle behavior by inserting creation/update queue functions in `ThinParticleSystem` or `ParticleSystem`.
- Add graph-authored CPU particle behavior by creating or extending blocks under `packages/dev/core/src/Particles/Node/Blocks`, then updating editor palette/property/display support in `packages/tools/nodeParticleEditor` if users must author it visually.
- Add emitter types by implementing `IParticleEmitterType` in `packages/dev/core/src/Particles/EmitterTypes`.
- Add GPU features only if the WebGL2 transform feedback path, WebGPU compute path, render shader, serialization, and fallback behavior are updated together.
- Add SPS behavior through `updateParticle`, `beforeUpdateParticles`, `afterUpdateParticles`, shape functions, and vertex functions.

Sprites:

- Add sprite draw data in `SpriteRenderer`, not just `SpriteManager`.
- Add packed/tile features through `SpritePackedManager` or `SpriteMap` depending on whether the feature is billboarding sprites or tile-map rendering.

Layers:

- Add a new effect layer by following `EffectLayer` plus `ThinEffectLayer` separation: scene-facing wrapper, render target setup, mesh selection, postprocess chain, and composition.
- Use `setMaterialForRendering` for custom replacement materials when rendering selected meshes into layer targets.

Lights and shadows:

- Add light types by implementing uniform layout, transfer methods, texture transfer, light defines, type ID, and material shader support.
- Add shadow filters by updating `ShadowGenerator` filter validation, defines, bind data, shadow map shader generation, and material shadow sampling includes.
- Add clustered support only for light features that can be represented in `ClusteredLightContainer` packed data and shader cluster sampling.

Prepass:

- Add a prepass effect by implementing `PrePassEffectConfiguration`, declaring texture requirements, and adding or enabling a postprocess or material path that calls `setPrePassRenderer`.

IBL/RSM GI:

- Add IBL shadow behavior by extending the voxel/tracing/blur/accumulation passes and `IBLShadowsPluginMaterial` binding.
- Add RSM GI behavior by extending `GIRSM`, `GIRSMManager` postprocess setup, and `GIRSMRenderPluginMaterial`.

Postprocesses:

- Add core postprocesses under `packages/dev/core/src/PostProcesses` when they are engine-level.
- Add packaged effects under `packages/dev/postProcesses/src` when they are extension packages.
- Use `onApplyObservable` for per-frame uniform/texture binding and `setPrePassRenderer` if the effect requires MRT data.

## Failure Modes

Particles:

- Gradient arrays not sorted: `GradientHelper.GetCurrentGradient` interpolates list order; it does not sort defensively.
- GPU/CPU feature parity assumptions: GPU ramp/remap gradients are not implemented like CPU.
- Queue insertion order changes: flow maps and attractors depend on being inserted after direction processing.
- CPU noise/flow texture reads: readback-sensitive paths can become expensive or stale.
- GPU stride/define mismatch: transform feedback varyings, compute storage layout, and render attributes must match the TypeScript stride builder.
- Node particle raw JSON drift: serialized block ids, dynamic gradient inputs, connection names, and `customType` values must match runtime block constructors. Prefer programmatic block construction and `buildAsync` validation.
- Node particle editor/runtime mismatch: adding a runtime block without editor palette/property/display registration can make it hard or impossible to author visually.
- Node particle texture ownership: direct `sourceTexture` values are not portable serialized data; URL or small serialized data URLs are safer for editor handoff.
- Prewarm side effects: prewarm updates transform matrices and procedural noise state.

Solid particles:

- Marking the system non-updatable/freeing particle arrays makes later updates no-op.
- Sorting and material index changes can invalidate submesh assumptions.
- Hiding particles by zeroing geometry can affect bounds/picking expectations.

Sprites:

- Alpha-precision picking can require texture content access.
- Depth pre-pass behavior changes can break blending or alpha-tested sprites.
- Packed sheet metadata must match renderer cell calculations.

Layers and lens flares:

- Effect layers can leak stencil/depth/alpha state if composition paths fail.
- Highlight depends on stencil observers around mesh rendering.
- Lens flares can appear through occluders if blocker predicates or ray setup change.

Lights/shadows:

- Light UBO layout changes require shader include updates.
- Shadow filter fallbacks are intentional; removing them can break WebGL1, cube shadows, or non-shadow-sampler engines.
- Shadow map render target hooks must restore scene transform and UBOs.
- CSM bugs often come from stale caster bounds, cascade split invalidation, or texel snapping.
- Clustered lights intentionally reject shadows, non-default falloff, spot projection textures, and IES textures.

Reflection probes:

- Probe projection uses active camera near/far.
- Probe render hooks force view position and image processing state; both must be restored.

Prepass:

- MRT layout is global per prepass target; new requirements change material defines and attachment masks.
- Postprocess image-processing composition order matters: prepass effects, image processing, then camera postprocesses.
- Geometry buffer fallback can collect meshes when a material cannot render prepass MRT output.

IBL shadows:

- Geometry buffer and CDF readiness gate the pipeline.
- Voxelization must be updated after caster changes or movement.
- Resolution cannot change while voxelization is in progress.
- Temporal accumulation must reset on sudden environment, camera, size, or parameter changes.

RSM GI:

- RSM material clones disable lighting and prepass participation; changing clone behavior can pollute normal scene materials.
- RSM renders from light view and temporarily disables light shadows.
- `GIRSMManager.recreateResources` rebuilds postprocesses and geometry buffer state; repeated changes can churn resources.

Postprocesses:

- `directRender` may leave framebuffer binding to caller expectations.
- `externalTextureSamplerBinding` means `apply` will not bind `textureSampler`.
- `shareOutputWith` changes ownership and lifetime assumptions for render target wrappers.
- Reusable postprocesses double-buffer; non-reusable ones do not.

## Code Review Checklist

Before approving changes in these systems, check:

- Does the change preserve scene render stage order and state restoration?
- Are render target hooks restoring scene UBO, transform matrix, forced view position, image processing, alpha, depth, stencil, and color-write state?
- If a shader define changes, are GLSL and WGSL variants updated where both exist?
- If a particle GPU attribute changes, are TypeScript stride, WebGL2 varyings, WebGPU storage layout, and shaders updated together?
- If the change touches node particles, does the runtime graph, editor palette/property UI, serialization, and preview build path agree?
- If a light UBO layout changes, are `lightUboDeclaration` includes and all concrete light `transferToEffect` methods compatible?
- If a shadow feature changes, are material defines, shadow map generation shaders, shadow sampling shaders, PCF/PCSS/ESM binding, and fallback behavior reviewed?
- If a prepass texture requirement changes, does `PrePassRenderer.TextureFormats`, effect configuration, material `setPrePassRenderer`, and postprocess binding all agree?
- If a postprocess is added, is ownership clear between camera chains, pipelines, manual `directRender`, prepass composition, and dispose?
- If a material plugin is added, does it mark submeshes dirty and bind uniforms/textures only when enabled?
- If a render target is added, should it disable particles, sprites, or prepass?
- Are render lists, include/exclude lists, and layer masks respected?
- Are camera-specific resources updated when active camera changes or when snapshot rendering bypasses usual material binding?
- Are resource recreation paths safe for resize, context loss, serialization/parse, and dispose?
- Are GPU timing counters/debug passes optional and guarded by feature readiness?
- Does the change avoid unnecessary full-scene material dirtying or render target recreation inside frame hot paths?

## Source Files to Read First

Particles:

- `packages/dev/core/src/Particles/thinParticleSystem.ts`
- `packages/dev/core/src/Particles/thinParticleSystem.function.ts`
- `packages/dev/core/src/Particles/baseParticleSystem.ts`
- `packages/dev/core/src/Particles/particleSystem.ts`
- `packages/dev/core/src/Particles/particle.ts`
- `packages/dev/core/src/Particles/subEmitter.ts`
- `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.ts`
- `packages/dev/core/src/Particles/Node/nodeParticleBlock.ts`
- `packages/dev/core/src/Particles/Node/nodeParticleBlockConnectionPoint.ts`
- `packages/dev/core/src/Particles/Node/nodeParticleBuildState.ts`
- `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.helper.ts`
- `packages/dev/core/src/Particles/Node/Blocks`
- `packages/tools/nodeParticleEditor/src/graphEditor.tsx`
- `packages/tools/nodeParticleEditor/src/blockTools.ts`
- `packages/tools/nodeParticleEditor/src/components/preview/previewManager.ts`
- `packages/dev/core/src/Particles/gpuParticleSystem.ts`
- `packages/dev/core/src/Particles/computeShaderParticleSystem.ts`
- `packages/dev/core/src/Particles/webgl2ParticleSystem.ts`
- `packages/dev/core/src/Particles/IGPUParticleSystemPlatform.ts`
- `packages/dev/core/src/Particles/solidParticleSystem.ts`
- `packages/dev/core/src/Particles/EmitterTypes/IParticleEmitterType.ts`
- `packages/dev/core/src/Particles/EmitterTypes/meshParticleEmitter.ts`
- `packages/dev/core/src/Misc/gradients.ts`

Sprites, layers, lens flares:

- `packages/dev/core/src/Sprites/thinSprite.ts`
- `packages/dev/core/src/Sprites/spriteManager.ts`
- `packages/dev/core/src/Sprites/spriteRenderer.ts`
- `packages/dev/core/src/Sprites/spriteMap.ts`
- `packages/dev/core/src/Layers/layer.ts`
- `packages/dev/core/src/Layers/effectLayer.ts`
- `packages/dev/core/src/Layers/thinEffectLayer.ts`
- `packages/dev/core/src/Layers/effectLayerSceneComponent.ts`
- `packages/dev/core/src/Layers/glowLayer.ts`
- `packages/dev/core/src/Layers/thinGlowLayer.ts`
- `packages/dev/core/src/Layers/highlightLayer.ts`
- `packages/dev/core/src/Layers/thinHighlightLayer.ts`
- `packages/dev/core/src/LensFlares/lensFlareSystem.ts`
- `packages/dev/core/src/LensFlares/lensFlareSystemSceneComponent.ts`

Lights, shadows, probes:

- `packages/dev/core/src/Lights/light.ts`
- `packages/dev/core/src/Lights/shadowLight.ts`
- `packages/dev/core/src/Lights/directionalLight.ts`
- `packages/dev/core/src/Lights/pointLight.ts`
- `packages/dev/core/src/Lights/spotLight.ts`
- `packages/dev/core/src/Lights/hemisphericLight.ts`
- `packages/dev/core/src/Lights/areaLight.ts`
- `packages/dev/core/src/Lights/rectAreaLight.ts`
- `packages/dev/core/src/Lights/IES/iesLoader.ts`
- `packages/dev/core/src/Lights/Clustered/clusteredLightContainer.ts`
- `packages/dev/core/src/Lights/Clustered/clusteredLightingSceneComponent.ts`
- `packages/dev/core/src/Lights/Shadows/shadowGenerator.ts`
- `packages/dev/core/src/Lights/Shadows/cascadedShadowGenerator.ts`
- `packages/dev/core/src/Lights/Shadows/shadowGeneratorSceneComponent.ts`
- `packages/dev/core/src/Probes/reflectionProbe.ts`

Prepass, IBL, GI, postprocesses:

- `packages/dev/core/src/Rendering/prePassRenderer.ts`
- `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/prePassEffectConfiguration.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsRenderPipeline.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsVoxelRenderer.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsVoxelTracingPass.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsSpatialBlurPass.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsAccumulationPass.ts`
- `packages/dev/core/src/Rendering/IBLShadows/iblShadowsPluginMaterial.ts`
- `packages/dev/core/src/Rendering/iblCdfGenerator.ts`
- `packages/dev/core/src/Rendering/reflectiveShadowMap.ts`
- `packages/dev/core/src/Rendering/GlobalIllumination/giRSM.ts`
- `packages/dev/core/src/Rendering/GlobalIllumination/giRSMManager.ts`
- `packages/dev/core/src/PostProcesses/postProcess.ts`
- `packages/dev/core/src/PostProcesses/postProcessManager.ts`
- `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipelineManager.ts`
- `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipeline.ts`
- `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderEffect.ts`
- `packages/dev/postProcesses/src/asciiArt/asciiArtPostProcess.ts`
- `packages/dev/postProcesses/src/digitalRain/digitalRainPostProcess.ts`
- `packages/dev/postProcesses/src/edgeDetection/edgeDetectionPostProcess.ts`
