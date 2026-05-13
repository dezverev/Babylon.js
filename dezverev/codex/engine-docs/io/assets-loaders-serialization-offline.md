# Assets, Loaders, Serialization, and Offline Support

## Table of Contents

1. [Subsystem Boundaries](#subsystem-boundaries)
2. [SceneLoader](#sceneloader)
3. [AssetsManager](#assetsmanager)
4. [File Requests and HTTP Customization](#file-requests-and-http-customization)
5. [Loader Packages](#loader-packages)
6. [Asset Containers](#asset-containers)
7. [Serialization and Export](#serialization-and-export)
8. [Offline and Cache Support](#offline-and-cache-support)
9. [Failure Modes](#failure-modes)
10. [Source Paths](#source-paths)

## Subsystem Boundaries

Babylon's asset IO is split across core loading primitives, format-specific loader packages, and serializer packages.

Core owns:

- Loading orchestration.
- Scene and engine request tracking.
- File request wrappers.
- Offline provider interfaces.
- Generic asset task management.
- The built-in `.babylon` loader.

Format packages own:

- glTF 1.0/2.0 parsing and extension handling.
- OBJ/MTL parsing.
- STL loading.
- SPLAT/SPZ loading.
- BVH motion data loading.

Serializer packages own export paths for glTF, STL, USDZ, 3MF, OBJ, and legacy bundles.

## SceneLoader

`SceneLoader` is the main import facade in `packages/dev/core/src/Loading/sceneLoader.ts`. It presents a stable public surface while delegating actual file interpretation to registered plugins.

Important concepts:

- `ISceneLoaderPluginMetadata` describes plugin name and supported extensions.
- `ISceneLoaderPlugin` covers synchronous import/load/container operations.
- `ISceneLoaderPluginAsync` covers promise-based plugin flows.
- `ISceneLoaderPluginFactory` allows lazy plugin creation from options.
- `SceneLoader.RegisterPlugin(...)` installs a plugin into the registry.

The public flows differ by target:

- `ImportMesh` imports selected meshes and related resources into an existing scene.
- `Load` replaces or loads a whole scene.
- `Append` appends content into an existing scene.
- `LoadAssetContainer` loads into an `AssetContainer` so callers can decide when to add or remove content from a scene.

The loader result model is intentionally wider than meshes. `ISceneLoaderAsyncResult` includes meshes, particle systems, skeletons, animation groups, transform nodes, geometries, lights, and sprite managers. That mirrors what real content formats carry.

## AssetsManager

`AssetsManager` in `packages/dev/core/src/Misc/assetsManager.ts` is a task runner for loading groups of assets. It is useful when the application knows the asset list ahead of time and wants progress/error coordination.

Each task subclasses `AbstractAssetTask` and moves through `INIT`, `RUNNING`, `DONE`, or `ERROR`. Task classes cover meshes, text files, binary files, images, textures, cube textures, HDR cube textures, and similar resource types.

Use `AssetsManager` when:

- Loading independent resources with user-visible progress.
- Retrying specific failed tasks.
- Preparing a scene before gameplay starts.
- Keeping resource dependencies explicit.

Use `SceneLoader` directly when:

- Importing one content file.
- Loading into an `AssetContainer`.
- Working with plugin-specific options.

## File Requests and HTTP Customization

Core file loading uses a wrapper around XHR and fetch:

- `packages/dev/core/src/Misc/webRequest.ts`
- `packages/dev/core/src/Misc/webRequest.fetch.ts`
- `packages/dev/core/src/Misc/fileTools.ts`
- `packages/dev/core/src/Misc/fileRequest.ts`

`WebRequest` is an extended request wrapper. It supports:

- `CustomRequestHeaders` for auth or service headers.
- `CustomRequestModifiers` for URL/header mutation before network calls.
- `SkipRequestModificationForBabylonCDN` to avoid mutating Babylon CDN URLs by default.
- `FetchAsync(...)` for fetch-first requests with XHR fallback.

Engine and scene request tracking matter for cleanup. `AbstractEngine` keeps `_activeRequests`, and `Scene` has its own active request list. Disposal and abort behavior should account for those lists so a torn-down scene does not keep loading into stale objects.

## Loader Packages

`packages/dev/loaders/src` contributes format plugins:

- `glTF/glTFFileLoader.ts` is the entry point for glTF assets.
- `glTF/2.0` contains the modern glTF loader implementation and extension registry.
- `glTF/1.0` keeps legacy glTF 1.0 support.
- `OBJ/objFileLoader.ts` and `OBJ/mtlFileLoader.ts` parse OBJ geometry and MTL material data.
- `STL/stlFileLoader.ts` handles STL meshes.
- `SPLAT/splatFileLoader.ts`, `SPLAT/sog.ts`, and `SPLAT/spz.ts` support splat assets.
- `BVH/bvhFileLoader.ts` and `BVH/bvhLoader.ts` handle motion data.

The plugin architecture keeps core independent of optional file formats. Applications import the relevant loader package to register the format support they need.

## Asset Containers

`AssetContainer` lets a caller load content without immediately making it live in the scene. This is the safest approach for streaming, pooling, level transitions, and multiplayer object prefabs.

Common pattern:

1. Load a prefab or level chunk into an `AssetContainer`.
2. Normalize transforms, materials, metadata, and animation groups while detached.
3. Call add/remove methods to attach the container's assets to a scene.
4. Dispose the container when the lifetime ends.

Container-based loading reduces partially initialized scene state. It is especially useful when a networked app receives replicated spawn messages and must create objects deterministically.

## Serialization and Export

Core serialization support starts in:

- `packages/dev/core/src/Misc/sceneSerializer.ts`
- `packages/dev/core/src/Misc/decorators.serialization.ts`

Format exporters live in `packages/dev/serializers/src`:

- `glTF/glTFFileExporter.ts`
- `stl/stlSerializer.ts`
- `USDZ/usdzExporter.ts`
- `3MF/3mfSerializer.ts`
- legacy compatibility modules under `legacy`

Serialization is not only "save the scene." It is a contract question: which runtime state is data, which state is transient, and which state belongs to application code. Engine-side serializers can capture common Babylon objects, but gameplay systems often need a higher-level save format that references asset IDs and gameplay state rather than raw scene graphs.

## Offline and Cache Support

Offline support is under:

- `packages/dev/core/src/Offline/IOfflineProvider.ts`
- `packages/dev/core/src/Offline/database.ts`

`Database` implements the offline provider contract and uses `WebRequest` for manifest and asset retrieval. Treat it as a browser cache layer for assets, not as a general game save system.

Use offline support when:

- Asset URLs are stable.
- Cache invalidation is understood.
- The app benefits from repeat-load performance.

Avoid depending on it for:

- Authoritative multiplayer state.
- User-generated content without versioning.
- Large mutable worlds where explicit storage is clearer.

## Failure Modes

Watch for these common IO problems:

- A loader package was not imported, so `SceneLoader` cannot find a plugin for the extension.
- The root URL is wrong after redirects or blob/data URL handling.
- Custom request headers were added globally and affect assets that should stay anonymous.
- A scene was disposed while async loading was still in flight.
- glTF extensions require optional decoder packages or browser capabilities.
- Offline cache serves stale content after an asset pipeline change.

## Source Paths

- `packages/dev/core/src/Loading/sceneLoader.ts`
- `packages/dev/core/src/Loading/sceneLoaderFlags.ts`
- `packages/dev/core/src/Loading/Plugins/babylonFileLoader.ts`
- `packages/dev/core/src/Misc/assetsManager.ts`
- `packages/dev/core/src/Misc/fileTools.ts`
- `packages/dev/core/src/Misc/fileRequest.ts`
- `packages/dev/core/src/Misc/webRequest.ts`
- `packages/dev/core/src/Offline/database.ts`
- `packages/dev/loaders/src`
- `packages/dev/serializers/src`
