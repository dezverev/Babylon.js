# SceneLoader

`packages/dev/core/src/Loading/sceneLoader.ts`

The import facade. A stable public surface (`ImportMeshAsync`, `LoadAsync`, `AppendAsync`, `LoadAssetContainerAsync`) that delegates to format-specific plugins registered into the loader.

## Public API surface

```ts
class SceneLoader {
    static ShowLoadingScreen: boolean;
    static OnPluginActivatedObservable: Observable<ISceneLoaderPlugin | ISceneLoaderPluginAsync>;

    static ImportMeshAsync(
        meshNames: string | string[] | undefined,
        rootUrl: string, sceneFilename?: string | File,
        scene?: Nullable<Scene>,
        onProgress?: Nullable<(event: ISceneLoaderProgressEvent) => void>,
        pluginExtension?: Nullable<string>,
        name?: string,
    ): Promise<ISceneLoaderAsyncResult>;

    static LoadAsync(rootUrl: string, sceneFilename?: string | File, engine?: Nullable<AbstractEngine>, onProgress?: ...): Promise<Scene>;
    static AppendAsync(rootUrl: string, sceneFilename?: string | File, scene?: Nullable<Scene>, onProgress?: ...): Promise<Scene>;
    static LoadAssetContainerAsync(rootUrl: string, sceneFilename?: string | File, scene?: Nullable<Scene>, onProgress?: ...): Promise<AssetContainer>;
    static ImportAnimationsAsync(rootUrl: string, sceneFilename?: string | File, scene?: Nullable<Scene>, overwriteAnimations?: boolean, animationGroupLoadingMode?: number, ...): Promise<Scene>;

    static RegisterPlugin(plugin: ISceneLoaderPlugin | ISceneLoaderPluginAsync): void;
    static GetPluginForExtension(extension: string): ISceneLoaderPlugin | ISceneLoaderPluginAsync | undefined;
}
```

## Result model

`ISceneLoaderAsyncResult` is intentionally wider than meshes — content formats carry many things:

```ts
interface ISceneLoaderAsyncResult {
    meshes: AbstractMesh[];
    particleSystems: IParticleSystem[];
    skeletons: Skeleton[];
    animationGroups: AnimationGroup[];
    transformNodes: TransformNode[];
    geometries: Geometry[];
    lights: Light[];
    spriteManagers: ISpriteManager[];
}
```

Use whichever fields are relevant. For glTF imports, you'll commonly use `meshes[0]` (the root), `animationGroups`, and `skeletons`.

## Picking a method

| Method | What it does | When to use |
|---|---|---|
| `ImportMeshAsync` | Adds meshes (and their dependencies) into an existing scene | Spawning runtime content (player avatars, props) |
| `LoadAsync` | Builds a brand-new scene from the file | App startup, "open scene" UX |
| `AppendAsync` | Same as ImportMesh but for whole-scene formats; includes cameras/lights | Combining multiple level files |
| `LoadAssetContainerAsync` | Parses without adding to scene; returns an `AssetContainer` | Streaming, prefabs, level transitions, multiplayer spawn |
| `ImportAnimationsAsync` | Animation-only import; binds to existing nodes by name | Modular animation packs |

## Plugin discovery

Plugins register themselves on import. After installing the npm package, side-import once at app start:

```ts
import "@babylonjs/loaders/glTF";   // registers .gltf + .glb
import "@babylonjs/loaders/OBJ";
import "@babylonjs/loaders/STL";
import "@babylonjs/loaders/SPLAT";  // Gaussian splatting
import "@babylonjs/loaders/BVH";    // BioVision motion capture
```

If you call `ImportMeshAsync` for `.gltf` without the glTF side-import, you'll get a "no plugin found for extension .gltf" error.

The `.babylon` plugin is always registered (`packages/dev/core/src/Loading/Plugins/babylonFileLoader.ts`) — no side-import needed.

## Plugin interfaces

```ts
interface ISceneLoaderPluginMetadata { name: string; extensions: ISceneLoaderPluginExtensions | string; }
interface ISceneLoaderPlugin        extends ISceneLoaderPluginMetadata { /* sync methods */ }
interface ISceneLoaderPluginAsync   extends ISceneLoaderPluginMetadata { /* async methods */ }
interface ISceneLoaderPluginFactory extends ISceneLoaderPluginMetadata { createPlugin(options?: any): ISceneLoaderPlugin | ISceneLoaderPluginAsync; }
```

Write a custom loader by implementing `ISceneLoaderPluginAsync`, then `SceneLoader.RegisterPlugin(myPlugin)`. The factory variant lets you create the plugin lazily with constructor options.

## OnPluginActivatedObservable

Per-plugin configuration is done by intercepting activation:

```ts
import { GLTFFileLoader } from "@babylonjs/loaders/glTF";

SceneLoader.OnPluginActivatedObservable.add((plugin) => {
    if (plugin.name === "gltf") {
        const gltf = plugin as GLTFFileLoader;
        gltf.compileMaterials = true;
        gltf.animationStartMode = GLTFLoaderAnimationStartMode.NONE;
        gltf.skipMaterials = false;
        gltf.useClipPlane = false;
        gltf.loadAllMaterials = false;
        gltf.transparencyAsCoverage = false;
    }
});
```

Important: this fires for *every* plugin activation. Filter by `plugin.name`. To attach config to a single load only, use `addOnce()`.

## Progress callback

```ts
await SceneLoader.ImportMeshAsync("", "/cdn/", "world.glb", scene, (ev) => {
    if (ev.lengthComputable) {
        updateBar(ev.loaded / ev.total);
    } else {
        // server didn't send Content-Length; show indeterminate
        updateBarIndeterminate(ev.loaded);
    }
});
```

`ISceneLoaderProgressEvent` is the same shape as a standard XHR progress event (`loaded`, `total`, `lengthComputable`).

## ShowLoadingScreen

```ts
SceneLoader.ShowLoadingScreen = false;
```

Default `true` — Babylon overlays a generic loading UI during `LoadAsync` / `ImportMeshAsync`. Disable for custom loading UI; or replace via `engine.loadingScreen = new MyLoadingScreen()`.

## Request tracking & disposal

Both `AbstractEngine` and `Scene` keep `_activeRequests` lists. When the scene or engine disposes, pending requests are aborted. This matters when:

- User navigates away mid-load: in-flight asset bytes don't leak.
- A scene is disposed while `ImportMeshAsync` is awaiting: the promise rejects, but you should still wrap calls in try/catch.

```ts
async function loadOrAbort(scene: Scene) {
    try {
        return await SceneLoader.ImportMeshAsync("", "/cdn/", "world.glb", scene);
    } catch (e) {
        if (scene.isDisposed) return null;   // gracefully ignore
        throw e;
    }
}
```

## File / Blob sources

Pass a `File` (drag-and-drop) instead of a string filename:

```ts
const file = event.dataTransfer.files[0];
await SceneLoader.ImportMeshAsync("", "", file, scene, undefined, ".glb");
```

The `pluginExtension` argument is required when the `File` doesn't have a clean extension (e.g. `blob:` URLs).

## Data URLs

Embedded base64 data URLs work with the `data:` prefix:

```ts
const dataUrl = "data:;base64,QkFCWUxPTi5KUw==...";
await SceneLoader.AppendAsync("", dataUrl, scene, undefined, ".glb");
```

The `rootUrl` should be empty in this case; texture references inside the asset use the data URL's "directory" (which is empty), so embed textures into the data URL too.

## Conditional plugin loading

For minimum bundle size, lazy-load plugins:

```ts
async function ensureGltfPlugin() {
    if (!SceneLoader.GetPluginForExtension(".gltf")) {
        await import("@babylonjs/loaders/glTF");
    }
}

await ensureGltfPlugin();
await SceneLoader.ImportMeshAsync(...);
```

The dynamic `import()` keeps glTF out of the initial chunk if the user might never need it.
