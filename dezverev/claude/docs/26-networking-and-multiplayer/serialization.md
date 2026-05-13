# Serialization

The serializers convert in-memory scene state to plain JSON (or glTF/GLB binary) so it can be transported, persisted, or diffed.

## SceneSerializer

Defined in `packages/dev/core/src/Misc/sceneSerializer.ts:121`.

```ts
export class SceneSerializer {
    public static ClearCache(): void;                                 // sceneSerializer.ts:125
    public static Serialize(scene: Scene): any;                       // sceneSerializer.ts:136
    public static SerializeAsync(scene: Scene): Promise<any>;         // (async variant for WebGPU)
    public static SerializeMesh(                                      // sceneSerializer.ts:430
        toSerialize: Mesh | Mesh[],
        withParents?: boolean,
        withChildren?: boolean,
    ): any;
}
```

`Serialize(scene)` walks the scene and emits a JSON-compatible object containing: scene flags (`useDelayedTextureLoading`, `autoClear`, `clearColor`, `ambientColor`, `gravity`, `collisionsEnabled`, `useRightHandedSystem`), fog, physics summary (gravity, plugin name), morph target managers, lights, cameras, materials, multi-materials, textures, skeletons, meshes, transformNodes, particle systems, lens flares, shadow generators, action managers, sound tracks, environment textures, post-processes (see sceneSerializer.ts:149–200 for the field-by-field walk).

`SerializeMesh(meshOrArray, withParents, withChildren)` extracts just a sub-tree. Good for "snapshot this player avatar and ship it".

Gotchas:

- **WebGPU**: synchronous texture readback isn't supported. If you use `Texture.ForceSerializeBuffers = true` (to embed base64 pixel data), call `SerializeAsync` instead — `Serialize` warns at `sceneSerializer.ts:143` but still proceeds with potentially incomplete texture data.
- **`mesh.doNotSerialize = true`** is respected and skips the mesh (`sceneSerializer.ts:331`).
- `GaussianSplattingPartProxyMesh` is intentionally skipped (`sceneSerializer.ts:329`) — the parent splat mesh handles its own children.
- `delayLoadState` must be `LOADED` or `NONE` for serialization to include the geometry (`sceneSerializer.ts:332`).
- The cache (`SerializedGeometries`) deduplicates shared geometry. `ClearCache()` is called automatically by `Serialize` (`sceneSerializer.ts:147`), but call it explicitly between custom multi-pass serializations.

## Loading a serialized snapshot

```ts
import "@babylonjs/core/Loading/Plugins/babylonFileLoader";  // registers .babylon plugin

// From a URL:
await SceneLoader.AppendAsync("/snapshots/", "world.babylon", scene);

// From an in-memory object (no HTTP):
const json = SceneSerializer.Serialize(scene);
const blob = new Blob([JSON.stringify(json)], { type: "application/json" });
const url = URL.createObjectURL(blob);
await SceneLoader.AppendAsync("", url, scene, undefined, ".babylon");
```

`SceneLoader.AppendAsync` merges into an existing scene; `LoadAsync` creates a fresh scene; `LoadAssetContainerAsync` parks the result in an `AssetContainer` for deferred staging.

## glTF/GLB round-trip

Defined in `packages/dev/serializers/src/glTF/2.0/glTFSerializer.ts`.

```ts
import { GLTF2Export } from "@babylonjs/serializers/glTF";

const glb = await GLTF2Export.GLBAsync(scene, "snapshot");
glb.downloadFiles();                  // browser download
const buffer = glb.glTFFiles["snapshot.glb"];  // ArrayBuffer for transport

// On the receiver:
await SceneLoader.AppendAsync("", URL.createObjectURL(new Blob([buffer])), scene, undefined, ".glb");
```

Options on the exporter:

- `shouldExportNode(node)` — predicate to skip per-node
- `shouldExportAnimation(anim)` — predicate to skip animations
- `includeCoordinateSystemConversion` — for left-handed Babylon → right-handed glTF axis flip
- Extensions for materials (`KHR_materials_*`), lights (`KHR_lights_punctual`), meshopt/draco/ktx2 are honored if their respective plugins are imported.

glTF is preferred over `.babylon` for transport because it's the dominant interchange format and can be inspected with off-the-shelf tools.

## Per-class `.serialize()`

Almost every persistable Babylon class has a `serialize()` instance method and a static `Parse(serializationObject, scene, rootUrl)` factory. Examples:

- `mesh.serialize()` / `Mesh.Parse(parsedMesh, scene, rootUrl)`
- `material.serialize()` / `Material.Parse(parsedMaterial, scene, rootUrl)`
- `animation.serialize()` / `Animation.Parse(parsedAnimation)`
- `skeleton.serialize()` / `Skeleton.Parse(parsedSkeleton, scene)`
- `camera.serialize()` / `Camera.Parse(parsedCamera, scene)`

Use these to build a **custom** snapshot encoder that only includes what the wire actually needs (transforms, animation weights, material parameter overrides). For replication, you rarely want the full `SceneSerializer` output — it's heavy.

## When to use which

| Goal | Pick |
|---|---|
| Save / load a whole authored scene to disk | `.babylon` (`SceneSerializer.Serialize`) |
| Ship one player avatar at runtime | `.glb` via `GLTF2Export.GLBAsync` |
| Per-tick replication delta | Custom encoder over per-class `.serialize()` or hand-rolled fields |
| Author once, load many times | `.glb` cached via `enableOfflineSupport` |

For real-time multiplayer you almost always end up writing a custom per-tick encoder — full scene serialization is far too big.
