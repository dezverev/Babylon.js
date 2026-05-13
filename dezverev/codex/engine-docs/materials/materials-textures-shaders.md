# Materials, Textures, And Shaders

## Table Of Contents

- [Scope](#scope)
- [Core Source Map](#core-source-map)
- [Material Compile Path](#material-compile-path)
- [StandardMaterial](#standardmaterial)
- [PBR Materials](#pbr-materials)
- [Defines, Effects, And Fallbacks](#defines-effects-and-fallbacks)
- [Textures And Samplers](#textures-and-samplers)
- [Uniform Buffers](#uniform-buffers)
- [Shader Stores And Includes](#shader-stores-and-includes)
- [Source Reading Checklist](#source-reading-checklist)

## Scope

This note is source-oriented. It follows the runtime code in `packages/dev/core/src/Materials`, the core GLSL/WGSL shader trees, and the helper paths that turn material state into shader defines, effects, samplers, and uniform buffers.

The important pattern is:

1. A material gathers scene, mesh, texture, lighting, and feature state in `isReadyForSubMesh`.
2. The material writes that state into a `MaterialDefines` subclass.
3. When the defines are dirty, it creates or refreshes an `Effect` with a shader name, attributes, uniforms, uniform buffer names, samplers, fallbacks, and generated `#define` text.
4. In `bindForSubMesh`, it binds matrices, textures, uniform buffer values, light data, fog, clip planes, and feature-specific data to the active effect.

## Core Source Map

Primary material classes:

| Area | Source paths |
| --- | --- |
| Base material contract | `packages/dev/core/src/Materials/material.ts` |
| Push-style material base | `packages/dev/core/src/Materials/pushMaterial.ts` |
| Standard material | `packages/dev/core/src/Materials/standardMaterial.ts` |
| PBR base and variants | `packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts`, `packages/dev/core/src/Materials/PBR/pbrMaterial.ts`, `packages/dev/core/src/Materials/PBR/pbrBaseSimpleMaterial.ts`, `packages/dev/core/src/Materials/PBR/pbrMetallicRoughnessMaterial.ts`, `packages/dev/core/src/Materials/PBR/pbrSpecularGlossinessMaterial.ts`, `packages/dev/core/src/Materials/PBR/openpbrMaterial.ts` |
| PBR feature plugins | `packages/dev/core/src/Materials/PBR/pbrClearCoatConfiguration.ts`, `packages/dev/core/src/Materials/PBR/pbrSheenConfiguration.ts`, `packages/dev/core/src/Materials/PBR/pbrSubSurfaceConfiguration.ts`, `packages/dev/core/src/Materials/PBR/pbrAnisotropicConfiguration.ts`, `packages/dev/core/src/Materials/PBR/pbrIridescenceConfiguration.ts`, `packages/dev/core/src/Materials/PBR/pbrBRDFConfiguration.ts` |
| Defines and effect creation | `packages/dev/core/src/Materials/materialDefines.ts`, `packages/dev/core/src/Materials/effect.ts`, `packages/dev/core/src/Materials/effect.functions.ts`, `packages/dev/core/src/Materials/effectFallbacks.ts` |
| Material helpers | `packages/dev/core/src/Materials/materialHelper.functions.ts` |
| Uniform buffers | `packages/dev/core/src/Materials/uniformBuffer.ts` |
| Textures and samplers | `packages/dev/core/src/Materials/Textures/baseTexture.ts`, `packages/dev/core/src/Materials/Textures/texture.ts`, `packages/dev/core/src/Materials/Textures/textureSampler.ts`, `packages/dev/core/src/Materials/Textures/cubeTexture.ts`, `packages/dev/core/src/Materials/Textures/internalTexture.ts` |
| Shader registry and processing | `packages/dev/core/src/Engines/shaderStore.ts`, `packages/dev/core/src/Engines/Processors/shaderProcessor.ts` |

Primary shader entry points:

| Shader | GLSL paths | WGSL paths |
| --- | --- | --- |
| StandardMaterial shader name `default` | `packages/dev/core/src/Shaders/default.vertex.fx`, `packages/dev/core/src/Shaders/default.fragment.fx` | `packages/dev/core/src/ShadersWGSL/default.vertex.fx`, `packages/dev/core/src/ShadersWGSL/default.fragment.fx` |
| PBR shader name `pbr` | `packages/dev/core/src/Shaders/pbr.vertex.fx`, `packages/dev/core/src/Shaders/pbr.fragment.fx` | `packages/dev/core/src/ShadersWGSL/pbr.vertex.fx`, `packages/dev/core/src/ShadersWGSL/pbr.fragment.fx` |
| OpenPBR shader name `openpbr` | `packages/dev/core/src/Shaders/openpbr.vertex.fx`, `packages/dev/core/src/Shaders/openpbr.fragment.fx` | `packages/dev/core/src/ShadersWGSL/openpbr.vertex.fx`, `packages/dev/core/src/ShadersWGSL/openpbr.fragment.fx` |
| Shared includes | `packages/dev/core/src/Shaders/ShadersInclude/*` | `packages/dev/core/src/ShadersWGSL/ShadersInclude/*` |

## Material Compile Path

`PushMaterial` subclasses generally own the same three-phase lifecycle:

1. Readiness and define preparation in `isReadyForSubMesh`.
2. Effect creation when `defines.isDirty` is true.
3. Runtime binding in `bindForSubMesh`.

The common helpers in `packages/dev/core/src/Materials/materialHelper.functions.ts` keep this path consistent across Standard, PBR, Node Material, and many package materials. Important helpers include:

- `PrepareDefinesForLights`, `HandleFallbacksForShadows`, and `BindLights` for scene light state.
- `PrepareDefinesForAttributes`, `PrepareAttributesForBones`, and `PrepareAttributesForInstances` for mesh vertex inputs.
- `PrepareDefinesForMergedUV` and `BindTextureMatrix` for texture coordinate routing.
- `PrepareDefinesForIBL`, `PrepareUniformsAndSamplersForIBL`, `PrepareUniformLayoutForIBL`, `BindIBLParameters`, and `BindIBLSamplers` for environment lighting.
- `PrepareUniformsAndSamplersList` for adding generated light, morph target, and baked animation entries to the effect creation lists.

The material itself decides which shader name to use. The engine-side `Effect` and shader processor resolve that shader name into source code, expand includes, compile the program, and record uniforms/samplers.

## StandardMaterial

Source class:

- `StandardMaterial` in `packages/dev/core/src/Materials/standardMaterial.ts`
- `StandardMaterialDefines` in the same file

Shader entry points:

- Shader name: `default`
- GLSL: `packages/dev/core/src/Shaders/default.vertex.fx`, `packages/dev/core/src/Shaders/default.fragment.fx`
- WGSL: `packages/dev/core/src/ShadersWGSL/default.vertex.fx`, `packages/dev/core/src/ShadersWGSL/default.fragment.fx`

`StandardMaterialDefines` extends the base `MaterialDefines` stack through UV, prepass, and image-processing mixins. It tracks texture, lighting, alpha, fog, fresnel, vertex attribute, reflection/refraction, prepass, order-independent transparency, clustered-lighting, and vertex-pulling switches.

Major StandardMaterial texture slots are implemented directly on `StandardMaterial`:

- `diffuseTexture`
- `ambientTexture`
- `opacityTexture`
- `reflectionTexture`
- `emissiveTexture`
- `lightmapTexture`
- `specularTexture`
- `bumpTexture`
- `refractionTexture`

In `isReadyForSubMesh`, the material checks texture readiness, marks UV requirements, prepares lighting and prepass defines, adds fallbacks, computes vertex attributes, and creates the effect with:

- attributes such as position, normal, tangent, UVs, colors, bones, morph targets, baked animation, and instance attributes
- uniform buffers `Material`, `Scene`, and `Mesh`
- StandardMaterial-specific samplers such as `diffuseSampler`, `ambientSampler`, `opacitySampler`, `reflectionCubeSampler`, `reflection2DSampler`, `emissiveSampler`, `specularSampler`, `bumpSampler`, `lightmapSampler`, `refractionCubeSampler`, and `refraction2DSampler`
- generated defines from `StandardMaterialDefines.toString()`
- `extraInitializationsAsync` imports for the `default` shader pair in GLSL or WGSL

`buildUniformLayout` defines the `Material` uniform buffer layout. It includes texture info vectors, texture matrices, fresnel colors, tangent-space flags, alpha cutoff, refraction data, diffuse/specular/emissive/ambient colors, camera info, and IBL fields.

`bindForSubMesh` binds:

- the mesh uniform buffer to `Mesh`
- the material uniform buffer to `Material`
- texture matrices and texture samplers
- camera and eye position data
- clip planes, fog, lights, morph targets, baked animation, log depth, image processing, OIT, and material plugin callbacks

The StandardMaterial shader code is modular. `default.vertex.fx` declares attributes, matrix transforms, bones, instances, morph targets, UV samplers, light declarations, prepass varyings, and custom hook macros. `default.fragment.fx` combines diffuse, ambient, opacity, emissive, specular, bump, reflection, refraction, lightmap, fog, image processing, prepass, and OIT blocks.

## PBR Materials

Core source paths:

| Class | Source path | Role |
| --- | --- | --- |
| `PBRBaseMaterial` | `packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts` | Main PBR implementation that compiles shader name `pbr` and owns the feature/configuration pipeline. |
| `PBRMaterial` | `packages/dev/core/src/Materials/PBR/pbrMaterial.ts` | Full flexible PBR material exposed to users. |
| `PBRBaseSimpleMaterial` | `packages/dev/core/src/Materials/PBR/pbrBaseSimpleMaterial.ts` | Shared convention layer for simpler metallic/roughness and specular/glossiness APIs. |
| `PBRMetallicRoughnessMaterial` | `packages/dev/core/src/Materials/PBR/pbrMetallicRoughnessMaterial.ts` | glTF-style base color plus metallic/roughness workflow. |
| `PBRSpecularGlossinessMaterial` | `packages/dev/core/src/Materials/PBR/pbrSpecularGlossinessMaterial.ts` | diffuse plus specular/glossiness workflow. |
| `OpenPBRMaterial` | `packages/dev/core/src/Materials/PBR/openpbrMaterial.ts` | Separate OpenPBR implementation using shader name `openpbr`. |

PBR shader entry points:

- `packages/dev/core/src/Shaders/pbr.vertex.fx`
- `packages/dev/core/src/Shaders/pbr.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/pbr.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/pbr.fragment.fx`

The PBR shader depends heavily on includes under `packages/dev/core/src/Shaders/ShadersInclude` and `packages/dev/core/src/ShadersWGSL/ShadersInclude`. Important include families include `pbrVertexDeclaration`, `pbrUboDeclaration`, `pbrFragmentSamplersDeclaration`, and `pbrBlock*` files for albedo/opacity, reflectivity, reflection, direct lighting, clearcoat, sheen, subsurface, iridescence, image processing, prepass, and debug output.

`PBRBaseMaterial` creates feature configuration plugins in its constructor:

- `PBRBRDFConfiguration`
- `PBRClearCoatConfiguration`
- `PBRIridescenceConfiguration`
- `PBRAnisotropicConfiguration`
- `PBRSheenConfiguration`
- `PBRSubSurfaceConfiguration`
- `DetailMapConfiguration`

Those plugins extend the material without making every feature live directly in `PBRBaseMaterial`. Their source files are:

- `packages/dev/core/src/Materials/PBR/pbrBRDFConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrClearCoatConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrIridescenceConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrAnisotropicConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrSheenConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrSubSurfaceConfiguration.ts`

During readiness, `PBRBaseMaterial` checks albedo/base-weight/base-diffuse-roughness, ambient, opacity, reflection, lightmap, emissive, metallic or reflectivity workflow textures, metallic reflectance, micro-surface, bump, and environment BRDF readiness. It prepares IBL, light, prepass, geometry-buffer, image-processing, and plugin defines. When definitions change, `_prepareEffect` creates shader name `pbr` with `Material`, `Scene`, and `Mesh` uniform buffers and adds generated uniforms/samplers for lights, IBL, morph targets, baked animation, and active plugins.

The simple PBR variants reuse the base implementation and mostly remap API-level properties:

- `PBRMetallicRoughnessMaterial` maps `baseColor`, `baseTexture`, `metallic`, `roughness`, and `metallicRoughnessTexture`.
- `PBRSpecularGlossinessMaterial` maps `diffuseColor`, `diffuseTexture`, `specularColor`, `glossiness`, and `specularGlossinessTexture`.
- `PBRMaterial` exposes the broad feature surface directly, including albedo, ambient, opacity, emissive, reflectivity/metallic, bump, lightmap, refraction/environment, and intensity controls.

`OpenPBRMaterial` is not a thin subclass of `PBRBaseMaterial`. It has its own `OpenPBRMaterialDefines`, shader pair, property/sampler bookkeeping, and effect path in `packages/dev/core/src/Materials/PBR/openpbrMaterial.ts`. It generates uniform and sampler lists from internal `Property` and `Sampler` descriptors, then compiles shader name `openpbr` from:

- `packages/dev/core/src/Shaders/openpbr.vertex.fx`
- `packages/dev/core/src/Shaders/openpbr.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/openpbr.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/openpbr.fragment.fx`

OpenPBR-specific shader includes cover base, coat, fuzz, transmission, subsurface, thin film, background transmission, normal mapping, IBL, geometry info, direct lighting, and environment lighting.

## Defines, Effects, And Fallbacks

Defines are implemented by `MaterialDefines` in `packages/dev/core/src/Materials/materialDefines.ts`. A material-specific subclass stores named switches and numeric constants. The base class tracks dirty categories including:

- lights
- attributes
- textures
- fresnel
- misc
- prepass
- image processing

`MaterialDefines.toString()` turns the current state into shader source directives. Boolean `true` values become bare `#define NAME`; numbers and strings become `#define NAME value`. `isEqual`, `cloneTo`, `reset`, `markAsProcessed`, and the dirty-marker methods let a submesh reuse an effect until something meaningful changes.

`Effect` is implemented in `packages/dev/core/src/Materials/effect.ts`. The creation options include:

- `attributes`
- `uniformsNames`
- `uniformBuffersNames`
- `samplers`
- `defines`
- `fallbacks`
- shader language
- shader processors
- final-code hooks such as `processFinalCode` and `processCodeAfterIncludes`

The effect constructor merges uniform names and samplers for lookup, records sampler names separately for binding, stores uniform buffer names, and schedules shader processing/compilation.

Shader source resolution is in `packages/dev/core/src/Materials/effect.functions.ts`. `_ProcessShaderCode` loads vertex and fragment code from direct source, base64, the `ShaderStore`, or repository paths, then runs shader processor initialization, include expansion, and finalization. `UseFinalCode` prefixes final shader code with a `SHADER_NAME` define.

Fallbacks are implemented by `EffectFallbacks` in `packages/dev/core/src/Materials/effectFallbacks.ts`. Materials add fallback ranks for expensive or optional defines such as fog, shadows, specular, or log depth. `addCPUSkinningFallback` can switch a mesh away from GPU skinning if shader compilation fails. When compilation errors happen, `Effect` asks the fallback chain to reduce the define set before giving up.

## Textures And Samplers

Important texture classes:

- `BaseTexture` in `packages/dev/core/src/Materials/Textures/baseTexture.ts`
- `Texture` in `packages/dev/core/src/Materials/Textures/texture.ts`
- `CubeTexture` in `packages/dev/core/src/Materials/Textures/cubeTexture.ts`
- `TextureSampler` in `packages/dev/core/src/Materials/Textures/textureSampler.ts`
- `InternalTexture` in `packages/dev/core/src/Materials/Textures/internalTexture.ts`

`BaseTexture` carries cross-cutting material data such as `level`, `coordinatesIndex`, wrapping, gamma/RGBD flags, cube/2D identity, readiness, cache lookup, and texture matrix access. `Texture` adds 2D transform behavior and parsing/serialization. `TextureSampler` holds sampler state: sampling mode, U/V/R wrapping, anisotropic filtering, comparison function, and mip usage.

Texture defines and sampler names are not inferred automatically by the shader. The material must:

1. Check readiness with the texture object.
2. Set defines that match shader branches.
3. Add the sampler name to effect creation.
4. Bind the texture during `bindForSubMesh`.

For UV-based textures, `PrepareDefinesForMergedUV(texture, defines, key)` in `materialHelper.functions.ts` sets UV requirements and either selects optimized direct UV use or marks that the shader needs a matrix transform. `BindTextureMatrix(texture, uniformBuffer, key)` writes the matching matrix field, usually named like `diffuseMatrix`, `bumpMatrix`, or `opacityMatrix`.

Environment textures have a richer path. `PrepareDefinesForIBL` sets reflection mode, cube/2D behavior, gamma/RGBD, LOD support, real-time filtering, irradiance, spherical harmonics, and local projection defines. `BindIBLParameters` and `BindIBLSamplers` then bind reflection matrices, spherical data, real-time filtering data, reflection samplers, irradiance samplers, and CDF/ICDF samplers.

## Uniform Buffers

`UniformBuffer` lives at `packages/dev/core/src/Materials/uniformBuffer.ts`. Its constructor chooses between real uniform-buffer operation and direct-effect setter fallback based on engine support and `forceNoUniformBuffer`.

The important runtime behavior:

- `addUniform` and type-specific helpers define the std140 layout.
- `create` allocates the GPU buffer and pads data as needed.
- `update*` methods write cached CPU-side values and mark the buffer dirty.
- `update` uploads only when dirty unless the buffer is dynamic.
- `bindToEffect(effect, "Material")` associates the buffer with a named shader block.
- `setTexture` and related calls proxy sampler binding through the current effect.

Core materials generally use:

- `Scene` uniform buffer for scene-wide matrices and data.
- `Mesh` uniform buffer for mesh/world data.
- `Material` uniform buffer for material-specific colors, texture info, matrices, and feature parameters.

`StandardMaterial.buildUniformLayout` and `PBRBaseMaterial.buildUniformLayout` are good reference points for how a large material declares its `Material` block.

## Shader Stores And Includes

`ShaderStore` is implemented in `packages/dev/core/src/Engines/shaderStore.ts`. It maintains separate shader and include stores for GLSL and WGSL:

- GLSL repository default: `src/Shaders/`
- WGSL repository default: `src/ShadersWGSL/`
- GLSL include store: `ShadersInclude`
- WGSL include store: `ShadersWGSL/ShadersInclude`

The shader processor in `packages/dev/core/src/Engines/Processors/shaderProcessor.ts` expands `#include<...>` directives. It supports:

- nested includes
- include ranges such as light loops
- substitution syntax
- `__decl__` include names that choose a UBO declaration include or a non-UBO declaration include based on engine support
- async loading for missing include files

This is why material source files usually pass only a compact shader name like `default`, `pbr`, or `openpbr`. The actual shader body is assembled from entry-point `.fx` files and many include files.

## Source Reading Checklist

When tracing or changing a material feature, inspect these in order:

1. The material class and its `MaterialDefines` subclass.
2. The texture readiness and define preparation branch in `isReadyForSubMesh`.
3. The effect creation lists: attributes, uniforms, uniform buffers, samplers, defines, fallbacks, and shader name.
4. The `buildUniformLayout` method if the material uses a `Material` UBO.
5. The `bindForSubMesh` method for actual runtime values.
6. The shader entry point under `packages/dev/core/src/Shaders` and its WGSL mirror if present.
7. Any included shader chunks under `packages/dev/core/src/Shaders/ShadersInclude` and `packages/dev/core/src/ShadersWGSL/ShadersInclude`.
8. Shared helper behavior in `packages/dev/core/src/Materials/materialHelper.functions.ts`.
