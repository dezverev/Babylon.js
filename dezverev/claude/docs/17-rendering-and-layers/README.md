# Rendering Pipeline & Layers

This module covers everything that orchestrates draw calls inside a Babylon scene
*after* meshes, materials and lights have been resolved: the rendering manager,
helper renderers (edges, outlines, bounding boxes, depth, geometry buffer,
prepass), screen-space layers (highlight, glow, custom effect layers, fluid,
IBL shadows) and lens flares.

## Pipeline of a single frame

Babylon does not have a monolithic render graph. Instead, `Scene.render()` walks
a series of "scene stages" (see `sceneComponent.ts`) that components register
into. Per camera, the high-level order is:

1. **Custom render targets** for the camera (shadow maps, depth renderer,
   geometry buffer, prepass, mirror RTTs, post process RenderPipelines).
2. **Clear** the back buffer (`Scene.autoClear`, `Scene.autoClearDepthAndStencil`,
   `Scene.clearColor`).
3. **Background layers** (`Layer.isBackground = true`) blit a full-screen quad
   without depth.
4. **Rendering groups 0..MAX_RENDERINGGROUPS-1** are walked by
   `RenderingManager.render()` (`packages/dev/core/src/Rendering/renderingManager.ts:197`).
   Within each group `RenderingGroup.render()`
   (`packages/dev/core/src/Rendering/renderingGroup.ts:123`) draws in this
   order:
   - **Depth-only** submeshes (front-to-back z-pre-pass for `material.needDepthPrePass`).
   - **Opaque** submeshes (sorted by `opaqueSortCompareFn`, default
     `PainterSortCompare` grouping by material then mesh).
   - **Alpha-test** submeshes (same painter sort by default).
   - **Sprites** (stencil disabled).
   - **Particles**.
   - **Transparent** submeshes (sorted back-to-front via
     `defaultTransparentSortCompare` so blending is correct). Order-Independent
     Transparency hooks in here through `DepthPeelingRenderer` when
     `scene.useOrderIndependentTransparency` is on.
   - **Edges renderers** registered by meshes in this group.
   - Between groups the depth buffer is optionally cleared (per
     `RenderingManager.setRenderingAutoClearDepthStencil`).
5. **Foreground `Layer`s** (`isBackground = false`).
6. **Per-camera post-process chain** (the post-process / pipeline manager).
7. **Effect layers compose pass** (`HighlightLayer`, `GlowLayer`, custom
   `EffectLayer` derivatives). These draw their RTT into the back buffer with
   additive/combine blending after the main scene was rendered.
8. **Lens flare systems** (`LensFlareSystem.render()`,
   `packages/dev/core/src/LensFlares/lensFlareSystem.ts:279`).
9. **Bounding box renderer** (drawn after meshes per group via the after-draw
   scene stage).
10. **Outline / overlay renderer** runs as `before/afterRenderingMesh` hooks
    interleaved with regular mesh draws, not at a fixed pipeline stage.
11. **Utility layers** (`UtilityLayerRenderer.render()`,
    `packages/dev/core/src/Rendering/utilityLayerRenderer.ts:372`) render an
    entirely separate `Scene` on top, optionally clearing depth.
12. **GUI / fullscreen UI** is just another foreground `Layer` or
    `AdvancedDynamicTexture` blitted last.

## Subsystem map

| Subsystem | Purpose | File |
|---|---|---|
| `RenderingManager` | Buckets submeshes/sprites/particles into rendering groups, owns sort fns, auto-clear policy | `Rendering/renderingManager.ts` |
| `RenderingGroup` | Per-group draw loop for opaque/alpha-test/transparent/sprites/particles/edges | `Rendering/renderingGroup.ts` |
| `EdgesRenderer` | Geometric wire-frame on detected sharp edges of a mesh | `Rendering/edgesRenderer.ts` |
| `OutlineRenderer` | Inverted-hull outline + overlay, hooked into mesh draw | `Rendering/outlineRenderer.ts` |
| `DepthRenderer` | Standalone depth RTT for SSR/SSAO/MotionBlur or custom shaders | `Rendering/depthRenderer.ts` |
| `GeometryBufferRenderer` | MRT G-Buffer (depth, normal, position, velocity, reflectivity, ...) | `Rendering/geometryBufferRenderer.ts` |
| `PrePassRenderer` | Combined MRT prepass driving subsurface, SSR2, SSAO2, motion blur | `Rendering/prePassRenderer.ts` |
| `BoundingBoxRenderer` | Wireframe of mesh AABBs (debug + occlusion queries) | `Rendering/boundingBoxRenderer.ts` |
| `UtilityLayerRenderer` | Secondary `Scene` for gizmos / handles that don't clash with the main scene | `Rendering/utilityLayerRenderer.ts` |
| `FluidRenderer` | Screen-space fluid surfaces from particle systems | `Rendering/fluidRenderer/fluidRenderer.ts` |
| `IblShadowsRenderPipeline` | Voxelized IBL shadows (PostProcessRenderPipeline) | `Rendering/IBLShadows/iblShadowsRenderPipeline.ts` |
| `EffectLayer` (abstract) | RTT-of-meshes + compositing pass framework | `Layers/effectLayer.ts` |
| `HighlightLayer` | Stencil-based selection glow | `Layers/highlightLayer.ts` |
| `GlowLayer` | Emissive-driven bloom-like glow | `Layers/glowLayer.ts` |
| `Layer` | Plain full-screen textured quad (background/foreground) | `Layers/layer.ts` |
| `LensFlareSystem` / `LensFlare` | Projected lens flares with occlusion test | `LensFlares/lensFlareSystem.ts`, `LensFlares/lensFlare.ts` |

## Documents in this section

- [rendering-manager.md](rendering-manager.md) - rendering groups, sort funcs, autoClear
- [edges-renderer.md](edges-renderer.md)
- [outline-renderer.md](outline-renderer.md) - inverted-hull outlines & overlays
- [depth-and-prepass.md](depth-and-prepass.md) - DepthRenderer, GeometryBufferRenderer, PrePassRenderer
- [bounding-box-renderer.md](bounding-box-renderer.md)
- [effect-layer.md](effect-layer.md) - base RTT+compose framework
- [highlight-layer.md](highlight-layer.md)
- [glow-layer.md](glow-layer.md)
- [utility-layer.md](utility-layer.md)
- [lens-flares.md](lens-flares.md)
- [fluid-renderer.md](fluid-renderer.md)
- [ibl-shadows-renderer.md](ibl-shadows-renderer.md)
