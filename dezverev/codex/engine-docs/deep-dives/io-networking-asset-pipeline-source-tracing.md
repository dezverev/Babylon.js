# IO, Networking, and Asset Pipeline Source Tracing

## Table of Contents

1. [Audience and Scope](#audience-and-scope)
2. [Mental Model](#mental-model)
3. [Source Tracing Walkthrough](#source-tracing-walkthrough)
4. [Asset Loading Layers](#asset-loading-layers)
5. [Request Lifetime and Cancellation](#request-lifetime-and-cancellation)
6. [Loader Plugin Contracts](#loader-plugin-contracts)
7. [AssetContainer and Streaming Worlds](#assetcontainer-and-streaming-worlds)
8. [Networking Integration Model](#networking-integration-model)
9. [Hot Paths](#hot-paths)
10. [Extension Points](#extension-points)
11. [Failure Modes](#failure-modes)
12. [Code Review Checklist](#code-review-checklist)
13. [Source Files to Read First](#source-files-to-read-first)

## Audience and Scope

This page is for a senior engineer who needs to reason about Babylon.js IO as a system, not just call `SceneLoader.ImportMeshAsync`. The goal is to understand where bytes enter the engine, how they turn into scene objects, which layer owns cancellation and cleanup, and how application-level networking should integrate without abusing the scene graph as a protocol.

Babylon.js does not ship a multiplayer networking stack. It does ship the asset loading, request customization, scene object, input, animation, and per-frame hooks that a multiplayer or streamed-world application builds on.

## Mental Model

Think of IO as four concentric layers:

1. Request layer: `WebRequest`, fetch/XHR wrappers, `IFileRequest`, retry strategy, custom headers and modifiers.
2. Loader orchestration layer: module-level loader functions plus legacy `SceneLoader` static wrappers.
3. Format layer: glTF, OBJ, STL, SPLAT, BVH, and `.babylon` plugins.
4. Scene application layer: parsed objects are added to a `Scene` or staged in an `AssetContainer`.

Networking sits outside these layers. A network protocol should send compact application state, commands, and stable asset IDs. Babylon then resolves those IDs into local objects and renders them.

## Source Tracing Walkthrough

Start at `packages/dev/core/src/Loading/sceneLoader.ts`.

The modern source shape exposes module-level async functions such as:

- `ImportMeshAsync(...)`
- `AppendSceneAsync(...)`
- `LoadAssetContainerAsync(...)`
- `ImportAnimationsAsync(...)`

The `SceneLoader` class remains as a compatibility facade and delegates to those module-level functions. This matters because new code should prefer the module-level APIs where available, while compatibility work must preserve the static methods.

Trace a model import like this:

1. Caller invokes `ImportMeshAsync` or `SceneLoader.ImportMeshAsync`.
2. Loader options are normalized.
3. A plugin is selected by extension, MIME/direct-load behavior, or explicit plugin extension.
4. File data is requested through the plugin or the shared file loading path.
5. The plugin parses bytes/text into Babylon runtime objects.
6. Meshes, skeletons, animation groups, materials, textures, lights, particle systems, transform nodes, sprite managers, and geometries are returned or attached.
7. Active requests are removed from the scene/engine request lists when complete.

Then inspect `packages/dev/loaders/src/glTF/glTFFileLoader.ts`. glTF has enough complexity to show the real contract: request tracking, progress callbacks, extension dispatch, binary buffers, textures, materials, animation, skeletons, and loader-specific options.

## Asset Loading Layers

### WebRequest and FileTools

`packages/dev/core/src/Misc/webRequest.ts` wraps browser/native XHR and offers fetch integration through `FetchAsync`. It owns global request customization:

- `WebRequest.CustomRequestHeaders`
- `WebRequest.CustomRequestModifiers`
- `WebRequest.SkipRequestModificationForBabylonCDN`
- `WebRequest._CollectCustomizations(...)`

`packages/dev/core/src/Misc/fileTools.ts` provides the higher-level loading helpers used by engine, scene, shader, texture, animation, and loader code. It returns `IFileRequest` handles from `packages/dev/core/src/Misc/fileRequest.ts`.

Senior-level rule: request customization is global state. Use it carefully, and prefer app-level wrappers when different asset classes need different auth or routing policies.

### AssetsManager

`packages/dev/core/src/Misc/assetsManager.ts` is a task runner. `AbstractAssetTask` tracks task state and exposes success/error callbacks. `AssetsManager` coordinates multiple tasks and progress. It is useful for loading screens and known asset bundles, but it is not a general streaming-world scheduler.

### SmartAssets

`packages/dev/core/src/SmartAssets/smartAssetManager.ts` builds on asset containers and loading abstractions. Read it when investigating higher-level asset management patterns rather than raw file IO.

## Request Lifetime and Cancellation

Request cleanup is not optional.

Source anchors:

- `packages/dev/core/src/Engines/abstractEngine.ts`
- `packages/dev/core/src/scene.ts`
- `packages/dev/core/src/Misc/fileRequest.ts`

Both engine and scene track active requests. On disposal, active requests are aborted or completed defensively so async callbacks do not keep mutating disposed runtime objects.

Review questions:

- Does the loading path return an `IFileRequest` where cancellation is expected?
- Does the request remove itself from active lists on completion?
- Does error handling preserve useful request/exception details?
- Does the scene or engine get disposed before async callbacks run?

## Loader Plugin Contracts

Loader plugins are selected and invoked through interfaces in `sceneLoader.ts`.

Important contracts:

- `ISceneLoaderPluginMetadata`: name, extensions, optional direct-load detection.
- `ISceneLoaderPluginBase`: `loadFile`, `directLoad`, `rewriteRootURL`.
- `ISceneLoaderPlugin`: sync parse methods.
- `ISceneLoaderPluginAsync`: async parse methods.
- `ISceneLoaderPluginFactory`: lazy plugin construction.

Format package boundaries:

- glTF: `packages/dev/loaders/src/glTF`
- OBJ/MTL: `packages/dev/loaders/src/OBJ`
- STL: `packages/dev/loaders/src/STL`
- SPLAT/SPZ: `packages/dev/loaders/src/SPLAT`
- BVH: `packages/dev/loaders/src/BVH`
- `.babylon`: `packages/dev/core/src/Loading/Plugins/babylonFileLoader.ts`

Keep core independent from optional loader packages. Importing a loader should register support; core should not require every format.

## AssetContainer and Streaming Worlds

`packages/dev/core/src/assetContainer.ts` is the safer target for streaming and networked prefab loading.

Use an `AssetContainer` when:

- Loading level chunks in the background.
- Creating networked entity prefabs.
- Normalizing metadata before objects become visible.
- Pooling expensive assets.
- Unloading a whole chunk cleanly.

Avoid loading streamed assets directly into the live scene unless partial visibility is acceptable. A container gives the application a checkpoint after parse and before activation.

Typical streamed-world lifecycle:

1. Network layer receives a chunk/entity asset ID.
2. Asset resolver maps ID to URL and loader options.
3. `LoadAssetContainerAsync` loads detached content.
4. Application validates metadata and binds stable network IDs.
5. Container content is added to the scene.
6. Per-frame replication updates transform roots, animation groups, visibility, and effect commands.
7. Container is removed/disposed when server state says the entity/chunk is gone.

## Networking Integration Model

Do not serialize the scene graph as the network protocol. Scene objects contain caches, platform resources, circular references, generated IDs, and presentation-only state.

Prefer three IDs:

- Network entity ID: authoritative app/server identity.
- Asset ID: stable asset catalog identity.
- Babylon object reference: local runtime object, not sent over the wire.

Recommended packet categories:

- Commands: input, intent, interaction, ability use.
- Snapshots: authoritative entity state at server tick.
- Events: spawn/despawn, effect trigger, sound trigger, animation transition.
- Asset messages: preload hints, chunk activation, version/hash references.

Replication targets should be narrow:

- `TransformNode` or mesh root transform.
- Animation group name/time/speed/weight.
- Material variant ID and small scalar/color parameters.
- Physics pose and velocity if authoritative.
- Particle/effect commands rather than per-particle data.

## Hot Paths

The IO hot paths are usually not the same as render hot paths, but they can create render hitches.

Watch:

- JSON parse and binary buffer decode in glTF.
- Texture creation and GPU upload.
- Shader compilation caused by newly loaded materials.
- Skeleton and animation setup.
- Mesh geometry creation and bounding info computation.
- `AssetContainer` activation of many objects in one frame.
- Global request modifier work on every request.

Mitigations:

- Preload assets before they are visible.
- Stage activation across frames for large chunks.
- Reuse materials/textures where safe.
- Use containers and object pools.
- Keep network snapshots compact and independent of asset payloads.

## Extension Points

Use these extension points intentionally:

- Add a loader plugin for a new file format: `SceneLoader.RegisterPlugin(...)`.
- Customize HTTP: `WebRequest.CustomRequestHeaders` or `CustomRequestModifiers`.
- Add asset task type: subclass `AbstractAssetTask`.
- Create staged content: `LoadAssetContainerAsync`.
- Serialize/export new object data: serializer package and serialization decorators.
- Add app-level networking: external transport plus Babylon object binding layer.

## Failure Modes

- Loader plugin not imported, so extension lookup fails.
- Root URL rewrite breaks external buffers/textures.
- Async load callback mutates disposed scene.
- Global auth headers leak to URLs that should not receive them.
- Offline cache serves stale asset bytes.
- Streaming asset becomes visible before material/effect readiness.
- Network entity ID is tied to Babylon `uniqueId`, then diverges between clients.
- Physics, animation, and transform updates race because app code applies snapshots in multiple places.
- Multiplayer protocol sends too much render state instead of compact simulation state.

## Code Review Checklist

- Is this core loading behavior or optional format behavior?
- Does the change preserve module-level API and legacy `SceneLoader` static compatibility?
- Does it return or preserve request handles where abort/cancel is expected?
- Are active requests removed on success, error, and abort?
- Are root URL and response URL handled correctly?
- Does it respect custom request headers/modifiers?
- Does it avoid making core depend on optional loader packages?
- Is `AssetContainer` used for staged/streamed content when partial scene mutation would be risky?
- Does app/networking code avoid using Babylon generated IDs as authoritative IDs?
- Are large asset activations spread or at least isolated from frame-critical logic?

## Source Files to Read First

- `packages/dev/core/src/Loading/sceneLoader.ts`
- `packages/dev/core/src/Loading/sceneLoaderFlags.ts`
- `packages/dev/core/src/Loading/Plugins/babylonFileLoader.ts`
- `packages/dev/core/src/Misc/webRequest.ts`
- `packages/dev/core/src/Misc/fileTools.ts`
- `packages/dev/core/src/Misc/fileRequest.ts`
- `packages/dev/core/src/Misc/assetsManager.ts`
- `packages/dev/core/src/assetContainer.ts`
- `packages/dev/core/src/Offline/database.ts`
- `packages/dev/core/src/SmartAssets/smartAssetManager.ts`
- `packages/dev/loaders/src/glTF/glTFFileLoader.ts`
- `packages/dev/loaders/src/glTF/2.0/glTFLoader.ts`
- `packages/dev/loaders/src/OBJ/objFileLoader.ts`
- `packages/dev/loaders/src/STL/stlFileLoader.ts`
- `packages/dev/loaders/src/SPLAT/splatFileLoader.ts`
- `packages/dev/loaders/src/BVH/bvhFileLoader.ts`
- `packages/dev/serializers/src`
