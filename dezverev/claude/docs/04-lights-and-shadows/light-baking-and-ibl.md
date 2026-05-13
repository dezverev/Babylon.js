# Light baking and IBL integration

This page covers how Babylon mixes dynamic per-light shading with two forms of pre-computed lighting:

- **Lightmaps** — per-mesh textures with pre-baked direct + indirect lighting, controlled by per-light `lightmapMode`.
- **Image-based lighting (IBL)** — environment textures providing diffuse and specular irradiance, controlled by the PBR material's `environmentTexture` / `reflectionTexture`.

## `lightmapMode` (the per-light switch)

Defined as static constants on `Light` (`packages/dev/core/src/Lights/light.ts:51-63`) which forward to `LightConstants` (`packages/dev/core/src/Lights/lightConstants.ts:33-45`):

```ts
Light.LIGHTMAP_DEFAULT      = 0;   // light contributes diffuse + specular normally
Light.LIGHTMAP_SPECULAR     = 1;   // lightmap = diffuse; this light only adds specular + shadows
Light.LIGHTMAP_SHADOWSONLY  = 2;   // lightmap = all lighting; this light only adds shadows
```

Set on a per-light basis:

```ts
light.lightmapMode = BABYLON.Light.LIGHTMAP_SHADOWSONLY;
```

The setter marks materials dirty (`packages/dev/core/src/Lights/light.ts:313`) so shaders recompile with the new define.

### How the modes interact with `material.lightmapTexture`

The material owns the lightmap texture. `StandardMaterial.lightmapTexture` and `PBRMaterial.lightmapTexture` follow the same rules. The behaviour depends on `material.useLightmapAsShadowmap`:

| `lightmapMode` | What the light shader contributes | Lightmap role |
| --- | --- | --- |
| `LIGHTMAP_DEFAULT` | full diffuse + specular + shadow | added/multiplied **after** lighting; if `useLightmapAsShadowmap = true` the lightmap is multiplied (shadow modulation), else added (additive bake). |
| `LIGHTMAP_SPECULAR` | specular + shadow only | provides the diffuse channel directly. |
| `LIGHTMAP_SHADOWSONLY` | shadow only (no direct lighting math) | provides full direct lighting (diffuse + specular). |

### Why this matters

Typical workflow for a baked-lighting scene with a single dynamic shadow caster (the sun):

1. Bake the static scene's lighting into per-mesh lightmaps (using an external tool, or Babylon's `LightmapperRTX` / `BakingUtilities`).
2. Set every mesh's `material.lightmapTexture` to the baked map.
3. On the sun light: `sun.lightmapMode = BABYLON.Light.LIGHTMAP_SHADOWSONLY`.
4. The lightmap drives all direct lighting; the sun only contributes the *dynamic* shadow under moving objects (e.g. the player).

Without `LIGHTMAP_SHADOWSONLY`, the sun would double-light the scene (once from the bake, once from real-time).

### Detecting "all lights are baked"

The fragment lighting blocks check `LIGHTMAP_SHADOWSONLY` per light and short-circuit the BRDF call when every active light is in that mode. See the shader includes:

- `packages/dev/core/src/Shaders/ShadersInclude/lightFragment.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/lightsFragmentFunctions.fx`
- `packages/dev/core/src/Shaders/ShadersInclude/shadowsFragmentFunctions.fx`

(These are FX files consumed by the `Effect` system; check the `#define LIGHTMAPEXCLUDED<n>` / `LIGHTMAPNOSPECULAR<n>` branches.)

## Image-based lighting (PBR)

PBR materials use IBL for both diffuse irradiance and specular reflection. This is *independent* of `lightmapMode` — IBL provides indirect lighting, lightmaps provide direct-baked + indirect-baked lighting.

Relevant material properties (see `04-materials` once written, or `packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts`):

```ts
pbr.environmentTexture = CubeTexture.CreateFromPrefilteredData(url, scene);
pbr.reflectionTexture  = pbr.environmentTexture;
pbr.environmentIntensity = 1.0;     // master IBL gain
pbr.useRadianceOcclusion = true;
pbr.useHorizonOcclusion = true;
```

The HDR environment is **prefiltered** offline (mip levels = roughness). Babylon has utilities:

- `CubeTexture.CreateFromPrefilteredData(url, scene)` for `.env` files
- `HDRCubeTexture` for `.hdr` (real-time prefiltering)
- `Scene.environmentTexture` provides a scene-level default

### IBL vs `HemisphericLight`

A hemispheric light gives a cheap two-tone "ambient" that doesn't match PBR. With PBR, **replace `HemisphericLight` with a proper IBL environment**. The directional sun then handles the high-frequency lighting, IBL handles the low-frequency ambient + reflection.

A common minimal PBR setup:

```ts
scene.environmentTexture = BABYLON.CubeTexture.CreateFromPrefilteredData("studio.env", scene);
scene.environmentIntensity = 1.2;

const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-1, -2, -1), scene);
sun.intensity = 3;
sun.intensityMode = BABYLON.Light.INTENSITYMODE_ILLUMINANCE;

const sg = new BABYLON.ShadowGenerator(2048, sun);
sg.useContactHardeningShadow = true;
```

### Combining lightmaps + IBL + dynamic shadows

A high-end "static world, dynamic actors" pipeline:

```ts
// Static meshes — fully baked lighting + IBL for reflections
for (const m of staticMeshes) {
    const mat = m.material as BABYLON.PBRMaterial;
    mat.lightmapTexture = bakedAO[m.name];
    mat.useLightmapAsShadowmap = false;   // additive bake (irradiance map)
}

// Dynamic sun — only contributes shadows on static meshes
sun.lightmapMode = BABYLON.Light.LIGHTMAP_SHADOWSONLY;
for (const m of staticMeshes) {
    m.receiveShadows = true;
}

// Dynamic meshes — full direct lighting from sun + IBL
for (const m of dynamicMeshes) {
    m.receiveShadows = true;
    // do NOT set lightmapTexture
    sg.addShadowCaster(m, true);
}
```

The static meshes get their direct lighting from the lightmap and indirect from IBL; the sun only deposits the player's shadow on them. Dynamic meshes use the sun for direct + IBL for indirect.

### Per-mesh lightmap UV

Materials read the lightmap UV from `mesh.material.lightmapTextureMatrix` (and `mesh` UV set 0/1/2 via `material.lightmapTexture.coordinatesIndex`). Bake outputs typically use UV1; set:

```ts
mat.lightmapTexture = lightmap;
mat.lightmapTexture.coordinatesIndex = 1;   // UV1 channel
```

## Tradeoffs

| Approach | Cost | Quality | Static? |
| --- | --- | --- | --- |
| Real-time lights only | high (fragment + shadow passes) | full dynamic | no |
| IBL only (no direct lights) | low | only indirect; flat highlights | partly |
| Baked lightmaps + IBL + dynamic shadow sun | low real-time, expensive offline | best static quality | yes |
| `LIGHTMAP_SPECULAR` (split bake) | medium | static diffuse, dynamic specular | partly |
| `LIGHTMAP_SHADOWSONLY` | low | matches bake exactly | yes |

## See also

- `light-types.md` — `HemisphericLight` is not a substitute for IBL when using PBR.
- `shadow-generator.md` for shadow caster setup combined with `LIGHTMAP_SHADOWSONLY`.
- (Future) `04-materials/` for the PBR material API, environment texture prefiltering, and `lightmapTexture` / `useLightmapAsShadowmap` details.
