# AssetsManager

`packages/dev/core/src/Misc/assetsManager.ts`

A task queue for batch-loading many assets with progress aggregation. Each task is an instance of an `*AssetTask` subclass; the manager runs them, surfaces progress, and reports completion.

## When to use

- You have a known list of assets to load before gameplay starts.
- You need a unified progress bar across many independent fetches.
- You want individual retry on failure rather than aborting the whole batch.
- You need to keep resource dependencies explicit and inspectable.

If you're loading **one** asset, use `SceneLoader.ImportMeshAsync` directly. If you're streaming during gameplay, use `LoadAssetContainerAsync` with custom orchestration. `AssetsManager` is for the loading-screen phase.

## Quick start

```ts
import { AssetsManager } from "@babylonjs/core/Misc/assetsManager";

const am = new AssetsManager(scene);
am.useDefaultLoadingScreen = false;            // we render our own UI

const playerTask = am.addMeshTask("player", "", "/cdn/", "wizard.glb");
const skyTask    = am.addCubeTextureTask("sky", "/cdn/env/sky");
const hdrTask    = am.addHDRCubeTextureTask("env", "/cdn/env/studio.hdr", 256);
const cfgTask    = am.addTextFileTask("levelCfg", "/cdn/level.json");

playerTask.onSuccess = (task) => positionPlayer(task.loadedMeshes[0]);
hdrTask.onSuccess = (task) => scene.environmentTexture = task.texture;
cfgTask.onSuccess = (task) => initLevel(JSON.parse(task.text));

am.onProgress = (remaining, total) => updateLoadingBar(1 - remaining / total);
am.onFinish = (tasks) => startGame();
am.onTaskError = (task) => console.error("failed", task.name, task.errorObject);

am.load();
```

## Task states

```
INIT -> RUNNING -> DONE
                -> ERROR
```

Each task tracks `taskState`, `errorObject` (when ERROR), and `isCompleted`.

## Task types

All `addXTask(name, ...)` methods return the typed task so you can wire `onSuccess`/`onError` per task.

| Method | Task class | Loads |
|---|---|---|
| `addMeshTask(name, meshNames, rootUrl, sceneFilename)` | `MeshAssetTask` | A mesh or set of meshes via `SceneLoader.ImportMeshAsync` |
| `addContainerTask(name, meshNames, rootUrl, sceneFilename)` | `ContainerAssetTask` | An `AssetContainer` (not added to scene) via `SceneLoader.LoadAssetContainerAsync` |
| `addTextureTask(name, url, noMipmap?, invertY?, samplingMode?, onSuccess?, onError?, format?)` | `TextureAssetTask` | A 2D texture |
| `addCubeTextureTask(name, url, extensions?, noMipmap?, files?, prefiltered?, ...)` | `CubeTextureAssetTask` | A cube texture from 6 faces or env file |
| `addHDRCubeTextureTask(name, url, size, noMipmap?, generateHarmonics?, gammaSpace?, reserved?)` | `HDRCubeTextureAssetTask` | An HDR cube texture |
| `addEquiRectangularCubeTextureAssetTask(name, url, size, noMipmap?, gammaSpace?)` | `EquiRectangularCubeTextureAssetTask` | Equirectangular HDR projected to cube |
| `addTextFileTask(name, url)` | `TextFileAssetTask` | Text content as string |
| `addBinaryFileTask(name, url)` | `BinaryFileAssetTask` | Binary content as ArrayBuffer |
| `addImageTask(name, url)` | `ImageAssetTask` | DOM HTMLImageElement |

For custom asset types, extend `AbstractAssetTask` and call `am.addTask(myTask)`.

## Per-task event hooks

Every task exposes:

```ts
task.onSuccess: (task: TThisTask) => void;
task.onError:   (task: TThisTask, message?: string, exception?: any) => void;
```

These are direct callbacks (not observables). For multiple subscribers per task, wrap with your own observable.

## Manager-level event hooks

```ts
am.onProgress:        (remainingCount, totalCount, lastFinishedTask) => void;
am.onFinish:          (tasks: AbstractAssetTask[]) => void;
am.onTaskError:       (task: AbstractAssetTask) => void;
am.onTaskSuccess:     (task: AbstractAssetTask) => void;
```

`onProgress` fires after each task finishes (success or failure). `remainingCount` includes failed tasks, so `total - remaining = number that finished, regardless of outcome`.

## Loading mode

```ts
am.useDefaultLoadingScreen = true;            // default; overlays engine.loadingScreen
```

Set to `false` if your app already has its own loading UI.

## Retry strategy

Tasks don't auto-retry. To retry a single failed task:

```ts
am.onTaskError = async (task) => {
    if (task.errorObject?.message?.includes("network")) {
        console.warn("retrying", task.name);
        await am.loadAsync();    // re-runs ALL non-completed tasks; completed ones are skipped
    }
};
```

`loadAsync()` is the Promise-returning variant of `load()`. Already-completed tasks are skipped on re-run; only INIT and ERROR tasks execute again.

## Reset

```ts
am.reset();
```

Clears the task list. Doesn't dispose loaded assets — those live in the scene now.

## Disposal

`AssetsManager` doesn't own GPU resources; nothing to dispose. The tasks reference the loaded asset(s) which live in the scene (or in your local variables); manage those independently.

## Pattern: loading screen + AssetContainer for hot-swap

For levels that need to swap in/out without going back to a loading screen:

```ts
const am = new AssetsManager(scene);
const lvl1 = am.addContainerTask("level1", "", "/cdn/", "level1.glb");
const lvl2 = am.addContainerTask("level2", "", "/cdn/", "level2.glb");
await am.loadAsync();

// Both levels are loaded into separate AssetContainers; not yet visible.
// Show level 1:
lvl1.loadedContainer.addAllToScene();

// Later, swap to level 2:
lvl1.loadedContainer.removeAllFromScene();
lvl2.loadedContainer.addAllToScene();
```

`loadedContainer` on `ContainerAssetTask` exposes the AssetContainer. Instant level transitions; bandwidth cost paid once during the initial loading screen.

## Combining with Smart Assets

If you also use the Smart Assets registry (see `30-flow-graph-and-smart-assets/smart-assets-overview.md`), feed Smart Assets URLs into `AssetsManager` tasks:

```ts
const mgr = GetSmartAssetManager(scene);
for (const [key, url] of mgr.urls.entries()) {
    am.addContainerTask(key, "", "", url);
}
```

Smart Assets is the registry; `AssetsManager` is the batch executor.
