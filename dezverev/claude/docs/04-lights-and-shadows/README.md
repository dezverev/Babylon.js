# Lights & Shadows (overview)

Babylon's lighting pipeline is split across two layers:

- **Lights** (`packages/dev/core/src/Lights/`) — emitters that contribute to the shading equation. Every light derives from the abstract `Light` (`packages/dev/core/src/Lights/light.ts:20`). Shadow-capable lights additionally implement `IShadowLight` via `ShadowLight` (`packages/dev/core/src/Lights/shadowLight.ts:125`).
- **Shadows** (`packages/dev/core/src/Lights/Shadows/`) — `ShadowGenerator` (`packages/dev/core/src/Lights/Shadows/shadowGenerator.ts:159`) and its CSM variant `CascadedShadowGenerator` (`packages/dev/core/src/Lights/Shadows/cascadedShadowGenerator.ts:43`).

The two are decoupled: lights know nothing about shadow maps until you attach a generator. `Light._shadowGenerators` (`packages/dev/core/src/Lights/light.ts:346`) is a `Map<Nullable<Camera>, IShadowGenerator>`, allowing per-camera shadow generators (used by XR, VR, mirror rendering, etc.).

## Light type taxonomy

| Class | Type ID | Casts shadow? | Source |
| --- | --- | --- | --- |
| `PointLight` | 0 | yes (cube or 2D) | `packages/dev/core/src/Lights/pointLight.ts:21` |
| `DirectionalLight` | 1 | yes (ortho) | `packages/dev/core/src/Lights/directionalLight.ts:24` |
| `SpotLight` | 2 | yes (perspective) | `packages/dev/core/src/Lights/spotLight.ts:28` |
| `HemisphericLight` | 3 | **no** (returns `null` from `getShadowGenerator`) | `packages/dev/core/src/Lights/hemisphericLight.ts:20` |
| `RectAreaLight` | 4 | no | `packages/dev/core/src/Lights/rectAreaLight.ts:22` |
| `ClusteredLightContainer` | 5 | — | `packages/dev/core/src/Lights/lightConstants.ts:97` |

Type IDs are reachable via the `Light.LIGHTTYPEID_*` constants (`packages/dev/core/src/Lights/light.ts:89-110`).

## The default cap: 4 simultaneous lights per material

Every material that goes through the standard light-binding helpers has a `_maxSimultaneousLights` field, defaulting to **4**:

- `StandardMaterial` — `packages/dev/core/src/Materials/standardMaterial.ts:527`
- `PBRBaseMaterial` — `packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts:702`
- `OpenPBRMaterial` — `packages/dev/core/src/Materials/PBR/openpbrMaterial.ts:1697`
- `BackgroundMaterial` — `packages/dev/core/src/Materials/Background/backgroundMaterial.ts:466`

The cap is consumed inside `materialHelper.functions.ts`:

```ts
// packages/dev/core/src/Materials/materialHelper.functions.ts:499
export function BindLights(scene: Scene, mesh: AbstractMesh, effect: Effect, defines: any, maxSimultaneousLights = 4): void {
    const len = Math.min(mesh.lightSources.length, maxSimultaneousLights);
    // ...
}

// :684
export function PrepareDefinesForLights(scene, mesh, defines, specularSupported, maxSimultaneousLights = 4, disableLighting = false): boolean
```

The default `maxSimultaneousLights = 4` propagates everywhere: bind, define preparation, fallback handling (`HandleFallbacksForShadows`, line 551), texture-readiness checks (`AreLightsTexturesReady`, line 660), uniform list assembly (`PrepareUniformsAndSamplersList`, line 1499). See `multiple-lights.md` for how to raise it and the perf consequences.

## Light/mesh affinity (inclusion / exclusion)

`Light` exposes four orthogonal filters used by `canAffectMesh` (`packages/dev/core/src/Lights/light.ts:563`):

| API | Default | Semantics |
| --- | --- | --- |
| `includedOnlyMeshes: AbstractMesh[]` | `[]` | If non-empty, *only* listed meshes are lit by this light. |
| `excludedMeshes: AbstractMesh[]` | `[]` | Listed meshes are never lit by this light. |
| `includeOnlyWithLayerMask: number` | `0` (off) | Bitmask AND against `mesh.layerMask`. 0 disables the check. |
| `excludeWithLayerMask: number` | `0` (off) | Bitmask AND; if any bit overlaps, the mesh is excluded. |

```ts
const light = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-1, -2, -1), scene);

// Only light the hero
light.includedOnlyMeshes = [hero];

// Or exclude UI quads
light.excludedMeshes.push(uiQuadA, uiQuadB);

// Layer-mask-based selection (useful with cameras that already filter by layer)
light.includeOnlyWithLayerMask = 0x1;
```

The arrays are *hooked* on assignment (`packages/dev/core/src/Lights/light.ts:806-864`): pushing to `light.excludedMeshes` automatically calls `mesh._resyncLightSource(this)`, so mutating the array works without an explicit refresh. Reassigning the property (`light.excludedMeshes = [...]`) re-hooks the new array.

## `renderPriority` and shadow-first ordering

`Light.renderPriority` (`packages/dev/core/src/Lights/light.ts:212`) drives `Scene.sortLightsByPriority()`. The comparator lives in `LightConstants.CompareLightsPriority` (`packages/dev/core/src/Lights/lightConstants.ts:105`) and applies two rules:

1. **Shadow-casting lights win.** Lights with `shadowEnabled = true` are sorted ahead of those without.
2. **Higher priority wins** (descending sort).

This matters precisely when the scene has more lights than `material.maxSimultaneousLights`: the first N in sorted order get the binding slots.

## `shadowEnabled` toggle

Each light has `shadowEnabled` (`packages/dev/core/src/Lights/light.ts:220`). Setting it to `false` short-circuits shadow binding in `Light._bindLight` (`packages/dev/core/src/Lights/light.ts:461`) and disables shadow defines without disposing the generator — useful for runtime quality toggles.

## `lightmapMode` (Light.LIGHTMAP_*)

Defined in `LightConstants` (`packages/dev/core/src/Lights/lightConstants.ts:33-45`) and surfaced on `Light` as static fields (`light.ts:51-63`):

| Constant | Value | Meaning |
| --- | --- | --- |
| `LIGHTMAP_DEFAULT` | 0 | Light contributes diffuse + specular; `material.lightmapTexture` is added/multiplied after all lighting (depends on `material.useLightmapAsShadowmap`). |
| `LIGHTMAP_SPECULAR` | 1 | Use the lightmap for diffuse; this light only contributes specular and dynamic shadows. |
| `LIGHTMAP_SHADOWSONLY` | 2 | Lightmap supplies all lighting; this light only contributes dynamic shadows. |

See `light-baking-and-ibl.md` for the integration story with baked GI.

## Intensity, falloff, and units

`Light.intensity` (`light.ts:142`) is multiplied by a photometric scale to produce the value actually passed to the shader. The scale is computed by `_computePhotometricScale` / `_getPhotometricScale` (`light.ts:891-954`).

| Mode | Constant | Applies to | Scale |
| --- | --- | --- | --- |
| Automatic | `INTENSITYMODE_AUTOMATIC` | all | Default. Resolves to ILLUMINANCE for directional, LUMINOUS_INTENSITY for point/spot. |
| Luminous power (lm) | `INTENSITYMODE_LUMINOUSPOWER` | point/spot | `1 / (4π)` |
| Luminous intensity (cd) | `INTENSITYMODE_LUMINOUSINTENSITY` | point/spot | `1.0` |
| Illuminance (lux) | `INTENSITYMODE_ILLUMINANCE` | directional | `1.0` |
| Luminance (nit) | `INTENSITYMODE_LUMINANCE` | point/spot | `radius²` |
| Luminance (nit) | `INTENSITYMODE_LUMINANCE` | directional | solid-angle from `radius` (treated as half-angle in radians, clamped to ≥0.001) |

Falloff is independent (`Light.FALLOFF_*`, `light.ts:25-42`): `FALLOFF_DEFAULT`, `FALLOFF_PHYSICAL` (inverse-square), `FALLOFF_GLTF`, `FALLOFF_STANDARD`. It is currently only respected by PBR materials.

## Bringing it together — minimum viable scene

```ts
const scene = new BABYLON.Scene(engine);

// Ambient fill (cannot cast shadows)
new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 1, 0), scene).intensity = 0.4;

// Key light with shadows
const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-1, -2, -1), scene);
sun.intensity = 1.0;
sun.position = new BABYLON.Vector3(50, 100, 50);   // used as the shadow camera origin

const shadowGen = new BABYLON.ShadowGenerator(1024, sun);
shadowGen.usePercentageCloserFiltering = true;     // PCF (WebGL2/WebGPU)
shadowGen.bias = 0.001;
shadowGen.normalBias = 0.02;

shadowGen.addShadowCaster(hero, true);             // includes descendants
ground.receiveShadows = true;
```

## Where the rest of the docs lives

- `light-types.md` — full API for every concrete light class.
- `shadow-generator.md` — `ShadowGenerator` deep dive (filters, bias, ESM, PCF, PCSS).
- `cascaded-shadows.md` — `CascadedShadowGenerator` for outdoor scenes.
- `multiple-lights.md` — exceeding 4 lights, perf cost.
- `light-baking-and-ibl.md` — lightmap modes, PBR IBL integration.
- `area-and-ies-lights.md` — `RectAreaLight` and IES profiles.
- `gotchas.md` — culling, acne, peter panning, normalBias tuning.
