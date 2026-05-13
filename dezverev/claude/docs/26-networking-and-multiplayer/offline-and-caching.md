# Offline & caching (IndexedDB)

Babylon ships a built-in IndexedDB-backed asset cache. Once enabled, the engine intercepts texture and scene file loads, persists them on first download, and serves subsequent loads from local storage. For multiplayer: this dramatically shortens reconnect / rejoin times and reduces CDN bills.

## Enabling it

The flag is on `AbstractEngine`:

```ts
// packages/dev/core/src/Engines/abstractEngine.ts:448
public enableOfflineSupport = false;
```

Set this before loading any assets:

```ts
const engine = new Engine(canvas, true);
engine.enableOfflineSupport = true;     // requires a .babylon.manifest companion file
```

## Manifest files

By default, Babylon expects a sibling `<file>.babylon.manifest` JSON next to each scene file. The manifest declares whether textures and the scene itself should be cached and at what version:

```json
{
  "version": 1,
  "enableSceneOffline": true,
  "enableTexturesOffline": true
}
```

Bump `version` to invalidate the cache for that file. The browser will re-download on next load.

To skip manifest checking (cache everything regardless), use the bypass:

```ts
// abstractEngine.ts:457
public disableManifestCheck = false;   // set to true to skip
```

## The Database provider

Defined in `packages/dev/core/src/Offline/database.ts`. Implements the `IOfflineProvider` interface from `IOfflineProvider.ts`:

```ts
// packages/dev/core/src/Offline/IOfflineProvider.ts:5
export interface IOfflineProvider {
    enableSceneOffline: boolean;
    enableTexturesOffline: boolean;
    open(successCallback: () => void, errorCallback: () => void): void;
    loadImage(url: string, image: HTMLImageElement): void;
    loadFile(url, sceneLoaded, progressCallBack?, errorCallback?, useArrayBuffer?): void;
}
```

`Database` is wired in as the default factory:

```ts
// database.ts:10
AbstractEngine.OfflineProviderFactory = (urlToScene, callbackManifestChecked, disableManifestCheck = false) =>
    new Database(urlToScene, callbackManifestChecked, disableManifestCheck);
```

To roll your own provider (e.g. Cache API instead of IndexedDB, or a custom CDN edge cache), assign your factory to `AbstractEngine.OfflineProviderFactory` before constructing the engine.

## What gets cached

- The scene file (`.babylon` / `.glb`) if its manifest declares `enableSceneOffline: true`.
- Textures referenced by the scene if `enableTexturesOffline: true`.
- glTF binary buffers when loaded via `SceneLoader` and the manifest applies.

Not cached automatically:

- Files fetched via your own `fetch()` calls.
- HDR environment textures loaded via `CubeTexture.CreateFromPrefilteredData`.
- WASM payloads (Havok, Draco, KTX2 decoders) — browser HTTP cache handles those.

## Multiplayer use cases

**Quick rejoin after disconnect.** The first load downloads ~50 MB of map/player assets. Subsequent reconnects hit IndexedDB and the join screen renders in < 1 s.

**Versioned hot updates.** Bump `version` in the manifest when you ship new assets; clients pick up the new bytes on next session without changing URLs.

**Pre-warm on lobby screen.** Load the next-match assets while the player is in the lobby:

```ts
// Touches the loader → fills the cache without showing the result
await SceneLoader.LoadAssetContainerAsync("/cdn/maps/", "next_match.glb", scene);
// throwaway — discard immediately, but the bytes are now in IndexedDB
```

## Quotas and eviction

IndexedDB quotas vary by browser (Chrome: ~6% of disk; Safari: stricter). The engine doesn't manage eviction; it relies on the browser to evict on pressure. For long-running games:

- Keep total cached size under ~500 MB to stay below browser thresholds.
- Don't cache user-generated content for other users (privacy + quota).
- Provide a manual "clear cache" button:

```ts
indexedDB.deleteDatabase("babylonjs");   // default DB name used by Database
```

## Gotchas

- **CORS**: IndexedDB caching applies to same-origin or properly CORS-allowed URLs. Configure your CDN with `Access-Control-Allow-Origin`.
- **Range requests**: Babylon's IndexedDB cache stores entire files. Large `.glb` files defeat browser HTTP cache range optimizations.
- **Service Worker overlap**: If you also have a Service Worker caching the same URLs, two caches fight; pick one.
- **Worker contexts**: The IndexedDB provider runs on the main thread. If you load assets inside a Web Worker, you bypass Babylon's cache.
