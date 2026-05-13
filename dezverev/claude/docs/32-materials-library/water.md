# WaterMaterial

`packages/dev/materials/src/water/waterMaterial.ts`

Real-time reflective + refractive water surface. Uses two RTTs: a reflection probe (renderList: above-water meshes) and a refraction probe (renderList: below-water meshes), composited with Fresnel and normal-mapped wave distortion.

## Construction

```ts
import { WaterMaterial } from "@babylonjs/materials/water";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";

const water = new WaterMaterial("water", scene, new Vector2(512, 512));
water.bumpTexture = new Texture("/textures/waterbump.png", scene);

// Register what reflects / refracts:
water.addToRenderList(skybox);
water.addToRenderList(island);
water.addToRenderList(boat);

waterMesh.material = water;
```

The second constructor arg is the size of the reflection/refraction RTTs. Larger = sharper reflections, much higher GPU cost.

## Key properties

```ts
public bumpTexture: BaseTexture;                              // waterMaterial.ts:110
public windForce: number = 6;                                 // waterMaterial.ts:135
public waveHeight: number = 0.4;                              // waterMaterial.ts:145
public bumpHeight: number = 0.4;                              // waterMaterial.ts:150
public fresnelSeparate: boolean;                              // waterMaterial.ts:165
public waterColor: Color3 = new Color3(0.1, 0.1, 0.6);        // waterMaterial.ts:179
public colorBlendFactor: number = 0.2;                        // waterMaterial.ts:184
public waterColor2: Color3 = new Color3(0.1, 0.1, 0.6);       // waterMaterial.ts:189
public colorBlendFactor2: number = 0.2;                       // waterMaterial.ts:194
public waveLength: number = 0.1;                              // waterMaterial.ts:199
public waveSpeed: number = 1.0;                               // waterMaterial.ts:205
public windDirection: Vector2;
public disableClipPlane: boolean;
public renderTargetsEnabled: boolean;
```

| Property | Effect |
|---|---|
| `bumpTexture` | Normal map driving wave perturbation; must tile seamlessly |
| `windForce` | Strength of wave displacement |
| `windDirection` | 2D direction (default `Vector2(0, 1)`) |
| `waveHeight` | Multiplier on vertex displacement |
| `bumpHeight` | Multiplier on fragment normal distortion |
| `waveLength` | Scale of the wave UVs (smaller = denser ripples) |
| `waveSpeed` | Animation speed |
| `waterColor` / `waterColor2` | Tints applied at different incidence angles |
| `colorBlendFactor` / `colorBlendFactor2` | How strongly each tint mixes with the reflection/refraction |
| `fresnelSeparate` | If true, use independent fresnel for refraction vs reflection |

## Render list

`water.addToRenderList(mesh)` adds a mesh to BOTH reflection and refraction probes. To control them separately:

```ts
water.reflectionTexture!.renderList!.push(...);
water.refractionTexture!.renderList!.push(...);
```

Important: don't add the water mesh itself to either list — infinite recursion / black artifacts.

## Disabling RTTs

```ts
water.renderTargetsEnabled = false;
```

Skips reflection + refraction render passes. The water still renders but with constant fallback color. Useful for distant water tiles where dynamic reflection isn't worth the cost.

## Performance tips

- RTT size dominates cost. `512x512` is fine for closeups; `256x256` for mid-range; `128x128` if you can hide the loss.
- Set `water.reflectionTexture.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME` (default) or downgrade to `_EVERYTWOFRAMES` to halve cost.
- Add only **visible-above-water-from-water-surface** meshes to the render list — anything underwater never contributes to the reflection.
- For LOD: have a `WaterMaterial`-textured patch near the camera and a cheaper `StandardMaterial` skirt farther out.

## Wave displacement

Vertex shader displaces the water mesh by sampling the bump texture. So the water needs reasonable vertex density to show waves:

```ts
const waterMesh = MeshBuilder.CreateGround("water", { width: 512, height: 512, subdivisions: 64 }, scene);
```

`subdivisions = 64` works for a ~512-unit pond. For ocean-scale, use a denser tessellation or accept that waves are mostly normal-mapped (no silhouette).

## Combining with sky

The classic setup pairs `WaterMaterial` with `SkyMaterial` on a skybox:

```ts
const sky = new SkyMaterial("sky", scene);
sky.backFaceCulling = false;
const skybox = MeshBuilder.CreateBox("skybox", { size: 1000 }, scene);
skybox.material = sky;

water.addToRenderList(skybox);   // sky reflects in water
```

## Gotchas

- **Clip plane**: water relies on a clip plane to separate the reflection pass (only above) from the refraction pass (only below). Don't manually override `scene.clipPlane` during water rendering.
- **Underwater camera**: the material's effect breaks down when the camera goes below the surface. Either prevent camera-below-water (collision constraint), swap to a different "underwater" material, or apply a separate underwater post-process.
- **Cascaded shadow maps**: water's RTT passes don't include shadow maps from CSM by default. Visual shadows on reflections / refractions need explicit handling.
- **Transparency sorting**: water uses `alphaBlend`. If you have other transparent meshes nearby, sorting artifacts are likely. Move water to a dedicated `renderingGroupId`.

## Source extras

For more exotic water (cubemap reflections, planar-only, deep-ocean simulation), `WaterMaterial` is a starting point — clone the `.fx` file and customize.
