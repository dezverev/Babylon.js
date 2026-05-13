## Table of Contents

- [Source Map](#source-map)
- [Particle Systems](#particle-systems)
- [Node Particle Systems and Editor](#node-particle-systems-and-editor)
- [Emitters](#emitters)
- [Gradients and Per-Life Controls](#gradients-and-per-life-controls)
- [Solid Particle System](#solid-particle-system)
- [Sprites](#sprites)
- [Layers and Effect Layers](#layers-and-effect-layers)
- [Lens Flares](#lens-flares)
- [Postprocesses](#postprocesses)
- [Extension Package Postprocesses](#extension-package-postprocesses)

# Effects: Particles, Sprites, Layers, Lens Flares, and Postprocesses

This is a source-oriented guide to Babylon.js visual-effect systems that sit outside the regular mesh/material draw path or add a post-render composition step. It focuses on where the behavior lives in source, what the major classes own, and how the systems relate to each other.

## Source Map

| Area | Main classes | Important local source paths |
| --- | --- | --- |
| Shared particle settings | `BaseParticleSystem`, `IParticleSystem`, `Particle`, `ParticleSystemSet`, `ParticleHelper` | `packages/dev/core/src/Particles/baseParticleSystem.ts`, `packages/dev/core/src/Particles/IParticleSystem.ts`, `packages/dev/core/src/Particles/particle.ts`, `packages/dev/core/src/Particles/particleSystemSet.ts`, `packages/dev/core/src/Particles/particleHelper.ts` |
| CPU particles | `ThinParticleSystem`, `ParticleSystem`, `SubEmitter`, `Attractor`, `FlowMap` | `packages/dev/core/src/Particles/thinParticleSystem.ts`, `packages/dev/core/src/Particles/particleSystem.ts`, `packages/dev/core/src/Particles/subEmitter.ts`, `packages/dev/core/src/Particles/attractor.ts`, `packages/dev/core/src/Particles/flowMap.ts` |
| GPU particles | `GPUParticleSystem`, `WebGL2ParticleSystem`, `ComputeShaderParticleSystem`, `IGPUParticleSystemPlatform` | `packages/dev/core/src/Particles/gpuParticleSystem.ts`, `packages/dev/core/src/Particles/webgl2ParticleSystem.ts`, `packages/dev/core/src/Particles/computeShaderParticleSystem.ts`, `packages/dev/core/src/Particles/IGPUParticleSystemPlatform.ts` |
| Particle emitters | `IParticleEmitterType`, `PointParticleEmitter`, `BoxParticleEmitter`, `SphereParticleEmitter`, `HemisphericParticleEmitter`, `CylinderParticleEmitter`, `ConeParticleEmitter`, `MeshParticleEmitter`, `CustomParticleEmitter` | `packages/dev/core/src/Particles/EmitterTypes/IParticleEmitterType.ts`, `packages/dev/core/src/Particles/EmitterTypes/pointParticleEmitter.ts`, `packages/dev/core/src/Particles/EmitterTypes/boxParticleEmitter.ts`, `packages/dev/core/src/Particles/EmitterTypes/sphereParticleEmitter.ts`, `packages/dev/core/src/Particles/EmitterTypes/hemisphericParticleEmitter.ts`, `packages/dev/core/src/Particles/EmitterTypes/cylinderParticleEmitter.ts`, `packages/dev/core/src/Particles/EmitterTypes/coneParticleEmitter.ts`, `packages/dev/core/src/Particles/EmitterTypes/meshParticleEmitter.ts`, `packages/dev/core/src/Particles/EmitterTypes/customParticleEmitter.ts` |
| Node particles | `NodeParticleSystemSet`, `NodeParticleBlock`, `NodeParticleConnectionPoint`, `NodeParticleBuildState`, emitter/update/value blocks, `NodeParticleEditor` | `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.ts`, `packages/dev/core/src/Particles/Node/nodeParticleBlock.ts`, `packages/dev/core/src/Particles/Node/nodeParticleBlockConnectionPoint.ts`, `packages/dev/core/src/Particles/Node/nodeParticleBuildState.ts`, `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.helper.ts`, `packages/dev/core/src/Particles/Node/Blocks`, `packages/tools/nodeParticleEditor` |
| Solid particles and points | `SolidParticleSystem`, `SolidParticle`, `PointsCloudSystem`, `CloudPoint` | `packages/dev/core/src/Particles/solidParticleSystem.ts`, `packages/dev/core/src/Particles/solidParticle.ts`, `packages/dev/core/src/Particles/pointsCloudSystem.ts`, `packages/dev/core/src/Particles/cloudPoint.ts` |
| Sprites | `ThinSprite`, `Sprite`, `SpriteManager`, `SpriteRenderer`, `SpritePackedManager`, `SpriteMap`, `SpriteSceneComponent` | `packages/dev/core/src/Sprites/thinSprite.ts`, `packages/dev/core/src/Sprites/sprite.ts`, `packages/dev/core/src/Sprites/spriteManager.ts`, `packages/dev/core/src/Sprites/spriteRenderer.ts`, `packages/dev/core/src/Sprites/spritePackedManager.ts`, `packages/dev/core/src/Sprites/spriteMap.ts`, `packages/dev/core/src/Sprites/spriteSceneComponent.ts` |
| Layers | `Layer`, `LayerSceneComponent`, `EffectLayer`, `ThinEffectLayer`, `GlowLayer`, `HighlightLayer`, `SelectionOutlineLayer` | `packages/dev/core/src/Layers/layer.ts`, `packages/dev/core/src/Layers/layerSceneComponent.ts`, `packages/dev/core/src/Layers/effectLayer.ts`, `packages/dev/core/src/Layers/thinEffectLayer.ts`, `packages/dev/core/src/Layers/glowLayer.ts`, `packages/dev/core/src/Layers/highlightLayer.ts`, `packages/dev/core/src/Layers/selectionOutlineLayer.ts` |
| Lens flares | `LensFlareSystem`, `LensFlare`, `LensFlareSystemSceneComponent` | `packages/dev/core/src/LensFlares/lensFlareSystem.ts`, `packages/dev/core/src/LensFlares/lensFlare.ts`, `packages/dev/core/src/LensFlares/lensFlareSystemSceneComponent.ts` |
| Core postprocesses | `PostProcess`, `PostProcessManager`, individual postprocess classes, render pipelines | `packages/dev/core/src/PostProcesses/postProcess.ts`, `packages/dev/core/src/PostProcesses/postProcessManager.ts`, `packages/dev/core/src/PostProcesses`, `packages/dev/core/src/PostProcesses/RenderPipeline` |
| Extra postprocess package | `AsciiArtPostProcess`, `DigitalRainPostProcess`, `EdgeDetectionPostProcess` | `packages/dev/postProcesses/src/asciiArt/asciiArtPostProcess.ts`, `packages/dev/postProcesses/src/digitalRain/digitalRainPostProcess.ts`, `packages/dev/postProcesses/src/edgeDetection/edgeDetectionPostProcess.ts` |

The public barrel files also matter when tracing exports: `packages/dev/core/src/Particles/index.ts`, `packages/dev/core/src/Sprites/index.ts`, `packages/dev/core/src/Layers/index.ts`, `packages/dev/core/src/LensFlares/index.ts`, `packages/dev/core/src/PostProcesses/index.ts`, and `packages/dev/postProcesses/src/index.ts`.

## Particle Systems

`BaseParticleSystem` in `packages/dev/core/src/Particles/baseParticleSystem.ts` holds the common data model for both CPU and GPU particle systems. It owns the emitter reference, particle texture, emit rate, manual emit count, blend mode constants, target stop duration, start delay, prewarm settings, sprite-sheet settings, noise texture/strength, clip planes, image processing configuration, billboard mode, and the gradient arrays. It also exposes emitter factory helpers such as `createPointEmitter`, `createSphereEmitter`, `createCylinderEmitter`, `createConeEmitter`, `createBoxEmitter`, and `createMeshEmitter`.

`ThinParticleSystem` in `packages/dev/core/src/Particles/thinParticleSystem.ts` is the CPU simulation core. It stores live `Particle` objects, allocates vertex/index buffers for quads, runs creation/update queues, applies CPU-side gradients, and renders particles through the particle shader. It is the right layer to inspect for per-particle behavior such as `updateFunction`, custom start position/direction functions, noise, attractors, local-space simulation, sprite cell animation, and per-frame `animate`/`render` flow.

`ParticleSystem` in `packages/dev/core/src/Particles/particleSystem.ts` extends `ThinParticleSystem` with scene-facing behavior: billboard constants, sub-emitters, parse/serialize/clone helpers, and automatic start behavior after parsing unless `preventAutoStart` is set. `SubEmitter` lives in `packages/dev/core/src/Particles/subEmitter.ts` and lets one particle system spawn another system when particles attach, end, or die.

`GPUParticleSystem` in `packages/dev/core/src/Particles/gpuParticleSystem.ts` keeps the same high-level particle-system shape but moves simulation state into GPU buffers and gradient textures. The backend is abstracted through `IGPUParticleSystemPlatform` in `packages/dev/core/src/Particles/IGPUParticleSystemPlatform.ts`: `WebGL2ParticleSystem` uses the WebGL2 path in `packages/dev/core/src/Particles/webgl2ParticleSystem.ts`, while `ComputeShaderParticleSystem` uses the WebGPU compute path in `packages/dev/core/src/Particles/computeShaderParticleSystem.ts`. GPU particles are best for high counts with shader-friendly behavior. They are not a drop-in replacement for CPU particles when the effect depends on arbitrary JavaScript per-particle update logic.

`ParticleHelper` and `ParticleSystemSet` are convenience and serialization layers. `ParticleHelper.CreateDefault`, `CreateAsync`, `ParseFromFileAsync`, and `ParseFromSnippetAsync` are in `packages/dev/core/src/Particles/particleHelper.ts`; `ParticleSystemSet.Parse` chooses CPU or GPU systems from serialized data in `packages/dev/core/src/Particles/particleSystemSet.ts`.

## Node Particle Systems and Editor

Node particles are the graph-authored CPU particle path. The runtime surface lives in `packages/dev/core/src/Particles/Node`, while the visual authoring UI lives in `packages/tools/nodeParticleEditor`. The important boundary is that `NodeParticleEditor` is a React graph editor over real runtime objects; the reusable particle authoring API is `NodeParticleSystemSet` and its `NodeParticleBlock` subclasses.

The core runtime flow is:

1. A `NodeParticleSystemSet` owns root `SystemBlock`s, attached blocks, and optional editor layout metadata.
2. Blocks connect through typed `NodeParticleConnectionPoint`s.
3. `CreateParticleBlock` creates the underlying `ParticleSystem`.
4. Shape blocks such as `BoxShapeBlock`, `SphereShapeBlock`, `ConeShapeBlock`, `CylinderShapeBlock`, `PointShapeBlock`, and `MeshShapeBlock` install creation-time position and direction logic.
5. Update blocks such as `UpdatePositionBlock`, `UpdateColorBlock`, `UpdateDirectionBlock`, `UpdateSizeBlock`, `UpdateNoiseBlock`, `UpdateFlowMapBlock`, and `UpdateAttractorBlock` append CPU update queue work.
6. `SystemBlock.createSystem` applies runtime system settings and returns a built `ParticleSystem`.

The graph still builds into Babylon's CPU `ParticleSystem`; it is not a GPU particle shader graph. That makes it valuable for authoring richer procedural effects, but reviewers should reason about it with the same CPU particle constraints: JavaScript update queues, texture readback for noise/flow features, system disposal, and per-particle allocation risk.

The editor contributes palette/category definitions, graph layout, property panels, undo/redo, serialization, snippets, frames, and preview. Programmatic generation should prefer constructing real block instances and calling `connectTo`, then validating with `NodeParticleSystemSet.buildAsync(scene)`, instead of writing raw JSON first. Detailed notes are in `../../node-particle-editor-docs/README.md`.

## Emitters

Emitter types implement `IParticleEmitterType` from `packages/dev/core/src/Particles/EmitterTypes/IParticleEmitterType.ts`. The interface is important because it spans both simulation and shader setup: emitters provide `startPositionFunction`, `startDirectionFunction`, `applyToShader`, `buildUniformLayout`, `getEffectDefines`, cloning, serialization, and parsing.

The built-in emitter classes map to common spawn volumes:

| Emitter | Source path | Notes |
| --- | --- | --- |
| Point | `packages/dev/core/src/Particles/EmitterTypes/pointParticleEmitter.ts` | Emits from the emitter position with randomized direction between `direction1` and `direction2`. |
| Box | `packages/dev/core/src/Particles/EmitterTypes/boxParticleEmitter.ts` | Emits inside `minEmitBox`/`maxEmitBox`. |
| Sphere and directed sphere | `packages/dev/core/src/Particles/EmitterTypes/sphereParticleEmitter.ts` | Emits on/inside a sphere; directed variant constrains direction. |
| Hemispheric | `packages/dev/core/src/Particles/EmitterTypes/hemisphericParticleEmitter.ts` | Emits across a hemisphere-like radius. |
| Cylinder and directed cylinder | `packages/dev/core/src/Particles/EmitterTypes/cylinderParticleEmitter.ts` | Emits inside a cylinder with radius, height, radius range, and direction randomization. |
| Cone and directed cone | `packages/dev/core/src/Particles/EmitterTypes/coneParticleEmitter.ts` | Emits from cone volume parameters, with optional directed ranges. |
| Mesh | `packages/dev/core/src/Particles/EmitterTypes/meshParticleEmitter.ts` | Samples mesh surface data for particle origins and direction information. |
| Custom | `packages/dev/core/src/Particles/EmitterTypes/customParticleEmitter.ts` | Uses user-provided generator functions for position, destination, or direction. |

Node particles expose the same emitter concepts as graph blocks. Source blocks such as `CreateParticleBlock`, `PointShapeBlock`, `MeshShapeBlock`, `SphereShapeBlock`, `UpdatePositionBlock`, `UpdateColorBlock`, `UpdateFlowMapBlock`, and `UpdateSpriteCellIndexBlock` are useful entry points when tracing graph-authored particle behavior.

## Gradients and Per-Life Controls

Particle gradients are stored on `BaseParticleSystem` as sorted arrays of `ColorGradient`, `Color3Gradient`, and `FactorGradient` values. The main accessors are `getColorGradients`, `getSizeGradients`, `getLifeTimeGradients`, `getAngularSpeedGradients`, `getVelocityGradients`, `getLimitVelocityGradients`, `getDragGradients`, `getStartSizeGradients`, and `getEmitRateGradients`.

The CPU implementation in `ThinParticleSystem` supports the broadest gradient set:

- `addColorGradient` and `removeColorGradient`
- `addSizeGradient`, `addStartSizeGradient`, and related removers
- `addLifeTimeGradient`, `addAngularSpeedGradient`, `addVelocityGradient`, `addLimitVelocityGradient`, and `addDragGradient`
- `addColorRemapGradient` and `addAlphaRemapGradient`
- `addRampGradient` for color-ramp remapping
- `addEmitRateGradient` on the base class, which is meaningful when the system has a `targetStopDuration`

The GPU implementation supports shader/texture-friendly gradients such as color, size, angular speed, velocity, limit velocity, drag, start size, and lifetime. `GPUParticleSystem` explicitly no-ops ramp, color remap, and alpha remap gradients in `packages/dev/core/src/Particles/gpuParticleSystem.ts`, so effects relying on those CPU remap paths should stay on `ParticleSystem`.

Gradients with two values, such as `factor`/`factor2` or `color1`/`color2`, define a range and let the system randomize per particle at that gradient point. Emit-rate and start-size gradients are timeline-relative controls and depend on the system duration model rather than on a single particle's normalized age.

## Solid Particle System

`SolidParticleSystem` in `packages/dev/core/src/Particles/solidParticleSystem.ts` is not a billboard-particle renderer. It batches real mesh geometry into one managed mesh and tracks each logical `SolidParticle` from `packages/dev/core/src/Particles/solidParticle.ts`.

The core flow is:

1. Add geometry with `addShape`, `digest`, or `insertParticlesFromArray`.
2. Call `buildMesh` to create/update the backing mesh.
3. Override particle hooks such as `initParticles`, `updateParticle`, `updateParticleVertex`, `beforeUpdateParticles`, and `afterUpdateParticles`.
4. Call `setParticles` each frame or use `start` to register the update loop.

SPS is source-level useful when an effect needs many mesh-like pieces with per-particle transforms, colors, UVs, vertices, picking, submeshes, or multimaterials. Important toggles include `computeParticleRotation`, `computeParticleColor`, `computeParticleTexture`, `computeParticleVertex`, `computeBoundingBox`, `depthSortParticles`, `autoUpdateSubMeshes`, and `setMultiMaterial`. Picking helpers include `pickedParticle`, `getParticleById`, and `getParticlesByShapeId`.

`PointsCloudSystem` and `CloudPoint` live in `packages/dev/core/src/Particles/pointsCloudSystem.ts` and `packages/dev/core/src/Particles/cloudPoint.ts`; they are adjacent to SPS for point-cloud style geometry effects rather than sprite particles.

## Sprites

Sprites are camera-facing 2D elements managed separately from mesh particles. The minimal data object is `ThinSprite` in `packages/dev/core/src/Sprites/thinSprite.ts`; it holds position, color, width/height/angle, cell index/reference, and sprite-sheet animation state. `Sprite` in `packages/dev/core/src/Sprites/sprite.ts` adds scene integration, animation support, actions, serialization, and disposal.

`SpriteManager` in `packages/dev/core/src/Sprites/spriteManager.ts` owns a sprite texture atlas, capacity, layer mask, blend/depth/fog flags, picking helpers, parse/serialize helpers, and the list of `Sprite` instances. It delegates actual drawing to `SpriteRenderer` in `packages/dev/core/src/Sprites/spriteRenderer.ts`, which builds the GPU buffers and shader defines for alpha test, fog, logarithmic depth, pixel-perfect rendering, and packed sprite metadata.

Two specialized sprite paths are worth tracking:

- `SpritePackedManager` in `packages/dev/core/src/Sprites/spritePackedManager.ts` handles packed sprite sheets and atlas frame metadata.
- `SpriteMap` in `packages/dev/core/src/Sprites/spriteMap.ts` renders atlas/tile-map data through textures and an output plane, with tile changes, animation-map data, and mouse/tile lookup helpers.

Scene-level picking and pointer behavior is wired through `SpriteSceneComponent` in `packages/dev/core/src/Sprites/spriteSceneComponent.ts`, which extends `Scene` with sprite picking, multi-picking, pointer-over/out tracking, and action triggers.

## Layers and Effect Layers

`Layer` in `packages/dev/core/src/Layers/layer.ts` is the simple screen-aligned layer primitive. It draws a texture and color either as a background or foreground, can alpha test, filters by `layerMask`, can target specific `renderTargetTextures`, and controls whether it participates before/after postprocessing through `applyPostProcess`. The scene hooks are in `LayerSceneComponent` at `packages/dev/core/src/Layers/layerSceneComponent.ts`.

`EffectLayer` in `packages/dev/core/src/Layers/effectLayer.ts` and `ThinEffectLayer` in `packages/dev/core/src/Layers/thinEffectLayer.ts` are the shared infrastructure for mesh-derived screen effects. They render selected meshes or mesh materials into an internal render target, run postprocess-like blur/merge work, and compose the result back onto the main frame. Key source concepts include `neutralColor`, `mainTexture`, `setMaterialForRendering`, `getEffectIntensity`, `setEffectIntensity`, camera/rendering-group filtering, `isLayerReady`, `shouldRender`, and `compose`.

The concrete effect layers are:

| Layer | Source path | Main behavior |
| --- | --- | --- |
| Glow layer | `packages/dev/core/src/Layers/glowLayer.ts`, thin core in `packages/dev/core/src/Layers/thinGlowLayer.ts` | Blurs emissive contribution and merges it with an intensity. Supports included-only/excluded meshes, custom emissive color/texture selectors, and using a mesh's own material. |
| Highlight layer | `packages/dev/core/src/Layers/highlightLayer.ts`, thin core in `packages/dev/core/src/Layers/thinHighlightLayer.ts` | Stencil-oriented highlight/glow with inner and outer glow controls, horizontal/vertical blur sizes, add/remove mesh APIs, and excluded meshes. |
| Selection outline layer | `packages/dev/core/src/Layers/selectionOutlineLayer.ts`, thin core in `packages/dev/core/src/Layers/thinSelectionOutlineLayer.ts` | Draws selected meshes or groups with outline color/thickness and occlusion controls. The thin implementation manages selection IDs for meshes, instances, and thin instances. |

`EffectLayerSceneComponent` in `packages/dev/core/src/Layers/effectLayerSceneComponent.ts` owns serialization and scene integration for effect layers.

## Lens Flares

Lens flares live under `packages/dev/core/src/LensFlares`. `LensFlareSystem` in `lensFlareSystem.ts` owns the emitter, viewport-space position computation, visibility checks, border-limit fading, shader resources, and the list of `LensFlare` entries. `LensFlare` in `lensFlare.ts` is the element data: size, position along the flare line, color, texture, and alpha mode.

The scene component in `packages/dev/core/src/LensFlares/lensFlareSystemSceneComponent.ts` registers the render step and handles parse/serialize behavior. The source-level behavior to inspect for rendering is `LensFlareSystem.render`: it projects the emitter, checks whether the emitter is visible to the camera, computes intensity from distance to the viewport border, then draws each flare quad with its own texture/color.

## Postprocesses

`PostProcess` in `packages/dev/core/src/PostProcesses/postProcess.ts` is the base class for camera or engine attached full-screen effects. It owns the fragment shader/effect wrapper, input/output render target wrappers, sampling mode, alpha mode, samples, reusable behavior, observables/callbacks (`onActivate`, `onApply`, `onBeforeRender`, `onAfterRender`, `onSizeChanged`), `shareOutputWith`, `useOwnOutput`, `updateEffect`, `activate`, `apply`, `setPrePassRenderer`, and serialization/clone support.

`PostProcessManager` in `packages/dev/core/src/PostProcesses/postProcessManager.ts` runs the chain: it prepares the frame, activates postprocess render targets, calls direct render when needed, and finalizes the output back to the target framebuffer. Render-pipeline composition is under `packages/dev/core/src/PostProcesses/RenderPipeline`, especially `postProcessRenderPipeline.ts`, `postProcessRenderEffect.ts`, and `postProcessRenderPipelineManager.ts`.

Core single-purpose postprocess classes live directly in `packages/dev/core/src/PostProcesses`. Important examples include:

- Color and image operations: `blackAndWhitePostProcess.ts`, `colorCorrectionPostProcess.ts`, `imageProcessingPostProcess.ts`, `tonemapPostProcess.ts`, `grainPostProcess.ts`, `sharpenPostProcess.ts`
- Sampling and convolution: `blurPostProcess.ts`, `convolutionPostProcess.ts`, `filterPostProcess.ts`, `passPostProcess.ts`, `displayPassPostProcess.ts`
- Camera/lens effects: `chromaticAberrationPostProcess.ts`, `circleOfConfusionPostProcess.ts`, `depthOfFieldBlurPostProcess.ts`, `depthOfFieldMergePostProcess.ts`, `depthOfFieldEffect.ts`
- Bloom: `extractHighlightsPostProcess.ts`, `bloomMergePostProcess.ts`, `bloomEffect.ts`
- Anti-aliasing and geometry-aware effects: `fxaaPostProcess.ts`, `motionBlurPostProcess.ts`, `screenSpaceReflectionPostProcess.ts`, `screenSpaceCurvaturePostProcess.ts`
- Other render effects: `refractionPostProcess.ts`, `subSurfaceScatteringPostProcess.ts`, `volumetricLightScatteringPostProcess.ts`, `vrDistortionCorrectionPostProcess.ts`, `vrMultiviewToSingleviewPostProcess.ts`, `stereoscopicInterlacePostProcess.ts`

Many newer effects also have `thin*` implementations in the same folder, such as `thinBloomEffect.ts`, `thinDepthOfFieldEffect.ts`, `thinImageProcessingPostProcess.ts`, `thinTAAPostProcess.ts`, `thinSSRPostProcess.ts`, and the `thinSSAO2*` files. These classes use `EffectWrapper` directly and are reused by higher-level `PostProcess` classes or render pipelines.

Render pipelines combine several postprocesses and manage camera attachment:

| Pipeline | Source path | Effect family |
| --- | --- | --- |
| Default rendering pipeline | `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.ts` | Bloom, depth of field, FXAA, image processing, glow layer, chromatic aberration, grain, sharpening. |
| Standard rendering pipeline | `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/standardRenderingPipeline.ts` | Legacy-style HDR, bloom, lens flare, volumetric light scattering, motion blur, depth of field, FXAA, SSR. |
| Lens rendering pipeline | `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/lensRenderingPipeline.ts` | Lens distortion, chromatic aberration, highlights, depth of field, grain. |
| SSAO/SSAO2 pipelines | `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/ssaoRenderingPipeline.ts`, `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/ssao2RenderingPipeline.ts`, `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/thinSSAO2RenderingPipeline.ts` | Ambient occlusion passes, bilateral blur, combine stage. |
| SSR pipeline | `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/ssrRenderingPipeline.ts`, `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/thinSSRRenderingPipeline.ts` | Screen-space ray marching, optional blur, environment fallback, backface depth support. |
| TAA pipeline | `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/taaRenderingPipeline.ts`, `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/taaMaterialManager.ts` | Temporal accumulation, jitter, material integration, history clamp/reprojection options. |

## Extension Package Postprocesses

`packages/dev/postProcesses/src` is a separate package-level source tree that exports extra postprocesses through `packages/dev/postProcesses/src/index.ts`. It contains:

- `AsciiArtPostProcess` and `AsciiArtFontTexture` in `packages/dev/postProcesses/src/asciiArt/asciiArtPostProcess.ts`
- `DigitalRainPostProcess` and `DigitalRainFontTexture` in `packages/dev/postProcesses/src/digitalRain/digitalRainPostProcess.ts`
- `EdgeDetectionPostProcess` in `packages/dev/postProcesses/src/edgeDetection/edgeDetectionPostProcess.ts`

Each folder includes its fragment shader (`asciiart.fragment.fx`, `digitalrain.fragment.fx`, or `edgeDetection.fragment.fx`) and an `index.ts`. The `legacy` folder contains compatibility reexports for older import paths.
