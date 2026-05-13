# Texture Fundamentals — Sampling, Wrapping, UV Transforms

This file covers the knobs every 2D texture exposes regardless of how it was created. All the constants below come from `Constants` (`packages/dev/core/src/Engines/constants.ts`) and are re-exported as static fields on `Texture`.

---

## Wrap (address) modes

What happens when a UV coordinate goes outside `[0..1]`. Defined per axis: `wrapU`, `wrapV` on `ThinTexture` (`thinTexture.ts:15` and `:31`), plus `wrapR` for 3D / cube textures (`thinTexture.ts:54`).

| Value | Constant | Name | Effect |
|------:|----------|------|--------|
| `0` | `TEXTURE_CLAMP_ADDRESSMODE` | CLAMP | `u` is clamped to `[0..1]`. Edge pixels stretch outside. |
| `1` | `TEXTURE_WRAP_ADDRESSMODE`  | WRAP | `u` is taken mod 1.0. Texture repeats. |
| `2` | `TEXTURE_MIRROR_ADDRESSMODE`| MIRROR | Like WRAP but every second tile is mirrored. |

```ts
const tile = new BABYLON.Texture("brick.png", scene);
tile.wrapU = BABYLON.Texture.WRAP_ADDRESSMODE;   // 1
tile.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;   // 1
tile.uScale = 4;   // repeat 4× horizontally
tile.vScale = 4;   // repeat 4× vertically
```

Default for `Texture` follows `BaseTexture._wrapU/V` which start at `TEXTURE_WRAP_ADDRESSMODE`. **Exception**: render targets, dynamic textures, video textures (non-POT) and raw textures default to `CLAMP_ADDRESSMODE` — see `dynamicTexture.ts:89`, `rawTexture.ts:80`, `renderTargetTexture.ts:799`.

### Anisotropic filtering

```ts
public anisotropicFilteringLevel: number = 4;   // ThinTexture default
BaseTexture.DEFAULT_ANISOTROPIC_FILTERING_LEVEL = 4;   // baseTexture.ts:30
```

Set to `1` to disable, higher (up to ~16 hardware-dependent) to sharpen oblique surfaces (floors, walls seen at glancing angles). The actual cap is read from `engine._caps.maxAnisotropy`.

---

## Sampling modes

How a fragment shader fetches between adjacent texels (magnification, minification) and between mip levels. Defined on `Texture` and updated via `updateSamplingMode()` (`thinTexture.ts:287`):

| # | Constant (in `Texture` and `Constants`) | mag | min | mip |
|--:|----------------------------------------|-----|-----|-----|
| 1 | `NEAREST_SAMPLINGMODE` = `NEAREST_NEAREST_MIPLINEAR` | nearest | nearest | linear |
| 2 | `BILINEAR_SAMPLINGMODE` = `LINEAR_LINEAR_MIPNEAREST` | linear | linear | nearest |
| 3 | `TRILINEAR_SAMPLINGMODE` = `LINEAR_LINEAR_MIPLINEAR` | linear | linear | linear |
| 4 | `NEAREST_NEAREST_MIPNEAREST` | nearest | nearest | nearest |
| 5 | `NEAREST_LINEAR_MIPNEAREST` | nearest | linear | nearest |
| 6 | `NEAREST_LINEAR_MIPLINEAR` | nearest | linear | linear |
| 7 | `NEAREST_LINEAR` | nearest | linear | none |
| 8 | `NEAREST_NEAREST` | nearest | nearest | none |
| 9 | `LINEAR_NEAREST_MIPNEAREST` | linear | nearest | nearest |
|10 | `LINEAR_NEAREST_MIPLINEAR` | linear | nearest | linear |
|11 | `LINEAR_LINEAR` | linear | linear | none |
|12 | `LINEAR_NEAREST` | linear | nearest | none |

> mag = filter for **magnification** (texel larger than pixel — close)
> min = filter for **minification** (texel smaller than pixel — far)
> mip = filter **between** mipmap levels (`none` means no mip sampling)

Default for `Texture` is **`TRILINEAR_SAMPLINGMODE` (3)** unless you pass `noMipmap=true` (in which case the engine commonly snaps to `BILINEAR`).

For pixel-art textures (no smoothing):
```ts
const sprite = new BABYLON.Texture("8bit.png", scene, true /* noMipmap */, true);
sprite.updateSamplingMode(BABYLON.Texture.NEAREST_NEAREST);   // 8 — no mip, nearest
```

`updateSamplingMode(mode, generateMipMaps = false)` forwards to `engine.updateTextureSamplingMode(...)` (`thinTexture.ts:288`). The second argument lets you ask the engine to regenerate mips on the fly — only honored when both `texture.generateMipMaps` was true at creation and the argument is true.

### Caveats with floating-point textures

If the GPU does not support `textureFloatLinearFiltering`, asking for `LINEAR` on a `FLOAT` texture would fail silently. `RawTexture` clamps to `NEAREST` automatically (`rawTexture.ts:58`):

```ts
if (!this._engine._caps.textureFloatLinearFiltering && type === Constants.TEXTURETYPE_FLOAT) {
    samplingMode = Constants.TEXTURE_NEAREST_SAMPLINGMODE;
}
```

---

## UV transform (Texture only)

`Texture` carries a 2D affine transform applied to UVs. All four properties cache through to a single matrix recomputed on demand by `getTextureMatrix()` (`texture.ts:689`).

```ts
public uOffset: number = 0;   // shift along U after scaling
public vOffset: number = 0;
public uScale: number = 1;    // tiling multiplier
public vScale: number = 1;
public uAng: number = 0;      // rotation in radians (only U)
public vAng: number = 0;      // rotation in radians (only V) — typically unused
public wAng: number = 0;      // rotation in W (3D texture only)
public uRotationCenter: number = 0.5;
public vRotationCenter: number = 0.5;
public wRotationCenter: number = 0.5;
public homogeneousRotationInUVTransform: boolean = false;
```

Order of operations (read like a transform chain applied to incoming UV `(u,v)`):

```
1.  Translate UV by (-uRotationCenter, -vRotationCenter)   // pivot to origin
2.  Scale by (uScale, vScale)
3.  Rotate by (uAng around Z when wAng=0)
4.  Translate by (+uRotationCenter, +vRotationCenter)      // pivot back
5.  Translate by (uOffset, vOffset)
```

`homogeneousRotationInUVTransform` (false by default) when `true` makes rotation behave correctly under non-uniform `uScale`/`vScale` — at a small extra shader cost. Enable it whenever you have both `uAng != 0` and `uScale != vScale`.

### Optimization: identity matrix detection

```ts
public optimizeUVAllocation: boolean = true;   // BaseTexture, baseTexture.ts:120
```

When the matrix is identity (`isIdentityAs3x2()` returns true), material shader code generation skips the UV multiply uniform. Babylon flips a `_cachedIdentity3x2` flag inside `Texture.getTextureMatrix()` and only forces the matrix-multiply path when needed.

### Worked example: scrolling water normal map

```ts
const normal = new BABYLON.Texture("water-normal.png", scene);
normal.wrapU = BABYLON.Texture.WRAP_ADDRESSMODE;
normal.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
normal.uScale = 8;
normal.vScale = 8;

scene.onBeforeRenderObservable.add(() => {
    normal.uOffset += 0.001;     // pan horizontally
    normal.vOffset += 0.0004;
});
```

---

## `coordinatesIndex` — choosing a UV channel

Meshes can carry up to 6 UV channels (`uv`, `uv2`, `uv3`, `uv4`, `uv5`, `uv6`). `BaseTexture.coordinatesIndex` (`baseTexture.ts:113`) selects which one this particular texture binding samples from:

```ts
albedoTex.coordinatesIndex = 0;       // mesh.uv
lightmap.coordinatesIndex = 1;        // mesh.uv2  (typical for baked lightmaps)
```

Setting it re-dirties materials that reference this texture (`baseTexture.ts:131`).

---

## `coordinatesMode` — how UVs are *generated* (reflection/projection)

For materials that compute UVs procedurally (reflection textures, skyboxes), `coordinatesMode` (`baseTexture.ts:141`) chooses the formula. Constants are at `texture.ts:174-193`:

| Value | Constant | Use case |
|------:|----------|----------|
| `0` | `EXPLICIT_MODE` | Use mesh UVs directly (the default for 2D albedo). |
| `1` | `SPHERICAL_MODE` | Spherical mapping based on view-space normal. |
| `2` | `PLANAR_MODE` | Project from world along axis aligned with normal. |
| `3` | `CUBIC_MODE` | Sample as a cube map using reflection vector. **Default for `CubeTexture`** (`cubeTexture.ts:260`). |
| `4` | `PROJECTION_MODE` | Projector-style — uses view + projection matrix of a virtual camera. **Default for `RenderTargetTexture`** (`renderTargetTexture.ts:663`). |
| `5` | `SKYBOX_MODE` | Sample using world-space view direction (no reflection bounce). For sky boxes. |
| `6` | `INVCUBIC_MODE` | Same as CUBIC but Z-inverted. **Default for RTT cube** (`renderTargetTexture.ts:806`). |
| `7` | `EQUIRECTANGULAR_MODE` | Treat 2D texture as panorama; convert reflection vector → spherical UV. |
| `8` | `FIXED_EQUIRECTANGULAR_MODE` | Use world-space view direction (skybox-like) but on a 2D equirect texture. |
| `9` | `FIXED_EQUIRECTANGULAR_MIRRORED_MODE` | Same, with horizontal flip. |

`getReflectionTextureMatrix()` is overridden by texture types that need a rotation matrix per coordinate mode (CubeTexture's `rotationY`, RTT's transform, etc.) — `baseTexture.ts:603`, `cubeTexture.ts`, `renderTargetTexture.ts:1026`.

### Quick recipe: panorama as background

```ts
const pano = new BABYLON.Texture("hdri.jpg", scene);
pano.coordinatesMode = BABYLON.Texture.FIXED_EQUIRECTANGULAR_MODE;

const mat = new BABYLON.PBRMaterial("bg", scene);
mat.reflectionTexture = pano;
mat.disableLighting = true;
mat.backFaceCulling = false;

const skydome = BABYLON.MeshBuilder.CreateBox("sky", { size: 1000 }, scene);
skydome.infiniteDistance = true;
skydome.material = mat;
```

---

## `level` — intensity multiplier

`BaseTexture.level` (`baseTexture.ts:110`) multiplies the sampled color before it reaches the material's BRDF evaluation. Used heavily for IBL: `reflectionTexture.level = 0.5` halves the cube map intensity without re-baking it. Default is `1`.

---

## `gammaSpace`, `isRGBD`, sRGB buffers

PBR materials need linear-space input. `BaseTexture.gammaSpace` (`baseTexture.ts:296`) marks whether the data is stored sRGB-encoded (true) or already linear (false). Default is `true` — `Texture` loaded from PNG/JPG.

HDR cubes and `.env` files are linear (`gammaSpace = false`). When you write an sRGB buffer using `useSRGBBuffer: true` at load time, the GPU does the conversion in hardware and `gammaSpace` reads as `false` afterward (`baseTexture.ts:305`).

`isRGBD` (`baseTexture.ts:330`) marks textures where alpha encodes an HDR scaling factor (`color.rgb * pow(2, alpha * 16 - 8)`); used in `.env` IBL packs.

---

## `hasAlpha`, `getAlphaFromRGB`

```ts
texture.hasAlpha = true;            // baseTexture.ts:65
texture.getAlphaFromRGB = false;    // baseTexture.ts:85
```

Setting `hasAlpha` from `false` to `true` re-dirties every material that references this texture (`baseTexture.ts:74-78`) so the alpha-blend / alpha-test path is recompiled into the shader. `getAlphaFromRGB = true` makes the material derive alpha from luminance — useful for grayscale opacity maps stored as JPEG.

---

## Putting it together: a tiled diffuse with mipping

```ts
const floor = new BABYLON.Texture("oak.png", scene, /*noMipmap*/ false, /*invertY*/ true);
floor.wrapU = floor.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
floor.uScale = floor.vScale = 6;
floor.anisotropicFilteringLevel = 16;
floor.updateSamplingMode(BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
floor.coordinatesIndex = 0;
floor.coordinatesMode = BABYLON.Texture.EXPLICIT_MODE;
floor.level = 1.0;
```

Now `material.diffuseTexture = floor` (StandardMaterial) or `material.albedoTexture = floor` (PBRMaterial) will tile, anisotropically filter, and trilinearly mipmap — the most common production setup for surface textures.

---

Next: `loading-and-formats.md`.
