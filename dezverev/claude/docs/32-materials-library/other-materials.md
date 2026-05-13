# Other materials — quick reference

Brief coverage of the remaining materials in `packages/dev/materials/`. Each is a thin wrapper around its `.fragment.fx`/`.vertex.fx` shader; properties are mostly self-explanatory.

## CellMaterial — `cell/cellMaterial.ts`

Cel-shaded / cartoon material. Quantizes diffuse lighting into discrete bands.

```ts
import { CellMaterial } from "@babylonjs/materials/cell";

const mat = new CellMaterial("cell", scene);
mat.diffuseTexture = new Texture("/textures/character.png", scene);
mat.computeHighLevel = false;     // false = high-perf cheap variant; true = better quality
```

Properties: `diffuseColor`, `diffuseTexture`, `computeHighLevel`. Pairs well with `EdgesRenderer` for outline-style toon look.

## FurMaterial — `fur/furMaterial.ts`

Shell-based fur using N concentric mesh passes with displaced positions and increasing alpha cutoff. Looks great on characters and grass; expensive.

```ts
import { FurMaterial } from "@babylonjs/materials/fur";

const fur = new FurMaterial("fur", scene);
fur.furLength = 5;
fur.furAngle = 0;
fur.furColor = new Color3(0.8, 0.5, 0.2);
fur.furSpacing = 4;
fur.furDensity = 20;
fur.furSpeed = 200;
fur.highLevelFur = true;        // gravity, wind, animation

bodyMesh.material = fur;

// Generate shell meshes (the actual rendered passes):
const shells = FurMaterial.FurifyMesh(bodyMesh, 30);   // 30 shells
```

Cost scales with shell count. 20–30 shells for hero characters; 10 for distant.

## GradientMaterial — `gradient/gradientMaterial.ts`

Two-color vertical (or arbitrary) gradient. Simple but ubiquitous for stylized scenes.

```ts
import { GradientMaterial } from "@babylonjs/materials/gradient";

const g = new GradientMaterial("g", scene);
g.topColor = new Color3(1, 0, 0);
g.bottomColor = new Color3(0, 0, 1);
g.offset = 0;
g.smoothness = 1;
g.scale = 1;
```

`offset` shifts the gradient line up/down; `smoothness` softens the transition; `scale` adjusts the gradient's frequency along the axis.

## LavaMaterial — `lava/lavaMaterial.ts`

Animated lava using a noise/distortion texture + diffuse.

```ts
import { LavaMaterial } from "@babylonjs/materials/lava";

const lava = new LavaMaterial("lava", scene);
lava.noiseTexture = new Texture("/textures/lavaNoise.jpg", scene);
lava.diffuseTexture = new Texture("/textures/lava.jpg", scene);
lava.speed = 0.5;
lava.fogColor = new Color3(1, 0, 0);
lava.unlit = false;
```

Combined with bloom (DefaultRenderingPipeline) for emissive heat shimmer.

## MixMaterial — `mix/mixMaterial.ts`

Two splat maps blending up to 8 textures. Like TerrainMaterial but with two splat textures for more variety.

```ts
import { MixMaterial } from "@babylonjs/materials/mix";

const m = new MixMaterial("m", scene);
m.mixTexture1 = new Texture("/mix1.png", scene);    // RGBA selects textures 1-4
m.mixTexture2 = new Texture("/mix2.png", scene);    // RGBA selects textures 5-8
// Then assign diffuseTexture1..8 and bumpTexture1..8.
```

For 8-way ground splatting (grass, dirt, rock, sand, snow, etc.).

## NormalMaterial — `normal/normalMaterial.ts`

Debug material rendering world-space normals as RGB. Invaluable for sanity-checking normal maps and tangent spaces.

```ts
import { NormalMaterial } from "@babylonjs/materials/normal";
mesh.material = new NormalMaterial("nrm", scene);
```

No properties to configure. Red = +X, Green = +Y, Blue = +Z.

## ShadowOnlyMaterial — `shadowOnly/shadowOnlyMaterial.ts`

Renders only the shadow cast on the surface, with transparent background. Use for invisible-ground catch-shadow surfaces (AR-style content over real-world feeds, or compositing CG over photos).

```ts
import { ShadowOnlyMaterial } from "@babylonjs/materials/shadowOnly";

const ground = MeshBuilder.CreateGround("shadowCatcher", { width: 10, height: 10 }, scene);
const so = new ShadowOnlyMaterial("so", scene);
so.shadowColor = new Color3(0, 0, 0);
so.activeLight = directionalLight;
ground.material = so;
ground.receiveShadows = true;
```

The ground appears fully transparent except where a shadow falls. Requires `light.shadowEnabled` and a `ShadowGenerator` covering the casters.

## SimpleMaterial — `simple/simpleMaterial.ts`

Minimal lit material: one texture + diffuse color + basic Phong lighting. Lighter than StandardMaterial when you don't need all of Standard's features.

```ts
import { SimpleMaterial } from "@babylonjs/materials/simple";

const s = new SimpleMaterial("s", scene);
s.diffuseTexture = new Texture("/wood.png", scene);
s.diffuseColor = new Color3(1, 1, 1);
```

Useful baseline for "I want a textured lit mesh and nothing fancier".

## TriPlanarMaterial — `triPlanar/triPlanarMaterial.ts`

World-space tri-planar texturing — no UVs required, blends 3 perpendicular projections by surface normal. Great for cliffs, voxel terrain, and procedural meshes that lack good UVs.

```ts
import { TriPlanarMaterial } from "@babylonjs/materials/triPlanar";

const tp = new TriPlanarMaterial("tp", scene);
tp.diffuseTextureX = new Texture("/rock-x.png", scene);
tp.diffuseTextureY = new Texture("/rock-y.png", scene);
tp.diffuseTextureZ = new Texture("/rock-z.png", scene);
tp.tileSize = 2;
tp.sharpness = 4;
```

`sharpness` controls how abrupt the blend is between the three projection axes; higher = sharper boundary, lower = wider blend zone.

Three diffuse textures (X, Y, Z) and optionally three bump textures. Works on any mesh — no UV unwrap required. Cost is ~3x a regular textured material (3 samples per channel).

## Performance comparison

Approximate cost (lower = cheaper):

| Material | Relative cost |
|---|---|
| SimpleMaterial | 1.0 |
| StandardMaterial | 1.5 |
| NormalMaterial / ShadowOnlyMaterial | 0.5 |
| GradientMaterial / CellMaterial | 0.7 |
| GridMaterial | 0.8 |
| LavaMaterial / FireMaterial | 1.2 |
| WaterMaterial | 4.0 (due to RTTs) |
| TerrainMaterial | 2.5 |
| TriPlanarMaterial | 2.0 |
| MixMaterial | 3.5 |
| SkyMaterial | 1.0 |
| FurMaterial (30 shells) | 30 (one pass per shell) |
| PBRMaterial (core) | 3-5 |

Use the cheap ones where you can.
