# KTX2 Decoder

## What it is

`@tools/ktx2decoder` (UMD namespace `KTX2DECODER`, published artifact `babylon.ktx2Decoder.js`) is the runtime KTX2 decoder used by `core` for texture loading. It parses Khronos `.ktx2` containers, optionally decompresses ZStandard supercompression, and transcodes the inner UASTC4x4 / ETC1S payload to the best GPU-native compressed format supported by the current engine (ASTC, BC7, ETC2, BC3/BC1, PVRTC) or to uncompressed RGBA8 / R8 / RG8. Transcoding is delegated to small per-target WebAssembly modules (and a fall-back MSC Basis universal transcoder), loaded from `https://cdn.babylonjs.com/ktx2Transcoders/1/` on demand. The whole pipeline normally runs inside a Web Worker spawned by `KhronosTextureContainer2` in core — the decoder module itself is unaware of whether it runs on the main thread or a worker.

See also [`../07-textures/loading-and-formats.md`](../07-textures/loading-and-formats.md) for how `.ktx2` files enter the engine and how `KhronosTextureContainer2` is configured at the texture-loader level.

## Package metadata

`packages/tools/ktx2Decoder/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/ktx2decoder` (workspace alias; UMD bundle is published as `@babylonjs/ktx2-decoder` / `babylonjs-ktx2decoder` to npm via the public deployment pipeline) |
| `main` / `types` | `dist/index.js` / `dist/index.d.ts` |
| `scripts.build:deployment` | `rollup -c rollup.config.umd.mjs --environment ROLLUP_MODE:production` |
| `rollup.namespace` | `KTX2DECODER` (`packages/tools/ktx2Decoder/rollup.config.umd.mjs:11`) |
| Dependencies | none — pure WASM + browser APIs |

The KTX2 type vocabulary itself (`SourceTextureFormat`, `TranscodeTarget`, `EngineFormat`, `IDecodedData`, `IKTX2DecoderOptions`, capability flags) lives in core: `packages/dev/core/src/Materials/Textures/ktx2decoderTypes.ts`. The decoder imports it via the `core/...` path alias (`packages/tools/ktx2Decoder/rollup.config.umd.mjs:15-17`), so the same enum values match between caller and decoder.

## How core uses it

The engine-side wrapper is `KhronosTextureContainer2` in `packages/dev/core/src/Misc/khronosTextureContainer2.ts:203`. Defaults:

- `URLConfig.jsDecoderModule = "https://cdn.babylonjs.com/babylon.ktx2Decoder.js"` (`khronosTextureContainer2.ts:237`). Every WASM URL key on `URLConfig` is initialised to `null`, which means "use whatever the decoder's own `Transcoder.GetWasmUrl(...)` resolves" (`khronosTextureContainer2.ts:237-247`).
- `DefaultNumWorkers = min(floor(navigator.hardwareConcurrency * 0.5), 4)` (`khronosTextureContainer2.ts:267-274`). Passing `0` to the constructor disables workers and runs on the main thread.
- On worker init the decoder module is loaded into the worker via `importScripts(urls.jsDecoderModule)`, then `applyConfig(urls)` rewrites all per-transcoder URLs (`packages/dev/core/src/Misc/khronosTextureContainer2Worker.ts:96-122`). Messages from the worker pool: `init`, `setDefaultDecoderOptions`, `decode` (`khronosTextureContainer2Worker.ts:102-148`).
- Each upload calls `_uploadAsync` which builds an `ICompressedFormatCapabilities` snapshot (`astc`, `bptc`, `s3tc`, `pvrtc`, `etc1`, `etc2`) from `Engine.getCaps()` and dispatches a `decode` message; the worker calls `ktx2Decoder.decode(data, caps, options)` and `transfer`s mip buffers back (`khronosTextureContainer2.ts:348-399` and `khronosTextureContainer2Worker.ts:128-145`).

## Public API surface

Everything exported from `packages/tools/ktx2Decoder/src/index.ts:1`:

| Export | Source | Purpose |
|---|---|---|
| `KTX2Decoder` | `src/ktx2Decoder.ts:33` | Top-level decode entry. `decode(data, caps, options) → Promise<IDecodedData>`. |
| `KTX2FileReader`, `SupercompressionScheme`, `IKTX2_Header`, `IKTX2_Level`, `IKTX2_DFD`, `IKTX2_ImageDesc`, `IKTX2_SupercompressionGlobalData` | `src/ktx2FileReader.ts:1` | KTX2 container parser; exposes header, level array, DFD block, optional Basis-LZ global data. |
| `Transcoder` | `src/transcoder.ts:11` | Base class for all transcoders; holds `CdnVersion`, `WasmBaseUrl`, and the `GetWasmUrl(...)` URL rewriter (`src/transcoder.ts:30-46`). |
| `TranscoderManager` | `src/transcoderManager.ts:10` | Static `RegisterTranscoder(...)` plus `findTranscoder(src, dst, isInGammaSpace, bypass?)` lookup (`src/transcoderManager.ts:21-48`). |
| `WASMMemoryManager` | `src/wasmMemoryManager.ts:7` | Shared 64-KiB-page WASM memory pool used by all `LiteTranscoder_*` modules; `LoadWASM(path)` fetches WASM either directly or via a `loadWASM` message round-trip to the worker host (`wasmMemoryManager.ts:13-48`). |
| `ZSTDDecoder` | `src/zstddec.ts:32` | Embedded fork of `donmccurdy/zstddec`; used when `supercompressionScheme === ZStandard` (`src/zstddec.ts:71`). WASM URL: `https://cdn.babylonjs.com/zstddec.wasm` (`src/zstddec.ts:33`). |
| `DataReader` | `src/Misc/dataReader.ts` | LE byte-reading helper used by `KTX2FileReader`. |
| `LiteTranscoder_UASTC_ASTC`, `LiteTranscoder_UASTC_BC7`, `LiteTranscoder_UASTC_RGBA_UNORM`, `LiteTranscoder_UASTC_RGBA_SRGB`, `LiteTranscoder_UASTC_R8_UNORM`, `LiteTranscoder_UASTC_RG8_UNORM`, `MSCTranscoder` | `src/Transcoders/index.ts` | All registered transcoders. |

`TranscodeDecisionTree` (`src/transcodeDecisionTree.ts:180`) is not re-exported from `index.ts` but is used internally and can be replaced per call via `options.transcodeFormatDecisionTree`.

## Source → target format support

Each `LiteTranscoder_*` subclass declares which `(src, dst)` pair it handles via `CanTranscode` and loads a single small `.wasm` module on first use. Source format is `UASTC4x4` for all of these (the BasisLZ-compressed `ETC1S` source is handled exclusively by the MSC transcoder).

| Transcoder | Source | Target | WASM URL (`packages/tools/ktx2Decoder/src/Transcoders/...`) |
|---|---|---|---|
| `LiteTranscoder_UASTC_ASTC` | UASTC4x4 | `ASTC_4X4_RGBA` | `https://cdn.babylonjs.com/ktx2Transcoders/1/uastc_astc.wasm` (`liteTranscoder_UASTC_ASTC.ts:14`) |
| `LiteTranscoder_UASTC_BC7` | UASTC4x4 | `BC7_RGBA` | `https://cdn.babylonjs.com/ktx2Transcoders/1/uastc_bc7.wasm` (`liteTranscoder_UASTC_BC7.ts:14`) |
| `LiteTranscoder_UASTC_RGBA_UNORM` | UASTC4x4 (linear) | `RGBA32` | `.../uastc_rgba8_unorm_v2.wasm` (`liteTranscoder_UASTC_RGBA_UNORM.ts:15`) |
| `LiteTranscoder_UASTC_RGBA_SRGB` | UASTC4x4 (sRGB) | `RGBA32` | `.../uastc_rgba8_srgb_v2.wasm` |
| `LiteTranscoder_UASTC_R8_UNORM` | UASTC4x4 | `R8` | `.../uastc_r8_unorm.wasm` |
| `LiteTranscoder_UASTC_RG8_UNORM` | UASTC4x4 | `RG8` | `.../uastc_rg8_unorm.wasm` |
| `MSCTranscoder` (catch-all) | UASTC4x4 / ETC1S | any `TranscodeTarget` supported by the Basis universal lib | JS: `.../msc_basis_transcoder.js` (`mscTranscoder.ts:21`), WASM: `.../msc_basis_transcoder.wasm` (`mscTranscoder.ts:25`) |

`KTX2Decoder` registers them in priority order in `src/ktx2Decoder.ts:182-188`. Lookup walks the list and picks the first whose `CanTranscode(src, dst, isInGammaSpace)` returns `true` (`transcoderManager.ts:26-43`); a `bypassTranscoders` list on the options can skip specific entries by name.

The MSC transcoder is the Khronos `msc_basis_transcoder` (Universal Texture Transcoders / Basis Universal). It hard-codes `CanTranscode → true` (`mscTranscoder.ts:113-115`), and chooses between `UastcImageTranscoder` and `BasisLzEtc1sImageTranscoder` based on the source format (`mscTranscoder.ts:140-141`). The map from KTX2 enum names to Basis names works because the labels are identical (`mscTranscoder.ts:146`).

## The transcode decision tree

`TranscodeDecisionTree` (`packages/tools/ktx2Decoder/src/transcodeDecisionTree.ts:180-258`) picks `(transcodeFormat, engineFormat, roundToMultiple4)` from `(srcFormat, hasAlpha, isPowerOfTwo, caps, options)`. The default tree is a literal in the same file (`transcodeDecisionTree.ts:4-178`). Two top-level branches:

- **ETC1S** (`transcodeDecisionTree.ts:5-75`): prefers `ETC2 (RGBA/RGB)` when available, then `ETC1`, then `BC7`, then `BC3/BC1`, then `PVRTC1_4`, falling back to RGBA8.
- **UASTC** (`transcodeDecisionTree.ts:77-177`): prefers `ASTC_4X4_RGBA`, then `BC7_RGBA`. If neither is available and `useRGBAIfASTCBC7NotAvailableWhenUASTC` is set, falls back to RGBA8; otherwise tries ETC2, ETC1, BC3/BC1, PVRTC1_4, RGBA8.

`forceRGBA`, `forceR8`, `forceRG8` are checked before any cap branches — they short-circuit to the corresponding uncompressed leaf with `roundToMultiple4: false`. `roundToMultiple4: true` causes the decoded width/height to be rounded up to the nearest multiple of 4 to match the 4×4 block boundary (`ktx2Decoder.ts:127-130`).

The tree is overridable. `DefaultKTX2DecoderOptions.useRGBAIfOnlyBC1BC3AvailableWhenUASTC` is implemented at the core level by injecting a partial tree that catches `transcodeFormat ∈ {BC1_RGB, BC3_RGBA}` on the UASTC branch and redirects it to RGBA32 (`packages/dev/core/src/Misc/khronosTextureContainer2.ts:161-172`).

## Decode flow

`KTX2Decoder.decode(data, caps, options)` in `packages/tools/ktx2Decoder/src/ktx2Decoder.ts:44-65`:

1. Construct `KTX2FileReader(data)`; validate the 12-byte signature (`isValid()`).
2. `parse()` reads header, levels, DFD, KVD, and optionally Basis-LZ supercompression global data.
3. If `needZSTDDecoder`, lazy-init `ZSTDDecoder` and await its WASM (`ktx2Decoder.ts:55-61`).
4. For each mip level: if `supercompressionScheme === ZStandard`, decompress the whole level with `ZSTDDecoder.decode(...)` (`ktx2Decoder.ts:122-125`).
5. Build a `TranscodeDecisionTree`, then `TranscoderManager.findTranscoder(srcFmt, dstFmt, isInGammaSpace, options.bypassTranscoders)` (`ktx2Decoder.ts:72-82`).
6. For each face/layer image in each level, call `transcoder.transcode(...)`. Errors per image are caught and accumulated on `IDecodedData.errors` rather than rejecting the whole batch (`ktx2Decoder.ts:163-168`).
7. Await all per-image promises and return `IDecodedData`.

`IDecodedData` shape (from `core/Materials/Textures/ktx2decoderTypes.ts`): `{ width, height, transcodedFormat, mipmaps: [{ data, width, height }], isInGammaSpace, hasAlpha, transcoderName, errors? }`.

## Tunables (`IKTX2DecoderOptions`)

Engine-side defaults are mutable globals on `KhronosTextureContainer2.DefaultDecoderOptions` (`packages/dev/core/src/Misc/khronosTextureContainer2.ts:265`), an instance of `DefaultKTX2DecoderOptions` (`khronosTextureContainer2.ts:18`):

| Option | Default | Effect |
|---|---|---|
| `useRGBAIfASTCBC7NotAvailableWhenUASTC` | `undefined` | When UASTC source and neither ASTC nor BC7 is in caps, fall back to uncompressed RGBA8 instead of further compressed formats (`khronosTextureContainer2.ts:28-42`). |
| `useRGBAIfOnlyBC1BC3AvailableWhenUASTC` | `true` | When the only available target on UASTC would be BC1/BC3, fall back to RGBA8. Implemented by injecting a `transcodeFormatDecisionTree` patch (`khronosTextureContainer2.ts:161-172`). |
| `forceRGBA` / `forceR8` / `forceRG8` | `undefined` | Always emit uncompressed RGBA8 / R8 / RG8. |
| `bypassTranscoders` | `undefined` | Array of transcoder `Name` strings to skip; documented values are `UniversalTranscoder_UASTC_ASTC`, `UniversalTranscoder_UASTC_BC7`, `UniversalTranscoder_UASTC_RGBA_UNORM`, `UniversalTranscoder_UASTC_RGBA_SRGB`, `UniversalTranscoder_UASTC_R8_UNORM`, `UniversalTranscoder_UASTC_RG8_UNORM`, `MSCTranscoder` (`khronosTextureContainer2.ts:113-119`). |

The decoder also exposes a global override: `KTX2Decoder.DefaultDecoderOptions` (`packages/tools/ktx2Decoder/src/ktx2Decoder.ts:37`). In the worker path the engine sends it via the `setDefaultDecoderOptions` message every decode call (`khronosTextureContainer2.ts:394` / `khronosTextureContainer2Worker.ts:124-127`).

## Worker / main-thread split

`@tools/ktx2decoder` itself does not own a worker file — the worker source is bundled inline by core and reads `KTX2DECODER` off the worker global after `importScripts`. The relevant code:

- Worker shell: `packages/dev/core/src/Misc/khronosTextureContainer2Worker.ts:96-149` (`workerFunction(KTX2DecoderModule)`). The function is stringified into a `Blob` and used to create a `Worker` URL in `khronosTextureContainer2.ts:297-303`.
- WASM-loading mode flag: `WASMMemoryManager.LoadBinariesFromCurrentThread` (`packages/tools/ktx2Decoder/src/wasmMemoryManager.ts:8`). When `true` (default in worker), the worker `fetch`es WASM directly; when `false`, the worker `postMessage({action:"loadWASM", path, id})` and waits for the host to deliver the binary back (`wasmMemoryManager.ts:13-48`).
- Main-thread fallback: when `numWorkers === 0` (or `Worker`/`URL` is unavailable), core loads the decoder UMD with `Tools.LoadBabylonScriptAsync(urls.jsDecoderModule)`, sets `MSCTranscoder.UseFromWorkerThread = false` and `WASMMemoryManager.LoadBinariesFromCurrentThread = true`, then instantiates `new KhronosTextureContainer2._KTX2DecoderModule.KTX2Decoder()` directly (`khronosTextureContainer2.ts:305-319`).

`MSCTranscoder.UseFromWorkerThread` (`packages/tools/ktx2Decoder/src/Transcoders/mscTranscoder.ts:37`) controls whether `importScripts(jsModuleURL)` is used to pull in `msc_basis_transcoder.js` from inside a worker (`mscTranscoder.ts:62-63`), or whether a `<script>` tag is injected (`mscTranscoder.ts:66-95`).

## CDN URL rewriting

All hard-coded transcoder URLs go through `Transcoder.GetWasmUrl(...)` (`packages/tools/ktx2Decoder/src/transcoder.ts:30-46`):

1. If `Transcoder.WasmBaseUrl` is set (engine sets it to `Tools.ScriptBaseUrl` via `khronosTextureContainer2.ts:283-284` and the `applyConfig` call in `khronosTextureContainer2Worker.ts:26-27`), `https://cdn.babylonjs.com` is replaced with that base.
2. Otherwise, if `Transcoder.CdnVersion` is set (build-time injected; current value `"9.6.2"` at `transcoder.ts:26`), the URL is rewritten to `https://cdn.babylonjs.com/v9.6.2/...`. A guard prevents double-versioning when `GetWasmUrl` is called repeatedly.

This lets the same minified decoder bundle work from a versioned CDN path or a self-hosted mirror.

## Useful reading

- KTX2 spec: <http://github.khronos.org/KTX-Specification/>
- Universal Texture Transcoders (Khronos): <https://github.com/KhronosGroup/Universal-Texture-Transcoders>
- KTX-Software (CLI to produce `.ktx2`): <https://github.com/KhronosGroup/KTX-Software>

(Same list is in the header comment of `packages/tools/ktx2Decoder/src/ktx2Decoder.ts:2-9`.)
