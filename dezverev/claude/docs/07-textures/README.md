# Textures Subsystem

This volume documents the entire **`Materials/Textures/`** subtree of `@babylonjs/core`. Every visible texture in Babylon.js, every render-to-target effect (shadows, mirrors, refraction, deferred GBuffers), every IBL environment, and every procedurally generated map flows through these classes.

## Reading order

| # | File | Topic |
|---|------|-------|
| 1 | `README.md` (this file) | Class hierarchy, mental model |
| 2 | `texture-fundamentals.md` | Wrapping, sampling, UV transforms, coordinatesMode |
| 3 | `loading-and-formats.md` | JPG/PNG/KTX2/HDR/DDS/TGA/EXR/Basis loaders, transcoding |
| 4 | `render-target-texture.md` | RTT, MRT, refresh, custom render, depth-only |
| 5 | `dynamic-texture.md` | Canvas2D-backed textures, `drawText`, `update()` |
| 6 | `video-texture.md` | `<video>` integration, autoplay policies |
| 7 | `cube-and-ibl-textures.md` | CubeTexture, HDRCubeTexture, EquiRect, prefiltering |
| 8 | `procedural-and-raw-textures.md` | Shader-driven & raw-data textures |
| 9 | `texture-packer.md` | Atlas packing |
| 10 | `color-grading.md` | 3D LUTs (.3dl) |

---

## The four layers

Babylon's texture system is a layered design: each layer adds capabilities on top of the previous one. Knowing which layer a property lives on tells you what subsystems can use it.

```
┌──────────────────────────────────────────────────────────────┐
│ ProceduralTexture, DynamicTexture, VideoTexture, RawTexture, │
│ RenderTargetTexture, MirrorTexture, RefractionTexture,       │
│ MultiRenderTarget, ColorGradingTexture, CubeTexture, ...     │  (concrete types)
├──────────────────────────────────────────────────────────────┤
│                          Texture                             │  Materials/Textures/texture.ts
│  (file URL, UV transform matrix, uOffset/vOffset/uAng,       │
│   coordinatesMode, isBlocking, sampling cache)               │
├──────────────────────────────────────────────────────────────┤
│                        BaseTexture                           │  Materials/Textures/baseTexture.ts
│  (Scene binding, hasAlpha, gammaSpace, level, animation,     │
│   onDisposeObservable, readPixels, serialize)                │
├──────────────────────────────────────────────────────────────┤
│                        ThinTexture                           │  Materials/Textures/thinTexture.ts
│  (wrapU/wrapV/wrapR, samplingMode, anisotropicFilteringLevel │
│   isCube/is3D/is2DArray, _texture: InternalTexture)          │
├──────────────────────────────────────────────────────────────┤
│                      InternalTexture                         │  Materials/Textures/internalTexture.ts
│  (the actual GPU resource handle, ref count, mip data)       │
└──────────────────────────────────────────────────────────────┘
```

### Layer 1: `InternalTexture`

A reference-counted handle to the GPU resource (WebGL `WebGLTexture`, WebGPU `GPUTexture`). It carries the raw data (width, height, mipmap count, type, format, isCube, is3D, is2DArray). Multiple high-level textures may share the same `InternalTexture` via the engine's texture cache — incrementing `_references` rather than reloading the URL.

You almost never construct or dispose this directly. The engine's `createTexture(...)`, `createDynamicTexture(...)`, `createRawTexture(...)`, `createRenderTargetTexture(...)` factories produce it. `ThinTexture.releaseInternalTexture()` decrements its ref-count.

### Layer 2: `ThinTexture`

Defined at `packages/dev/core/src/Materials/Textures/thinTexture.ts:14`. The minimum API the engine needs to bind a texture into a draw call:

```ts
class ThinTexture {
    public wrapU: number;          // CLAMP_ADDRESSMODE | WRAP_ADDRESSMODE | MIRROR_ADDRESSMODE
    public wrapV: number;
    public wrapR: number;
    public anisotropicFilteringLevel: number = 4;
    public samplingMode: number;   // get/set, forwards to InternalTexture
    public get isCube(): boolean;
    public get is3D(): boolean;
    public get is2DArray(): boolean;
    public _texture: Nullable<InternalTexture>;
    public isReady(): boolean;
    public getSize(): ISize;
    public getBaseSize(): ISize;
    public updateSamplingMode(samplingMode: number, generateMipMaps?: boolean): void;
    public releaseInternalTexture(): void;
    public dispose(): void;
}
```

ThinTexture is what `ThinEngine` and post-process pipelines understand. It has no scene dependency, no animations, no serialization. Use it to wrap an `InternalTexture` (or `RenderTargetWrapper.texture`) when you want engine-level sampling without scene overhead — e.g. for off-screen GPU pipelines.

### Layer 3: `BaseTexture`

Defined at `packages/dev/core/src/Materials/Textures/baseTexture.ts:25`. Adds scene awareness (registration in `scene.textures`, dispose notifications), material-binding metadata, and IBL hooks:

```ts
class BaseTexture extends ThinTexture implements IAnimatable {
    public name: string;
    public uniqueId: number;
    public metadata: any;
    public hasAlpha: boolean;           // re-dirties materials when changed
    public getAlphaFromRGB: boolean;
    public level: number = 1;           // intensity multiplier
    public coordinatesIndex: number = 0;// which UV channel (0..3)
    public coordinatesMode: number;     // EXPLICIT|SPHERICAL|CUBIC|SKYBOX|EQUIRECTANGULAR|...
    public gammaSpace: boolean;
    public isRGBD: boolean;             // RGBD encoded HDR
    public invertZ: boolean;
    public lodGenerationOffset: number; // prefiltered IBL
    public lodGenerationScale: number;
    public linearSpecularLOD: boolean;
    public irradianceTexture: Nullable<BaseTexture>;
    public isRenderTarget: boolean;
    public animations: Animation[];
    public onDisposeObservable: Observable<BaseTexture>;

    public getTextureMatrix(): Matrix;           // identity in BaseTexture
    public getReflectionTextureMatrix(): Matrix; // identity in BaseTexture
    public readPixels(faceIndex?, level?, buffer?, ...): Nullable<Promise<ArrayBufferView>>;
    public serialize(): any;
    public clone(): Nullable<BaseTexture>;
    public static WhenAllReady(textures: BaseTexture[], cb: () => void): void;
}
```

Notable: BaseTexture does **not** know about UV offsets, scales, or rotation. That belongs to `Texture`. `CubeTexture`, `ColorGradingTexture`, `EquiRectangularCubeTexture` all derive directly from `BaseTexture` because they have their own (matrix-based) transformation logic and don't need UV translation.

The constructor (`baseTexture.ts:554`) accepts either a `Scene` or an `AbstractEngine` — passing only an engine produces an orphan texture not registered with any scene (useful for transient GPU buffers).

### Layer 4: `Texture`

Defined at `packages/dev/core/src/Materials/Textures/texture.ts:81`. The default 2D texture. Adds URL loading + UV transform:

```ts
class Texture extends BaseTexture {
    public url: Nullable<string>;
    public uOffset: number = 0;
    public vOffset: number = 0;
    public uScale: number = 1;
    public vScale: number = 1;
    public uAng: number = 0;          // rotation around U axis (radians)
    public vAng: number = 0;
    public wAng: number = 0;          // rotation around W (3D textures)
    public uRotationCenter: number = 0.5;
    public vRotationCenter: number = 0.5;
    public wRotationCenter: number = 0.5;
    public homogeneousRotationInUVTransform: boolean = false;
    public onLoadObservable: Observable<Texture>;
    public override getTextureMatrix(uBase?: number): Matrix; // cached 3x3 transform
    public override getReflectionTextureMatrix(): Matrix;     // for reflection/skybox/equirect modes

    // Static constants
    static readonly NEAREST_SAMPLINGMODE  = 1;
    static readonly BILINEAR_SAMPLINGMODE = 2;
    static readonly TRILINEAR_SAMPLINGMODE = 3;
    static readonly CLAMP_ADDRESSMODE = 0;
    static readonly WRAP_ADDRESSMODE  = 1;
    static readonly MIRROR_ADDRESSMODE = 2;
    static readonly EXPLICIT_MODE = 0;
    static readonly SPHERICAL_MODE = 1;
    static readonly PLANAR_MODE = 2;
    static readonly CUBIC_MODE = 3;
    static readonly PROJECTION_MODE = 4;
    static readonly SKYBOX_MODE = 5;
    static readonly INVCUBIC_MODE = 6;
    static readonly EQUIRECTANGULAR_MODE = 7;
    static readonly FIXED_EQUIRECTANGULAR_MODE = 8;
    static readonly FIXED_EQUIRECTANGULAR_MIRRORED_MODE = 9;
}
```

The `getTextureMatrix()` method computes a 3x3 affine transform from `(uOffset, vOffset, uScale, vScale, uAng)` and caches it; it is invalidated by setting any of those properties. `optimizeUVAllocation` (declared on BaseTexture but checked by materials) lets the shader skip the matrix multiply when it is identity.

---

## Concrete subclasses (overview)

| Class | Extends | File | Purpose |
|-------|---------|------|---------|
| `DynamicTexture` | `Texture` | `dynamicTexture.ts:27` | 2D canvas you can `getContext("2d")` on |
| `VideoTexture` | `Texture` | `videoTexture.ts:79` | `<video>`-backed |
| `RawTexture` | `Texture` | `rawTexture.ts:13` | Pixel array → GPU |
| `RawTexture2DArray` | `Texture` | `rawTexture2DArray.ts` | Multi-layer 2D array |
| `RawTexture3D` | `Texture` | `rawTexture3D.ts` | 3D volume |
| `RenderTargetTexture` | `Texture` | `renderTargetTexture.ts:112` | Off-screen render target |
| `MirrorTexture` | `RenderTargetTexture` | `mirrorTexture.ts:22` | RTT with clip-plane mirror + optional blur |
| `RefractionTexture` | `RenderTargetTexture` | `refractionTexture.ts:9` | RTT with refraction plane |
| `MultiRenderTarget` | `RenderTargetTexture` | `multiRenderTarget.ts:120` | Multi-color-attachment (MRT/draw buffers) |
| `MultiviewRenderTarget` | `RenderTargetTexture` | `MultiviewRenderTarget.ts` | WebXR multiview |
| `PrePassRenderTarget` | `MultiRenderTarget` | `prePassRenderTarget.ts` | Pre-pass GBuffer |
| `ProceduralTexture` | `Texture` | `Procedurals/proceduralTexture.ts:51` | Shader-rendered procedural |
| `CustomProceduralTexture` | `ProceduralTexture` | `Procedurals/customProceduralTexture.ts` | Procedural from JSON config |
| `NoiseProceduralTexture` | `ProceduralTexture` | `Procedurals/noiseProceduralTexture.ts` | Built-in Perlin noise |
| `CubeTexture` | `BaseTexture` | `cubeTexture.ts:72` | 6-face cube map (DDS, .env, six images) |
| `EnvCubeTexture` (abstract) | `BaseTexture` | `envCubeTexture.ts:22` | Common base for HDR-derived cubes |
| `HDRCubeTexture` | `EnvCubeTexture` | `hdrCubeTexture.ts:16` | Loads panorama RGBE (.hdr) and converts to cube |
| `EquiRectangularCubeTexture` | `BaseTexture` | `equiRectangularCubeTexture.ts:15` | LDR equirect (PNG/JPG panorama) → cube |
| `ExrCubeTexture` | `EnvCubeTexture` | `exrCubeTexture.ts` | OpenEXR → cube |
| `ColorGradingTexture` | `BaseTexture` | `colorGradingTexture.ts:18` | .3dl LUT |
| `ExternalTexture` | (standalone) | `externalTexture.ts` | WebGPU `GPUExternalTexture` (video) |
| `HtmlElementTexture` | `BaseTexture` | `htmlElementTexture.ts` | Wraps an `<img>` / `<canvas>` / `<video>` |
| `ThinRenderTargetTexture` | `ThinTexture` | `thinRenderTargetTexture.ts` | Scene-less RTT |

---

## Mental model

When you write `new Texture("rock.png", scene)` here is what happens:

1. The constructor (`texture.ts:396`) calls `super(sceneOrEngine)` (BaseTexture), which registers `this` in `scene.textures` and assigns `uniqueId`.
2. `_getFromCache(url, noMipmap, samplingMode, invertY, useSRGBBuffer, isCube)` looks up `engine.getLoadedTexturesCache()` to find an `InternalTexture` already loaded for the same URL with compatible flags (`baseTexture.ts:641`). If found, its ref count is incremented and reused.
3. Otherwise `engine.createTexture(...)` (`texture.ts:519`) kicks off the network load via a registered texture loader (DDS, KTX, KTX2, HDR, TGA, EXR, Basis, ENV — see `Loaders/textureLoaderManager.ts:6`), or via a regular `<img>` for JPG/PNG.
4. On load, the `load` closure (`texture.ts:465`) syncs cached `_invertVScale`, `_cachedWrapU/V/R` from the InternalTexture, then fires `onLoadObservable` and the optional `onLoad` callback.
5. Materials hold a reference; binding the material in a draw call walks the bound texture's `_texture` (InternalTexture) and passes it to the engine for sampling.

When you `dispose()` (`baseTexture.ts:839`):
1. The scene unregisters and stops animations on the texture.
2. `onDisposeObservable` notifies subscribers (materials use this to remove themselves).
3. `super.dispose()` calls `releaseInternalTexture()` which calls `InternalTexture.dispose()` — that just decrements `_references`. The GPU texture is only freed when references reach 0.

### Sampler caching

`TextureSampler` (`textureSampler.ts:7`) is a value object capturing `(wrapU, wrapV, wrapR, anisotropicFilteringLevel, samplingMode, comparisonFunction, useMipMaps)`. The engine's bind path compares sampler objects to avoid redundant GL/WebGPU state changes. `TextureSampler.compareSampler(other)` returns true if all fields match. Setting `wrapU` on a `Texture` updates the internal cached values; the engine then reapplies state only when it diverges from the last-bound sampler.

### Dispose semantics

- `releaseInternalTexture()` (ThinTexture) → decrements GPU ref count.
- `dispose()` (BaseTexture) → also removes from `scene.textures`, notifies observers, then calls `releaseInternalTexture`.
- `dispose()` on RTTs additionally disposes the `RenderTargetWrapper` and any post-process chain.
- `dispose()` on DynamicTexture additionally removes its owned canvas if it was created by the texture.
- `dispose()` on VideoTexture detaches the `<video>` source and removes event listeners (`videoTexture.ts:16` `RemoveSource`).

Because of ref counting, never call `texture.dispose()` while another texture (clone) is sharing the same `InternalTexture` and you still want the underlying GPU data alive — clone via `clone()` (which calls `incrementReferences()`) and dispose the clones individually.

### `BaseTexture.WhenAllReady`

A common pattern for material readiness:
```ts
BaseTexture.WhenAllReady([albedoTex, normalTex, hdrEnv], () => {
    material.albedoTexture = albedoTex;
    material.bumpTexture = normalTex;
    scene.environmentTexture = hdrEnv;
});
```
Internally it subscribes to each texture's `onLoadObservable` and fires once they are all ready (`baseTexture.ts:897`).

---

Continue with `texture-fundamentals.md` for wrapping, sampling and UV transforms.
