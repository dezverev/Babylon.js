# Compression: Draco, KTX2 / Basis, meshopt

Three asset-compression schemes commonly used with glTF. Each needs a decoder hosted somewhere your app can reach (your own static hosting or the Babylon CDN). Babylon's loader pulls in the decoder on demand; you tell it where to find the binaries.

## Draco (geometry)

Compresses mesh positions, normals, UVs, etc. Typical 70-90% reduction on vertex data. Lossy but configurable.

```ts
import { DracoCompression } from "@babylonjs/core/Meshes/Compression/dracoCompression";

DracoCompression.Configuration = {
    decoder: {
        wasmUrl:        "/decoders/draco_wasm_wrapper_gltf.js",
        wasmBinaryUrl:  "/decoders/draco_decoder_gltf.wasm",
        fallbackUrl:    "/decoders/draco_decoder_gltf.js",   // for browsers without WebAssembly
    },
};
```

Self-host the three files from `@babylonjs/loaders/glTF/2.0/Extensions/Draco/` or grab the latest from `https://www.gstatic.com/draco/v1/decoders/`. Update the WASM binary together with the JS wrapper — they're tightly coupled.

The decoder is loaded on demand the first time a Draco-compressed glTF asset is parsed. Subsequent loads share the same decoder instance.

## KTX2 / Basis (textures)

GPU-native compressed textures. The browser transcodes from KTX2 (universal) to whichever format the GPU prefers (BC7, ASTC, ETC2, S3TC, etc.). ~75% smaller than PNG at equivalent quality; samples ~5× faster on GPU.

```ts
import { KhronosTextureContainer2 } from "@babylonjs/core/Misc/khronosTextureContainer2";

KhronosTextureContainer2.URLConfig = {
    jsDecoderModule:       "/decoders/babylon.ktx2Decoder.js",
    wasmUASTCToASTC:       "/decoders/uastc_astc.wasm",
    wasmUASTCToBC7:        "/decoders/uastc_bc7.wasm",
    wasmUASTCToRGBA_UNORM: "/decoders/uastc_rgba8_unorm.wasm",
    wasmUASTCToRGBA_SRGB:  "/decoders/uastc_rgba8_srgb.wasm",
    wasmUASTCToR8_UNORM:   "/decoders/uastc_r8_unorm.wasm",
    wasmUASTCToRG8_UNORM:  "/decoders/uastc_rg8_unorm.wasm",
    jsMSCTranscoder:       "/decoders/msc_basis_transcoder.js",
    wasmMSCTranscoder:     "/decoders/msc_basis_transcoder.wasm",
    wasmZSTDDecoder:       "/decoders/zstddec.wasm",
};
```

Many URLs because the transcoder dispatches to a different WASM per target format. Provide all of them; the engine picks the right one for the current GPU.

Decoder bundles ship alongside the npm packages — check `node_modules/@babylonjs/core/Misc/khronosTextureContainer2*` and the `@babylonjs/core/assets/` folder for actual files. Or pull from `https://cdn.babylonjs.com/`.

Set this **before** any KTX2 texture loads. The first load triggers decoder fetch.

## meshopt (geometry, vertex attributes, indices)

Alternative geometry compression — different tradeoffs than Draco. meshopt is faster to decode (Draco is ~3× slower) but compresses less aggressively (~50-60% reduction vs Draco's 70-90%). For runtime-loaded content where decode latency matters more than bandwidth, meshopt wins.

```ts
import { MeshoptCompression } from "@babylonjs/core/Meshes/Compression/meshoptCompression";

MeshoptCompression.Configuration = {
    decoder: {
        url: "/decoders/meshopt_decoder.js",
    },
};
```

Single file. Much simpler than Draco/KTX2 setup.

## Coexistence

A single glTF can use all three:
- Geometry via Draco (extension `KHR_draco_mesh_compression`) or meshopt (`EXT_meshopt_compression`)
- Textures via KTX2 (extension `KHR_texture_basisu`)

Pick one geometry scheme per asset; Draco and meshopt are mutually exclusive within a single primitive.

## Bundle size

Each decoder is large:

| Decoder | Approximate size |
|---|---|
| Draco WASM | ~150 KB |
| Draco JS fallback | ~700 KB |
| KTX2 WASM (per target) | ~50-100 KB each |
| KTX2 JS module | ~100 KB |
| meshopt | ~30 KB |

Lazy-load decoder configuration so initial page load isn't burdened:

```ts
async function configureCompressionDecoders() {
    // Only when we know we're about to load compressed assets
    DracoCompression.Configuration = { /* ... */ };
    KhronosTextureContainer2.URLConfig = { /* ... */ };
    MeshoptCompression.Configuration = { decoder: { url: "..." } };
}

button.addEventListener("click", async () => {
    await configureCompressionDecoders();
    await SceneLoader.ImportMeshAsync(...);
});
```

## Hosting decoders

Three options:

1. **Self-host** — copy decoder files into your `/public/decoders/` directory at build time. Recommended for production.
2. **Babylon CDN** — point URLs at `https://preview.babylonjs.com/` or `https://cdn.babylonjs.com/`. Convenient for prototypes; not recommended for production (you depend on their availability and may hit rate limits).
3. **Direct from `@babylonjs/core/assets`** — some bundlers (Vite, Webpack 5) can resolve files from `node_modules` with the right loader config. Most flexible; trickiest to configure.

## Verifying compression worked

After loading, check texture format:

```ts
result.meshes[0].material!.albedoTexture!.format;
// Should be a compressed format like BC7_RGBA_UNORM_BLOCK or ASTC_4x4_UNORM_BLOCK on modern GPUs
```

If you see `RGBA8` after loading a KTX2-encoded asset, the transcoder URLConfig wasn't set or the file was decompressed at parse time (not the goal).

For geometry, check `mesh.geometry?.getTotalVertices()` and compare against the original PNG/glTF source size — if compression worked you should see significant byte savings on the wire even if vertex counts match.

## Troubleshooting

**"Draco decoder not configured"** — you didn't set `DracoCompression.Configuration` before loading.
**"Failed to fetch /decoders/uastc_bc7.wasm"** — file not at the URL you specified. Check 404s in network panel.
**Textures load as plain RGBA8 on Quest** — Quest 2 reports BC7 support but transcoding may fail; KTX2 falls back to RGBA8. Check console for transcoder warnings.
**Decoder works locally but fails on production** — likely CORS. Decoders need same-origin or proper CORS headers. WASM has stricter requirements than JS.
**Slow first load** — decoder fetch on first compressed asset. Pre-fetch decoder URLs with `<link rel="preload">` in HTML.
