# Material Libraries And Node Material

## Table Of Contents

- [Scope](#scope)
- [Material Library Package Map](#material-library-package-map)
- [Library Material Pattern](#library-material-pattern)
- [TerrainMaterial](#terrainmaterial)
- [WaterMaterial](#watermaterial)
- [SkyMaterial](#skymaterial)
- [GridMaterial](#gridmaterial)
- [FireMaterial](#firematerial)
- [LavaMaterial](#lavamaterial)
- [Other Material Library Classes](#other-material-library-classes)
- [Custom And PBR Custom Materials](#custom-and-pbr-custom-materials)
- [Node Material Source Map](#node-material-source-map)
- [Node Material Build Flow](#node-material-build-flow)
- [Node Material Binding Flow](#node-material-binding-flow)
- [Important Node Blocks](#important-node-blocks)
- [When To Use Which Path](#when-to-use-which-path)

## Scope

This note covers `packages/dev/materials/src` and the Node Material implementation under `packages/dev/core/src/Materials/Node`. The material library packages are hand-authored source materials with local shader pairs. Node Material is a graph compiler that generates shader source from blocks at runtime.

## Material Library Package Map

The package barrel is `packages/dev/materials/src/index.ts`. It exports:

- `packages/dev/materials/src/cell/index.ts`
- `packages/dev/materials/src/custom/index.ts`
- `packages/dev/materials/src/fire/index.ts`
- `packages/dev/materials/src/fur/index.ts`
- `packages/dev/materials/src/gradient/index.ts`
- `packages/dev/materials/src/grid/index.ts`
- `packages/dev/materials/src/lava/index.ts`
- `packages/dev/materials/src/mix/index.ts`
- `packages/dev/materials/src/normal/index.ts`
- `packages/dev/materials/src/shadowOnly/index.ts`
- `packages/dev/materials/src/simple/index.ts`
- `packages/dev/materials/src/sky/index.ts`
- `packages/dev/materials/src/terrain/index.ts`
- `packages/dev/materials/src/triPlanar/index.ts`
- `packages/dev/materials/src/water/index.ts`

Key material-library shader files follow this package-local pattern:

| Material | Class source | GLSL shaders | WGSL shaders |
| --- | --- | --- | --- |
| Terrain | `packages/dev/materials/src/terrain/terrainMaterial.ts` | `packages/dev/materials/src/terrain/terrain.vertex.fx`, `packages/dev/materials/src/terrain/terrain.fragment.fx` | `packages/dev/materials/src/terrain/wgsl/terrain.vertex.fx`, `packages/dev/materials/src/terrain/wgsl/terrain.fragment.fx` |
| Water | `packages/dev/materials/src/water/waterMaterial.ts` | `packages/dev/materials/src/water/water.vertex.fx`, `packages/dev/materials/src/water/water.fragment.fx` | `packages/dev/materials/src/water/wgsl/water.vertex.fx`, `packages/dev/materials/src/water/wgsl/water.fragment.fx` |
| Sky | `packages/dev/materials/src/sky/skyMaterial.ts` | `packages/dev/materials/src/sky/sky.vertex.fx`, `packages/dev/materials/src/sky/sky.fragment.fx` | `packages/dev/materials/src/sky/wgsl/sky.vertex.fx`, `packages/dev/materials/src/sky/wgsl/sky.fragment.fx` |
| Grid | `packages/dev/materials/src/grid/gridMaterial.ts` | `packages/dev/materials/src/grid/grid.vertex.fx`, `packages/dev/materials/src/grid/grid.fragment.fx` | `packages/dev/materials/src/grid/wgsl/grid.vertex.fx`, `packages/dev/materials/src/grid/wgsl/grid.fragment.fx` |
| Fire | `packages/dev/materials/src/fire/fireMaterial.ts` | `packages/dev/materials/src/fire/fire.vertex.fx`, `packages/dev/materials/src/fire/fire.fragment.fx` | `packages/dev/materials/src/fire/wgsl/fire.vertex.fx`, `packages/dev/materials/src/fire/wgsl/fire.fragment.fx` |
| Lava | `packages/dev/materials/src/lava/lavaMaterial.ts` | `packages/dev/materials/src/lava/lava.vertex.fx`, `packages/dev/materials/src/lava/lava.fragment.fx` | `packages/dev/materials/src/lava/wgsl/lava.vertex.fx`, `packages/dev/materials/src/lava/wgsl/lava.fragment.fx` |

## Library Material Pattern

Most material-library classes are `PushMaterial` subclasses. They usually define a package-specific `MaterialDefines` subclass, then implement the same readiness/effect/bind lifecycle as core materials:

1. `isReadyForSubMesh` creates the defines object, checks texture readiness, prepares common defines, attributes, lights, bones, instances, fog, and fallbacks.
2. If defines are dirty, the material calls `scene.getEngine().createEffect(shaderName, options, engine)`.
3. The shader pair is imported lazily through `extraInitializationsAsync`, selecting local WGSL or GLSL files based on `this.shaderLanguage`.
4. `bindForSubMesh` pushes world/view/projection matrices, textures, material colors, light/fog data, clip planes, log depth, and package-specific uniforms.

These package materials generally compile their own named shaders rather than extending the core `default` or `pbr` shader. The exception group is the custom materials, which subclass Standard/PBR and rewrite those existing shader sources.

## TerrainMaterial

Source:

- `TerrainMaterial` in `packages/dev/materials/src/terrain/terrainMaterial.ts`
- `TerrainMaterialDefines` in the same file

Shader name and shader files:

- shader name `terrain`
- `packages/dev/materials/src/terrain/terrain.vertex.fx`
- `packages/dev/materials/src/terrain/terrain.fragment.fx`
- `packages/dev/materials/src/terrain/wgsl/terrain.vertex.fx`
- `packages/dev/materials/src/terrain/wgsl/terrain.fragment.fx`

Terrain is a texture-blend material. Its main texture slots are:

- `mixTexture`
- `diffuseTexture1`, `diffuseTexture2`, `diffuseTexture3`
- `bumpTexture1`, `bumpTexture2`, `bumpTexture3`

`isReadyForSubMesh` requires `mixTexture` when textures are enabled. If diffuse textures are enabled, all three diffuse textures must be ready. If bump textures are supplied and bump mapping is enabled, all three bump textures must be ready and normals are required.

The effect lists terrain-specific uniforms such as `vTextureInfos`, `textureMatrix`, `diffuse1Infos`, `diffuse2Infos`, and `diffuse3Infos`. Samplers include `textureSampler`, `diffuse1Sampler`, `diffuse2Sampler`, `diffuse3Sampler`, `bump1Sampler`, `bump2Sampler`, and `bump3Sampler`, with light samplers added through the common helper path.

`bindForSubMesh` binds the mix texture matrix and level, diffuse samplers with their scale information, optional bump samplers, light data, fog, clip planes, and log-depth state.

## WaterMaterial

Source:

- `WaterMaterial` in `packages/dev/materials/src/water/waterMaterial.ts`
- `WaterMaterialDefines` in the same file

Shader name and shader files:

- shader name `water`
- `packages/dev/materials/src/water/water.vertex.fx`
- `packages/dev/materials/src/water/water.fragment.fx`
- `packages/dev/materials/src/water/wgsl/water.vertex.fx`
- `packages/dev/materials/src/water/wgsl/water.fragment.fx`

Water owns render targets, so `hasRenderTargetTextures` returns true. The constructor calls `_createRenderTargets`, creates refraction and reflection `RenderTargetTexture` instances, and returns them from `getRenderTargetTextures`.

Important properties include:

- `bumpTexture`
- `diffuseColor`
- `specularColor`
- `specularPower`
- `windForce`
- `windDirection`
- `waveHeight`
- `bumpHeight`
- `bumpSuperimpose`
- `fresnelSeparate`
- `bumpAffectsReflection`
- `waterColor` and `waterColor2`
- `colorBlendFactor` and `colorBlendFactor2`
- `waveLength`, `waveSpeed`, and `waveCount`
- `disableClipPlane`
- `useWorldCoordinatesForWaveDeformation`

`isReadyForSubMesh` checks the bump texture, enables reflection, prepares frame/misc/light/attribute/image-processing defines, and compiles shader name `water`. Its samplers include `normalSampler`, `refractionSampler`, and `reflectionSampler`. Image-processing uniforms and samplers are added when needed.

`_createRenderTargets` hides the water mesh while rendering refraction/reflection, applies clip planes above or below the water surface, builds a reflection view transform, and temporarily overrides scene view state for the reflected pass.

`bindForSubMesh` binds the bump texture as `normalSampler`, reflection/refraction render targets, wave uniforms, water color/fresnel blend values, lights, fog, image processing, and the computed `reflectionViewProjection` matrix.

## SkyMaterial

Source:

- `SkyMaterial` in `packages/dev/materials/src/sky/skyMaterial.ts`
- `SkyMaterialDefines` in the same file

Shader name and shader files:

- shader name `sky`
- `packages/dev/materials/src/sky/sky.vertex.fx`
- `packages/dev/materials/src/sky/sky.fragment.fx`
- `packages/dev/materials/src/sky/wgsl/sky.vertex.fx`
- `packages/dev/materials/src/sky/wgsl/sky.fragment.fx`

Sky is procedural and texture-free. It exposes atmospheric controls such as:

- `luminance`
- `turbidity`
- `rayleigh`
- `mieCoefficient`
- `mieDirectionalG`
- `distance`
- `inclination`
- `azimuth`
- `sunPosition`
- `useSunPosition`
- `cameraOffset`
- `up`
- `dithering`

`isReadyForSubMesh` prepares misc/fog/attribute defines, toggles image-processing-postprocess and dithering defines, and compiles shader name `sky` without samplers. The uniform list includes view/projection, fog, log-depth, point size, atmosphere parameters, sun position, camera position, camera offset, and up vector.

`bindForSubMesh` computes camera position, optionally derives `sunPosition` from inclination/azimuth/distance, rotates that sun vector for non-default up axes, then binds atmosphere, fog, clip-plane, and log-depth data.

## GridMaterial

Source:

- `GridMaterial` in `packages/dev/materials/src/grid/gridMaterial.ts`
- `GridMaterialDefines` in the same file

Shader name and shader files:

- shader name `grid`
- `packages/dev/materials/src/grid/grid.vertex.fx`
- `packages/dev/materials/src/grid/grid.fragment.fx`
- `packages/dev/materials/src/grid/wgsl/grid.vertex.fx`
- `packages/dev/materials/src/grid/wgsl/grid.fragment.fx`

Grid renders procedural grid lines with optional opacity texture. Important properties include:

- `mainColor`
- `lineColor`
- `gridRatio`
- `gridOffset`
- `majorUnitFrequency`
- `minorUnitVisibility`
- `opacity`
- `antialias`
- `preMultiplyAlpha`
- `useMaxLine`
- `opacityTexture`

`needAlphaBlending` returns true when opacity is below one or the opacity texture is ready. `isReadyForSubMesh` toggles defines such as `TRANSPARENT`, `PREMULTIPLYALPHA`, `MAX_LINE`, `ANTIALIAS`, and `OPACITY`, then compiles shader name `grid`. It uses the `Scene` uniform buffer and the `opacitySampler` sampler.

`bindForSubMesh` binds visibility, world/view/projection matrices, colors, grid controls, grid offset, opacity texture matrix/info, clip planes, log depth, and fog.

## FireMaterial

Source:

- `FireMaterial` in `packages/dev/materials/src/fire/fireMaterial.ts`
- `FireMaterialDefines` in the same file

Shader name and shader files:

- shader name `fire`
- `packages/dev/materials/src/fire/fire.vertex.fx`
- `packages/dev/materials/src/fire/fire.fragment.fx`
- `packages/dev/materials/src/fire/wgsl/fire.vertex.fx`
- `packages/dev/materials/src/fire/wgsl/fire.fragment.fx`

Fire is an alpha-tested animated material. It exposes:

- `diffuseTexture`
- `distortionTexture`
- `opacityTexture`
- `diffuseColor`
- `speed`

`needAlphaBlending` returns false and `needAlphaTesting` returns true. `isReadyForSubMesh` checks the diffuse texture when diffuse textures are enabled and sets `ALPHATEST` from `opacityTexture`. It compiles shader name `fire` with samplers `diffuseSampler`, `distortionSampler`, and `opacitySampler`.

`bindForSubMesh` binds the diffuse texture matrix/info, distortion sampler, opacity sampler, clip planes, point size, log depth, eye position, fog, and animated time/speed values.

## LavaMaterial

Source:

- `LavaMaterial` in `packages/dev/materials/src/lava/lavaMaterial.ts`
- `LavaMaterialDefines` in the same file

Shader name and shader files:

- shader name `lava`
- `packages/dev/materials/src/lava/lava.vertex.fx`
- `packages/dev/materials/src/lava/lava.fragment.fx`
- `packages/dev/materials/src/lava/wgsl/lava.vertex.fx`
- `packages/dev/materials/src/lava/wgsl/lava.fragment.fx`

Lava combines a diffuse texture, a noise texture, lighting, fog tint, and animated speed controls. Important properties include:

- `diffuseTexture`
- `noiseTexture`
- `fogColor`
- `speed`
- `movingSpeed`
- `lowFrequencySpeed`
- `fogDensity`
- `diffuseColor`
- `disableLighting`
- `unlit`
- `maxSimultaneousLights`

`isReadyForSubMesh` checks the diffuse texture, prepares lights, shadows, fog, bones, instances, and common attributes, then compiles shader name `lava`. Samplers include `diffuseSampler`, `noiseTexture`, and area-light LTC samplers.

`bindForSubMesh` binds the diffuse texture matrix/info, noise texture, light data, fog, clip planes, log depth, eye position, and the animated lava timing uniforms.

## Other Material Library Classes

Additional package materials are also source-authored `PushMaterial` implementations unless noted:

| Class | Source path | Notes |
| --- | --- | --- |
| `TriPlanarMaterial` | `packages/dev/materials/src/triPlanar/triPlanarMaterial.ts` | Uses X/Y/Z diffuse texture slots and shader name `triplanar`. |
| `FurMaterial` | `packages/dev/materials/src/fur/furMaterial.ts` | Uses diffuse, height, and fur textures and can generate layered fur shell meshes. |
| `ShadowOnlyMaterial` | `packages/dev/materials/src/shadowOnly/shadowOnlyMaterial.ts` | Renders only shadow contribution with shader name `shadowOnly`. |
| `SimpleMaterial` | `packages/dev/materials/src/simple/simpleMaterial.ts` | Lightweight diffuse texture plus lighting material with shader name `simple`. |
| `NormalMaterial` | `packages/dev/materials/src/normal/normalMaterial.ts` | Visualizes normals and optional diffuse texture with shader name `normal`. |
| `GradientMaterial` | `packages/dev/materials/src/gradient/gradientMaterial.ts` | Procedural gradient material with shader name `gradient`. |
| `CellMaterial` | `packages/dev/materials/src/cell/cellMaterial.ts` | Cel/toon-style material with shader name `cell`. |
| `MixMaterial` | `packages/dev/materials/src/mix/mixMaterial.ts` | Mixes up to eight diffuse textures through shader name `mix`. |
| `CustomMaterial` | `packages/dev/materials/src/custom/customMaterial.ts` | Extends `StandardMaterial` and injects code into the core `default` shader source. |
| `PBRCustomMaterial` | `packages/dev/materials/src/custom/pbrCustomMaterial.ts` | Extends `PBRMaterial` and injects code into the core `pbr` shader source. |

## Custom And PBR Custom Materials

`CustomMaterial` in `packages/dev/materials/src/custom/customMaterial.ts` extends `StandardMaterial`. It sets `customShaderNameResolve` to its `Builder` method. The builder:

- adds custom attributes to the attributes list
- appends custom uniforms and samplers to the effect lists
- writes rewritten shader strings into `Effect.ShadersStore`
- returns a generated shader name such as `custom_2`

Injection happens by replacing marker defines such as `CUSTOM_VERTEX_BEGIN`, `CUSTOM_VERTEX_DEFINITIONS`, `CUSTOM_FRAGMENT_UPDATE_DIFFUSE`, `CUSTOM_FRAGMENT_UPDATE_ALPHA`, and `CUSTOM_FRAGMENT_BEFORE_FRAGCOLOR`.

`PBRCustomMaterial` in `packages/dev/materials/src/custom/pbrCustomMaterial.ts` follows the same idea on top of `PBRMaterial`. It starts from `Effect.ShadersStore["pbrPixelShader"]` and `Effect.ShadersStore["pbrVertexShader"]`, inlines selected PBR includes, and injects PBR-specific markers such as `CUSTOM_FRAGMENT_UPDATE_ALBEDO`, `CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS`, `CUSTOM_FRAGMENT_UPDATE_MICROSURFACE`, and `CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION`.

Both classes bind custom uniform and sampler values in `AttachAfterBind`, after the base material has bound its normal data.

## Node Material Source Map

Core Node Material files:

| Area | Source paths |
| --- | --- |
| Main material | `packages/dev/core/src/Materials/Node/nodeMaterial.ts` |
| Base block | `packages/dev/core/src/Materials/Node/nodeMaterialBlock.ts` |
| Per-shader build state | `packages/dev/core/src/Materials/Node/nodeMaterialBuildState.ts` |
| Shared build data | `packages/dev/core/src/Materials/Node/nodeMaterialBuildStateSharedData.ts` |
| Build-state optimizer hook | `packages/dev/core/src/Materials/Node/Optimizers/*` |
| Block implementations | `packages/dev/core/src/Materials/Node/Blocks/*` |

`NodeMaterial` extends `ImageProcessingMixin(PushMaterial)`. It owns output-node lists, vertex and fragment build states, shared build data, a build id, generated shader strings, and collections of attached blocks.

## Node Material Build Flow

The main build method is `NodeMaterial.build` in `packages/dev/core/src/Materials/Node/nodeMaterial.ts`.

The build flow is:

1. Validate that vertex and fragment output nodes exist.
2. Create `NodeMaterialBuildState` instances for vertex and fragment code.
3. Create `NodeMaterialBuildStateSharedData` to collect blocks, defines, uniforms, samplers, fallbacks, binding hooks, and hints.
4. Initialize and recursively build the graph from output nodes.
5. Wait for blocks that require async code or texture readiness preparation.
6. Run optimizers.
7. Finalize shader source for vertex and fragment stages.
8. Mark the material build as successful and dirty any meshes using the material.

`NodeMaterialBlock.build` in `packages/dev/core/src/Materials/Node/nodeMaterialBlock.ts` recursively builds input blocks. If a fragment-stage block needs data produced in vertex stage, the base block logic emits a varying to bridge the value.

`NodeMaterialBuildState` in `packages/dev/core/src/Materials/Node/nodeMaterialBuildState.ts` stores generated attributes, uniforms, constants, samplers, functions, extensions, varyings, prepass output, and compilation strings. Its `finalize` method wraps the generated code in the correct GLSL or WGSL entry point and emits the declarations collected by blocks.

Runtime effect creation still happens in `isReadyForSubMesh`. Node Material creates a shader from generated source:

- vertex name/source based on `nodeMaterial` plus build id
- fragment name/source based on `nodeMaterial` plus build id
- attributes collected from blocks and mesh requirements
- merged vertex and fragment uniforms
- merged samplers
- generated defines
- fallbacks supplied by blocks
- prepass and image-processing state

## Node Material Binding Flow

`NodeMaterial.bindForSubMesh` binds the active effect, world matrix, and then block-provided runtime data.

Shared build data separates blocks by role:

- `bindableBlocks` bind regular runtime state.
- `forcedBindableBlocks` bind every draw even when the material could otherwise skip a rebind.
- `inputBlocks` transmit input values.
- `blocksWithDefines` initialize and prepare defines.
- `blocksWithFallbacks` add effect fallbacks.
- `dynamicUniformBlocks` can change uniform/sampler lists when defines change.
- `blockingBlocks` can report readiness failures.
- `animatedInputs` update once per frame.

This division is why Node Material can compile generated shader code but still participate in the same effect, define, sampler, and binding lifecycle as source-authored materials.

## Important Node Blocks

| Block | Source path | Role |
| --- | --- | --- |
| `InputBlock` | `packages/dev/core/src/Materials/Node/Blocks/Input/inputBlock.ts` | Supplies attributes, uniforms, system values, constants, and animated values. |
| `TextureBlock` | `packages/dev/core/src/Materials/Node/Blocks/Dual/textureBlock.ts` | Samples textures, tracks readiness, emits sampler/uniform declarations, handles gamma/linear conversion, level multiplication, UV matrix data, and image source/prepass sources. |
| `VertexOutputBlock` | `packages/dev/core/src/Materials/Node/Blocks/Vertex/vertexOutputBlock.ts` | Root output block for vertex position. |
| `FragmentOutputBlock` | `packages/dev/core/src/Materials/Node/Blocks/Fragment/fragmentOutputBlock.ts` | Root output block for fragment color/alpha. |
| `PBRMetallicRoughnessBlock` | `packages/dev/core/src/Materials/Node/Blocks/PBR/pbrMetallicRoughnessBlock.ts` | Generates PBR metallic/roughness lighting code and binds lights, environment BRDF, IBL, image processing, and PBR feature inputs. |
| `ClearCoatBlock` | `packages/dev/core/src/Materials/Node/Blocks/PBR/clearCoatBlock.ts` | Supplies clear-coat data for the PBR block. |
| `SheenBlock` | `packages/dev/core/src/Materials/Node/Blocks/PBR/sheenBlock.ts` | Supplies sheen data for the PBR block. |
| `SubSurfaceBlock` | `packages/dev/core/src/Materials/Node/Blocks/PBR/subSurfaceBlock.ts` | Supplies subsurface/refraction data for the PBR block. |
| `AnisotropyBlock` | `packages/dev/core/src/Materials/Node/Blocks/PBR/anisotropyBlock.ts` | Supplies anisotropy data for the PBR block. |
| `IridescenceBlock` | `packages/dev/core/src/Materials/Node/Blocks/PBR/iridescenceBlock.ts` | Supplies iridescence data for the PBR block. |
| `RefractionBlock` | `packages/dev/core/src/Materials/Node/Blocks/PBR/refractionBlock.ts` | Supplies refraction data for PBR-style graphs. |

`PBRMetallicRoughnessBlock` is the closest Node Material equivalent to the core PBR shader path. It registers world position/normal, view, camera, base color, metallic, roughness, ambient occlusion, opacity, index of refraction, and feature-object inputs. It emits PBR helper/include code and produces outputs for direct/indirect diffuse/specular, clearcoat, sheen, refraction, lighting, shadow, and alpha.

`TextureBlock` is the main texture/sampler bridge for Node Material. It can use its own texture or an `ImageSourceBlock`, supports optional layer and LOD inputs, emits sampler declarations, updates uniforms and samplers, checks readiness, and binds texture matrix/level data.

## When To Use Which Path

Use a core material such as `StandardMaterial`, `PBRMaterial`, or a PBR variant when the feature already maps to the engine's built-in material model.

Use a material-library class when the effect has a specialized, hand-authored shader and a compact public API, such as water, sky, grid, terrain, fire, or lava.

Use `CustomMaterial` or `PBRCustomMaterial` when the desired change is a small injection into the existing Standard or PBR shader path and should keep the rest of the base material behavior.

Use Node Material when the material should be graph-authored, serialized as a block graph, or generated dynamically from reusable shader blocks instead of maintained as a hand-authored `.fx` pair.
