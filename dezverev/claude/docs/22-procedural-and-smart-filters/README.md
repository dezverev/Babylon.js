# 22. Procedural Textures & Smart Filters

Babylon.js ships three distinct graph/shader-driven authoring systems. They look similar from a distance (each turns inputs into pixels) but they sit at different layers of the engine. This module documents the two simpler ones (procedural textures, smart filters) and contrasts them with NodeMaterial (covered under `06-materials-core`).

## At a glance

| System | Output | Authoring style | Graph? | Runtime | Typical use |
| --- | --- | --- | --- | --- | --- |
| `ProceduralTexture` | A single `Texture` (rendered into an FBO) | Hand-written GLSL/WGSL fragment shader + `setFloat/setVector/setColor` | No — one shader, one pass | Re-rendered every N frames per `refreshRate` | Generate brick/wood/cloud/noise textures, feed them into any material |
| `SmartFilter` | A chain of full-screen passes ending in canvas or RT | Compose blocks (`InputBlock`, `ShaderBlock`, `AggregateBlock`, …) connected via `ConnectionPoint`s | Yes — directed acyclic graph optimized at compile time | `SmartFilterRuntime.render()` (one command buffer per frame) | 2D image processing: tints, blurs, transitions, sprite sheets, kaleidoscopes |
| `NodeMaterial` | A full PBR/standard `Material` applied to meshes | Build a graph in the Node Material Editor or via `NodeMaterialBlock`s | Yes — full vertex+fragment graph | Standard material pipeline (per-frame, per-mesh) | Replace `StandardMaterial`/`PBRMaterial` with custom shading on geometry |

Mental model:

```
ProceduralTexture  --> "just give me a Texture from a fragment shader"
SmartFilter        --> "build a 2D post-pipeline as a node graph and render it"
NodeMaterial       --> "build a mesh material as a node graph"
```

A `ProceduralTexture` can be the source of a `Texture` input inside a `SmartFilter`. A `SmartFilter` can render into an offscreen `RenderTargetWrapper` whose texture can in turn feed a `Material` (including a `NodeMaterial`). The three layers compose, but they have distinct lifetimes, file layouts, and packages.

## Packages

| Package | Path | Purpose |
| --- | --- | --- |
| `core/Materials/Textures/Procedurals` | `packages/dev/core/src/Materials/Textures/Procedurals/` | The `ProceduralTexture` base class, `CustomProceduralTexture` (JSON-driven), `NoiseProceduralTexture`, and the scene component that drives them. |
| `proceduralTextures` | `packages/dev/proceduralTextures/src/` | Bundled, ready-to-use procedurals (brick, cloud, fire, grass, marble, normalMap, perlinNoise, road, starfield, wood). |
| `smartFilters` | `packages/dev/smartFilters/src/` | The smart filter graph engine: `SmartFilter`, `BaseBlock`, `ShaderBlock`, `AggregateBlock`, `ConnectionPoint`, the runtime, optimizer, serializer/deserializer, GLSL parser. |
| `smartFilterBlocks` | `packages/dev/smartFilterBlocks/src/` | Concrete block library + registrations (BlackAndWhite, Pixelate, Contrast, Blur, Composition, GreenScreen, Tint, Sprite Sheet, etc.). |
| `lottiePlayer` | `packages/dev/lottiePlayer/src/` | Lottie playback; today it is a standalone WebGL/Worker renderer and does **not** consume `smartFilters` directly, despite the name proximity. See `lottie-and-smart-filters.md`. |

## Document map

1. [`procedural-texture.md`](./procedural-texture.md) – `ProceduralTexture` API: shader source forms, uniform setters, refresh rate, cube/3D support, `render()` lifecycle.
2. [`custom-procedural-texture.md`](./custom-procedural-texture.md) – `CustomProceduralTexture`: how a folder of `config.json` + `custom.fragment.fx` becomes a runtime texture.
3. [`procedurals-library.md`](./procedurals-library.md) – Catalog of the bundled procedurals with constructor signatures, public properties and typical settings.
4. [`smart-filters-overview.md`](./smart-filters-overview.md) – The Smart Filter object model: filter, blocks, connection points, runtime data, target textures.
5. [`smart-filters-blocks.md`](./smart-filters-blocks.md) – The block library shipped in `smartFilterBlocks`: types, namespaces, what each block does.
6. [`smart-filters-runtime.md`](./smart-filters-runtime.md) – `SmartFilterRuntime`, the optimizer, the render-target generator, serializer/deserializer.
7. [`smart-filters-authoring.md`](./smart-filters-authoring.md) – Writing custom blocks (programmatic `ShaderBlock`, annotated `.glsl`, `CustomShaderBlock` from JSON, aggregate blocks).
8. [`lottie-and-smart-filters.md`](./lottie-and-smart-filters.md) – Where Lottie sits relative to smart filters today.

## When to pick what

- Need a tileable noise/brick/marble texture on a regular `StandardMaterial` or `PBRMaterial`? → `ProceduralTexture` (or one of the bundled procedurals).
- Need to chain "video → green screen → blur → composition" against a 2D canvas? → `SmartFilter`.
- Need a custom `Material` for a mesh (PBR-style lighting, vertex displacement, etc.)? → `NodeMaterial` (see `06-materials-core`). Procedural textures and smart filters can _feed_ such a material via their `Texture`/RT outputs, but they do not replace it.

