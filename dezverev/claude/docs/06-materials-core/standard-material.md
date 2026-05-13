# `StandardMaterial`

> `packages/dev/core/src/Materials/standardMaterial.ts` — `export class StandardMaterial extends StandardMaterialBase` (`standardMaterial.ts:219`)
>
> `class StandardMaterialBase extends ImageProcessingMixin(PushMaterial)` (`standardMaterial.ts:213`)

The original Babylon material. Blinn-Phong with optional fresnel curves and
a (limited) reflection model. Cheap, predictable, and the default fallback
used by `scene.defaultMaterial`. Quality plateaus quickly — for realism use
`PBRMaterial`.

```ts
constructor(name: string, scene?: Scene, forceGLSL = false);
// standardMaterial.ts:606
public static ForceGLSL = false;     // force GLSL even on WebGPU
public override getClassName(): string;  // "StandardMaterial"
```

The mixin chain:

- `PushMaterial` adds per-submesh effect storage.
- `ImageProcessingMixin` adds tone mapping / color grading via
  `imageProcessingConfiguration`.
- `StandardMaterialDefines` mixes `ImageProcessingDefinesMixin`,
  `PrepassDefinesMixin`, `UVDefinesMixin` over `MaterialDefines`
  (`standardMaterial.ts:75`).

## Color slots

All `Color3` properties are linear-space. Default values reproduce a flat
white object.

```ts
@serializeAsColor3("diffuse")  public diffuseColor  = new Color3(1, 1, 1);  // line 318
@serializeAsColor3("specular") public specularColor = new Color3(1, 1, 1);  // line 324
@serializeAsColor3("emissive") public emissiveColor = new Color3(0, 0, 0);  // line 331
@serializeAsColor3("ambient")  public ambientColor  = new Color3(0, 0, 0);  // line 312
@serialize() public specularPower = 64;                                       // line 339 — Blinn exponent
```

- **diffuseColor** — base albedo. Multiplied by light intensity and
  `diffuseTexture` (if any).
- **specularColor** + **specularPower** — Blinn-Phong highlight color and
  sharpness. Higher power = tighter highlight (glossier surface).
- **emissiveColor** — self-illumination, added (or multiplied via
  `useEmissiveAsIllumination` / `linkEmissiveWithDiffuse`).
- **ambientColor** — multiplied by `scene.ambientColor`; ground/sky tint.

## Texture slots

Every texture is wrapped in `@serializeAsTexture` + `@expandToProperty(...)`,
so assigning a new texture automatically marks the right dirty flags.

```ts
public diffuseTexture:     Nullable<BaseTexture>;  // line 232  — base color (RGBA)
public ambientTexture:     Nullable<BaseTexture>;  // line 240  — AKA AO; grayscale
public opacityTexture:     Nullable<BaseTexture>;  // line 250  — alpha mask
public reflectionTexture:  Nullable<BaseTexture>;  // line 259  — environment cube/sphere
public emissiveTexture:    Nullable<BaseTexture>;  // line 268  — added to color
public specularTexture:    Nullable<BaseTexture>;  // line 276  — RGB tint, A optional gloss
public bumpTexture:        Nullable<BaseTexture>;  // line 286  — tangent-space normal map
public lightmapTexture:    Nullable<BaseTexture>;  // line 296  — pre-baked lighting
public refractionTexture:  Nullable<BaseTexture>;  // line 305  — environment for refraction
```

### Key texture flags

```ts
public useAlphaFromDiffuseTexture: boolean;             // line 347
public useEmissiveAsIllumination: boolean;              // line 355  — emissive *added* into final
public linkEmissiveWithDiffuse: boolean;                // line 364  — energy-conserving emissive
public useSpecularOverAlpha: boolean;                   // line 373  — keep highlights on transparent
public useReflectionOverAlpha: boolean;                 // line 382
public useObjectSpaceNormalMap: boolean;                // line 399
public useParallax: boolean;                            // line 408
public useParallaxOcclusion: boolean;                   // line 418  — heavy but accurate
@serialize() public parallaxScaleBias = 0.05;            // line 424
public useLightmapAsShadowmap: boolean;                 // line 461  — multiplies instead of adds
public useGlossinessFromSpecularMapAlpha: boolean;      // line 524
public useReflectionFresnelFromSpecular: boolean;       // line 516
public invertNormalMapX / invertNormalMapY: boolean;    // line 540 / 548
public twoSidedLighting: boolean;                       // line 556 — flip normals on back faces
public applyDecalMapAfterDetailMap: boolean;            // line 564
@serialize() public alphaCutOff = 0.4;                   // line 453  — ALPHATEST threshold
@serialize() public roughness = 0;                       // line 432  — controls mip used for reflection
@serialize() public indexOfRefraction = 0.98;            // line 439
@serialize() public invertRefractionY = true;            // line 447
public disableLighting: boolean;                        // line 391  — emissive-only optimization
@expandToProperty(...) public maxSimultaneousLights = 4; // line 532
```

### `useGlossinessFromSpecularMapAlpha` and `useReflectionFresnelFromSpecular`

These two flags let you ship a single "specular" texture that drives multiple
channels — saving on samplers and matching legacy authoring tools:

- **`useGlossinessFromSpecularMapAlpha = true`** — interpret the alpha
  channel of `specularTexture` as a per-pixel **glossiness multiplier** on
  `specularPower`. Sets the `GLOSSINESS` define
  (`standardMaterial.ts:851`).
- **`useReflectionFresnelFromSpecular = true`** — derive the
  reflection-fresnel curve from `specularColor` instead of an explicit
  `reflectionFresnelParameters` instance. Cheaper than authoring
  `FresnelParameters` and matches the look of certain DCC exports.

## Fresnel curves

Five swappable `FresnelParameters` objects modulate fresnel-style effects
without writing shader code:

```ts
public diffuseFresnelParameters:    FresnelParameters; // line 471
public opacityFresnelParameters:    FresnelParameters; // line 480
public reflectionFresnelParameters: FresnelParameters; // line 489
public refractionFresnelParameters: FresnelParameters; // line 498
public emissiveFresnelParameters:   FresnelParameters; // line 507
```

Each one toggles a *fresnel*-style ramp on the corresponding channel
(view-angle-dependent intensity). Setters mark `FresnelDirtyFlag`.

## Pre-pass and detail-map

```ts
public readonly prePassConfiguration: PrePassConfiguration; // line 572
public readonly detailMap: DetailMapConfiguration;          // line 591
public override get isPrePassCapable(): boolean { return !this.disableDepthWrite; } // line 577
public override get canRenderToMRT() { return true; }       // line 584
```

`detailMap` is a `MaterialPluginBase` that overlays a second albedo/normal
texture for surface detail (defined in
`material.detailMapConfiguration.ts`).

## Render-target awareness

```ts
public override get hasRenderTargetTextures(): boolean;  // line 636
```

Returns `true` whenever `reflectionTexture` or `refractionTexture` is a
render target — useful for the renderer to schedule those passes.

## Texture matrix and active textures

```ts
public override getActiveTextures(): BaseTexture[];      // returns non-null slots + plugin contributions
public override getAlphaTestTexture(): Nullable<BaseTexture>; // returns _diffuseTexture
public override hasTexture(texture: BaseTexture): boolean;
```

## Per-class texture toggles

Each texture slot has a corresponding **static global** flag on
`MaterialFlags`:

```ts
StandardMaterial.DiffuseTextureEnabled = true;  // alias of MaterialFlags.DiffuseTextureEnabled
StandardMaterial.ReflectionTextureEnabled = true;
// ...etc, see materialFlags.ts
```

Disabling one of these globally turns off the texture *sampler* in shader
compilation across all materials of the type. Most projects leave them on.

## Alpha handling

```ts
public override needAlphaBlending(): boolean;   // standardMaterial.ts:661
public override needAlphaTesting(): boolean;    // standardMaterial.ts:682
```

When `transparencyMode` is set, semantics match the table in
`material-base.md`. When `transparencyMode == null` the heuristic kicks in:

- `needAlphaBlending` = `alpha < 1` OR `opacityTexture != null` OR
  diffuse-texture-alpha-enabled OR opacity-fresnel enabled.
- `needAlphaTesting` = diffuse alpha or opacity texture present *and* not
  blended.

The cleanest path is **set `transparencyMode` explicitly** and ignore the
heuristic. Common pairings:

```ts
// Cut-out foliage
mat.diffuseTexture = leafTex;                       // RGBA with sharp 0/1 alpha
mat.diffuseTexture.hasAlpha = true;
mat.useAlphaFromDiffuseTexture = true;
mat.transparencyMode = Material.MATERIAL_ALPHATEST; // 1
mat.alphaCutOff = 0.5;
mat.backFaceCulling = false;

// Glass
mat.alpha = 0.4;
mat.transparencyMode = Material.MATERIAL_ALPHABLEND; // 2
mat.specularPower = 256;
```

## Reflection / refraction

Reflection texture can be cube, planar, projection, skybox, or
equirectangular — controlled by the texture's `coordinatesMode`
(`Texture.CUBIC_MODE`, `SPHERICAL_MODE`, `PLANAR_MODE`, `PROJECTION_MODE`,
`SKYBOX_MODE`, `EXPLICIT_MODE`, `EQUIRECTANGULAR_MODE`, etc.). The shader
compiles in the right sampling code via the `REFLECTIONMAP_*` defines
(`standardMaterial.ts:133`–`146`).

`StandardMaterial.reflectionTexture` is **not** an IBL source — it is a
simple environment sample. For IBL (irradiance + filtered specular), use
`PBRMaterial`.

`refractionTexture` requires `indexOfRefraction` (default `0.98`, slightly
less than air — same trick as the legacy renderer). Pairs well with a
cube probe or a `RefractionTexture`.

## Cloning and serialization

```ts
public override clone(name: string): Nullable<Material>;
public static Parse(source: any, scene: Scene, rootUrl: string): StandardMaterial;
```

Driven by `SerializationHelper.Clone / Parse` (`decorators.serialization`),
which respects every `@serialize*` decorator on the class.

## Minimal example

```ts
const mat = new BABYLON.StandardMaterial("brick", scene);
mat.diffuseTexture = new BABYLON.Texture("brick_diffuse.png", scene);
mat.bumpTexture    = new BABYLON.Texture("brick_normal.png",  scene);
mat.specularColor  = new BABYLON.Color3(0.1, 0.1, 0.1);
mat.specularPower  = 16;       // matte
mat.ambientColor   = new BABYLON.Color3(0.2, 0.2, 0.2);
mat.invertNormalMapY = true;   // Babylon expects +Y up; many sources use DirectX style
mesh.material = mat;
```

## Cut-out leaf billboard

```ts
const mat = new BABYLON.StandardMaterial("leaf", scene);
mat.diffuseTexture = new BABYLON.Texture("leaf.png", scene);
mat.diffuseTexture.hasAlpha = true;
mat.useAlphaFromDiffuseTexture = true;
mat.transparencyMode = BABYLON.Material.MATERIAL_ALPHATEST;
mat.alphaCutOff = 0.5;
mat.backFaceCulling = false;
mat.twoSidedLighting = true;
```

## Skybox

```ts
const skybox = BABYLON.MeshBuilder.CreateBox("skybox", { size: 1000 }, scene);
const m = new BABYLON.StandardMaterial("sky", scene);
m.backFaceCulling = false;
m.disableLighting = true;
m.reflectionTexture = new BABYLON.CubeTexture("/env/sky", scene);
m.reflectionTexture.coordinatesMode = BABYLON.Texture.SKYBOX_MODE;
m.diffuseColor = BABYLON.Color3.Black();
m.specularColor = BABYLON.Color3.Black();
skybox.material = m;
skybox.infiniteDistance = true;
```
