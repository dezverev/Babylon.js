## Table Of Contents

- [Scope And Reading Contract](#scope-and-reading-contract)
- [Mental Model](#mental-model)
- [Source Tracing Walkthrough](#source-tracing-walkthrough)
- [Material Readiness And Defines](#material-readiness-and-defines)
- [Effect Lifecycle](#effect-lifecycle)
- [Shader Include Strategy And GLSL/WGSL Parallelism](#shader-include-strategy-and-glslwgsl-parallelism)
- [Uniform Buffers](#uniform-buffers)
- [Texture Creation, Upload, Sampling, And Caching](#texture-creation-upload-sampling-and-caching)
- [Core Material Families](#core-material-families)
- [PBR Material Plugins And Features](#pbr-material-plugins-and-features)
- [Node Material Build Model](#node-material-build-model)
- [Material Libraries](#material-libraries)
- [Transparency And Render-Order Implications](#transparency-and-render-order-implications)
- [Hot Paths](#hot-paths)
- [Shader Authoring Rules](#shader-authoring-rules)
- [Extension Points](#extension-points)
- [Failure Modes](#failure-modes)
- [Code Review Checklist](#code-review-checklist)
- [Source Files To Read First](#source-files-to-read-first)

# Materials, Textures, Shaders, And Material Libraries Source Tracing

## Scope And Reading Contract

Repository root for paths in this note: `E:\engines_fork\Babylon.js`.

This is a source-tracing note for a senior SDE joining the engine team. It intentionally follows local implementation paths rather than public-facing concepts. Claims below are grounded in these inspected local areas:

- `packages/dev/core/src/Materials`
- `packages/dev/core/src/Materials/PBR`
- `packages/dev/core/src/Materials/Node`
- `packages/dev/core/src/Materials/Textures`
- `packages/dev/core/src/Shaders`
- `packages/dev/core/src/ShadersWGSL`
- `packages/dev/materials/src`
- Existing local docs under `dezverev/codex/engine-docs/materials`
- Package readmes under `packages/dev/materials`

The shortest correct mental model is: a material prepares a define set, effect creation turns that define set plus shader source into a compiled GPU program, binding pushes per-scene/per-mesh/per-material data into effects and uniform buffers, and textures are lazily or synchronously resolved through `BaseTexture`/`InternalTexture` and the engine cache. Most runtime behavior that looks like "material behavior" is an interaction between all four systems.

## Mental Model

The main render-time chain is:

```text
mesh/subMesh
  -> material.isReadyForSubMesh(mesh, subMesh, useInstances)
      -> create or reuse subMesh.materialDefines
      -> check blocking resources
      -> prepare defines
      -> if defines changed: create Effect
      -> wait for Effect readiness
  -> material.bindForSubMesh(world, mesh, subMesh)
      -> bind effect
      -> bind Scene/Mesh/Material uniform buffers
      -> bind textures and scalar/vector uniforms
      -> plugin/feature bind callbacks
  -> draw
```

The main files that encode that shape are:

- `packages/dev/core/src/Materials/material.ts`
- `packages/dev/core/src/Materials/pushMaterial.ts`
- `packages/dev/core/src/Materials/materialDefines.ts`
- `packages/dev/core/src/Materials/effect.ts`
- `packages/dev/core/src/Materials/uniformBuffer.ts`
- `packages/dev/core/src/Materials/Textures/baseTexture.ts`
- `packages/dev/core/src/Materials/Textures/texture.ts`
- `packages/dev/core/src/Materials/Textures/internalTexture.ts`

`Material` owns high-level state and dirty propagation. `PushMaterial` is the usual base for materials that push their own uniforms and textures. `MaterialDefines` is the equality key that decides whether a submesh keeps an existing effect or recompiles. `Effect` owns shader loading, include processing, shader processor execution, fallback reduction, sampler binding, and pipeline context compilation.

## Source Tracing Walkthrough

### 1. StandardMaterial Readiness To Draw

Start in `packages/dev/core/src/Materials/standardMaterial.ts`.

`StandardMaterial.isReadyForSubMesh(mesh, subMesh, useInstances)` is the canonical non-PBR path. It shows almost every material readiness responsibility in one file:

1. It builds the material UBO if needed.
2. It uses the frozen-material fast path if `drawWrapper.effect`, `_wasPreviouslyReady`, and `_wasPreviouslyUsingInstances` still match.
3. It creates `StandardMaterialDefines` on the submesh if absent.
4. It short-circuits through `PushMaterial._isReadyForSubMesh` when the effect and defines are still reusable.
5. It prepares frame-bound defines such as multiview, prepass, order-independent transparency, and geometry rendering.
6. It checks texture readiness for diffuse, ambient, opacity, emissive, lightmap, specular, bump, IBL, and refraction. Most texture channels use `isReadyOrNotBlocking`; bump uses a blocking `isReady` path when enabled.
7. It calls light, fog, attribute, morph, baked-animation, clip-plane, vertex-pulling, image-processing, and plugin define helpers.
8. If the define set is dirty, it creates `EffectFallbacks`, builds the attribute/uniform/sampler/uniform-buffer lists, lets plugins mutate the effect inputs, and calls `engine.createEffect("default", ...)`.
9. It keeps the previous effect while a new one compiles when shader hot swapping is allowed.

The corresponding bind path is `StandardMaterial.bindForSubMesh(world, mesh, subMesh)`. It binds `Mesh` and `Material` UBOs, updates texture info and matrices, sets texture samplers through `ubo.setTexture`, binds lights/fog/image-processing/log-depth/prepass/geometry data, invokes plugin bind hooks, then calls `ubo.update()`.

Read these adjacent paths with it:

- `packages/dev/core/src/Materials/materialHelper.functions.ts`
- `packages/dev/core/src/Materials/materialHelper.geometryrendering.ts`
- `packages/dev/core/src/Materials/materialHelper.sceneComponent.ts`
- `packages/dev/core/src/Materials/material.detailMapConfiguration.ts`
- `packages/dev/core/src/Shaders/default.vertex.fx`
- `packages/dev/core/src/Shaders/default.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/default.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/default.fragment.fx`

### 2. PBRBaseMaterial Readiness To Draw

Start in `packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts`.

`PBRBaseMaterial.isReadyForSubMesh` has the same lifecycle as `StandardMaterial`, but the resource and feature surface is wider. It checks albedo, base weight, base diffuse roughness, ambient, opacity, reflection/environment, lightmap, emissive, metallic/reflectivity, metallic reflectance, reflectance, microsurface, bump, environment BRDF, plugins, image processing, area lights, and light texture readiness.

The define preparation is split through `_prepareEffect` and `_prepareDefines`. `_prepareDefines` sets the workflow define (`METALLICWORKFLOW`) from `isMetallicWorkflow()` and prepares texture defines for `ALBEDO`, `BASE_WEIGHT`, `BASE_DIFFUSE_ROUGHNESS`, `AMBIENT`, `OPACITY`, `IBL`, `LIGHTMAP`, `EMISSIVE`, `REFLECTIVITY`, `METALLIC_REFLECTANCE`, `REFLECTANCE`, `MICROSURFACEMAP`, `BUMP`, and `ENVIRONMENTBRDF`. It also sets falloff, radiance, two-sided lighting, mirrored camera, specular anti-aliasing, misc, image-processing, plugin, and attribute defines.

The effect creation call uses shader name `pbr`, adds `Material`, `Scene`, and `Mesh` uniform buffer names, and imports either:

- `packages/dev/core/src/Shaders/pbr.vertex.fx`
- `packages/dev/core/src/Shaders/pbr.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/pbr.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/pbr.fragment.fx`

PBR feature plugins are constructed in the `PBRBaseMaterial` constructor, not bolted on by each derived material:

- `packages/dev/core/src/Materials/PBR/pbrBRDFConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrClearCoatConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrIridescenceConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrAnisotropicConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrSheenConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrSubSurfaceConfiguration.ts`
- `packages/dev/core/src/Materials/material.detailMapConfiguration.ts`

### 3. OpenPBR Readiness To Draw

Start in `packages/dev/core/src/Materials/PBR/openpbrMaterial.ts`.

`OpenPBRMaterial` is not just another thin alias over `PBRBaseMaterial`. It owns `OpenPBRMaterialDefines`, internal uniform and sampler descriptor lists, its own readiness flow, and shader name `openpbr`.

Important differences visible in source:

- `transparencyMode` defaults to `Material.MATERIAL_OPAQUE`.
- The material loops over `_samplersList` for texture readiness and binding instead of hardcoding every texture channel in the main readiness body.
- It checks extra generated textures such as environment BRDF, fuzz BRDF, background refraction, blue/noise textures, SSS irradiance, and SSS depth textures depending on defines.
- `buildUniformLayout` adds base fields and then iterates descriptor lists to add uniform and sampler-associated UBO fields.
- `_prepareEffect` imports:
  - `packages/dev/core/src/Shaders/openpbr.vertex.fx`
  - `packages/dev/core/src/Shaders/openpbr.fragment.fx`
  - `packages/dev/core/src/ShadersWGSL/openpbr.vertex.fx`
  - `packages/dev/core/src/ShadersWGSL/openpbr.fragment.fx`

When reviewing OpenPBR changes, inspect both `openpbrMaterial.ts` and the include set under:

- `packages/dev/core/src/Shaders/ShadersInclude/openpbr*.fx`
- `packages/dev/core/src/ShadersWGSL/ShadersInclude/openpbr*.fx`

### 4. Texture Construction To GPU Binding

The common external texture path starts in `packages/dev/core/src/Materials/Textures/texture.ts`.

`Texture` parses constructor options, notifies `engine.onBeforeTextureInitObservable`, sets URL/buffer/invertY/sampling/gamma state, checks the cache through `BaseTexture._getFromCache`, and if needed calls `engine.createTexture`. Delayed loading records state and later repeats the same cache-or-create logic in `delayLoad()`.

The next layers are:

- `packages/dev/core/src/Materials/Textures/baseTexture.ts`
- `packages/dev/core/src/Materials/Textures/internalTexture.ts`
- `packages/dev/core/src/Materials/Textures/textureSampler.ts`
- `packages/dev/core/src/Engines/abstractEngine.ts`
- `packages/dev/core/src/Engines/thinEngine.ts`

`BaseTexture.isReadyOrNotBlocking()` is central to material readiness. It returns ready for nonblocking textures, ready internal textures, or loading errors. That is why a material can compile and render before a nonblocking texture finishes, while blocking paths such as normal/bump maps can stall readiness.

Actual binding funnels through engine texture slots. In `thinEngine.ts`, `_setTexture` handles null unbinds, delayed load, fallback empty textures for not-ready resources, cache reuse for already-bound internal textures, channel uniform binding, cube wrap behavior, wrap U/V/R state updates, and anisotropic filtering. Sampler state lives in `TextureSampler` and `InternalTexture`, not in `Texture` alone.

### 5. Effect Compilation From Material Defines

Start in `packages/dev/core/src/Materials/effect.ts`.

`Effect` receives the material's attributes, uniforms, uniform buffer names, samplers, defines string, fallback object, shader language, optional code processors, and `extraInitializationsAsync`. It stores sampler names separately from uniforms, maps uniform buffer names, then calls `_processShaderCodeAsync`.

The source resolution and preprocessing path crosses:

- `packages/dev/core/src/Materials/effect.ts`
- `packages/dev/core/src/Materials/effect.functions.ts`
- `packages/dev/core/src/Engines/shaderStore.ts`
- `packages/dev/core/src/Engines/Processors/shaderProcessor.ts`

`_processShaderCodeAsync` awaits `extraInitializationsAsync`, builds shader processor options against the language-specific shader stores, then calls `_ProcessShaderCode`. `_ProcessShaderCode` resolves vertex and fragment shader source from direct source, DOM/base64, `ShaderStore`, or the language-specific repository path. The shader processor expands includes, applies custom processing hooks, converts language-specific syntax when required, and returns final code.

`Effect._prepareEffect` creates or reuses a pipeline context, compiles vertex/fragment source, and routes success or compile errors. On success `_onRenderingStateCompiled` binds samplers, caches attribute locations, marks the effect ready, and notifies observers. On error `_processCompilationErrors` can restore the previous pipeline context and reduce defines through fallbacks.

## Material Readiness And Defines

The dirty contract is encoded in `packages/dev/core/src/Materials/materialDefines.ts`.

`MaterialDefines` tracks:

- `_isDirty`
- `_areLightsDirty`
- `_areTexturesDirty`
- `_areAttributesDirty`
- `_areFresnelDirty`
- `_areMiscDirty`
- `_arePrePassDirty`
- `_areImageProcessingDirty`
- `_areLightsDisposed`

`markAsProcessed()` clears all dirty flags after the material has consumed the current state. Category-specific dirty markers are used so code can avoid expensive recomputation when unrelated state changes. `toString()` is the define-string generator consumed by `Effect`: numeric and string values become `#define NAME value`; truthy booleans become bare `#define NAME`.

The material side of the dirty contract is in `packages/dev/core/src/Materials/material.ts`. The constructor registers dirty callbacks for textures, lights, fresnel, attributes, misc, prepass, and all categories. Property setters such as `transparencyMode` call dirty helpers so every submesh using the material eventually sees a define update.

`PushMaterial` in `packages/dev/core/src/Materials/pushMaterial.ts` supplies a shared cache guard:

- `isReady` delegates to the first submesh.
- `_isReadyForSubMesh(subMesh)` checks existing draw wrapper state, define render id, and cached effect.
- `bind` delegates to `bindForSubMesh`.

Important review implication: changing a material property is not enough. The setter must mark the right dirty bucket. A new texture gate that affects shader source must mark textures dirty; a new vertex attribute path must mark attributes dirty; a prepass behavior change must mark prepass dirty.

## Effect Lifecycle

Material code does not compile shaders directly. It constructs an `IEffectCreationOptions` object and calls `engine.createEffect`.

Core source:

- `packages/dev/core/src/Materials/effect.ts`
- `packages/dev/core/src/Materials/effect.functions.ts`
- `packages/dev/core/src/Engines/shaderStore.ts`
- `packages/dev/core/src/Engines/Processors/shaderProcessor.ts`

The material's `createEffect` inputs are part of the shader ABI:

- `attributes`: vertex buffers expected by the vertex shader.
- `uniformsNames`: non-UBO uniform names and compatibility names.
- `uniformBuffersNames`: UBO blocks such as `Material`, `Scene`, and `Mesh`.
- `samplers`: sampler names that `Effect` will bind to channels.
- `defines`: the concrete define string generated by `MaterialDefines.toString()`.
- `fallbacks`: ordered define reductions for lower feature levels.
- `shaderLanguage`: GLSL or WGSL.
- `extraInitializationsAsync`: dynamic imports that register shader modules before source lookup.

Hot swapping is visible in both `StandardMaterial` and `PBRBaseMaterial`: when `allowShaderHotSwapping` is true and a previous effect exists, the submesh can keep drawing with the old effect while the new one compiles. If hot swapping is not allowed, the material assigns the new effect immediately and readiness waits for it.

Fallbacks matter because `_processCompilationErrors` can ask the fallback set to reduce defines and retry compilation. If a new expensive or optional shader path has no fallback, a compile failure has fewer graceful exits.

## Shader Include Strategy And GLSL/WGSL Parallelism

Shader stores are language-specific in `packages/dev/core/src/Engines/shaderStore.ts`:

- GLSL shaders: `ShadersStore`
- GLSL includes: `IncludesShadersStore`
- WGSL shaders: `ShadersStoreWGSL`
- WGSL includes: `IncludesShadersStoreWGSL`
- GLSL repository path: `src/Shaders/`
- WGSL repository path: `src/ShadersWGSL/`

The include processor is in `packages/dev/core/src/Engines/Processors/shaderProcessor.ts`. It expands `#include<name>`, supports substitution arguments, supports include index ranges such as `[0..maxSimultaneousLights]`, resolves nested includes, and handles `__decl__` include forms that become UBO declarations when UBOs are available.

The parallel shader tree is deliberate. Standard, PBR, and OpenPBR all have GLSL and WGSL entry files:

- `packages/dev/core/src/Shaders/default.vertex.fx`
- `packages/dev/core/src/Shaders/default.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/default.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/default.fragment.fx`
- `packages/dev/core/src/Shaders/pbr.vertex.fx`
- `packages/dev/core/src/Shaders/pbr.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/pbr.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/pbr.fragment.fx`
- `packages/dev/core/src/Shaders/openpbr.vertex.fx`
- `packages/dev/core/src/Shaders/openpbr.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/openpbr.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/openpbr.fragment.fx`

The WGSL files are not mechanical text copies of GLSL. For example, the inspected `default.fragment.fx` pair uses the same feature concepts, but WGSL accesses values through objects such as `uniforms.*` and `fragmentInputs.*`, uses WGSL texture sampling forms, and emits WGSL entry-point annotations. When authoring a feature, both shader-language trees must be reviewed as first-class source.

PBR shader behavior is heavily include-driven. Feature code is split into blocks such as:

- `packages/dev/core/src/Shaders/ShadersInclude/pbrUboDeclaration.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/pbrFragmentSamplersDeclaration.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/pbrBlockAlbedoOpacity.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/pbrBlockClearcoat.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/pbrBlockSheen.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/pbrBlockSubSurface.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/pbrBlockAnisotropic.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/pbrBlockIridescence.fx`

Each such GLSL include has to be considered together with its WGSL peer under `packages/dev/core/src/ShadersWGSL/ShadersInclude`.

## Uniform Buffers

Uniform buffer behavior is centralized in `packages/dev/core/src/Materials/uniformBuffer.ts`.

The constructor decides whether the instance uses actual GPU UBOs or no-UBO fallback setters:

- `_noUBO` is true when the engine does not support uniform buffers or the caller forces no UBO.
- In no-UBO mode, update methods map to `Effect` setter calls.
- In UBO mode, `addUniform`, `create`, and `update` manage a backing `Float32Array` and engine uniform buffer object.

Important source-level rules:

- `addUniform` has to match shader declaration order.
- The implementation aligns to std140-style layout and pads the buffer to `vec4` boundaries.
- Arrays get stride/padding handling.
- Struct support is explicitly not part of this path.
- `update()` can skip GPU upload when the buffer is static, not dirty, or content comparison says nothing changed.
- `bindToEffect(effect, name)` connects the material's UBO to an effect block name.
- `setTexture` and `setTextureArray` proxy to the current effect's sampler binding; samplers are not bytes inside the UBO.

Material UBO layouts are built in material-specific files:

- `StandardMaterial.buildUniformLayout` in `packages/dev/core/src/Materials/standardMaterial.ts`
- `PBRBaseMaterial.buildUniformLayout` in `packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts`
- `OpenPBRMaterial.buildUniformLayout` in `packages/dev/core/src/Materials/PBR/openpbrMaterial.ts`

Plugins add UBO data through `MaterialPluginManager.PrepareUniformBuffer` in `packages/dev/core/src/Materials/materialPluginManager.ts`. This method aggregates plugin uniform declarations, sampler lists, and UBO names and accounts for WGSL type names when building declarations.

## Texture Creation, Upload, Sampling, And Caching

The texture stack is layered:

- Public texture object: `packages/dev/core/src/Materials/Textures/texture.ts`
- Shared public base: `packages/dev/core/src/Materials/Textures/baseTexture.ts`
- Engine-owned resource: `packages/dev/core/src/Materials/Textures/internalTexture.ts`
- Sampler state: `packages/dev/core/src/Materials/Textures/textureSampler.ts`
- Engine creation front door: `packages/dev/core/src/Engines/abstractEngine.ts`
- WebGL upload and bind implementation: `packages/dev/core/src/Engines/thinEngine.ts`
- Raw texture extension: `packages/dev/core/src/Engines/Extensions/engine.rawTexture.ts`
- Dynamic texture extension: `packages/dev/core/src/Engines/Extensions/engine.dynamicTexture.ts`
- Render target extension: `packages/dev/core/src/Engines/Extensions/engine.renderTarget.ts`

`Texture` construction first decides whether it can reuse an internal texture. `BaseTexture._getFromCache` scans `engine.getLoadedTexturesCache()` and matches URL, mipmap generation, sampling mode when supplied, invertY, corrected sRGB usage, and cube-ness. A cache hit increments the internal texture reference count.

If there is no cache hit, `Texture` calls `engine.createTexture`, which goes through `AbstractEngine._createTextureBase`. That method resolves input form, creates `InternalTexture`, transforms URL when needed, selects a loader, tracks scene pending data, pushes the internal texture to the cache, and handles fallback/retry behavior.

`InternalTexture` records the source kind through `InternalTextureSource`: URL, raw, dynamic, render target, MRT, cube, and related sources. `_rebuild()` uses that source kind to recreate GPU resources after context loss or similar rebuild flows.

Sampling state is split between high-level texture properties and the sampler/internal texture:

- `TextureSampler` stores `samplingMode`, `wrapU`, `wrapV`, `wrapR`, anisotropy level, comparison function, and mipmap usage.
- `ThinEngine.updateTextureSamplingMode` updates filters and can regenerate mipmaps.
- `ThinEngine.updateTextureWrappingMode` updates wrap mode and cached state.
- `ThinEngine._setAnisotropicLevel` clamps anisotropy when the sampling mode is not compatible.

Material readiness must distinguish blocking from nonblocking textures. `BaseTexture.isReadyOrNotBlocking()` is the source-level rule: nonblocking textures or textures with load errors do not block material readiness. Normal/bump paths in core materials frequently use stronger readiness checks because rendering with missing tangent-space data can change shader assumptions.

Changing color-space or encoded-data flags is not only a texture concern. In `baseTexture.ts`, setters such as `gammaSpace` and `isRGBD` mark all materials using the texture dirty, because shader defines and conversion paths can depend on those flags.

## Core Material Families

### StandardMaterial

Primary source:

- `packages/dev/core/src/Materials/standardMaterial.ts`

StandardMaterial is the compact reference for the classic material pipeline. It supports diffuse, ambient, opacity, emissive, lightmap, specular, bump, IBL, refraction, fresnel, image processing, lights, fog, logarithmic depth, clip planes, morph targets, baked vertex animation, prepass, geometry rendering, order-independent transparency, and material plugins.

Its shader name is `default`, with source under:

- `packages/dev/core/src/Shaders/default.vertex.fx`
- `packages/dev/core/src/Shaders/default.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/default.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/default.fragment.fx`

Use StandardMaterial as the first codebase read when the question is "how does a PushMaterial prepare defines and bind data?"

### PBRMaterial

Primary sources:

- `packages/dev/core/src/Materials/PBR/pbrMaterial.ts`
- `packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts`

`PBRMaterial` is the full public PBR surface over `PBRBaseMaterial`. It exposes reflectivity/metallic/microsurface controls, normal-map inversion, two-sided lighting, alpha fresnel flags, environment BRDF texture, specular anti-aliasing, horizon/radiance occlusion, unlit mode, decal/detail ordering, and max simultaneous lights.

The workflow switch is not a separate material class in the base implementation. `PBRBaseMaterial.isMetallicWorkflow()` returns true when metallic/roughness properties or `metallicTexture` are present; otherwise the reflectivity/specular-glossiness path is used. `_prepareDefines` then emits `METALLICWORKFLOW` and the reflectivity or metallic texture channel defines.

Shader name: `pbr`.

### PBRBaseSimpleMaterial And PBR Variants

Primary sources:

- `packages/dev/core/src/Materials/PBR/pbrBaseSimpleMaterial.ts`
- `packages/dev/core/src/Materials/PBR/pbrMetallicRoughnessMaterial.ts`
- `packages/dev/core/src/Materials/PBR/pbrSpecularGlossinessMaterial.ts`

`PBRBaseSimpleMaterial` narrows the API surface and renames properties around common interchange workflows. It maps public names such as `environmentTexture`, `normalTexture`, `emissiveTexture`, `occlusionTexture`, `alphaCutOff`, `lightmapTexture`, and `doubleSided` onto the base PBR implementation.

`PBRMetallicRoughnessMaterial` sets metallic workflow defaults:

- `baseColor` maps to `_albedoColor`.
- `baseTexture` maps to `_albedoTexture`.
- `metallicRoughnessTexture` maps to `_metallicTexture`.
- Roughness comes from metallic texture green by default.
- Metalness comes from metallic texture blue by default.
- Metallic and roughness scalar defaults are `1.0`.

`PBRSpecularGlossinessMaterial` sets specular-glossiness defaults:

- `diffuseColor` maps to `_albedoColor`.
- `diffuseTexture` maps to `_albedoTexture`.
- `specularColor` maps to `_reflectivityColor`.
- `specularGlossinessTexture` maps to `_reflectivityTexture`.
- `glossiness` maps to `_microSurface`.
- Microsurface comes from reflectivity map alpha by default.

Both simple variants still use the `PBRBaseMaterial` readiness, define, effect, plugin, and bind machinery.

### OpenPBRMaterial

Primary source:

- `packages/dev/core/src/Materials/PBR/openpbrMaterial.ts`

OpenPBR is structurally separate from `PBRBaseMaterial`. It uses descriptor lists for samplers and uniforms, its own define class, its own shader name, and its own readiness/bind loops. Treat it as a sibling PBR implementation, not as a plugin on top of `PBRMaterial`.

Shader and include roots:

- `packages/dev/core/src/Shaders/openpbr.vertex.fx`
- `packages/dev/core/src/Shaders/openpbr.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/openpbr.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/openpbr.fragment.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/openpbr*.fx`
- `packages/dev/core/src/ShadersWGSL/ShadersInclude/openpbr*.fx`

## PBR Material Plugins And Features

The plugin framework sources are:

- `packages/dev/core/src/Materials/materialPluginBase.ts`
- `packages/dev/core/src/Materials/materialPluginManager.ts`
- `packages/dev/core/src/Materials/materialPluginEvent.ts`

`MaterialPluginBase` defines the extension hooks: readiness, hard bind, bind, define collection, define preparation, custom shader code, texture participation, render target participation, active textures, fallbacks, samplers, attributes, uniforms, and UBO declarations. Its default compatibility check is GLSL-only unless a plugin overrides it, which matters for WebGPU/WGSL material work.

`MaterialPluginManager` owns plugin registration, priority sorting, define collection, UBO declaration aggregation, effect input mutation, and custom code injection. It recognizes marker defines such as `ADDITIONAL_*` and can also inject by custom regex points. Global material plugins are registered with `RegisterMaterialPlugin`.

Core PBR plugins and source-grounded responsibilities:

- BRDF: `packages/dev/core/src/Materials/PBR/pbrBRDFConfiguration.ts`
  - Always-enabled plugin.
  - Emits BRDF model and energy-conservation defines such as height correlation, multiscattering energy conservation, spherical harmonics, and base/dielectric/conductor model defines.

- Clear coat: `packages/dev/core/src/Materials/PBR/pbrClearCoatConfiguration.ts`
  - Plugin name `PBRClearCoat`, priority `100`.
  - Defines clear coat enablement, texture, roughness texture, bump texture, tint, default IOR, and F0 remapping.
  - Readiness checks clear coat textures and uses a blocking bump texture readiness check.
  - Bind path updates clear coat infos, matrices, bump/tangent params, tint params, IOR-derived refraction params, and samplers.

- Iridescence: `packages/dev/core/src/Materials/PBR/pbrIridescenceConfiguration.ts`
  - Emits iridescence and thickness texture defines with direct UV selectors.
  - Readiness checks iridescence and thickness textures.
  - Bind path updates infos, matrices, iridescence params, and samplers.

- Anisotropy: `packages/dev/core/src/Materials/PBR/pbrAnisotropicConfiguration.ts`
  - Emits anisotropy texture/direct-UV/legacy defines.
  - Can require `MAINUV1`.
  - Bind path updates anisotropy infos, matrix, direction/intensity data, and sampler.

- Sheen: `packages/dev/core/src/Materials/PBR/pbrSheenConfiguration.ts`
  - Plugin name `Sheen`, priority `120`.
  - Emits sheen texture, roughness texture, link-with-albedo, albedo-scaling, and roughness-source defines.
  - Bind path updates sheen infos, matrices, color, optional roughness, and samplers.

- Subsurface: `packages/dev/core/src/Materials/PBR/pbrSubSurfaceConfiguration.ts`
  - Plugin name `PBRSubSurface`, priority `130`.
  - Registers for extra events.
  - Covers refraction, translucency, scattering, dispersion, thickness, masks, intensity/color textures, and refraction texture participation.
  - Affects prepass dirtiness for scattering and participates in render target texture handling.

- Detail map: `packages/dev/core/src/Materials/material.detailMapConfiguration.ts`
  - Plugin name `DetailMap`, priority `140`.
  - Used by Standard and PBR paths.
  - Emits detail and normal blend method defines, checks detail texture readiness when derivatives are supported, and binds detail info, matrix, and sampler.

Review implication: a feature plugin must be checked across define collection, readiness, fallbacks, UBO declarations, sampler list, bind path, active texture reporting, serialization where applicable, and GLSL/WGSL compatibility.

## Node Material Build Model

Primary sources:

- `packages/dev/core/src/Materials/Node/nodeMaterial.ts`
- `packages/dev/core/src/Materials/Node/nodeMaterialBuildState.ts`
- `packages/dev/core/src/Materials/Node/nodeMaterialBuildStateSharedData.ts`
- `packages/dev/core/src/Materials/Node/nodeMaterialBlock.ts`

`NodeMaterial` is a shader generator and a material. Its runtime material path still ends in `engine.createEffect`, but it first constructs shader source from a graph.

`NodeMaterial.build()` is the entry point:

1. It prevents concurrent builds.
2. It requires a vertex output unless building particle/post-process/procedural modes.
3. It requires a fragment output.
4. It creates vertex and fragment `NodeMaterialBuildState` instances and shared data.
5. It initializes blocks from output nodes recursively.
6. It waits for blocks that require async build code.
7. It finishes through `_finishBuildProcess`.

`_finishBuildProcess` optimizes the graph, builds vertex nodes, copies vertex uniforms/declarations to fragment state, resets dual blocks, builds fragment nodes, finalizes both build states, increments build id, emits errors, marks submesh defines dirty for meshes using the material, and enables prepass when needed.

`NodeMaterialBuildState.finalize` emits GLSL or WGSL shader structure. It assembles constants, functions, varyings, samplers, uniforms, attributes, extensions, and the final entry point. In WGSL it emits annotated vertex/fragment entry points; in GLSL it emits `void main`.

`NodeMaterial.isReadyForSubMesh` then behaves like other materials:

- It requires successful build output.
- It handles animated inputs.
- It uses frozen-material cache checks.
- It creates `NodeMaterialDefines`.
- It prepares attributes and block defines.
- It checks blocking blocks and light textures.
- It calls `_processDefines`.
- It creates an effect using generated source names such as `nodeMaterial` plus build id.
- It supports hot swapping while generated effects compile.

Important block/graph source paths:

- `packages/dev/core/src/Materials/Node/Blocks/Input/inputBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/Dual/textureBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/Vertex/vertexOutputBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/Fragment/fragmentOutputBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/PBR/pbrMetallicRoughnessBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/PBR/clearCoatBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/PBR/sheenBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/PBR/subSurfaceBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/PBR/anisotropyBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/PBR/iridescenceBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/PBR/reflectionBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/PBR/refractionBlock.ts`

When reviewing Node Material changes, validate generated shader ABI, not just graph output. A block can affect attributes, uniforms, samplers, UBO names, defines, fallback behavior, readiness, and bind-time data.

## Material Libraries

Package root:

- `packages/dev/materials/src`
- `packages/dev/materials/src/index.ts`
- `packages/dev/materials/readme.md`

The library materials generally follow the same `PushMaterial` shape as core materials: local `MaterialDefines`, `isReadyForSubMesh`, `engine.createEffect(shaderName, ...)`, `extraInitializationsAsync` importing GLSL or WGSL shader modules, and `bindForSubMesh`.

| Material | Main TypeScript Source | Shader Roots | Notes Grounded In Source |
| --- | --- | --- | --- |
| Terrain | `packages/dev/materials/src/terrain/terrainMaterial.ts` | `packages/dev/materials/src/terrain/terrain.vertex.fx`, `packages/dev/materials/src/terrain/terrain.fragment.fx`, `packages/dev/materials/src/terrain/wgsl/terrain.vertex.fx`, `packages/dev/materials/src/terrain/wgsl/terrain.fragment.fx` | Shader name `terrain`; blends `diffuseTexture1-3` using `mixTexture`; supports bump textures per layer. |
| Water | `packages/dev/materials/src/water/waterMaterial.ts` | `packages/dev/materials/src/water/water.vertex.fx`, `packages/dev/materials/src/water/water.fragment.fx`, `packages/dev/materials/src/water/wgsl/water.vertex.fx`, `packages/dev/materials/src/water/wgsl/water.fragment.fx` | Shader name `water`; owns reflection/refraction render targets through `_createRenderTargets`; `hasRenderTargetTextures` is true; `needAlphaBlending()` returns true. |
| Sky | `packages/dev/materials/src/sky/skyMaterial.ts` | `packages/dev/materials/src/sky/sky.vertex.fx`, `packages/dev/materials/src/sky/sky.fragment.fx`, `packages/dev/materials/src/sky/wgsl/sky.vertex.fx`, `packages/dev/materials/src/sky/wgsl/sky.fragment.fx` | Shader name `sky`; procedural atmospheric material with no texture dependency in the inspected readiness path. |
| Grid | `packages/dev/materials/src/grid/gridMaterial.ts` | `packages/dev/materials/src/grid/grid.vertex.fx`, `packages/dev/materials/src/grid/grid.fragment.fx`, `packages/dev/materials/src/grid/wgsl/grid.vertex.fx`, `packages/dev/materials/src/grid/wgsl/grid.fragment.fx` | Shader name `grid`; alpha blending depends on `opacity < 1.0`, ready opacity texture, or mesh visibility. |
| Fire | `packages/dev/materials/src/fire/fireMaterial.ts` | `packages/dev/materials/src/fire/fire.vertex.fx`, `packages/dev/materials/src/fire/fire.fragment.fx`, `packages/dev/materials/src/fire/wgsl/fire.vertex.fx`, `packages/dev/materials/src/fire/wgsl/fire.fragment.fx` | Shader name `fire`; uses diffuse, distortion, and opacity textures; source reports no alpha blending and true alpha testing. |
| Lava | `packages/dev/materials/src/lava/lavaMaterial.ts` | `packages/dev/materials/src/lava/lava.vertex.fx`, `packages/dev/materials/src/lava/lava.fragment.fx`, `packages/dev/materials/src/lava/wgsl/lava.vertex.fx`, `packages/dev/materials/src/lava/wgsl/lava.fragment.fx` | Shader name `lava`; uses diffuse/noise textures, moving speed, low-frequency speed, fog color, fog density, lighting, and fog integration. |
| Fur | `packages/dev/materials/src/fur/furMaterial.ts` | `packages/dev/materials/src/fur/fur.vertex.fx`, `packages/dev/materials/src/fur/fur.fragment.fx`, `packages/dev/materials/src/fur/wgsl/fur.vertex.fx`, `packages/dev/materials/src/fur/wgsl/fur.fragment.fx` | Shader name `fur`; uses diffuse, height, and generated/dynamic fur texture data; `needAlphaBlending()` depends on material alpha; `needAlphaTesting()` returns false; `FurifyMesh` creates shell meshes. |
| Mix | `packages/dev/materials/src/mix/mixMaterial.ts` | `packages/dev/materials/src/mix/mix.vertex.fx`, `packages/dev/materials/src/mix/mix.fragment.fx`, `packages/dev/materials/src/mix/wgsl/mix.vertex.fx`, `packages/dev/materials/src/mix/wgsl/mix.fragment.fx` | Shader name `mix`; blends up to eight diffuse textures using two mix textures. |
| TriPlanar | `packages/dev/materials/src/triPlanar/triPlanarMaterial.ts` | `packages/dev/materials/src/triPlanar/triplanar.vertex.fx`, `packages/dev/materials/src/triPlanar/triplanar.fragment.fx`, `packages/dev/materials/src/triPlanar/wgsl/triplanar.vertex.fx`, `packages/dev/materials/src/triPlanar/wgsl/triplanar.fragment.fx` | Shader name `triplanar`; uses X/Y/Z diffuse and normal textures plus mix controls. |
| ShadowOnly | `packages/dev/materials/src/shadowOnly/shadowOnlyMaterial.ts` | `packages/dev/materials/src/shadowOnly/shadowOnly.vertex.fx`, `packages/dev/materials/src/shadowOnly/shadowOnly.fragment.fx`, `packages/dev/materials/src/shadowOnly/wgsl/shadowOnly.vertex.fx`, `packages/dev/materials/src/shadowOnly/wgsl/shadowOnly.fragment.fx` | Shader name `shadowOnly`; `_needAlphaBlending` defaults true and can be affected by cascaded shadow generator depth bounds. |
| Simple | `packages/dev/materials/src/simple/simpleMaterial.ts` | `packages/dev/materials/src/simple/simple.vertex.fx`, `packages/dev/materials/src/simple/simple.fragment.fx`, `packages/dev/materials/src/simple/wgsl/simple.vertex.fx`, `packages/dev/materials/src/simple/wgsl/simple.fragment.fx` | Shader name `simple`; lightweight diffuse texture/color material path. |
| Normal | `packages/dev/materials/src/normal/normalMaterial.ts` | `packages/dev/materials/src/normal/normal.vertex.fx`, `packages/dev/materials/src/normal/normal.fragment.fx`, `packages/dev/materials/src/normal/wgsl/normal.vertex.fx`, `packages/dev/materials/src/normal/wgsl/normal.fragment.fx` | Shader name `normal`; visualizes normal-related output and includes mesh visibility in alpha-blend-for-mesh logic. |
| Gradient | `packages/dev/materials/src/gradient/gradientMaterial.ts` | `packages/dev/materials/src/gradient/gradient.vertex.fx`, `packages/dev/materials/src/gradient/gradient.fragment.fx`, `packages/dev/materials/src/gradient/wgsl/gradient.vertex.fx`, `packages/dev/materials/src/gradient/wgsl/gradient.fragment.fx` | Shader name `gradient`; top/bottom color and alpha material. |
| Cell | `packages/dev/materials/src/cell/cellMaterial.ts` | `packages/dev/materials/src/cell/cell.vertex.fx`, `packages/dev/materials/src/cell/cell.fragment.fx`, `packages/dev/materials/src/cell/wgsl/cell.vertex.fx`, `packages/dev/materials/src/cell/wgsl/cell.fragment.fx` | Shader name `cell`; toon/cell style material with diffuse texture/color paths. |
| Custom | `packages/dev/materials/src/custom/customMaterial.ts` | Rewrites StandardMaterial shader source through `Effect.ShadersStore` | Extends `StandardMaterial`; `Builder` injects custom attributes, uniforms, samplers, and shader snippets through default shader markers. |
| PBRCustom | `packages/dev/materials/src/custom/pbrCustomMaterial.ts` | Rewrites PBR shader source through `Effect.ShadersStore` | Extends `PBRMaterial`; starts from `pbrPixelShader` and `pbrVertexShader`, inlines selected PBR includes, and injects custom snippets through PBR markers. |

The package exports are collected in `packages/dev/materials/src/index.ts`. If adding a library material, review package export, class registration through `RegisterClass`, GLSL and WGSL shader registration/imports, serialization, readiness, bind behavior, and package readme expectations.

## Transparency And Render-Order Implications

Core material alpha policy is in `packages/dev/core/src/Materials/material.ts`.

Relevant constants:

- `Material.MATERIAL_OPAQUE`
- `Material.MATERIAL_ALPHATEST`
- `Material.MATERIAL_ALPHABLEND`
- `Material.MATERIAL_ALPHATESTANDBLEND`

`Material.needAlphaBlendingForMesh(mesh)` first honors `transparencyMode` when set, then falls back to mesh visibility, material alpha, and vertex alpha behavior. `Material.needAlphaTestingForMesh(mesh)` also honors `transparencyMode`; otherwise it only returns true when the material needs alpha testing and is not alpha blending for that mesh.

Render queueing is in `packages/dev/core/src/Rendering/renderingGroup.ts`.

`RenderingGroup.dispatch` routes submeshes into:

- `_depthOnlySubMeshes`
- `_opaqueSubMeshes`
- `_alphaTestSubMeshes`
- `_transparentSubMeshes`

The render order in the inspected source is depth-only, opaque, alpha-test, sprites, particles, then transparent. If `scene.useOrderIndependentTransparency` is enabled, `depthPeelingRenderer.render` participates in transparent rendering and returns leftovers for normal transparent sorting.

Transparent sort keys are derived from mesh alpha index and distance to the active camera. `defaultTransparentSortCompare` sorts by alpha index first, then back-to-front distance. The default mesh alpha index source is `packages/dev/core/src/Meshes/abstractMesh.ts`, where `alphaIndex` defaults to `Number.MAX_VALUE`. Submesh draw cache and alpha index storage are in `packages/dev/core/src/Meshes/subMesh.ts`.

Practical implications:

- A material alpha flag can move a submesh into a different render queue.
- Alpha testing and alpha blending are not interchangeable because alpha-test geometry renders before transparent geometry.
- Transparent depth prepass behavior is material-driven through `needDepthPrePass`.
- Custom material libraries that override `needAlphaBlending`, `needAlphaBlendingForMesh`, or `needAlphaTesting` are changing render ordering, not only visual blending.
- Incorrect transparency mode can create sorting artifacts or prevent alpha-tested pixels from writing depth at the expected point in the frame.

## Hot Paths

These paths run often enough that small mistakes can become frame costs or shader churn:

- `MaterialDefines.isEqual`, `cloneTo`, `reset`, `toString`, and `markAsProcessed` in `packages/dev/core/src/Materials/materialDefines.ts`.
- `PushMaterial._isReadyForSubMesh` in `packages/dev/core/src/Materials/pushMaterial.ts`.
- `StandardMaterial.isReadyForSubMesh` and `bindForSubMesh` in `packages/dev/core/src/Materials/standardMaterial.ts`.
- `PBRBaseMaterial.isReadyForSubMesh`, `_prepareEffect`, `_prepareDefines`, and `bindForSubMesh` in `packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts`.
- `OpenPBRMaterial.isReadyForSubMesh`, `_prepareEffect`, descriptor-list loops, and `bindForSubMesh` in `packages/dev/core/src/Materials/PBR/openpbrMaterial.ts`.
- `BaseTexture.isReadyOrNotBlocking` and `_getFromCache` in `packages/dev/core/src/Materials/Textures/baseTexture.ts`.
- `ThinEngine._setTexture`, `updateTextureSamplingMode`, and `updateTextureWrappingMode` in `packages/dev/core/src/Engines/thinEngine.ts`.
- `UniformBuffer.update` in `packages/dev/core/src/Materials/uniformBuffer.ts`.
- `Effect._processShaderCodeAsync`, `_prepareEffect`, and `_processCompilationErrors` in `packages/dev/core/src/Materials/effect.ts`.
- `ShaderProcessor.ProcessIncludes` and `Process` in `packages/dev/core/src/Engines/Processors/shaderProcessor.ts`.
- Transparent sorting in `packages/dev/core/src/Rendering/renderingGroup.ts`.

Avoid marking all submeshes dirty from property setters when a narrower dirty bucket is correct. Avoid adding per-frame allocations to `isReadyForSubMesh` or `bindForSubMesh`. Avoid changing define string output unless the effect cache implications are understood.

## Shader Authoring Rules

1. Update GLSL and WGSL together.

   For core shaders, edit both `packages/dev/core/src/Shaders` and `packages/dev/core/src/ShadersWGSL`. For material-library shaders, edit both the material folder root shader files and its `wgsl` subfolder.

2. Treat define names as API between TypeScript and shader code.

   Defines are generated by `MaterialDefines.toString()` and consumed by shader preprocessing. A misspelled define can silently compile the wrong branch.

3. Keep UBO declarations synchronized with TypeScript layout.

   If shader code reads a new UBO field, add it in the relevant `buildUniformLayout` and update the bind path. Preserve declaration order expectations from `UniformBuffer.addUniform`.

4. Add samplers to every required list.

   A sampler needs shader declaration, material sampler list, effect creation sampler list, readiness check, bind call, active texture reporting where applicable, and serialization/disposal where applicable.

5. Prefer includes for shared shader logic.

   Existing PBR and OpenPBR shader code is include-driven. Put repeated blocks in `ShadersInclude` and mirror them under `ShadersWGSL/ShadersInclude`.

6. Keep fallback behavior explicit.

   Optional features should add `EffectFallbacks` entries through the material or plugin path where lower-quality rendering is acceptable.

7. Validate plugin language compatibility.

   `MaterialPluginBase.isCompatible` defaults to GLSL compatibility. WGSL support has to be explicit when plugin code injects shader text.

8. Use `extraInitializationsAsync` for shader module registration.

   Materials in both core and `packages/dev/materials/src` import shader modules before effect creation. Missing imports can fail source lookup even when the `.fx` file exists.

9. Do not assume texture readiness semantics.

   Pick `isReady`, `isReadyOrNotBlocking`, or custom readiness checks intentionally. That choice affects whether a material renders with fallback/missing data.

10. Review transparency as render behavior.

   Changes to alpha, opacity textures, or transparency mode can requeue submeshes and change sorting/depth behavior.

## Extension Points

Use these extension mechanisms depending on the shape of the change:

- New material class:
  - Extend `PushMaterial` or an existing material.
  - Follow patterns in `packages/dev/materials/src/*/*Material.ts` or `packages/dev/core/src/Materials/standardMaterial.ts`.
  - Provide define class, readiness, effect creation, bind, serialization, and shader files.

- PBR feature:
  - Prefer a material plugin if the feature composes with PBR.
  - Start from `packages/dev/core/src/Materials/PBR/pbrClearCoatConfiguration.ts` or `pbrSheenConfiguration.ts`.
  - Wire defines, readiness, UBOs, samplers, fallbacks, shader code, bind, serialization, active textures, and WGSL support.

- Shader customization for application-level extensions:
  - `packages/dev/materials/src/custom/customMaterial.ts`
  - `packages/dev/materials/src/custom/pbrCustomMaterial.ts`
  - These rewrite shader source through `Effect.ShadersStore` and marker replacement.

- Global material plugins:
  - `RegisterMaterialPlugin` in `packages/dev/core/src/Materials/materialPluginManager.ts`.
  - Use with care because it affects materials globally.

- Node Material block:
  - Extend `NodeMaterialBlock` in `packages/dev/core/src/Materials/Node/nodeMaterialBlock.ts`.
  - Implement readiness, define, bind, fallback, and generated-code behavior through block hooks.

- New texture input type:
  - Review `packages/dev/core/src/Materials/Textures/internalTexture.ts`, `packages/dev/core/src/Engines/abstractEngine.ts`, and the engine extension files for raw/dynamic/render-target behavior.

- Fully custom shader:
  - `Effect.RegisterShader` in `packages/dev/core/src/Materials/effect.ts` registers shader code into the shader store.
  - Material code still needs correct attributes, uniforms, samplers, and defines.

## Failure Modes

- Defines not dirtied.
  - Symptom: material property changes but shader branch does not update.
  - Check setter dirty callback in `material.ts` or the material-specific property decorator.

- Wrong dirty bucket.
  - Symptom: unnecessary shader recompiles or stale attribute/texture/light state.
  - Check category-specific flags in `materialDefines.ts`.

- Missing WGSL peer.
  - Symptom: WebGL path works but WebGPU path fails or renders differently.
  - Check `ShadersWGSL` or material-library `wgsl` folder plus `extraInitializationsAsync`.

- Include name mismatch.
  - Symptom: shader processor cannot resolve an include or resolves a different include than expected.
  - Check `shaderProcessor.ts` include handling and both shader include stores.

- UBO layout mismatch.
  - Symptom: shader compiles but reads wrong values.
  - Check shader UBO declaration order against `buildUniformLayout` and `bindForSubMesh`.

- Sampler missing from effect creation.
  - Symptom: shader declares sampler but texture is never bound to a channel.
  - Check `samplers` array, plugin `getSamplers`, and bind path.

- Texture readiness policy too strict.
  - Symptom: material never becomes ready while an optional texture is loading or failed.
  - Check whether source should use `isReadyOrNotBlocking`.

- Texture readiness policy too loose.
  - Symptom: shader renders with missing data that the shader branch assumes exists.
  - Check bump/normal and generated lookup textures that use blocking readiness in PBR paths.

- Texture cache mismatch.
  - Symptom: duplicate uploads or unexpected reuse miss.
  - Check `_getFromCache` matching inputs: URL, mipmaps, sampling mode, invertY, sRGB, cube.

- Shader hot swap hides a failure temporarily.
  - Symptom: old material keeps rendering while new shader compile fails.
  - Check `allowShaderHotSwapping`, effect compile observable/error path, and fallbacks.

- Alpha mode queues submesh incorrectly.
  - Symptom: object sorts incorrectly, depth writes unexpectedly, or alpha-tested cutouts blend.
  - Check `needAlphaBlendingForMesh`, `needAlphaTestingForMesh`, and `RenderingGroup.dispatch`.

- Plugin defaults block WGSL.
  - Symptom: plugin material works in GLSL but is incompatible with WGSL.
  - Check `MaterialPluginBase.isCompatible`.

- Node material generated ABI drift.
  - Symptom: generated shader source references uniforms/samplers/attributes that were not added to effect options.
  - Check `NodeMaterial._processDefines`, dynamic uniform blocks, and build state finalization.

## Code Review Checklist

- Does the change mark the narrowest correct dirty category?
- Does every new define have a TypeScript producer and shader consumer?
- Does every new shader branch exist in both GLSL and WGSL when the material supports both languages?
- Are includes mirrored under `Shaders` and `ShadersWGSL` or material-library `wgsl` folders?
- Are UBO declarations, `buildUniformLayout`, and bind updates in the same order and type shape?
- Are samplers listed in effect creation, declared in shader code, readiness-checked, bound, and reported as active textures?
- Are texture readiness checks intentionally blocking or nonblocking?
- Are generated/default textures such as BRDF lookup textures checked before effect readiness?
- Does the feature add fallbacks when the shader branch is optional?
- Does the bind path avoid unnecessary per-frame allocation?
- Does the feature alter transparency, alpha testing, depth prepass, or render order?
- Does the material still support frozen-material and previous-effect fast paths?
- Does the plugin path support WGSL or explicitly reject it?
- Does serialization/parse/clone include new material or plugin state where the class already supports those flows?
- Does disposal release owned textures, render targets, and observables?
- For material-library changes, are exports and `RegisterClass` updated?
- For Node Material blocks, are build, define, readiness, fallback, bind, and generated-code paths covered?

## Source Files To Read First

Core material pipeline:

- `packages/dev/core/src/Materials/material.ts`
- `packages/dev/core/src/Materials/pushMaterial.ts`
- `packages/dev/core/src/Materials/materialDefines.ts`
- `packages/dev/core/src/Materials/standardMaterial.ts`
- `packages/dev/core/src/Materials/effect.ts`
- `packages/dev/core/src/Materials/effect.functions.ts`
- `packages/dev/core/src/Engines/shaderStore.ts`
- `packages/dev/core/src/Engines/Processors/shaderProcessor.ts`
- `packages/dev/core/src/Materials/uniformBuffer.ts`

PBR and OpenPBR:

- `packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts`
- `packages/dev/core/src/Materials/PBR/pbrMaterial.ts`
- `packages/dev/core/src/Materials/PBR/pbrBaseSimpleMaterial.ts`
- `packages/dev/core/src/Materials/PBR/pbrMetallicRoughnessMaterial.ts`
- `packages/dev/core/src/Materials/PBR/pbrSpecularGlossinessMaterial.ts`
- `packages/dev/core/src/Materials/PBR/openpbrMaterial.ts`
- `packages/dev/core/src/Materials/PBR/pbrBRDFConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrClearCoatConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrIridescenceConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrAnisotropicConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrSheenConfiguration.ts`
- `packages/dev/core/src/Materials/PBR/pbrSubSurfaceConfiguration.ts`
- `packages/dev/core/src/Materials/material.detailMapConfiguration.ts`
- `packages/dev/core/src/Materials/materialPluginBase.ts`
- `packages/dev/core/src/Materials/materialPluginManager.ts`
- `packages/dev/core/src/Materials/materialPluginEvent.ts`

Textures:

- `packages/dev/core/src/Materials/Textures/texture.ts`
- `packages/dev/core/src/Materials/Textures/baseTexture.ts`
- `packages/dev/core/src/Materials/Textures/internalTexture.ts`
- `packages/dev/core/src/Materials/Textures/textureSampler.ts`
- `packages/dev/core/src/Engines/abstractEngine.ts`
- `packages/dev/core/src/Engines/thinEngine.ts`
- `packages/dev/core/src/Engines/Extensions/engine.rawTexture.ts`
- `packages/dev/core/src/Engines/Extensions/engine.dynamicTexture.ts`
- `packages/dev/core/src/Engines/Extensions/engine.renderTarget.ts`

Node Material:

- `packages/dev/core/src/Materials/Node/nodeMaterial.ts`
- `packages/dev/core/src/Materials/Node/nodeMaterialBuildState.ts`
- `packages/dev/core/src/Materials/Node/nodeMaterialBuildStateSharedData.ts`
- `packages/dev/core/src/Materials/Node/nodeMaterialBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/Input/inputBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/Dual/textureBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/Vertex/vertexOutputBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/Fragment/fragmentOutputBlock.ts`
- `packages/dev/core/src/Materials/Node/Blocks/PBR/pbrMetallicRoughnessBlock.ts`

Rendering and transparency:

- `packages/dev/core/src/Rendering/renderingGroup.ts`
- `packages/dev/core/src/Meshes/abstractMesh.ts`
- `packages/dev/core/src/Meshes/subMesh.ts`

Core shader roots:

- `packages/dev/core/src/Shaders/default.vertex.fx`
- `packages/dev/core/src/Shaders/default.fragment.fx`
- `packages/dev/core/src/Shaders/pbr.vertex.fx`
- `packages/dev/core/src/Shaders/pbr.fragment.fx`
- `packages/dev/core/src/Shaders/openpbr.vertex.fx`
- `packages/dev/core/src/Shaders/openpbr.fragment.fx`
- `packages/dev/core/src/Shaders/ShadersInclude`
- `packages/dev/core/src/ShadersWGSL/default.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/default.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/pbr.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/pbr.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/openpbr.vertex.fx`
- `packages/dev/core/src/ShadersWGSL/openpbr.fragment.fx`
- `packages/dev/core/src/ShadersWGSL/ShadersInclude`

Material libraries:

- `packages/dev/materials/src/index.ts`
- `packages/dev/materials/src/terrain/terrainMaterial.ts`
- `packages/dev/materials/src/water/waterMaterial.ts`
- `packages/dev/materials/src/sky/skyMaterial.ts`
- `packages/dev/materials/src/grid/gridMaterial.ts`
- `packages/dev/materials/src/fire/fireMaterial.ts`
- `packages/dev/materials/src/lava/lavaMaterial.ts`
- `packages/dev/materials/src/fur/furMaterial.ts`
- `packages/dev/materials/src/mix/mixMaterial.ts`
- `packages/dev/materials/src/triPlanar/triPlanarMaterial.ts`
- `packages/dev/materials/src/shadowOnly/shadowOnlyMaterial.ts`
- `packages/dev/materials/src/simple/simpleMaterial.ts`
- `packages/dev/materials/src/normal/normalMaterial.ts`
- `packages/dev/materials/src/gradient/gradientMaterial.ts`
- `packages/dev/materials/src/cell/cellMaterial.ts`
- `packages/dev/materials/src/custom/customMaterial.ts`
- `packages/dev/materials/src/custom/pbrCustomMaterial.ts`

Existing local documentation inspected for context:

- `dezverev/codex/engine-docs/materials/materials-textures-shaders.md`
- `dezverev/codex/engine-docs/materials/material-libraries-node-material.md`
- `packages/dev/materials/readme.md`
- `packages/dev/materials/src/water/readme.md`
- `packages/dev/materials/src/fur/readme.md`
