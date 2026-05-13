# Asset streaming

Multiplayer games typically need to load assets at runtime: skins joining the game, terrain chunks streaming in, equipment swaps. Babylon's loaders all support async loading with progress.

## SceneLoader async APIs

Defined in `packages/dev/core/src/Loading/sceneLoader.ts`.

```ts
import { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";

// Just add into existing scene (most common for streaming):
const result = await SceneLoader.ImportMeshAsync(
    "",                       // mesh name filter ("" = all)
    "/cdn/players/",          // root URL
    "wizard.glb",             // file
    scene,
    (progress) => updateBar(progress.loaded / progress.total),
);
// result: { meshes, particleSystems, skeletons, animationGroups, transformNodes, geometries, lights, spriteManagers }
```

Other methods on `SceneLoader`:

- `AppendAsync(rootUrl, file, scene, onProgress?, pluginExtension?)` — merges into scene, returns the same scene
- `LoadAsync(rootUrl, file, engine, onProgress?)` — creates a new scene
- `LoadAssetContainerAsync(rootUrl, file, scene, onProgress?)` — parks results in an `AssetContainer` you can stage in/out
- `ImportAnimationsAsync(rootUrl, file, scene, ...)` — animation-only import

The plugin (`.glb`, `.babylon`, `.obj`, `.stl`, etc.) is picked from the file extension. Plugins must be side-imported once at app start:

```ts
import "@babylonjs/loaders/glTF";        // registers .gltf and .glb
import "@babylonjs/loaders/OBJ";
import "@babylonjs/loaders/STL";
```

## AssetContainer for staging

`AssetContainer` (`packages/dev/core/src/assetContainer.ts`) holds parsed assets *outside* the scene's active lists. You stage them in only when needed, and remove on demand.

```ts
const container = await SceneLoader.LoadAssetContainerAsync("/cdn/", "level-chunk-12.glb", scene);

// Add later:
container.addAllToScene();
// Or instantiate a fresh copy (skinning, animations preserved):
const instances = container.instantiateModelsToScene(name => `chunk12_${name}`);
// Remove:
container.removeAllFromScene();
// Or fully dispose:
container.dispose();
```

`instantiateModelsToScene(nameFunction?, cloneMaterials?, options?)` is the right tool for "spawn N copies of this asset cheaply" — it clones meshes (or makes instances), shares geometry, and rebinds skeletons.

## Progressive glTF: `MSFT_lod`

The glTF 2.0 loader supports the `MSFT_lod` extension, which embeds a coarse mesh first and progressively swaps in finer LODs as they download.

Configure via `SceneLoaderFlags` (`packages/dev/core/src/Loading/sceneLoaderFlags.ts`) and the loader's per-instance options:

```ts
import { GLTFFileLoader } from "@babylonjs/loaders/glTF";

SceneLoader.OnPluginActivatedObservable.addOnce((plugin) => {
    if (plugin.name === "gltf") {
        const gltf = plugin as GLTFFileLoader;
        gltf.compileMaterials = true;        // pre-compile shaders during load
        gltf.useClipPlane = false;
        gltf.loggingEnabled = false;
        // MSFT_lod: load coarse first, swap in detail
        gltf.onExtensionLoadedObservable.add(ext => {
            if (ext.name === "MSFT_lod") (ext as any).maxLODsToLoad = 3;
        });
    }
});
```

The user sees the low-LOD almost immediately and the higher LODs swap in as bytes arrive — invaluable on slow connections.

## Compression

For real bandwidth wins, ship compressed assets and set up decoders at app start.

```ts
import { DracoCompression } from "@babylonjs/core/Meshes/Compression/dracoCompression";
import { MeshoptCompression } from "@babylonjs/core/Meshes/Compression/meshoptCompression";
import { KhronosTextureContainer2 } from "@babylonjs/core/Misc/khronosTextureContainer2";

DracoCompression.Configuration = {
    decoder: {
        wasmUrl: "/decoders/draco_wasm_wrapper_gltf.js",
        wasmBinaryUrl: "/decoders/draco_decoder_gltf.wasm",
        fallbackUrl: "/decoders/draco_decoder_gltf.js",
    },
};
MeshoptCompression.Configuration = { decoder: { url: "/decoders/meshopt_decoder.js" } };
KhronosTextureContainer2.URLConfig.jsDecoderModule = "/decoders/babylon.ktx2Decoder.js";
KhronosTextureContainer2.URLConfig.wasmUASTCToASTC = "/decoders/uastc_astc.wasm";
KhronosTextureContainer2.URLConfig.wasmUASTCToBC7 = "/decoders/uastc_bc7.wasm";
// + remaining transcoder targets
```

Self-host these decoders alongside your build (or point at the Babylon CDN). With Draco + meshopt + KTX2, a typical game asset drops 60–85% on the wire.

## AssetsManager for batched loads

When the join flow needs many files at once, `AssetsManager` (`packages/dev/core/src/Misc/assetsManager.ts`) batches them with progress callbacks:

```ts
import { AssetsManager } from "@babylonjs/core/Misc/assetsManager";

const am = new AssetsManager(scene);
am.useDefaultLoadingScreen = false;

const playerTask = am.addMeshTask("player", "", "/cdn/", "wizard.glb");
playerTask.onSuccess = task => console.log("wizard loaded");

const skyTask = am.addCubeTextureTask("sky", "/cdn/env/sky", undefined);
const hdrTask = am.addHDRCubeTextureTask("hdr", "/cdn/env/env.hdr", 256);

am.onProgress = (remaining, total) => updateBar(1 - remaining / total);
am.onFinish = tasks => startGame();
am.load();
```

Task types: `MeshAssetTask`, `ContainerAssetTask`, `TextFileAssetTask`, `BinaryFileAssetTask`, `ImageAssetTask`, `TextureAssetTask`, `CubeTextureAssetTask`, `HDRCubeTextureAssetTask`, `EquiRectangularCubeTextureAssetTask`.

## Hot-swap mid-game

Streaming a new player asset without freezing the game:

```ts
async function joinPlayer(userId: string, asset: string) {
    const c = await SceneLoader.LoadAssetContainerAsync("/cdn/players/", asset, scene);
    const i = c.instantiateModelsToScene(n => `player_${userId}_${n}`);
    const root = i.rootNodes[0];
    root.id = `player-${userId}`;
    networkedPlayers.set(userId, root);
    // start receiving snapshots for this id
}
```

`instantiateModelsToScene` is fully async-safe to call while the scene is rendering; the new nodes are added before the next `onBeforeRenderObservable` tick.
