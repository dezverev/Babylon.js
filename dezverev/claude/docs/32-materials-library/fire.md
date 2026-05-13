# FireMaterial

`packages/dev/materials/src/fire/fireMaterial.ts`

Animated procedural fire effect using three textures: base diffuse, distortion (animates UVs), and opacity (mask). Cheap, looks great on a billboarded plane.

## Construction

```ts
import { FireMaterial } from "@babylonjs/materials/fire";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";

const fire = new FireMaterial("fire", scene);
fire.diffuseTexture = new Texture("/textures/fire.jpg", scene);
fire.distortionTexture = new Texture("/textures/distortion.png", scene);
fire.opacityTexture = new Texture("/textures/fire-opacity.jpg", scene);
fire.speed = 5.0;

firePlane.material = fire;
```

## Properties

```ts
public diffuseTexture: Nullable<BaseTexture>;        // fireMaterial.ts:67
public distortionTexture: Nullable<BaseTexture>;     // fireMaterial.ts:72
public opacityTexture: Nullable<BaseTexture>;        // fireMaterial.ts:77
public speed = 1.0;                                  // fireMaterial.ts:83
public alphaThreshold: number;
```

| Property | Effect |
|---|---|
| `diffuseTexture` | Base fire color texture (yellow/orange/red gradient is typical) |
| `distortionTexture` | Normal-map-like texture that warps the UVs over time |
| `opacityTexture` | Alpha mask shaping the silhouette (matches the diffuse art) |
| `speed` | Animation speed multiplier |
| `alphaThreshold` | Alpha test cutoff (alphaMode is alphaTest by default) |

## Setup

Apply to a billboarded plane:

```ts
const firePlane = MeshBuilder.CreatePlane("fire", { width: 2, height: 4 }, scene);
firePlane.billboardMode = Mesh.BILLBOARDMODE_ALL;       // always face camera
firePlane.material = fire;
```

For larger fires, use 2-3 stacked planes with slightly different speeds and offsets to break up tiling.

## Asset notes

The three textures are mandatory:
- **Diffuse**: vertical fire gradient image. The Babylon Playground's `/textures/fire.jpg` is the canonical example.
- **Distortion**: any RG noise — wood grain works, normal maps work, perlin noise works.
- **Opacity**: greyscale mask of the fire silhouette. Black = transparent.

The shader scrolls the distortion texture UVs over time and uses it to offset the diffuse + opacity sampling. Hence the "flicker" without baked frame animation.

## Cost

Extremely cheap — 3 texture samples, simple math, alpha test. Suitable for mobile and Quest.

## Limitations

- Single-plane fire reads poorly from below or beside the camera. Stack 2–3 planes at different orientations, or use `billboardMode = ALL` (the plane always rotates to face you).
- Won't interact with scene lighting — it's emissive-only. Don't expect a torch to illuminate the wall behind it; pair with a `PointLight` for actual scene lighting.
- No proper alpha sorting; if you stack multiple fires near each other, sorting artifacts may show.

## Combining with particles

For richer fire, combine a `FireMaterial`-textured plane (the bright core) with a `ParticleSystem` (smoke + sparks):

```ts
const flame = MeshBuilder.CreatePlane("flameCore", { width: 1, height: 2 }, scene);
flame.material = fire;
flame.billboardMode = Mesh.BILLBOARDMODE_ALL;

const smoke = new ParticleSystem("smoke", 200, scene);
// ... particle config
smoke.start();
```

## Animation observation

Time advances based on `engine.getDeltaTime()`. If `engine.runRenderLoop` is paused, the fire animation pauses. To keep animating when paused (cutscenes), drive `fire.speed` manually or override the shader uniform.

## When to use something else

For physically-based fire / volumetric smoke, `FireMaterial` is too simple. Consider `GPUParticleSystem` with custom shaders or a community volumetric solution. For 2D-style stylized flames, `FireMaterial` is unbeatable for the cost.
