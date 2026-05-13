# Smart Assets overview

Added in commit `71f49886a9 Add Smart Assets module for managing scene asset references`. The Smart Assets system is a **scene-level registry** mapping stable string keys to asset URLs (or `File` / `Blob` URLs) plus loader metadata. The point: decouple "what asset I want" (a key) from "where it lives" (the URL).

File: `packages/dev/core/src/SmartAssets/smartAssetManager.ts`.

## Why it exists

Three pain points motivate it:

1. **Designer-authored content references assets by name, not URL.** A glTF KHR_interactivity graph says "play the explosion sound" — the actual file URL is environment-specific (dev vs CDN).
2. **Hot-reload from disk during authoring.** When you drag a file into the editor, you get a `blob:` URL. To support reloading the file after the user edits it on disk, you need a callback that returns a fresh `File`.
3. **Persisting a scene needs to record the asset references** without baking URLs that are wrong on the next environment.

## Module-functions, not methods

`smartAssetManager.ts:30` defines:

```ts
export type SmartAssetManager = {
    readonly scene: Scene;
    readonly onChangedObservable: Observable<void>;
    onAssetNotFound: ((key: string, expectedUrl: string) => Promise<string | File | null>) | null;
};
```

The manager is a `type`, not a `class`. All operations are exported as plain functions:

```ts
import {
    GetSmartAssetManager,
    RegisterSmartAssetUrl,
    LoadSmartAssetAsync,
    ReloadSmartAssetAsync,
    SerializeSmartAssetManager,
    DeserializeSmartAssetManager,
    // ...
} from "@babylonjs/core/SmartAssets";
```

Reason given in source (`smartAssetManager.ts:30`): "so callers can import only the operations they need" — true tree-shaking, no method bloat for unused features.

## The manager lives on the scene

Stored under a symbolic key on `scene.metadata` (or similar — see `smartAssetManager.ts:25`):

```ts
const SMART_ASSET_MANAGER_KEY = Symbol.for("babylonjs:smartAssetManager");
```

`GetSmartAssetManager(scene)` lazily creates one if missing. There's one manager per scene.

## Registration

```ts
RegisterSmartAssetUrl(mgr, "playerModel", "/cdn/players/wizard.glb", {
    type: "mesh",            // optional disambiguation
    extension: ".glb",       // override extension when URL doesn't expose one (blob URLs)
    metadata: { author: "DZ" },
});
```

After registration, the URL is stored in the manager but no loading happens. Loading is explicit.

`SmartAssetRegistrationOptions` (`smartAssetManager.ts:55`):

```ts
type SmartAssetRegistrationOptions = Pick<ISerializedSmartAssetEntry, "type" | "extension" | "metadata">;
```

Used when the URL alone isn't enough (e.g. blob URLs that don't expose extensions).

## Loading

```ts
const container = await LoadSmartAssetAsync(mgr, "playerModel");
container.addAllToScene();
```

Returns an `AssetContainer` (`packages/dev/core/src/assetContainer.ts`). Same loader machinery as `SceneLoader.LoadAssetContainerAsync`, but URL-resolution goes through the manager:

- Local file (`blob:` URL with a `reloadSource` callback) — reads via the callback.
- HTTP URL — fetches.
- Relative path — resolved via the manager's base URL.

Caches the container in the manager so a second call returns the same instance.

## Reload

```ts
const newContainer = await ReloadSmartAssetAsync(mgr, "playerModel");
```

For blob-backed assets with a `reloadSource` callback, fetches a fresh `File` and re-parses. Used by editor "live-reload on file save" workflows.

## Asset not found

```ts
mgr.onAssetNotFound = async (key, expectedUrl) => {
    // User dialog: "Asset 'playerModel' missing. Locate the file?"
    const file = await promptForFile();
    return file;     // or a new URL string, or null to skip
};
```

If a load fails because the URL 404s or a blob is gone, the manager calls this hook. Return a new source or `null` to give up.

## Type hints

The optional `type` field on registration helps the loader pick the right plugin for ambiguous URLs (blob URLs without an extension):

- `"mesh"` — treat as mesh asset (glTF / OBJ / STL / SPLAT / USDz / .babylon)
- `"texture"`, `"cubeTexture"`, `"hdrCubeTexture"` — texture variants
- (others depending on registered loader plugins)

## Observability

```ts
mgr.onChangedObservable.add(() => updateEditorAssetList());
```

Fires when:
- An asset is registered or unregistered
- A container is loaded or unloaded
- A reload happens

## Serialization

```ts
const json = SerializeSmartAssetManager(mgr);
// json: ISerializedSmartAssetMap (a record of key → entry metadata)

DeserializeSmartAssetManager(mgr, json);
// Repopulates the manager from JSON (URLs only — actual data is not embedded)
```

For shipping a scene plus its asset map together, serialize the scene to `.babylon` and write the smart-asset JSON alongside (or merge into `scene.metadata`).

## When to use

| Scenario | Smart Assets? |
|---|---|
| You load 1-2 assets at app start with hardcoded paths | No — overkill |
| You build an editor where users drag assets in | Yes — perfect fit |
| You import glTF with KHR_interactivity | Yes — required for the loader |
| You build a CMS-driven web 3D experience | Yes — designer-authored content references stable keys |
| You ship a fixed game with bundled assets | Optional — convenient for hot-reload during dev |

## Relationship to `AssetsManager`

Distinct subsystems:

- **`AssetsManager`** (`packages/dev/core/src/Misc/assetsManager.ts`) — task queue for **batch loading** during a loading screen. Tasks have callbacks and progress.
- **Smart Assets** — **registry** that resolves URLs lazily, designed for editor / designer workflows.

You can layer them: register all your assets via Smart Assets, then iterate the registered keys and add each to an `AssetsManager` task for batch loading at app start.
