# PBR sub-shader configurations

`PBRBaseMaterial` ships six built-in sub-shader plugins, each implemented as a
`MaterialPluginBase` and attached automatically by the constructor
(`pbrBaseMaterial.ts:907`–`913`). They live in
`packages/dev/core/src/Materials/PBR/`. The pattern is uniform:

- An `isEnabled` flag toggles the whole layer. The mixin uses
  `_markAllSubMeshesAsTexturesDirty` to recompile the parent material when
  flipped.
- Each plugin owns a `*Defines` class with one main `#define` that gates the
  block of generated shader code.
- The plugin extends `MaterialPluginBase` with overrides for
  `isReadyForSubMesh`, `bindForSubMesh`, `prepareDefines`, `getUniforms`,
  `getSamplers`, `hasTexture` (see [`material-plugins.md`](./material-plugins.md)).

Below: the public knob inventory per plugin, with `file:line` anchors.

---

## `PBRClearCoatConfiguration`

> `pbrClearCoatConfiguration.ts:44` — plugin name `"PBRClearCoat"`, priority `100`.

A thin transparent dielectric layer on top of the base material. Models a
varnish, car-paint clear coat, or wet-skin gloss. Defines start at
`pbrClearCoatConfiguration.ts:23` (`MaterialClearCoatDefines`).

| Property | Default | Purpose | Line |
| --- | --- | --- | --- |
| `isEnabled: boolean` | false | master switch | 60 |
| `intensity: number` | 1 | per-pixel layer weight | 66 |
| `roughness: number` | 0 | coat roughness | 72 |
| `indexOfRefraction: number` | 1.5 | coat IOR (0.04 F0 default) | 83 |
| `texture: BaseTexture \| null` | null | R = intensity, G = roughness (if `useRoughnessFromMainTexture`) | 93 |
| `useRoughnessFromMainTexture: boolean` | true | use G of `texture` instead of `textureRoughness` | 102 |
| `textureRoughness: BaseTexture \| null` | null | dedicated roughness texture | 111 |
| `remapF0OnInterfaceChange: boolean` | true | re-derive base F0 when IOR ≠ 1.5 | 119 |
| `bumpTexture: BaseTexture \| null` | null | dedicated normal map for the coat | 127 |
| `isTintEnabled: boolean` | false | sub-coat absorption tint | 135 |
| `tintColor: Color3` | white | tint of the coat | 142 |
| `tintColorAtDistance: number` | 1 | distance over which the tint absorbs | 150 |
| `tintThickness: number` | 1 | thickness multiplier | 157 |
| `tintTexture: BaseTexture \| null` | null | RGB = tint, A = thickness factor | 167 |

Constructor signature:

```ts
constructor(material: PBRBaseMaterial, addToPluginList = true);
// pbrClearCoatConfiguration.ts:186
```

The defaults (IOR 1.5, F0 ≈ 0.04) match polyurethane. Bumping IOR also
recomputes base-layer F0 unless you disable `remapF0OnInterfaceChange`.

---

## `PBRSheenConfiguration`

> `pbrSheenConfiguration.ts:39` — plugin name `"PBRSheen"`.

Velvet / fabric retroreflection. Defines at line 23
(`MaterialSheenDefines`).

| Property | Default | Purpose | Line |
| --- | --- | --- | --- |
| `isEnabled: boolean` | false | enable sheen lobe | 46 |
| `linkSheenWithAlbedo: boolean` | false | sheen color is base color | 54 |
| `intensity: number` | 1 | weight | 60 |
| `color: Color3` | white | sheen tint | 66 |
| `texture: BaseTexture \| null` | null | RGB tint + optional A roughness | 77 |
| `useRoughnessFromMainTexture: boolean` | true | A channel of `texture` = roughness | 86 |
| `roughness: number \| null` | null | explicit sheen roughness (else uses base) | 96 |
| `textureRoughness: BaseTexture \| null` | null | dedicated roughness texture | 105 |
| `albedoScaling: boolean` | false | apply Charlie BRDF albedo-scaling for energy conservation | 115 |

`albedoScaling = true` is recommended for new content — it decouples the
sheen visible strength from the base albedo.

---

## `PBRAnisotropicConfiguration`

> `pbrAnisotropicConfiguration.ts:34` — plugin name `"PBRAnisotropic"`, priority `110`.

Stretches highlights along the tangent or bitangent direction (brushed
metal, hair, vinyl records).

| Property | Default | Purpose | Line |
| --- | --- | --- | --- |
| `isEnabled: boolean` | false | enable anisotropy | 41 |
| `intensity: number` | 1 | strength | 47 |
| `direction: Vector2` | (1, 0) | tangent-space stretch direction | 54 |
| `angle: number` (accessor) | 0 | radians; sugar over `direction` | 59 |
| `texture: BaseTexture \| null` | null | R/G = direction (signed), B = intensity | 80 |
| `legacy: boolean` | false | pre-6.4.0 visualization | 88 |

Constructor: `constructor(material: PBRBaseMaterial, addToPluginList = true)`
(`pbrAnisotropicConfiguration.ts:116`).

---

## `PBRSubSurfaceConfiguration`

> `pbrSubSurfaceConfiguration.ts:68` — plugin name `"PBRSubSurface"`.

The fattest sub-shader. Implements **refraction**, **translucency**,
**dispersion**, and **screen-space sub-surface scattering**.

### Master toggles

| Property | Default | Line |
| --- | --- | --- |
| `isRefractionEnabled: boolean` | false | 94 |
| `isTranslucencyEnabled: boolean` | false | 102 |
| `isDispersionEnabled: boolean` | false | 110 |
| `isScatteringEnabled: boolean` | false (needs pre-pass) | 118 |

`isScatteringEnabled` requires the `SubSurfaceConfiguration` pre-pass
renderer; setter calls `scene.enableSubSurfaceForPrePass()`. See
`scatteringDiffusionProfile` (line 127) for skin tone profiles.

### Refraction

| Property | Default | Purpose | Line |
| --- | --- | --- | --- |
| `refractionIntensity: number` | 1 | weight | 153 |
| `refractionTexture: BaseTexture \| null` | null | environment cube/2D for refraction | 197 |
| `indexOfRefraction: number` | 1.5 | base IOR — also drives F0 via dielectric formula | 211 |
| `volumeIndexOfRefraction: number` | -1 (uses base) | volume IOR for thick refraction | 224 |
| `invertRefractionY: boolean` | false | flip Y for procedural sources | 244 |
| `linkRefractionWithTransparency: boolean` | false | use alpha to fade refraction | 254 |
| `useAlbedoToTintRefraction: boolean` | false | tint refraction by albedo | 169 |
| `dispersion: number` | 0 | Abbe-number-driven chromatic split | 293 |
| `tintColor: Color3` | white | absorption color through the volume | 280 |
| `tintColorAtDistance: number` | 1 | absorption falloff distance | 287 |

If `refractionTexture` is not set, the plugin falls back to
`scene.environmentTexture` like the base reflection (see
`pbrBaseMaterial.ts:2311`).

### Translucency

| Property | Default | Line |
| --- | --- | --- |
| `translucencyIntensity: number` | 1 | 161 |
| `translucencyColor: Color3 \| null` | null (uses tintColor) | 336 |
| `translucencyColorTexture: BaseTexture \| null` | null | 346 |
| `translucencyIntensityTexture: BaseTexture \| null` | null | 329 |
| `useAlbedoToTintTranslucency: boolean` | false | 177 |

### Thickness

| Property | Default | Line |
| --- | --- | --- |
| `thicknessTexture: BaseTexture \| null` | null | 189 |
| `minimumThickness: number` | 0 | 261 |
| `maximumThickness: number` | 1 | 267 |
| `useThicknessAsDepth: boolean` | false | 273 |
| `useMaskFromThicknessTexture: boolean` | false | 311 |
| `useGltfStyleTextures: boolean` | true | 357 |
| `refractionIntensityTexture: BaseTexture \| null` | null | 320 |

`useGltfStyleTextures = true` packs channels per glTF
`KHR_materials_transmission` / `KHR_materials_volume` conventions
(thickness in G, refraction intensity in R, translucency in A).

---

## `PBRIridescenceConfiguration`

> `pbrIridescenceConfiguration.ts:31` — plugin name `"PBRIridescence"`.

Thin-film interference (soap bubble, oil slick, pearl, dichroic glass).

| Property | Default | Line |
| --- | --- | --- |
| `isEnabled: boolean` | false | 61 |
| `intensity: number` | 1 | 67 |
| `minimumThickness: number` (nm) | 100 | 73 |
| `maximumThickness: number` (nm) | 400 | 79 |
| `indexOfRefraction: number` | 1.3 | 85 |
| `texture: BaseTexture \| null` (R = intensity) | null | 93 |
| `thicknessTexture: BaseTexture \| null` (G = thickness 0…1) | null | 101 |

`thickness` is linearly remapped between `minimumThickness` and
`maximumThickness` per pixel. Used directly by the glTF
`KHR_materials_iridescence` extension.

---

## `PBRBRDFConfiguration`

> `pbrBRDFConfiguration.ts:26` — plugin name registered as the **BRDF
> selector**, not a visual layer. Tunes which math the PBR shader actually
> evaluates.

| Property | Default | Effect | Line |
| --- | --- | --- | --- |
| `useEnergyConservation: boolean` | true | multi-scatter compensation | 86 |
| `useSmithVisibilityHeightCorrelated: boolean` | true | use correlated Smith-G2 instead of separable G | 99 |
| `useSphericalHarmonics: boolean` | true | SH irradiance vs polynomial path | (further below) |
| `useSpecularGlossinessInputEnergyConservation: boolean` | true | spec-gloss conservation | (further below) |
| `mixIblRadianceWithIrradiance: boolean` | true | blend irradiance into rough radiance (ray-tracer parity) | (further below) |
| `useLegacySpecularEnergyConservation: boolean` | true | back-compat with pre-energy-cons pipeline | (further below) |
| `baseDiffuseModel: number` | `MATERIAL_DIFFUSE_MODEL_E_OREN_NAYAR` | Lambert / Oren–Nayar / E-Oren–Nayar | (further below) |
| `dielectricSpecularModel: number` | `MATERIAL_DIELECTRIC_SPECULAR_MODEL_GLTF` | GLTF / OpenPBR | (further below) |
| `conductorSpecularModel: number` | `MATERIAL_CONDUCTOR_SPECULAR_MODEL_GLTF` | GLTF / F82-tint | (further below) |

Class-level statics (`pbrBRDFConfiguration.ts:31`–`78`) hold the global
defaults; flipping `PBRBRDFConfiguration.DEFAULT_USE_ENERGY_CONSERVATION = false`
before construction switches every new PBR material's BRDF.

Defines (`MaterialBRDFDefines`, line 11):

```
BRDF_V_HEIGHT_CORRELATED
MS_BRDF_ENERGY_CONSERVATION
SPHERICAL_HARMONICS
SPECULAR_GLOSSINESS_ENERGY_CONSERVATION
MIX_IBL_RADIANCE_WITH_IRRADIANCE
LEGACY_SPECULAR_ENERGY_CONSERVATION
BASE_DIFFUSE_MODEL
DIELECTRIC_SPECULAR_MODEL
CONDUCTOR_SPECULAR_MODEL
```

Unless you have a domain-specific reason (legacy renderer parity, custom
BRDF LUT), leave the defaults.

---

## Recap: where the configurations attach

```ts
// pbrBaseMaterial.ts:907-913
this.brdf       = new PBRBRDFConfiguration(this);
this.clearCoat  = new PBRClearCoatConfiguration(this);
this.iridescence= new PBRIridescenceConfiguration(this);
this.anisotropy = new PBRAnisotropicConfiguration(this);
this.sheen      = new PBRSheenConfiguration(this);
this.subSurface = new PBRSubSurfaceConfiguration(this);
this.detailMap  = new DetailMapConfiguration(this);
```

Each constructor calls `super(material, name, priority, defines, addToPluginList)`,
which registers the plugin on the parent's
`materialPluginManager` and wires the event callbacks (see
[`material-plugins.md`](./material-plugins.md)).
