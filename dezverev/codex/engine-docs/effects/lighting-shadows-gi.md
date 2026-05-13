## Table of Contents

- [Source Map](#source-map)
- [Light Base Model](#light-base-model)
- [Light Types](#light-types)
- [Specialized Lighting Helpers](#specialized-lighting-helpers)
- [Shadow Generation](#shadow-generation)
- [Depth, Geometry Buffer, and Prepass Data](#depth-geometry-buffer-and-prepass-data)
- [Reflection Probes](#reflection-probes)
- [Prepass Effects](#prepass-effects)
- [IBL Shadows](#ibl-shadows)
- [Reflective Shadow Map Global Illumination](#reflective-shadow-map-global-illumination)
- [Choosing the Source Path](#choosing-the-source-path)

# Effects: Lighting, Shadows, Reflection Probes, Prepass, IBL, and GI

This guide tracks the source files behind Babylon.js lighting effects: direct lights, shadow maps, reflection probes, prepass-backed screen effects, image-based lighting support, and reflective-shadow-map global illumination.

## Source Map

| Area | Main classes | Important local source paths |
| --- | --- | --- |
| Light base | `Light`, `ShadowLight`, `LightConstants` | `packages/dev/core/src/Lights/light.ts`, `packages/dev/core/src/Lights/shadowLight.ts`, `packages/dev/core/src/Lights/lightConstants.ts` |
| Light implementations | `DirectionalLight`, `PointLight`, `SpotLight`, `HemisphericLight`, `AreaLight`, `RectAreaLight` | `packages/dev/core/src/Lights/directionalLight.ts`, `packages/dev/core/src/Lights/pointLight.ts`, `packages/dev/core/src/Lights/spotLight.ts`, `packages/dev/core/src/Lights/hemisphericLight.ts`, `packages/dev/core/src/Lights/areaLight.ts`, `packages/dev/core/src/Lights/rectAreaLight.ts` |
| Light helpers | `ClusteredLightContainer`, `ClusteredLightingSceneComponent`, `LightingVolume`, IES/LTC helpers | `packages/dev/core/src/Lights/Clustered/clusteredLightContainer.ts`, `packages/dev/core/src/Lights/Clustered/clusteredLightingSceneComponent.ts`, `packages/dev/core/src/Lights/lightingVolume.ts`, `packages/dev/core/src/Lights/IES/iesLoader.ts`, `packages/dev/core/src/Lights/LTC/ltcTextureTool.ts` |
| Shadows | `ShadowGenerator`, `CascadedShadowGenerator`, `ShadowGeneratorSceneComponent` | `packages/dev/core/src/Lights/Shadows/shadowGenerator.ts`, `packages/dev/core/src/Lights/Shadows/cascadedShadowGenerator.ts`, `packages/dev/core/src/Lights/Shadows/shadowGeneratorSceneComponent.ts` |
| Depth and G-buffer | `DepthRenderer`, `GeometryBufferRenderer` | `packages/dev/core/src/Rendering/depthRenderer.ts`, `packages/dev/core/src/Rendering/geometryBufferRenderer.ts` |
| Prepass | `PrePassRenderer`, `PrePassRendererSceneComponent`, `PrePassEffectConfiguration` | `packages/dev/core/src/Rendering/prePassRenderer.ts`, `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`, `packages/dev/core/src/Rendering/prePassEffectConfiguration.ts` |
| Prepass effect configs | `SubSurfaceConfiguration`, `SSAO2Configuration`, `ScreenSpaceReflectionsConfiguration`, `ScreenSpaceReflections2Configuration`, `MotionBlurConfiguration` | `packages/dev/core/src/Rendering/subSurfaceConfiguration.ts`, `packages/dev/core/src/Rendering/ssao2Configuration.ts`, `packages/dev/core/src/Rendering/screenSpaceReflectionsConfiguration.ts`, `packages/dev/core/src/Rendering/screenSpaceReflections2Configuration.ts`, `packages/dev/core/src/Rendering/motionBlurConfiguration.ts` |
| Reflection probes | `ReflectionProbe` | `packages/dev/core/src/Probes/reflectionProbe.ts` |
| IBL support | `IblCdfGenerator`, `IblCdfGeneratorSceneComponent` | `packages/dev/core/src/Rendering/iblCdfGenerator.ts`, `packages/dev/core/src/Rendering/iblCdfGeneratorSceneComponent.ts` |
| IBL shadows | `IblShadowsRenderPipeline`, voxel/tracing/blur/accumulation passes, material plugin | `packages/dev/core/src/Rendering/IBLShadows/iblShadowsRenderPipeline.ts`, `packages/dev/core/src/Rendering/IBLShadows/iblShadowsVoxelRenderer.ts`, `packages/dev/core/src/Rendering/IBLShadows/iblShadowsVoxelTracingPass.ts`, `packages/dev/core/src/Rendering/IBLShadows/iblShadowsSpatialBlurPass.ts`, `packages/dev/core/src/Rendering/IBLShadows/iblShadowsAccumulationPass.ts`, `packages/dev/core/src/Rendering/IBLShadows/iblShadowsPluginMaterial.ts` |
| RSM GI | `ReflectiveShadowMap`, `RSMCreatePluginMaterial`, `GIRSM`, `GIRSMManager`, `GIRSMRenderPluginMaterial` | `packages/dev/core/src/Rendering/reflectiveShadowMap.ts`, `packages/dev/core/src/Rendering/GlobalIllumination/giRSM.ts`, `packages/dev/core/src/Rendering/GlobalIllumination/giRSMManager.ts` |

The relevant exports are collected by `packages/dev/core/src/Lights/index.ts`, `packages/dev/core/src/Rendering/index.ts`, `packages/dev/core/src/Rendering/GlobalIllumination/index.ts`, and `packages/dev/core/src/Probes/index.ts`.

## Light Base Model

`Light` in `packages/dev/core/src/Lights/light.ts` is the shared scene node for direct lighting. It owns common light properties such as `diffuse`, `specular`, `intensity`, `intensityMode`, `range`, `radius`, `renderPriority`, `shadowEnabled`, lightmap mode, inclusion/exclusion lists, and layer-mask filtering. It also maintains the per-camera shadow-generator map and the uniform buffer used when binding a light to a material effect.

`ShadowLight` in `packages/dev/core/src/Lights/shadowLight.ts` is the base for shadow-capable positioned/directed lights. It adds `position`, `direction`, `shadowMinZ`, `shadowMaxZ`, transformed position/direction helpers, `customProjectionMatrixBuilder`, depth min/max helpers, and projection-matrix computation hooks used by the shadow generator.

`LightConstants` in `packages/dev/core/src/Lights/lightConstants.ts` centralizes IDs and mode values. The concrete classes return type IDs so shader defines and serialization can distinguish hemispheric, point, spot, directional, and rectangular area lights.

## Light Types

| Light | Source path | Source-level behavior |
| --- | --- | --- |
| `HemisphericLight` | `packages/dev/core/src/Lights/hemisphericLight.ts` | Directional ambient-style light. It has `groundColor`, does not cast shadows, and binds normalized direction plus ground color. |
| `DirectionalLight` | `packages/dev/core/src/Lights/directionalLight.ts` | Infinite-direction light. It extends `ShadowLight` and owns orthographic shadow projection controls such as `shadowFrustumSize`, `shadowOrthoScale`, and explicit ortho bounds. |
| `PointLight` | `packages/dev/core/src/Lights/pointLight.ts` | Omnidirectional positioned light. It can require cube shadow rendering and exposes `shadowAngle` for shadow projection. |
| `SpotLight` | `packages/dev/core/src/Lights/spotLight.ts` | Positioned cone light with `angle`, `innerAngle`, `exponent`, optional IES profile texture, optional projection texture, and `shadowAngleScale` for shadow-only cone widening. |
| `AreaLight` | `packages/dev/core/src/Lights/areaLight.ts` | Abstract base for area lights. It prepares LTC textures on the scene and binds them to effects. |
| `RectAreaLight` | `packages/dev/core/src/Lights/rectAreaLight.ts` | Rectangular area light with `width`, `height`, transform-aware area vectors, and optional preprocessed emission texture. |

Spot-light projection textures are implemented directly in `spotLight.ts`: the class tracks projection near/far, up direction, light-space projection matrix, and texture readiness. IES profile data is loaded by `LoadIESData` in `packages/dev/core/src/Lights/IES/iesLoader.ts`, which turns an IES byte array into texture data used by spot lights.

## Specialized Lighting Helpers

`ClusteredLightContainer` in `packages/dev/core/src/Lights/Clustered/clusteredLightContainer.ts` batches supported lights into clustered/tiled data for shader consumption. It supports point, spot, directional, hemispheric, and rectangular area light data, but rejects unsupported combinations such as child lights with active shadows, projection textures, or IES profiles. The associated scene component is `packages/dev/core/src/Lights/Clustered/clusteredLightingSceneComponent.ts`.

`LightingVolume` in `packages/dev/core/src/Lights/lightingVolume.ts` builds a mesh/compute resource around a `ShadowGenerator`, with tessellation and update frequency controls. It is an effects helper rather than a general light type: it depends on shadow data and can update or dispose its backing resources independently.

Rectangular area lights depend on LTC data decoded by `packages/dev/core/src/Lights/LTC/ltcTextureTool.ts`; `AreaLight` creates two scene-level LTC raw textures and binds them during light transfer.

## Shadow Generation

`ShadowGenerator` in `packages/dev/core/src/Lights/Shadows/shadowGenerator.ts` owns the standard shadow-map pipeline. It creates and manages the shadow render target, render list, transform matrices, effect defines, custom shader options, and light binding. The public surface includes `addShadowCaster`, `removeShadowCaster`, `getShadowMap`, `getShadowMapForRendering`, `forceCompilation`, `isReady`, `prepareDefines`, `bindShadowLight`, `getTransformMatrix`, `recreateShadowMap`, `dispose`, and serialization.

The main quality and behavior knobs in `ShadowGenerator` are:

- Bias controls: `bias`, `normalBias`, and `depthScale`
- Filtering modes: `filter`, `usePoissonSampling`, `useExponentialShadowMap`, `useBlurExponentialShadowMap`, `useCloseExponentialShadowMap`, `useBlurCloseExponentialShadowMap`, `usePercentageCloserFiltering`, and `useContactHardeningShadow`
- Blur controls: `blurBoxOffset`, `blurScale`, `blurKernel`, and `useKernelBlur`
- PCF/contact controls: `filteringQuality` and `contactHardeningLightSizeUVRatio`
- Blending controls: `darkness`, `transparencyShadow`, `enableSoftTransparentShadow`, and `useOpacityTextureForTransparentShadow`
- Render-target controls: `mapSize`, `useFloat32TextureType`, `useRedTextureFormat`, and optional camera binding

`CascadedShadowGenerator` in `packages/dev/core/src/Lights/Shadows/cascadedShadowGenerator.ts` extends `ShadowGenerator` for directional lights. It splits the camera frustum into cascades and exposes `numCascades`, `lambda`, `cascadeBlendPercentage`, `stabilizeCascades`, `depthClamp`, `debug`, `autoCalcDepthBounds`, `autoCalcDepthBoundsRefreshRate`, `setMinMaxDistance`, and accessors for cascade view/projection/transform matrices. Use this source path when tracing large outdoor directional shadows.

`ShadowGeneratorSceneComponent` in `packages/dev/core/src/Lights/Shadows/shadowGeneratorSceneComponent.ts` handles scene serialization, rebuild, asset-container integration, and disposal for shadow generators.

## Depth, Geometry Buffer, and Prepass Data

`DepthRenderer` in `packages/dev/core/src/Rendering/depthRenderer.ts` produces a depth render target for camera or effect consumers. It supports alpha-blended depth, material overrides through `setMaterialForRendering`, `useOnlyInActiveCamera`, `isReady`, `getDepthMap`, and disposal. Shadow maps are separate, but many screen effects need a depth texture with similar scene filtering concerns.

`GeometryBufferRenderer` in `packages/dev/core/src/Rendering/geometryBufferRenderer.ts` creates a G-buffer MRT. It can enable depth, normal, position, velocity, linear velocity, reflectivity, screenspace depth, and irradiance outputs. It can link with `PrePassRenderer` through `_linkPrePassRenderer`, expose texture indexes with `getTextureIndex`, and return the MRT with `getGBuffer`. SSR, SSAO, motion vectors, and IBL-shadow paths all use this kind of geometry data.

The prepass texture type constants are in `packages/dev/core/src/Engines/constants.ts`: irradiance, position, velocity, reflectivity, color, depth, normal, albedo sqrt, world normal, local position, screenspace depth, linear velocity, albedo, normalized view depth, and irradiance.

## Reflection Probes

`ReflectionProbe` in `packages/dev/core/src/Probes/reflectionProbe.ts` renders a cube map from a point in the scene. The file augments `Scene` with `reflectionProbes`, `addReflectionProbe`, and `removeReflectionProbe`. A probe owns a cube `RenderTargetTexture`, render list, samples, refresh rate, position, optional attached mesh, and serialization/parsing.

Important entry points:

- Constructor: `new ReflectionProbe(name, renderTargetSize, scene, generateMipMaps, useFloat, linearSpace)`
- `cubeTexture`: the render target texture used by reflective materials
- `renderList`: the meshes rendered into the probe
- `attachToMesh`: moves the probe center with a mesh
- `samples` and `refreshRate`: quality and update cadence
- `serialize` and `Parse`: persistence path

Reflection probes are local environment captures. They complement direct lights and can also act as environment fallbacks for screen-space reflection code paths.

## Prepass Effects

`PrePassRenderer` in `packages/dev/core/src/Rendering/prePassRenderer.ts` renders selected scene data into an MRT before the main material pass and exposes it to downstream effects. `PrePassRendererSceneComponent` in `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts` adds `scene.enablePrePassRenderer()`, `scene.disablePrePassRenderer()`, and `scene.prePassRenderer`. The scene component also declares `RenderTargetTexture.noPrePassRenderer` for render targets that must opt out.

`PrePassEffectConfiguration` in `packages/dev/core/src/Rendering/prePassEffectConfiguration.ts` is the contract for effects that require prepass attachments. It includes a `name`, `texturesRequired`, `enabled`, optional `postProcess`, optional image-processing requirement, optional clear color, optional disposal, and optional `createPostProcess`.

Built-in configurations are small but important:

| Configuration | Source path | Required prepass data |
| --- | --- | --- |
| `SubSurfaceConfiguration` | `packages/dev/core/src/Rendering/subSurfaceConfiguration.ts` | Depth, albedo sqrt, color, and legacy irradiance, plus diffusion profiles and a subsurface scattering postprocess. |
| `SSAO2Configuration` | `packages/dev/core/src/Rendering/ssao2Configuration.ts` | Normal and depth. |
| `ScreenSpaceReflectionsConfiguration` | `packages/dev/core/src/Rendering/screenSpaceReflectionsConfiguration.ts` | Normal, reflectivity, and position. |
| `ScreenSpaceReflections2Configuration` | `packages/dev/core/src/Rendering/screenSpaceReflections2Configuration.ts` | Normal, reflectivity, and either depth or screenspace depth. |
| `MotionBlurConfiguration` | `packages/dev/core/src/Rendering/motionBlurConfiguration.ts` | Velocity. |

`PostProcess.setPrePassRenderer` in `packages/dev/core/src/PostProcesses/postProcess.ts` is the postprocess-side hook that lets a postprocess bind to a prepass renderer through its effect configuration.

## IBL Shadows

IBL shadowing is centered on `IblShadowsRenderPipeline` in `packages/dev/core/src/Rendering/IBLShadows/iblShadowsRenderPipeline.ts`. The pipeline voxelizes selected shadow-casting meshes, traces image-based shadowing, spatially blurs it, accumulates over time, and applies the result through `IBLShadowsPluginMaterial` in `packages/dev/core/src/Rendering/IBLShadows/iblShadowsPluginMaterial.ts`.

The pipeline's internal passes are split by file:

- Voxelization: `_IblShadowsVoxelRenderer` in `packages/dev/core/src/Rendering/IBLShadows/iblShadowsVoxelRenderer.ts`
- Voxel and screen-space tracing: `_IblShadowsVoxelTracingPass` in `packages/dev/core/src/Rendering/IBLShadows/iblShadowsVoxelTracingPass.ts`
- Spatial blur: `_IblShadowsSpatialBlurPass` in `packages/dev/core/src/Rendering/IBLShadows/iblShadowsSpatialBlurPass.ts`
- Temporal accumulation: `_IblShadowsAccumulationPass` in `packages/dev/core/src/Rendering/IBLShadows/iblShadowsAccumulationPass.ts`

The public surface on `IblShadowsRenderPipeline` is the main source to inspect for usage. It includes shadow opacity, colored shadows, render-size factor, voxel-vs-screen-space opacity, screen-space sample count/stride/distance/thickness, voxel resolution exponent, sample directions, shadow remanence, environment rotation, debug pass toggles, `addShadowCastingMesh`, `removeShadowCastingMesh`, `clearShadowCastingMeshes`, `addShadowReceivingMaterial`, `removeShadowReceivingMaterial`, `clearShadowReceivingMaterials`, `updateSceneBounds`, `updateVoxelization`, `resetAccumulation`, and `toggleShadow`.

`IblCdfGenerator` in `packages/dev/core/src/Rendering/iblCdfGenerator.ts` supports image-based-light sampling by building CDF/ICDF textures from an IBL source texture. It exposes `iblSource`, `getIcdfTexture`, `renderWhenReady`, `findDominantDirection`, debug-display helpers, and generated/changed observables. The scene component is `packages/dev/core/src/Rendering/iblCdfGeneratorSceneComponent.ts`.

## Reflective Shadow Map Global Illumination

Reflective-shadow-map GI has two layers.

`ReflectiveShadowMap` in `packages/dev/core/src/Rendering/reflectiveShadowMap.ts` renders light-space position, world normal, and flux textures for a `DirectionalLight` or `SpotLight`. It exposes `positionWorldTexture`, `normalWorldTexture`, `fluxTexture`, `renderList`, `lightTransformationMatrix`, `setTextureDimensions`, `addMesh`, `updateLightParameters`, GPU counters, and disposal. The same file contains `RSMCreatePluginMaterial`, a material plugin that writes RSM-specific data during the RSM pass.

`GIRSM` in `packages/dev/core/src/Rendering/GlobalIllumination/giRSM.ts` stores GI sampling parameters for one RSM: `numSamples`, `radius`, `intensity`, `edgeArtifactCorrection`, `rotateSample`, `noiseFactor`, and `useFullTexture`.

`GIRSMManager` in `packages/dev/core/src/Rendering/GlobalIllumination/giRSMManager.ts` combines one or more `GIRSM` instances into a screen-space GI contribution. It requires geometry-buffer data, creates GI postprocesses, can blur or quality-blur the result, can use quality upsampling, can show only GI for debugging, can choose texture dimensions/type, and installs `GIRSMRenderPluginMaterial` on target materials. Main entry points include `addGIRSM`, `removeGIRSM`, `addMaterial`, `setOutputDimensions`, `setGITextureDimensions`, `generateSampleTexture`, `recreateResources`, and `dispose`.

The source-level flow is: a light creates a `ReflectiveShadowMap`; a `GIRSM` wraps that RSM with sampling controls; `GIRSMManager` renders the GI contribution with postprocesses and binds the result into materials through the plugin.

## Choosing the Source Path

- Direct light color, intensity, inclusion/exclusion, or material binding: start in `packages/dev/core/src/Lights/light.ts`.
- Directional, point, spot, hemispheric, or area-light-specific behavior: inspect the concrete file under `packages/dev/core/src/Lights`.
- Standard shadow-map behavior: start in `packages/dev/core/src/Lights/Shadows/shadowGenerator.ts`.
- Directional cascades: inspect `packages/dev/core/src/Lights/Shadows/cascadedShadowGenerator.ts`.
- Screen effects that need MRT scene data: inspect `packages/dev/core/src/Rendering/prePassRenderer.ts`, then the matching configuration file.
- Local reflections: inspect `packages/dev/core/src/Probes/reflectionProbe.ts`.
- IBL importance sampling or dominant light direction: inspect `packages/dev/core/src/Rendering/iblCdfGenerator.ts`.
- Environment-driven shadows: inspect `packages/dev/core/src/Rendering/IBLShadows/iblShadowsRenderPipeline.ts`.
- RSM global illumination: inspect `packages/dev/core/src/Rendering/reflectiveShadowMap.ts` and `packages/dev/core/src/Rendering/GlobalIllumination/giRSMManager.ts`.
