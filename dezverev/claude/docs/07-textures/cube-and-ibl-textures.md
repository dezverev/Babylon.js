# Cube and IBL Textures

Cube maps drive Babylon's image-based lighting (IBL) and skyboxes. This document covers `CubeTexture` (general cube maps), `HDRCubeTexture` and `EquiRectangularCubeTexture` (panorama → cube conversion at runtime), `ExrCubeTexture`, the prefiltering pipeline for PBR specular and irradiance, and `scene.environmentTexture` integration.

---

## Class map

```
BaseTexture
├── CubeTexture           — Materials/Textures/cubeTexture.ts:72
├── EnvCubeTexture        — Materials/Textures/envCubeTexture.ts:22 (abstract)
│   ├── HDRCubeTexture    — Materials/Textures/hdrCubeTexture.ts:16
│   └── ExrCubeTexture    — Materials/Textures/exrCubeTexture.ts
└── EquiRectangularCubeTexture — Materials/Textures/equiRectangularCubeTexture.ts:15
```

All four end up as `isCube = true` `InternalTexture`s. Materials sample them as 6-face cube maps using the reflection vector (`coordinatesMode = CUBIC_MODE`).

---

## `CubeTexture`

`packages/dev/core/src/Materials/Textures/cubeTexture.ts:72`. The general-purpose cube map. Loads from:

- **Single DDS** or **`.env`** file (packed cube with prefiltered mipmaps).
- **6 separate image files** (PNG/JPG/etc.) — face order: `+X, +Y, +Z, -X, -Y, -Z`.

### Constructor

```ts
interface ICubeTextureCreationOptions {
    extensions?: string[];     // suffixes like ["_px.jpg", "_py.jpg", ...]
    noMipmap?: boolean;
    files?: string[];          // explicit 6 URLs
    buffer?: ArrayBufferView;
    onLoad?: () => void;
    onError?: (message?: string, exception?: any) => void;
    format?: number;
    prefiltered?: boolean;      // tells loader this is an IBL prefiltered cube
    forcedExtension?: any;
    createPolynomials?: boolean; // generate spherical-harmonic irradiance from data
    lodScale?: number;          // default 0.8 — IBL LOD range
    lodOffset?: number;         // default 0
    loaderOptions?: any;
    useSRGBBuffer?: boolean;
    sphericalPolynomialTargetSize?: number;
}

constructor(rootUrl: string, sceneOrEngine: Scene | AbstractEngine,
            extensionsOrOptions?: Nullable<string[] | ICubeTextureCreationOptions>,
            noMipmap?: boolean, files?: Nullable<string[]>,
            onLoad?, onError?, format?: number,
            prefiltered?: boolean, forcedExtension?: any,
            createPolynomials?: boolean,
            lodScale?: number, lodOffset?: number,
            loaderOptions?: any, useSRGBBuffer?: boolean);
```

`coordinatesMode` is forced to `Texture.CUBIC_MODE` (`cubeTexture.ts:260`); `isCube = true`.

### Six images (skybox)

```ts
const skybox = new BABYLON.CubeTexture("/textures/skybox", scene, [
    "_px.jpg", "_py.jpg", "_pz.jpg",
    "_nx.jpg", "_ny.jpg", "_nz.jpg",
]);
// Babylon will fetch:  /textures/skybox_px.jpg, ..._py.jpg, ..._pz.jpg, ..._nx.jpg, ..._ny.jpg, ..._nz.jpg
```

Or with explicit URLs (`CreateFromImages` static factory):

```ts
const cube = BABYLON.CubeTexture.CreateFromImages([
    "/a/px.png", "/a/py.png", "/a/pz.png",
    "/a/nx.png", "/a/ny.png", "/a/nz.png",
], scene, /*noMipmap*/ false);
```

### Single packed file (DDS, `.env`)

```ts
const env = new BABYLON.CubeTexture("/env/studio.env", scene);
scene.environmentTexture = env;
```

`.env` files contain prefiltered RGBD mipmaps (radiance levels for each roughness) plus spherical-harmonic coefficients for diffuse irradiance. This is the cheapest production IBL: no runtime prefiltering, no decoder, no JS work.

### `CreateFromPrefilteredData` (DDS prefiltered cube)

```ts
const ibl = BABYLON.CubeTexture.CreateFromPrefilteredData(
    "/env/studio_prefiltered.dds", scene,
    /*forcedExtension*/ null,
    /*createPolynomials*/ true);
```

Defined at `cubeTexture.ts:204`. This is the path for cubes baked offline by IBL Baker / Lys / cmftStudio. The cube already contains the GGX-prefiltered specular mipmaps; Babylon just generates spherical polynomials for diffuse irradiance (if requested).

### Rotation

```ts
cube.rotationY = Math.PI / 2;   // cubeTexture.ts:130
// Internally: setReflectionTextureMatrix(Matrix.RotationY(value))
```

Used by `getReflectionTextureMatrix()` for sampling.

### Bounding box (local cubemap)

```ts
cube.boundingBoxPosition = new BABYLON.Vector3(0, 1.5, 0);
cube.boundingBoxSize     = new BABYLON.Vector3(10, 3, 10);   // cubeTexture.ts:105
```

When `boundingBoxSize` is defined, the shader does parallax-corrected cube sampling — the reflection appears to lie on a finite box around `boundingBoxPosition` rather than at infinity. Crucial for indoor reflections.

---

## `EnvCubeTexture` — base for HDR / EXR panoramas

`envCubeTexture.ts:22` (abstract). Implements:

- Loading an equirectangular HDR file.
- Converting it to a 6-face cube map via `PanoramaToCubeMapTools.ConvertPanoramaToCubemap` (`Misc/HighDynamicRange/panoramaToCubemap.ts`).
- Computing spherical-polynomial harmonics from the cube faces (`CubeMapToSphericalPolynomialTools`) for diffuse irradiance.
- Optional prefiltering (radiance + irradiance) using GGX importance sampling.

Properties common to HDR/EXR:

```ts
public rotationY: number;
public boundingBoxPosition: Vector3;
public boundingBoxSize: Vector3;
protected _generateHarmonics: boolean;
protected _prefilterOnLoad: boolean;
protected _prefilterIrradianceOnLoad: boolean;
protected _prefilterUsingCdf: boolean;
```

---

## `HDRCubeTexture`

`packages/dev/core/src/Materials/Textures/hdrCubeTexture.ts:16`. Loads a `.hdr` (Radiance RGBE) panorama and converts to cube at the chosen face size.

```ts
constructor(url: string, sceneOrEngine: Scene | AbstractEngine,
            size: number,
            noMipmap?: boolean,
            generateHarmonics?: boolean,  // default true
            gammaSpace?: boolean,         // default false (HDR is linear)
            prefilterOnLoad?: boolean,    // default false
            onLoad?: Nullable<() => void>,
            onError?: Nullable<(message?, exception?) => void>,
            supersample?: boolean,        // default false
            prefilterIrradianceOnLoad?: boolean,
            prefilterUsingCdf?: boolean,
            sphericalPolynomialTargetSize?: number);
```

### Standard PBR setup

```ts
const hdr = new BABYLON.HDRCubeTexture(
    "/env/empty_warehouse.hdr", scene,
    /*size*/ 512,
    /*noMipmap*/ false,
    /*generateHarmonics*/ true,
    /*gammaSpace*/ false,
    /*prefilterOnLoad*/ true       // <-- bake IBL specular at load time
);
scene.environmentTexture = hdr;

const pbr = new BABYLON.PBRMaterial("pbr", scene);
pbr.albedoColor = BABYLON.Color3.White();
pbr.metallic = 1.0;
pbr.roughness = 0.1;
// reflectionTexture defaults to scene.environmentTexture for PBR materials
mesh.material = pbr;
```

`prefilterOnLoad: true` runs `HDRFiltering.prefilter(...)` after the HDR is converted to cube — see below.

### Skybox usage

```ts
const skybox = BABYLON.MeshBuilder.CreateBox("sky", { size: 1000 }, scene);
const skyMat = new BABYLON.PBRMaterial("skyMat", scene);
skyMat.backFaceCulling = false;
skyMat.disableLighting = true;
skyMat.reflectionTexture = hdr.clone();
skyMat.reflectionTexture.coordinatesMode = BABYLON.Texture.SKYBOX_MODE;
skybox.material = skyMat;
skybox.infiniteDistance = true;
```

Or use the helper:

```ts
scene.createDefaultSkybox(scene.environmentTexture, /*pbr*/ true, /*scale*/ 1000, /*blur*/ 0.3);
```

---

## `EquiRectangularCubeTexture`

`packages/dev/core/src/Materials/Textures/equiRectangularCubeTexture.ts:15`. Same idea as HDRCubeTexture but for **LDR** equirectangular images (JPG/PNG panoramas, e.g. a single 2:1 photo from a 360 camera).

```ts
constructor(url: string, scene: Scene, size: number,
            noMipmap?: boolean, gammaSpace?: boolean,    // default true (sRGB)
            onLoad?, onError?,
            supersample?: boolean,
            sphericalPolynomialTargetSize?: number);
```

```ts
const ldrPano = new BABYLON.EquiRectangularCubeTexture(
    "/env/panorama.jpg", scene, /*size*/ 1024,
    /*noMipmap*/ false, /*gammaSpace*/ true);
ldrPano.coordinatesMode = BABYLON.Texture.CUBIC_MODE;   // set by constructor

scene.environmentTexture = ldrPano;
```

Internally `_loadImage` (`equiRectangularCubeTexture.ts:89`) decodes via `LoadImage`, draws to an offscreen canvas, reads back pixels with `getImageData`, then `PanoramaToCubeMapTools.ConvertPanoramaToCubemap(...)` slices the 6 faces.

This is purely a JS conversion (no GPU shader involved), so larger sizes are slow. Stick to ≤1024.

---

## `ExrCubeTexture`

`exrCubeTexture.ts`. Same pattern as HDRCubeTexture but consumes a 32-bit-float OpenEXR panorama. Best fidelity for HDR sky captures but the largest file size.

---

## Runtime conversion: equirectangular → cube

If you have an arbitrary 2D equirectangular texture (not at load time, e.g. baked at runtime to a `Texture`), you can use the GPU-accelerated `CubeMapToSphericalPolynomialTools` or simply assign your panorama as a **reflection texture** with `coordinatesMode = EQUIRECTANGULAR_MODE` — the shader does the spherical UV math without converting to cube.

```ts
const pano = new BABYLON.Texture("/env/sky.jpg", scene);
pano.coordinatesMode = BABYLON.Texture.EQUIRECTANGULAR_MODE;
mat.reflectionTexture = pano;
```

For an actual cube map result, use `HDRCubeTexture`/`EquiRectangularCubeTexture` if loading from a file, or implement a custom `RenderTargetTexture` with `isCube: true` and render the equirect sphere from 6 viewpoints.

---

## Prefiltering for IBL

Realistic specular reflection requires sampling the cube map at different blur levels depending on surface roughness. Babylon computes a mipmap pyramid where each mip is a GGX-importance-sampled convolution of the original cube at a fixed roughness — this is the **prefiltered radiance environment map (PMREM)**.

### `HDRFiltering`

`packages/dev/core/src/Materials/Textures/Filtering/hdrFiltering.ts:31`.

```ts
interface IHDRFilteringOptions {
    hdrScale?: number;     // default 1
    quality?: number;      // default TEXTURE_FILTERING_QUALITY_OFFLINE
}

class HDRFiltering {
    constructor(engine: AbstractEngine, options?: IHDRFilteringOptions);
    public quality: number;
    public hdrScale: number;
    // ... prefilter via internal _prefilterInternal, used by HDRCubeTexture
}
```

The filter operates as follows (`hdrFiltering.ts:88-170`):

1. Allocate a render-target cube map with sRGB-clamped wrapping (`TEXTURE_CLAMP_ADDRESSMODE`) and trilinear sampling.
2. For each of the 6 faces and each mipmap level:
   - Set `up`, `right`, `front` direction vectors for that face.
   - Set `alphaG` = perceptual roughness for that mip (`pow(2, (lod - lodGenerationOffset) / lodGenerationScale) / width`).
   - Draw a full-screen quad using the `hdrFiltering` shader (GGX importance sampling against the input cube).
3. After all faces and mips are written, swap the InternalTexture so the original cube texture handle now points at the filtered cube.

You rarely call this directly — `HDRCubeTexture` invokes it when `prefilterOnLoad: true`.

```ts
// Manual:
import { HDRFiltering } from "@babylonjs/core/Materials/Textures/Filtering/hdrFiltering";
const filtering = new HDRFiltering(engine);
filtering.prefilter(myCubeTexture, () => {
    console.log("prefiltering done");
});
```

### `HDRIrradianceFiltering`

`Filtering/hdrIrradianceFiltering.ts`. Same architecture but produces a low-resolution irradiance cube (diffuse environment). Most production code uses spherical harmonics for irradiance (`baseTexture.polynomial.ts`) instead — much smaller and cheaper.

---

## `scene.environmentTexture`

`packages/dev/core/src/scene.ts:551` declares the field; setter at `:565`. When set, **all PBR materials** in the scene that do not have their own `reflectionTexture` automatically sample from this texture for both diffuse irradiance (via SH or irradianceTexture) and specular radiance (via prefiltered mips).

```ts
scene.environmentTexture = new BABYLON.CubeTexture("/env/studio.env", scene);
// PBRMaterial.reflectionTexture defaults to scene.environmentTexture
// PBRMaterial.environmentBRDFTexture is a global BRDF LUT used for IBL specular response
```

`scene.environmentIntensity` (default 1.0) scales the IBL contribution.

### Quick "look great" defaults

```ts
const env = BABYLON.CubeTexture.CreateFromPrefilteredData("/env/environmentSpecular.env", scene);
scene.environmentTexture = env;
scene.createDefaultSkybox(env, /*pbr*/ true, /*scale*/ 1000, /*blur*/ 0.3);
scene.createDefaultEnvironment({                                           // sceneHelpers.ts
    skyboxTexture: env,
    groundColor: new BABYLON.Color3(0.04, 0.04, 0.04),
    enableGroundShadow: true,
    enableGroundMirror: false,
});
```

`createDefaultEnvironment(...)` constructs an `EnvironmentHelper` (`Helpers/environmentHelper.ts`) which sets up a skybox + ground with sensible defaults — great for prototyping and asset previews.

---

## Spherical polynomials (SH) — diffuse irradiance

`baseTexture.polynomial.ts` augments `BaseTexture` with `sphericalPolynomial` accessor. After a cube map is loaded with `createPolynomials: true` (CubeTexture) or `generateHarmonics: true` (HDR/Equirect), Babylon downsamples the cube to 64×64 per face and computes 9 RGB coefficients (3rd order SH). PBR shaders sample SH instead of a cube fetch for diffuse irradiance — about an order of magnitude cheaper.

```ts
const cube = new BABYLON.CubeTexture("/env/studio.dds", scene, null, false, null, null, null, undefined,
    /*prefiltered*/ true,
    /*forcedExtension*/ null,
    /*createPolynomials*/ true);
console.log(cube.sphericalPolynomial?.x);   // RGB coefficient for the x basis function
```

You can override SH with an explicit `irradianceTexture` (a lower-resolution cube that the PBR shader samples directly for diffuse) — typically not needed.

---

## Reading from / writing to a cube map

`readPixels(faceIndex, level, buffer, ...)` is inherited from `BaseTexture`. Pass `faceIndex 0..5` for the 6 cube faces.

```ts
const facePixels = await cube.readPixels(0, 0);   // +X face, mip 0
```

To author a cube map at runtime, use `RawCubeTexture`:

```ts
const px = new Uint8Array(64*64*4);
// ... fill faces ...
const cube = new BABYLON.RawCubeTexture(scene,
    [pxData, pyData, pzData, nxData, nyData, nzData],   // 6 Uint8Arrays
    64, BABYLON.Constants.TEXTUREFORMAT_RGBA,
    BABYLON.Constants.TEXTURETYPE_UNSIGNED_BYTE,
    /*generateMipMaps*/ true, /*invertY*/ false,
    BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
```

---

Next: `procedural-and-raw-textures.md`.
