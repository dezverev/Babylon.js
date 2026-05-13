# Depth, G-Buffer and PrePass

Babylon has three closely related but distinct screen-space "geometry" passes:

1. `DepthRenderer` - standalone depth-only RTT.
2. `GeometryBufferRenderer` - MRT G-buffer with depth + normal + optional
   position/velocity/reflectivity/etc.
3. `PrePassRenderer` - combined prepass that can subsume the geometry buffer
   and route textures to multiple post-process effects (subsurface, SSR2,
   SSAO2, motion blur).

Pick the one with the **smallest superset** of textures you actually need;
they cooperate (PrePass can link to GeometryBufferRenderer to avoid double
work, `prePassRenderer.ts` <-> `geometryBufferRenderer.ts:228`).

## DepthRenderer

Source: `packages/dev/core/src/Rendering/depthRenderer.ts`,
`Rendering/depthRendererSceneComponent.ts`

Enable via the scene-component extension method:
```ts
// depthRendererSceneComponent.ts:44
Scene.prototype.enableDepthRenderer = function(
  camera?: Nullable<Camera>,
  storeNonLinearDepth = false,
  force32bitsFloat = false,
  samplingMode = Constants.TEXTURE_TRILINEAR_SAMPLINGMODE,
  storeCameraSpaceZ = false,
  existingRenderTargetTexture?: RenderTargetTexture
): DepthRenderer
```
Per-camera depth renderers are stored in `scene._depthRenderer[camera.uniqueId]`.

`DepthRenderer` (`depthRenderer.ts:31`) writes a single-channel depth texture
that is:
- **linear view-space depth** (default, `(z - near) / (far - near)`) so it's
  directly usable by SSAO/SSR/MotionBlur.
- **gl_FragCoord.z** if `storeNonLinearDepth=true`.
- **camera-space z** if `storeCameraSpaceZ=true` (overrides storeNonLinearDepth).

Notable properties:
- `enabled: boolean` (`depthRenderer.ts:62`) - per-frame switch.
- `forceDepthWriteTransparentMeshes` (`depthRenderer.ts:65`) - by default the
  depth renderer skips alpha-blended meshes; flip for refraction-style effects.
- `alphaBlendedDepth` (`depthRenderer.ts:75`) - new alpha-aware depth path used
  for Gaussian Splatting; recompiles affected materials when toggled.
- `useOnlyInActiveCamera` (`depthRenderer.ts:92`) - prevents the depth RTT
  from being gathered by other render targets.
- `setMaterialForRendering(mesh, material)` (`depthRenderer.ts:111`) - swap the
  effect used for a given mesh in the depth pass.

Texture type selection (`depthRendererSceneComponent.ts:62-69`): HALF_FLOAT
when available, FLOAT if forced, else UNSIGNED_BYTE (8-bit, packed via the
`depth.fragment` shader's packing helpers).

Access the texture: `depthRenderer.getDepthMap(): RenderTargetTexture`.

## GeometryBufferRenderer

Source: `packages/dev/core/src/Rendering/geometryBufferRenderer.ts`

Multi-render-target G-buffer with these texture types
(`geometryBufferRenderer.ts:115-153`):

| Constant | Purpose | Default format |
|---|---|---|
| `DEPTH_TEXTURE_TYPE` | Linear or non-linear depth | R |
| `NORMAL_TEXTURE_TYPE` | View-space (default) or world-space normals | RGBA |
| `POSITION_TEXTURE_TYPE` | View-space position | RGBA float |
| `VELOCITY_TEXTURE_TYPE` | Screen-space velocity (motion blur) | RGBA |
| `VELOCITY_LINEAR_TEXTURE_TYPE` | Linear velocity variant | RGBA half-float |
| `REFLECTIVITY_TEXTURE_TYPE` | Albedo-ish reflectivity (for SSR/SSAO weighting) | RGBA |
| `SCREENSPACE_DEPTH_TEXTURE_TYPE` | gl_FragCoord.z | R |
| `IRRADIANCE_TEXTURE_TYPE` | IBL irradiance bake (IBL shadows) | RGBA half-float |

Enable through `scene.enableGeometryBufferRenderer(ratio?)` (added by
`geometryBufferRendererSceneComponent.ts`). Toggle individual outputs with
`enableDepth`, `enableNormal`, `enablePosition`, `enableVelocity`,
`enableVelocityLinear`, `enableReflectivity`, `enableScreenspaceDepth`,
`enableIrradiance`. The MRT is recreated on toggle.

Per-frame velocity computation stores `_previousTransformationMatrices` and
`_previousBonesTransformationMatrices` (`geometryBufferRenderer.ts:160-166`);
skinned meshes can be excluded via `excludedSkinnedMeshesFromVelocity`
(`geometryBufferRenderer.ts:171`) to avoid bone matrix uploads.

Consumers (built-in): `SSAO2RenderingPipeline`, `MotionBlurPostProcess`,
`ScreenSpaceReflectionPostProcess`, `IblShadowsRenderPipeline`. They typically
auto-enable the textures they need on the renderer.

## PrePassRenderer

Source: `packages/dev/core/src/Rendering/prePassRenderer.ts`

PrePass is a **shared MRT prepass** that combines outputs needed by multiple
effects so each effect doesn't keep its own G-buffer. Effects register
`PrePassEffectConfiguration` entries (subsurface, SSR2, SSAO2, motion blur),
and the prepass renderer figures out the union of MRT textures it must produce
and the order of post-processes that consume them.

Texture types are `Constants.PREPASS_*_TEXTURE_TYPE` (`prePassRenderer.ts:125-220`):
- `PREPASS_COLOR_TEXTURE_TYPE` - main HDR color
- `PREPASS_IRRADIANCE_*_TEXTURE_TYPE` - subsurface scattering input
- `PREPASS_POSITION_TEXTURE_TYPE`
- `PREPASS_VELOCITY_TEXTURE_TYPE`, `PREPASS_VELOCITY_LINEAR_TEXTURE_TYPE` - motion blur
- `PREPASS_REFLECTIVITY_TEXTURE_TYPE` - SSR2
- `PREPASS_DEPTH_TEXTURE_TYPE`, `PREPASS_SCREENSPACE_DEPTH_TEXTURE_TYPE` - SSAO2/SSR
- `PREPASS_NORMAL_TEXTURE_TYPE`, `PREPASS_WORLD_NORMAL_TEXTURE_TYPE`
- `PREPASS_ALBEDO_SQRT_TEXTURE_TYPE` - subsurface scattering
- `PREPASS_LOCAL_POSITION_TEXTURE_TYPE`

Enable via `scene.enablePrePassRenderer()` or implicitly by adding a post-
process that calls `prePassRenderer.markAsDirty()` and registers a
configuration. The renderer is dirty-driven; it rebuilds the MRT layout when
configurations change.

Notable settings:
- `mrtCount` (`prePassRenderer.ts:53`) - how many MRT slots are active.
- `excludedSkinnedMesh: AbstractMesh[]` - skinned meshes that should skip the
  prepass (heavy bone uploads).
- `excludedMaterials: Material[]` - materials to skip entirely.
- `generateNormalsInWorldSpace` (`prePassRenderer.ts:70`) - flips normal space
  for the prepass; marks all materials dirty.
- `samples` (`prePassRenderer.ts:95`) - MSAA samples on the prepass color
  target.
- `useSpecificClearForDepthTexture` (`prePassRenderer.ts:109`) - if true,
  clears depth to far plane (1 or 0 depending on reverse depth) instead of 0.

When **PrePassRenderer is enabled and a `GeometryBufferRenderer` already
exists**, the two are linked through `geometryBufferRenderer._linkPrePassRenderer`
so that the geometry buffer pulls its textures from the prepass MRT instead
of doing its own pass (`geometryBufferRenderer.ts:228-238`).

## Decision matrix

| Need | Use |
|---|---|
| Just depth for a custom shader | `DepthRenderer` |
| Depth + normals (e.g. SSAO1) | `GeometryBufferRenderer` |
| Subsurface scattering | `PrePassRenderer` (auto-enabled by SubSurfaceConfiguration) |
| SSR2, SSAO2, motion blur, IBL shadows | `PrePassRenderer` (effects register themselves) |
| Several of the above simultaneously | `PrePassRenderer` (avoids duplicate MRT passes) |

## Cost notes

- The depth-only renderer is the cheapest: one extra rasterization pass with
  color writes off and a minimal pixel shader (alpha-tested branch only when
  needed).
- G-buffer/prepass cost scales with `mrtCount`: each additional output is
  bandwidth (and on some hardware, an extra fragment-shader output requiring
  ROP slots).
- Skinned meshes inflate prepass cost because bone matrices have to be
  uploaded twice (main + prepass). Exclude them via `excludedSkinnedMesh`
  when motion blur on them isn't required.
- Transparent meshes are excluded from depth/G-buffer by default; turn on
  `forceDepthWriteTransparentMeshes` only when you actually need their depth.
- Half-float normals/depth save 50% bandwidth vs. float - keep that unless
  you see banding.
