# Loaders & Serializers Subsystem

Babylon.js separates **asset I/O** from the core renderer. Two npm packages provide it:

- `@babylonjs/loaders` — pluggable file readers (glTF, OBJ, STL, SPLAT, BVH).
- `@babylonjs/serializers` — file writers (glTF, OBJ, STL, USDZ, BVH, 3MF).

The framework itself only ships the **`.babylon`** native loader (registered automatically in `core` at `packages/dev/core/src/Loading/Plugins/babylonFileLoader.ts:44`). Everything else is opt-in through side-effect imports.

## Files in this folder

| File | Contents |
| --- | --- |
| `scene-loader.md` | `ImportMeshAsync`, `LoadSceneAsync`, `AppendSceneAsync`, `LoadAssetContainerAsync`, `ImportAnimationsAsync`, plugin registration / `OnPluginActivatedObservable`, `ShowLoadingScreen`. |
| `gltf-loader.md` | Deep dive into the glTF 2.0 loader: options, extensions, callbacks, `MSFT_lod`, Draco / KTX2 / meshopt / Basis. |
| `obj-stl-splat-usdz.md` | OBJ (+ MTL), STL (ASCII + binary), SPLAT/PLY/SPZ/SOG (Gaussian splatting), and notes on USDZ (export-only). |
| `assets-manager.md` | `AssetsManager` plus every `*AssetTask`. |
| `files-input.md` | `FilesInput` for drag-and-drop and `File`/`Blob` loading. |
| `native-babylon-format.md` | `.babylon` JSON I/O via `SceneSerializer` and the bundled babylonFileLoader. |
| `gltf-exporter.md` | `GLTF2Export.GLTFAsync` / `GLBAsync`. |
| `stl-exporter.md` | `STLExport.CreateSTL`. |
| `compression.md` | Draco decoder, KTX2 transcoder, meshopt decoder, Basisu — where they live, how to host them. |
| `gotchas.md` | Root URL vs full URL, CORS, .babylon vs glTF feature parity, animation naming, instances vs clones. |

## High-level architecture

```
+--------------------+      +-----------------------------+
| SceneLoader        |      |  registeredPlugins (map)    |
|   ImportMeshAsync  |----->|  { ".gltf": {plugin, …},    |
|   LoadSceneAsync   |      |    ".glb":  {plugin, …},    |
|   AppendSceneAsync |      |    ".obj":  {plugin, …},    |
|   LoadAssetCont... |      |    ".stl":  {plugin, …},    |
|   ImportAnimations |      |    ".splat":..., ".ply":...,|
+--------------------+      |    ".babylon": built-in     |
                            +-----------------------------+
                                       ^
   RegisterSceneLoaderPlugin / side-effect imports populate the map.
```

Each plugin satisfies either `ISceneLoaderPlugin` (synchronous, `importMesh`/`load`/`loadAssetContainer`) or `ISceneLoaderPluginAsync` (`importMeshAsync` / `loadAsync` / `loadAssetContainerAsync`). The TS contract lives in `packages/dev/core/src/Loading/sceneLoader.ts:122-290`:

```ts
export interface ISceneLoaderPluginMetadata {
    readonly name: string;
    readonly extensions: string | ISceneLoaderPluginExtensions;
    canDirectLoad?(data: string): boolean;
}
export interface ISceneLoaderPluginFactory extends ISceneLoaderPluginMetadata {
    createPlugin(options: SceneLoaderPluginOptions):
        ISceneLoaderPlugin | ISceneLoaderPluginAsync | Promise<...>;
}
```

`packages/dev/core/src/Loading/sceneLoader.ts:790-808` defines `RegisterSceneLoaderPlugin`. The same file registers `.babylon` indirectly through `packages/dev/core/src/Loading/Plugins/babylonFileLoader.ts`.

## Side-effect imports (recommended pattern)

`@babylonjs/loaders` exposes `registerBuiltInLoaders()` (`packages/dev/loaders/src/dynamic.ts:17`) that registers **async factories** for every shipped plugin. The factories `await import(...)` the actual loader code only on demand, so initial bundle size stays small.

Most apps do not call this function directly; they rely on **side-effect imports** that immediately register a specific subset:

```ts
// Bring in every loader and every glTF extension:
import "@babylonjs/loaders";

// Or, recommended in production — only what you need:
import "@babylonjs/loaders/glTF";   // glTF 2.0 + all extensions
import "@babylonjs/loaders/OBJ";    // OBJ + MTL
import "@babylonjs/loaders/STL";    // ASCII + binary STL
import "@babylonjs/loaders/SPLAT";  // Gaussian splatting / PLY
```

The barrels are wired through `packages/dev/loaders/src/index.ts`, `packages/dev/loaders/src/glTF/index.ts`, etc.

For exporters:

```ts
import { GLTF2Export } from "@babylonjs/serializers/glTF"; // re-export at packages/dev/serializers/src/glTF/index.ts:3
import { STLExport }    from "@babylonjs/serializers/stl"; // packages/dev/serializers/src/stl/index.ts
import { USDZExportAsync } from "@babylonjs/serializers/USDZ";
```

## Supported formats — quick matrix

| Format | Load | Save | Plugin name | Source |
| --- | :-: | :-: | --- | --- |
| `.babylon` (Babylon JSON) | Yes (core) | Yes (`SceneSerializer.Serialize`) | `babylon.js` | `packages/dev/core/src/Loading/Plugins/babylonFileLoader.ts` |
| `.gltf` / `.glb` (glTF 2.0) | Yes | Yes | `gltf` | `packages/dev/loaders/src/glTF/`, `packages/dev/serializers/src/glTF/` |
| `.obj` (+ `.mtl`) | Yes | Yes (basic) | `obj` | `packages/dev/loaders/src/OBJ/`, `packages/dev/serializers/src/OBJ/` |
| `.stl` (ASCII / binary) | Yes | Yes | `stl` | `packages/dev/loaders/src/STL/`, `packages/dev/serializers/src/stl/` |
| `.splat` / `.ply` / `.spz` / `.sog` | Yes | – | `splat` | `packages/dev/loaders/src/SPLAT/` |
| `.bvh` (animation) | Yes | Yes | `bvh` | `packages/dev/loaders/src/BVH/`, `packages/dev/serializers/src/BVH/` |
| `.usdz` | **No loader** | Yes (`USDZExportAsync`) | – | `packages/dev/serializers/src/USDZ/usdzExporter.ts:718` |
| `.3mf` | – | Yes | – | `packages/dev/serializers/src/3MF/` |

Notes: USDZ is **export-only** at the time of writing — there is no USDz loader in `packages/dev/loaders/src`. (See `gotchas.md`.)

## Coordinate / handedness notes

- Babylon is **left-handed** by default; glTF / OBJ / STL are **right-handed**.
- The glTF loader auto-handles this with `GLTFLoaderCoordinateSystemMode` (`packages/dev/loaders/src/glTF/glTFFileLoader.ts:85`) and inserts a root `__root__` node that flips Z; see `gotchas.md` for `removeNoopRootNodes` on export and `STLFileLoader.DO_NOT_ALTER_FILE_COORDINATES` (`packages/dev/loaders/src/STL/stlFileLoader.ts:55`).

## Compression decoders

Babylon does not ship the wasm/JS payloads for Draco, KTX2 (Basis), or meshopt — it dynamically fetches them from `https://cdn.babylonjs.com/...`. Hosting these on your own CDN is described in `compression.md`. The relevant code is:

- `DracoDecoder.DefaultConfiguration` — `packages/dev/core/src/Meshes/Compression/dracoDecoder.ts:50`
- `KhronosTextureContainer2.URLConfig` — `packages/dev/core/src/Misc/khronosTextureContainer2.ts:225`
- `MeshoptCompression.Configuration` — `packages/dev/core/src/Meshes/Compression/meshoptCompression.ts:58`
