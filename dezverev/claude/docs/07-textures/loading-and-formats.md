# Loading and Formats

`Texture("path/file.ext", ...)` dispatches to a loader chosen by the file extension. This file enumerates every loader, what it accepts, and how to configure the KTX2 transcoder.

---

## The loader registry

`packages/dev/core/src/Materials/Textures/Loaders/textureLoaderManager.ts:6`

```ts
const RegisteredTextureLoaders = new Map<string, (mimeType?: string) =>
    IInternalTextureLoader | Promise<IInternalTextureLoader>>();

export function registerTextureLoader(extension: string,
    loaderFactory: (mimeType?: string) =>
        IInternalTextureLoader | Promise<IInternalTextureLoader>): void;

export function unregisterTextureLoader(extension: string): boolean;

export function _GetCompatibleTextureLoader(extension: string,
    mimeType?: string): Nullable<Promise<IInternalTextureLoader>>;
```

`_GetCompatibleTextureLoader` is called inside `engine.createTexture(...)`. It maps mime type `image/ktx` or `image/ktx2` to `.ktx`, then auto-registers on demand:

| Extension | Loader file | Format |
|-----------|-------------|--------|
| `.dds`   | `ddsTextureLoader.ts` (`_DDSTextureLoader`) | Microsoft DirectDraw Surface — 2D, cube, DXT/BC1/BC3/BC5 compressed, RGBA float. Supports prefiltered IBL mipmaps. |
| `.basis` | `basisTextureLoader.ts` (`_BasisTextureLoader`) | Basis Universal — transcoded at load time to GPU-native format. |
| `.env`   | `envTextureLoader.ts` (`_ENVTextureLoader`) | Babylon's own packed IBL cube format (RGBD + prefiltered radiance). |
| `.hdr`   | `hdrTextureLoader.ts` (`_HDRTextureLoader`) | Radiance RGBE panorama. |
| `.ktx`   | `ktxTextureLoader.ts` (`_KTXTextureLoader`) | Khronos KTX1 — direct upload of compressed GPU formats. |
| `.ktx2`  | same loader, dispatched via KTX2 transcoder | KTX2 with Basis-Universal payload (UASTC or ETC1S) → transcoded to GPU format. |
| `.tga`   | `tgaTextureLoader.ts` (`_TGATextureLoader`) | TARGA. |
| `.exr`   | `exrTextureLoader.ts` (`_ExrTextureLoader`) | OpenEXR (16/32-bit float HDR). |
| `.ies`   | `iesTextureLoader.ts` (`_IESTextureLoader`) | IES photometric light profile (used as 1D texture for spot light shape). |

Note: JPG, PNG, WebP, AVIF, GIF, BMP have **no loader** — the engine takes a fast path through the browser's native `<img>` decoder (`engine.createTexture` with no extension hit). The browser handles all decoding, color management, and orientation.

### Registering a custom loader

```ts
import { registerTextureLoader } from "@babylonjs/core/Materials/Textures/Loaders/textureLoaderManager";

registerTextureLoader(".mytex", async () => {
    return {
        supportCascades: false,
        async loadData(data, texture, callback) {
            const decoded = await myDecode(data);
            callback(decoded.width, decoded.height, /*loadMipmap*/ false,
                     /*isCompressed*/ false, () => {
                         engine._uploadDataToTextureDirectly(texture, decoded.pixels);
                     });
        },
    };
});
```

`IInternalTextureLoader` interface is in `internalTextureLoader.ts`.

---

## Common formats: practical guidance

### JPG / PNG

```ts
const t = new BABYLON.Texture("/textures/wood.jpg", scene);
```

- Decoded by the browser's `Image` element.
- `invertY` defaults to `true` for `Texture` to match WebGL's flipped V (`texture.ts:444`).
- For sRGB → linear hardware conversion at sample time, pass `useSRGBBuffer: true` in `ITextureCreationOptions` — only works with `RGBA8`.
- No mip data on disk; the engine generates mips on the GPU if `noMipmap=false`.

```ts
const albedo = new BABYLON.Texture("/textures/brick.png", scene, {
    noMipmap: false,
    invertY: true,
    samplingMode: BABYLON.Texture.TRILINEAR_SAMPLINGMODE,
    useSRGBBuffer: true,
    onLoad: () => console.log("ready"),
    onError: (msg, ex) => console.error(msg, ex),
});
```

### KTX2 (recommended for production)

KTX2 with Basis Universal payload is the modern way to ship compressed textures. The file is transcoded at load time to the GPU's native compressed format (ASTC on iOS/Android, BC7 on desktop, ETC2 on older hardware, or RGBA fallback). Result: 1/4 to 1/8 the GPU memory of an uncompressed RGBA texture, **with mipmaps stored on disk**.

Decoder configuration — `packages/dev/core/src/Misc/khronosTextureContainer2.ts:203`:

```ts
class KhronosTextureContainer2 {
    public static URLConfig: {
        jsDecoderModule: string;       // default: https://cdn.babylonjs.com/babylon.ktx2Decoder.js
        wasmUASTCToASTC:    Nullable<string>;
        wasmUASTCToBC7:     Nullable<string>;
        wasmUASTCToRGBA_UNORM: Nullable<string>;
        wasmUASTCToRGBA_SRGB:  Nullable<string>;
        wasmUASTCToR8_UNORM:   Nullable<string>;
        wasmUASTCToRG8_UNORM:  Nullable<string>;
        jsMSCTranscoder:    Nullable<string>;
        wasmMSCTranscoder:  Nullable<string>;
        wasmZSTDDecoder:    Nullable<string>;
    };
    public static DefaultNumWorkers: number;            // 50% of hardwareConcurrency, capped at 4
    public static WorkerPool?: AutoReleaseWorkerPool;
    public static DefaultDecoderOptions: DefaultKTX2DecoderOptions;
}
```

`null` values fall back to URL relative to `babylon.ktx2Decoder.js`. To host the decoder yourself:

```ts
import { KhronosTextureContainer2 } from "@babylonjs/core/Misc/khronosTextureContainer2";

KhronosTextureContainer2.URLConfig.jsDecoderModule =
    "/assets/ktx2/babylon.ktx2Decoder.js";
KhronosTextureContainer2.URLConfig.wasmUASTCToASTC =
    "/assets/ktx2/ktx2Transcoder/uastc_astc.wasm";
KhronosTextureContainer2.URLConfig.wasmUASTCToBC7 =
    "/assets/ktx2/ktx2Transcoder/uastc_bc7.wasm";
KhronosTextureContainer2.URLConfig.wasmUASTCToRGBA_UNORM =
    "/assets/ktx2/ktx2Transcoder/uastc_rgba8_unorm.wasm";
KhronosTextureContainer2.URLConfig.wasmUASTCToRGBA_SRGB =
    "/assets/ktx2/ktx2Transcoder/uastc_rgba8_srgb.wasm";
// ETC1S branch:
KhronosTextureContainer2.URLConfig.jsMSCTranscoder =
    "/assets/ktx2/msc_basis_transcoder.js";
KhronosTextureContainer2.URLConfig.wasmMSCTranscoder =
    "/assets/ktx2/msc_basis_transcoder.wasm";
KhronosTextureContainer2.URLConfig.wasmZSTDDecoder =
    "/assets/ktx2/zstddec.wasm";
```

`DefaultKTX2DecoderOptions` (`khronosTextureContainer2.ts:18`) lets you bias transcoding decisions:

```ts
KhronosTextureContainer2.DefaultDecoderOptions.useRGBAIfASTCBC7NotAvailableWhenUASTC = true;
KhronosTextureContainer2.DefaultDecoderOptions.useRGBAIfOnlyBC1BC3AvailableWhenUASTC = true;  // default
KhronosTextureContainer2.DefaultDecoderOptions.forceRGBA = false;
KhronosTextureContainer2.DefaultDecoderOptions.forceR8 = false;
KhronosTextureContainer2.DefaultDecoderOptions.forceRG8 = false;
KhronosTextureContainer2.DefaultDecoderOptions.bypassTranscoders = ["MSCTranscoder"]; // force UASTC path
```

Loading is identical to any other texture once configured:

```ts
const tex = new BABYLON.Texture("/textures/wood.ktx2", scene);
```

### HDR (Radiance .hdr)

```ts
const hdr = new BABYLON.HDRCubeTexture(
    "/env/sunset.hdr", scene, /*size*/ 256,
    /*noMipmap*/ false,
    /*generateHarmonics*/ true,
    /*gammaSpace*/ false,
    /*prefilterOnLoad*/ true   // bake IBL specular at load — see cube-and-ibl-textures.md
);
scene.environmentTexture = hdr;
```

Equirectangular HDR panorama → cube map happens entirely in `EnvCubeTexture` (`envCubeTexture.ts:22`). The reading of RGBE bytes is in `Misc/HighDynamicRange/hdr.ts` (`GetCubeMapTextureData`). Cube faces are then optionally pre-filtered for IBL (`Filtering/hdrFiltering.ts`).

### DDS

```ts
const cube = new BABYLON.CubeTexture("/env/skybox", scene, null, false, [
    "/env/skybox_px.dds", "/env/skybox_py.dds", "/env/skybox_pz.dds",
    "/env/skybox_nx.dds", "/env/skybox_ny.dds", "/env/skybox_nz.dds"
]);
// or a single packed file:
const ibl = new BABYLON.CubeTexture("/env/ibl.dds", scene);  // detects packed-cube DDS
```

DDS supports cascaded cube faces and prefiltered mipmaps in a single file — common output of IBL Baker / Lys.

### TGA

Just works for legacy assets. Decoded purely in JS. Slower than PNG; use only when needed.

### EXR

```ts
new BABYLON.Texture("/env/grayscale.exr", scene);
new BABYLON.ExrCubeTexture("/env/probe.exr", scene, 256, /*noMipmap*/ false, true);
```

The EXR loader supports 16/32-bit float channels; useful for AOVs and high dynamic range capture.

### Basis Universal (.basis)

Older sibling of KTX2 — same transcoder pipeline. Prefer KTX2 for new content.

### .env (Babylon's IBL container)

`.env` files are produced by Babylon's `EnvironmentTextureTools` (`Misc/environmentTextureTools.ts`). They contain a prefiltered RGBD cube map + spherical harmonics for irradiance, all ready to plug into PBR:

```ts
const env = new BABYLON.CubeTexture("/env/studio.env", scene);
scene.environmentTexture = env;
```

This is by far the most efficient path for production PBR scenes — no runtime prefiltering, small files, hardware mipmaps.

---

## Sharing textures via cache

`BaseTexture._getFromCache(url, noMipmap, sampling, invertY, useSRGBBuffer, isCube)` (`baseTexture.ts:641`) is called by the constructor before any network fetch:

```ts
const texturesCache = engine.getLoadedTexturesCache();
for (const entry of texturesCache) {
    if (entry.url === url &&
        entry.generateMipMaps === !noMipmap &&
        (!sampling || entry.samplingMode === sampling) &&
        (invertY === undefined || entry.invertY === invertY) &&
        (useSRGBBuffer === undefined || correctedUseSRGBBuffer === entry._useSRGBBuffer) &&
        (isCube === undefined || isCube === entry.isCube)) {
        entry.incrementReferences();
        return entry;
    }
}
```

Practical consequence: creating two `new Texture("rock.png", scene)` for the same URL reuses the same GPU resource. Each `dispose()` decrements the ref count, and the GPU upload is only freed when the last reference is released.

---

## Load lifecycle and error handling

Construction (`texture.ts:396-560`) does the following:

1. `_getFromCache(...)` — short-circuit if already loaded.
2. `engine.createTexture(url, noMipmap, invertY, scene, samplingMode, load, errorHandler, buffer, undefined, format, forcedExtension, mimeType, loaderOptions, creationFlags, useSRGBBuffer)`.
3. On success: `load()` (`texture.ts:465`) syncs cached wrap modes from the InternalTexture and fires `onLoadObservable`.
4. On failure: `errorHandler(message, exception)` sets `_loadingError = true`, populates `_errorObject`, calls user `onError`, then fires the global `Texture.OnTextureLoadErrorObservable` (`texture.ts:96`).

```ts
const tex = new BABYLON.Texture("/might-404.png", scene, false, true,
    BABYLON.Texture.TRILINEAR_SAMPLINGMODE,
    () => console.log("loaded"),
    (msg, ex) => console.warn("failed", msg, ex));
```

Or with the options object:
```ts
const tex = new BABYLON.Texture("/x.png", scene, {
    onLoad: () => {},
    onError: (msg, ex) => {},
    useSRGBBuffer: true,
    mimeType: "image/png",
});
```

To pause loading until a resource is needed (`scene.useDelayedTextureLoading = true`):

```ts
scene.useDelayedTextureLoading = true;
const lazy = new BABYLON.Texture("/big.ktx2", scene);
// ... later, when about to be used:
lazy.delayLoad();   // texture.ts:610
```

`Texture.updateURL(url, buffer?, onLoad?, forcedExtension?)` (`texture.ts:569`) replaces the underlying image without recreating the BaseTexture / its observers.

---

## Loading from a buffer

```ts
const blob = await fetch("/x.png").then(r => r.blob());
const tex = new BABYLON.Texture("inline.png", scene, false, true,
    BABYLON.Texture.TRILINEAR_SAMPLINGMODE, null, null,
    blob, /*deleteBuffer*/ true);
```

`buffer` may be `string | ArrayBuffer | ArrayBufferView | HTMLImageElement | Blob | ImageBitmap`. With `deleteBuffer=true`, Babylon nulls the reference once uploaded.

You can also pass a base64 data URL as the first argument (Babylon recognizes the `data:` scheme automatically).

---

Next: `render-target-texture.md`.
