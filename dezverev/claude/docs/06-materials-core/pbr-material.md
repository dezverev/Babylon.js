# `PBRMaterial`

> `packages/dev/core/src/Materials/PBR/pbrMaterial.ts` — `export class PBRMaterial extends PBRBaseMaterial` (`pbrMaterial.ts:19`)
>
> Base: `PBRBaseMaterial extends PushMaterial` (`pbrBaseMaterial.ts`, 2509 lines)

Babylon's physically-based rendering material. Implements a glTF-2.0
compatible metallic-roughness shading model, an optional spec-gloss
workflow, full image-based lighting, and five toggleable sub-shaders
(clearcoat, sheen, anisotropy, sub-surface, iridescence) plus BRDF tuning.

Two convenience subclasses with stricter property sets exist:

- `PBRMetallicRoughnessMaterial` — glTF MR workflow only.
- `PBRSpecularGlossinessMaterial` — glTF SG workflow only.

Both extend `PBRBaseSimpleMaterial`, which extends `PBRBaseMaterial`. Use
`PBRMaterial` itself when you want to expose every knob (debug tools,
authoring); use the simpler subclasses for engine-controlled paths.

## Construction

```ts
constructor(name: string, scene?: Scene, forceGLSL = false);
// pbrMaterial.ts:665
public override getClassName(): string;  // "PBRMaterial"
```

The constructor calls
`this._environmentBRDFTexture = GetEnvironmentBRDFTexture(scene)`
(`pbrMaterial.ts:668`), which lazily creates a small RGBD lookup texture
shared by all PBR materials of the scene.

## Transparency constants

`PBRMaterial.PBRMATERIAL_OPAQUE / ALPHATEST / ALPHABLEND / ALPHATESTANDBLEND`
mirror the base `Material.MATERIAL_*` values (0..3). Use either set; PBR
re-exports them so glTF-loader code can stay self-contained.

## Workflows: metallic-roughness vs specular-glossiness

PBR can be driven from one of two equivalent parameterizations. The flags
that switch between them all live on `PBRMaterial`:

### Metallic-roughness (glTF default)

```ts
public metallic:  Nullable<number>;                // pbrMaterial.ts:171  (null = use texture only)
public roughness: Nullable<number>;                // pbrMaterial.ts:179
public metallicTexture: Nullable<BaseTexture>;     // pbrMaterial.ts:163
public useRoughnessFromMetallicTextureAlpha: boolean = true;  // line 414
public useRoughnessFromMetallicTextureGreen: boolean;         // line 422
public useMetallnessFromMetallicTextureBlue: boolean;         // line 429
public useAmbientOcclusionFromMetallicTextureRed: boolean;    // line 436
public metallicF0Factor = 1;                       // pbrMaterial.ts:192
public metallicReflectanceColor = Color3.White();  // pbrMaterial.ts:205
public metallicReflectanceTexture: Nullable<BaseTexture>;  // line 222
public reflectanceTexture: Nullable<BaseTexture>;          // line 232
public useOnlyMetallicFromMetallicReflectanceTexture: boolean; // line 213
```

`metallic !== null` activates the `METALLICWORKFLOW` define. The channel
layout of `metallicTexture` is configurable so it can match either:

- **glTF spec** — Roughness in green, Metallic in blue (set
  `useRoughnessFromMetallicTextureGreen = true`, `useMetallnessFromMetallicTextureBlue = true`).
- **Babylon legacy** — Metallic in RGB, Roughness in alpha (the default).
- **ORM** — set `useAmbientOcclusionFromMetallicTextureRed = true` to also
  use the red channel for AO.

`metallicF0Factor` and `metallicReflectanceColor` let you override the
default 4 % dielectric reflectance derived from `indexOfRefraction`:

```
F0  = defaultF0_from_IOR * metallicF0Factor * metallicReflectanceColor
F90 = metallicReflectanceColor
```

### Specular-glossiness (legacy / glTF KHR_materials_pbrSpecularGlossiness)

```ts
public reflectivityColor = new Color3(1, 1, 1);    // pbrMaterial.ts:304 — specular tint (F0)
public reflectivityTexture: Nullable<BaseTexture>; // pbrMaterial.ts:156 — RGB=F0, A=glossiness
public microSurface = 1.0;                          // pbrMaterial.ts:325 — glossiness scalar
public microSurfaceTexture: Nullable<BaseTexture>; // pbrMaterial.ts:240 — alternative glossiness map
public useMicroSurfaceFromReflectivityMapAlpha: boolean; // line 407
public useAutoMicroSurfaceFromReflectivityMap: boolean;  // line 451
```

Leaving `metallic` and `roughness` both `null` activates spec-gloss mode;
the shader samples `reflectivityTexture` for F0 and uses `microSurface` (or
`microSurfaceTexture`) for glossiness. Glossiness is converted to
roughness internally with `roughness = 1 - microSurface`.

### Choosing

| Use | Workflow |
| --- | --- |
| Loading glTF | metallic-roughness (default) |
| Importing old DCC assets with explicit F0 textures | spec-gloss |
| Hand-tuning realistic surfaces | metallic-roughness (linearizes well) |

## Base color and emissive

```ts
public albedoColor  = new Color3(1, 1, 1);            // pbrMaterial.ts:283  AKA diffuseColor
public albedoTexture: Nullable<BaseTexture>;          // pbrMaterial.ts:91
public emissiveColor = new Color3(0, 0, 0);           // pbrMaterial.ts:318
public emissiveTexture: Nullable<BaseTexture>;        // pbrMaterial.ts:149
@serialize() public emissiveIntensity: number = 1.0;  // pbrMaterial.ts:61
public ambientTexture: Nullable<BaseTexture>;         // pbrMaterial.ts:112
public ambientTextureStrength = 1.0;                  // pbrMaterial.ts:119
public ambientTextureImpactOnAnalyticalLights = PBRMaterial.DEFAULT_AO_ON_ANALYTICAL_LIGHTS; // line 128
public bumpTexture: Nullable<BaseTexture>;            // pbrMaterial.ts:247
public lightmapTexture: Nullable<BaseTexture>;        // pbrMaterial.ts:254
public useLightmapAsShadowmap = false;                // pbrMaterial.ts:371
public useAlphaFromAlbedoTexture = false;             // pbrMaterial.ts:378
@serialize() public alphaCutOff = 0.4;                // pbrMaterial.ts:392
```

## OpenPBR base layer

PBRMaterial recently grew OpenPBR-compatible base-layer controls:

```ts
public baseWeight = 1;                            // pbrMaterial.ts:290 — multiplier on diffuse+metal
public baseWeightTexture: Nullable<BaseTexture>;  // pbrMaterial.ts:98
public baseDiffuseRoughness: Nullable<number>;    // pbrMaterial.ts:297 — Oren–Nayar roughness
public baseDiffuseRoughnessTexture: Nullable<BaseTexture>; // pbrMaterial.ts:105
```

When `baseDiffuseRoughness` is non-null the diffuse term switches from
Lambertian to Oren–Nayar, controlled further by the BRDF sub-shader.

## Intensities

```ts
public directIntensity      = 1.0;     // pbrMaterial.ts:53  scales analytical lights
public environmentIntensity = 1.0;     // pbrMaterial.ts:69  scales IBL
public specularIntensity    = 1.0;     // pbrMaterial.ts:77
```

`directIntensity` is the classic "lights only" exposure; `environmentIntensity`
controls IBL only — handy when you want product shots that ignore the room.

## Image-based lighting

```ts
@serializeAsTexture() public reflectionTexture: Nullable<BaseTexture>;  // pbrMaterial.ts:142
public reflectionColor = new Color3(1, 1, 1);                            // pbrMaterial.ts:311

// Inherited from PBRBaseMaterial:
public _environmentBRDFTexture: Nullable<BaseTexture>;        // pbrBaseMaterial.ts:748
public environmentBRDFTexture: Nullable<BaseTexture>;         // pbrMaterial.ts:610 — set to override BRDF LUT
public forceIrradianceInFragment = false;                     // pbrMaterial.ts:555
public useRadianceOverAlpha = true;                            // pbrMaterial.ts:513
public useRadianceOcclusion = true;                            // pbrMaterial.ts:642
public useHorizonOcclusion = true;                             // pbrMaterial.ts:634
```

### How `environmentTexture` resolves

PBR materials follow a simple two-step lookup
(`pbrBaseMaterial.ts:2311`):

```ts
private _getReflectionTexture(): Nullable<BaseTexture> {
    if (this._reflectionTexture) {
        return this._reflectionTexture;
    }
    return this.getScene().environmentTexture;
}
```

So:

1. If you assign `pbrMat.reflectionTexture`, that wins.
2. Otherwise the material falls back to `scene.environmentTexture`
   (`scene.ts:551`).
3. If neither is set, IBL is off (no specular reflection, no diffuse
   irradiance from the environment) — the material is lit by analytical
   lights only.

This is why a typical PBR setup just does:

```ts
scene.environmentTexture = BABYLON.CubeTexture.CreateFromPrefilteredData(
    "https://assets.babylonjs.com/environments/environmentSpecular.env", scene);
// every PBR material in the scene now has IBL
```

The `.env` format is a Babylon prefiltered cube map storing all roughness
mips and the spherical harmonics in one file (see the textures doc). For
unfiltered HDR, use `HDRCubeTexture` and call `prefilterOnCubeTexture`
manually.

### `_environmentBRDFTexture`

A tiny 2D LUT (X = NdotV, Y = roughness) that stores the precomputed
BRDF integral. Created once per scene by `GetEnvironmentBRDFTexture`
(`Misc/brdfTextureTools`). You only need to assign it manually if you ship
a custom BRDF.

## Light falloff modes

```ts
public _lightFalloff = PBRBaseMaterial.LIGHTFALLOFF_PHYSICAL;  // pbrBaseMaterial.ts:659
public get usePhysicalLightFalloff(): boolean;                  // pbrMaterial.ts:459
public get useGLTFLightFalloff(): boolean;                      // pbrMaterial.ts:486
// inherited constants on Material:
//   LIGHTFALLOFF_PHYSICAL = 0  — inverse-square (physically correct)
//   LIGHTFALLOFF_GLTF     = 1  — glTF spec falloff (range-clipped)
//   LIGHTFALLOFF_STANDARD = 2  — same fade as StandardMaterial (linear with range)
```

## Sub-shader configurations

Each is a `MaterialPluginBase` instance auto-attached by the constructor
(`pbrBaseMaterial.ts:907`–`913`):

```ts
public readonly clearCoat:    PBRClearCoatConfiguration;     // pbrBaseMaterial.ts:858
public readonly iridescence:  PBRIridescenceConfiguration;   // pbrBaseMaterial.ts:863
public readonly anisotropy:   PBRAnisotropicConfiguration;   // pbrBaseMaterial.ts:868
public readonly brdf:         PBRBRDFConfiguration;          // pbrBaseMaterial.ts:873
public readonly sheen:        PBRSheenConfiguration;         // pbrBaseMaterial.ts:878
public readonly subSurface:   PBRSubSurfaceConfiguration;    // pbrBaseMaterial.ts:883
public readonly detailMap:    DetailMapConfiguration;        // pbrBaseMaterial.ts:893
public readonly prePassConfiguration: PrePassConfiguration;  // pbrBaseMaterial.ts:888
```

Set `.isEnabled = true` (or specific feature flags) on the sub-config to
turn each layer on. See [`pbr-sub-blocks.md`](./pbr-sub-blocks.md) for the
full parameter map.

## Refraction (delegated to subSurface)

`refractionTexture`, `indexOfRefraction`, `invertRefractionY`, and
`linkRefractionWithTransparency` on `PBRMaterial` are pure getters/setters
that forward to `this.subSurface` (`pbrMaterial.ts:259`, `:336`, `:345`,
`:357`). Setting any of them auto-enables
`subSurface.isRefractionEnabled = true`.

## Alpha fresnel

```ts
public useAlphaFresnel:       boolean = false;  // pbrMaterial.ts:591
public useLinearAlphaFresnel: boolean = false;  // pbrMaterial.ts:599
```

These add a Fresnel-style curve to the alpha channel so glass-edge
silhouettes do not look chalky.

## Specular debug controls

```ts
public unlit: boolean = false;                     // pbrMaterial.ts:649  bypass lighting entirely (KHR_materials_unlit)
public disableBumpMap: boolean = false;            // pbrMaterial.ts:84
public disableLighting: boolean = false;           // pbrMaterial.ts:548
public enableSpecularAntiAliasing: boolean = false; // pbrMaterial.ts:626 — Karis-style roughness prefilter
public forceNormalForward: boolean = false;         // pbrMaterial.ts:617
public forceAlphaTest: boolean = false;             // pbrMaterial.ts:385
public maxSimultaneousLights = 4;                   // pbrMaterial.ts:562
public twoSidedLighting = false;                    // pbrMaterial.ts:583
public useObjectSpaceNormalMap = false;             // pbrMaterial.ts:520
public useParallax / useParallaxOcclusion / parallaxScaleBias; // pbrMaterial.ts:527/534/541
public invertNormalMapX / invertNormalMapY;         // pbrMaterial.ts:569/576
public applyDecalMapAfterDetailMap;                 // pbrMaterial.ts:656
```

## Cloning and parsing

```ts
public override clone(name: string, cloneTexturesOnlyOnce = true, rootUrl = ""): PBRMaterial; // pbrMaterial.ts:685
public static override Parse(source: any, scene: Scene, rootUrl: string): PBRMaterial;        // pbrMaterial.ts:717
```

`Parse` is back-compat-aware: it still consumes the legacy `clearCoat`,
`anisotropy`, `brdf`, `sheen`, `subSurface`, and `iridescence` keys that
were inlined before sub-shaders became `MaterialPluginBase` instances
(`pbrMaterial.ts:727`–`744`).

## Minimal PBR example with IBL

```ts
// Once per scene
scene.environmentTexture = BABYLON.CubeTexture.CreateFromPrefilteredData(
    "https://assets.babylonjs.com/environments/studio.env", scene);

const mat = new BABYLON.PBRMaterial("car_body", scene);
mat.metallic = 1.0;
mat.roughness = 0.35;
mat.albedoColor = BABYLON.Color3.FromHexString("#c0392b");
mat.environmentIntensity = 1.2;
mesh.material = mat;
```

## Painted-clear-coat example

```ts
const mat = new BABYLON.PBRMaterial("paint", scene);
mat.metallic = 0.0; mat.roughness = 0.4;
mat.albedoColor = new BABYLON.Color3(0.1, 0.1, 0.6);

mat.clearCoat.isEnabled = true;
mat.clearCoat.intensity = 1.0;
mat.clearCoat.roughness = 0.05;   // glossy varnish over the matte base
mat.clearCoat.indexOfRefraction = 1.5;
```

## Velvet / fabric example

```ts
const mat = new BABYLON.PBRMaterial("velvet", scene);
mat.metallic = 0.0; mat.roughness = 0.9;
mat.albedoColor = new BABYLON.Color3(0.6, 0.05, 0.1);

mat.sheen.isEnabled = true;
mat.sheen.intensity = 1.0;
mat.sheen.color = BABYLON.Color3.White();
mat.sheen.roughness = 0.5;
mat.sheen.albedoScaling = true;
```

## Glass / transmission

```ts
const mat = new BABYLON.PBRMaterial("glass", scene);
mat.metallic = 0.0; mat.roughness = 0.05;
mat.albedoColor = new BABYLON.Color3(1, 1, 1);
mat.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND;
mat.alpha = 0.3;

mat.subSurface.isRefractionEnabled = true;
mat.subSurface.indexOfRefraction = 1.5;
mat.subSurface.refractionIntensity = 1.0;
// optional explicit cube probe; otherwise falls back to scene.environmentTexture
mat.subSurface.refractionTexture = scene.environmentTexture;
```

## Effect / `isReady` lifecycle in PBR

`PBRBaseMaterial.isReadyForSubMesh` is around 1000 lines. The shape is the
same as `StandardMaterial`:

1. Build `PBRMaterialDefines` if absent.
2. Run `PrepareDefinesForLights / Attributes / Multiview / OIT / IBL / PrePass`.
3. Check each texture's `isReadyOrNotBlocking()` — including the BRDF LUT
   and every sub-shader's texture.
4. If anything is dirty, call `engine.createEffect(...)`. Cache effect on
   `subMesh._drawWrapper`.

`bindForSubMesh` mirrors that ordering and pushes uniforms via
`BindLights`, `BindIBLParameters`, `BindIBLSamplers`, and each sub-shader's
`bindForSubMesh` callback through the plugin manager.

## Performance tips

- Set `scene.environmentTexture` **once**; sharing the prefiltered cube is
  far cheaper than per-material textures.
- `mat.freeze()` after parameters stabilize. PBR's effect compilation is
  expensive (often hundreds of defines).
- Disable unused sub-shaders explicitly (`mat.clearCoat.isEnabled = false`,
  etc.) — the relevant code is then `#define`-stripped from the shader.
- For mass-produced static meshes, set `mat.environmentTexture` to a
  baked irradiance probe rather than reading the global cube.
- Toggling `unlit = true` on full-emissive UI surfaces saves a large
  amount of GPU work.
