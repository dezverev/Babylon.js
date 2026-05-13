# Materials Library

The `packages/dev/materials` package ships specialized materials that aren't in core. Each is an independent class extending `PushMaterial` (or `StandardMaterial`/`PBRMaterial` via `CustomMaterial`/`PBRCustomMaterial`).

Side-import the ones you need to keep your bundle tight:

```ts
import { WaterMaterial } from "@babylonjs/materials/water";
import { FireMaterial } from "@babylonjs/materials/fire";
import { GridMaterial } from "@babylonjs/materials/grid";
// etc.
```

## Catalog

| Material | Source folder | Doc |
|---|---|---|
| `WaterMaterial` | `water/` | [water.md](water.md) |
| `FireMaterial` | `fire/` | [fire.md](fire.md) |
| `GridMaterial` | `grid/` | [grid.md](grid.md) |
| `TerrainMaterial` | `terrain/` | [terrain.md](terrain.md) |
| `SkyMaterial` | `sky/` | [sky.md](sky.md) |
| `FurMaterial` | `fur/` | [fur.md](fur.md) |
| `GradientMaterial` | `gradient/` | [gradient.md](gradient.md) |
| `CellMaterial` | `cell/` | [cell.md](cell.md) |
| `LavaMaterial` | `lava/` | [lava.md](lava.md) |
| `NormalMaterial` | `normal/` | [normal.md](normal.md) |
| `MixMaterial` | `mix/` | [mix.md](mix.md) |
| `TriPlanarMaterial` | `triPlanar/` | [tri-planar.md](tri-planar.md) |
| `ShadowOnlyMaterial` | `shadowOnly/` | [shadow-only.md](shadow-only.md) |
| `SimpleMaterial` | `simple/` | [simple.md](simple.md) |
| `CustomMaterial` (extends StandardMaterial) | `custom/` | [custom-and-extending.md](custom-and-extending.md) |
| `PBRCustomMaterial` (extends PBRMaterial) | `custom/` | [custom-and-extending.md](custom-and-extending.md) |

All materials in this package are dual-language (GLSL + WGSL — note each folder has a `wgsl/` subdirectory) and work on both WebGL2 and WebGPU.

## Common pattern

Each material extends `PushMaterial` and follows the same idiom:

```ts
const mat = new XxxMaterial("name", scene);
// configure properties
mesh.material = mat;
```

Mostly drop-in replacements for `StandardMaterial` from a usage perspective — they expose familiar properties (`diffuseTexture`, `alpha`, `backFaceCulling`) plus material-specific ones (e.g. `WaterMaterial.waveHeight`).

## When NOT to use this package

- For 99% of PBR-rendered scenes, use `PBRMaterial` from core.
- For `StandardMaterial` use cases plus minor shader injection: prefer `CustomMaterial` (it lives in this package) over rolling a full custom material.
- For complex visuals authored by an artist: `NodeMaterial` from core gives a visual graph.

This library shines for:
- Stylized rendering (cel-shading, gradients, lava)
- Procedural environments (sky, grid, terrain splatting)
- Special effects (fire, water, fur)
- Debug visualizations (normal material)

## Performance disclaimer

These materials are not as carefully optimized as `StandardMaterial`/`PBRMaterial`. Specifically:

- `WaterMaterial` uses two RTTs (reflection + refraction) per frame.
- `FurMaterial` uses N shell passes (configurable via `quality`).
- `TerrainMaterial` blends 3 diffuse + 3 bump textures per pixel.

Profile carefully if you're targeting mobile / Quest.

## CustomMaterial: the power tool

`CustomMaterial` extends `StandardMaterial` with hooks to inject custom shader code at specific points in the standard pipeline. It's underdocumented but extremely useful — see [custom-and-extending.md](custom-and-extending.md). Common use: "I want PBR-like results but with a tiny extra distortion at a specific shader stage" — inject the distortion and let StandardMaterial do the rest.

`PBRCustomMaterial` is the same idea but extending `PBRMaterial`.
