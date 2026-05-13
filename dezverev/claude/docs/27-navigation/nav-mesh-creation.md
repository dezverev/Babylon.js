# Building a navigation mesh

## API

```ts
// INavigationEngine.ts:21
createNavMesh(meshes: Array<Mesh>, parameters: INavMeshParameters): void;

// recastJSPlugin.ts:137 (concrete; adds optional async completion)
createNavMesh(
    meshes: Array<Mesh>,
    parameters: INavMeshParameters,
    completion?: (navmeshData: Uint8Array) => void
): void;
```

The resulting navmesh is stored on the plugin as `plugin.navMesh`
(`recastJSPlugin.ts:33`). A single plugin instance holds **one** navmesh; to
swap, call `createNavMesh` again — the previous one is replaced by
`this.navMesh = new this.bjsRECAST.NavMesh()` at the top of the function
(`recastJSPlugin.ts:144`).

## How meshes are flattened

Inside `createNavMesh`, every input `Mesh` is:

1. Skipped if either `getIndices()` or `getVerticesData(PositionKind)` returns
   `null` (so empty meshes and pure-instance roots silently drop out).
2. Baked into world space using `computeWorldMatrix(true)`.
3. Expanded if `mesh.hasThinInstances` — one copy per thin-instance matrix
   (`recastJSPlugin.ts:169-179`).
4. Concatenated into a single `positions`/`indices` pair, with index offsets
   accumulated.

Notable consequences:

- **Regular `InstancedMesh`** (the non-thin kind) does *not* participate in
  the navmesh because only `Mesh` is accepted. Bake or copy geometry first.
- Transforms applied after the navmesh is built will **not** move the
  collidable surface — you'd have to rebuild.
- Submeshes are merged; materials and visibility flags are ignored. To
  exclude e.g. invisible "trigger" geometry, just don't include those meshes
  in the `meshes[]` array.

## `INavMeshParameters` — every field

Defined at `INavigationEngine.ts:411`. Units are either *world units* (`wu`)
or *voxels* (`vx`); a voxel is `cs` wide on XZ and `ch` tall on Y.

| Field | Type | Range | Units | Meaning |
|-------|------|-------|-------|---------|
| `cs` | `number` | `> 0` | wu | XZ voxel size. The navmesh is built by voxelising the world at this granularity. Smaller = more accurate edges & higher cost. |
| `ch` | `number` | `> 0` | wu | Y voxel size. Smaller = finer step/ledge detection. |
| `walkableSlopeAngle` | `number` | `0 ≤ v < 90` | degrees | Triangles whose normal makes a steeper angle with up than this are discarded. |
| `walkableHeight` | `number` | `≥ 3` | **vx** | Min vertical clearance for an agent to stand. Multiply by `ch` to get world height. |
| `walkableClimb` | `number` | `≥ 0` | **vx** | Max ledge height that the agent can step up onto without losing contact. |
| `walkableRadius` | `number` | `≥ 0` | **vx** | Erosion: walkable area is shrunk by this many voxels (≈ agent radius / `cs`). |
| `maxEdgeLen` | `number` | `≥ 0` | vx | Long edges on the contour will be subdivided to at most this length. `0` disables. |
| `maxSimplificationError` | `number` | `≥ 0` | vx | Douglas-Peucker tolerance for contour simplification; larger = blockier mesh. |
| `minRegionArea` | `number` | `≥ 0` | vx (cells²) | Isolated regions smaller than this are dropped. Removes tiny noisy islands. |
| `mergeRegionArea` | `number` | `≥ 0` | vx (cells²) | Regions smaller than this are merged into a neighbour if possible. |
| `maxVertsPerPoly` | `number` | `≥ 3` | — | Polygon limit per nav polygon. Detour requires ≤ 6 for fast traversal; 6 is the recommended value. |
| `detailSampleDist` | `number` | `0` or `≥ 0.9` | wu | Sampling distance used to build the *detail* mesh (height tessellation). `0` = no detail mesh. |
| `detailSampleMaxError` | `number` | `≥ 0` | wu | Max vertical deviation the detail mesh may have from the original heightfield. |
| `tileSize` *(opt.)* | `number` | — | wu | Side length of a tile. **Required for dynamic obstacles**. `undefined`/`0` = single solo navmesh. |
| `borderSize` *(opt.)* | `number` | — | vx | Extra non-walkable border around each tile. Useful for tiled navmeshes / streaming. |

Voxel-vs-world translation rule of thumb:

```
walkableHeightWorld = walkableHeight * ch
walkableRadiusWorld = walkableRadius * cs
```

So a humanoid with radius 0.6 wu and a height of 2 wu, on a world where
`cs = 0.2, ch = 0.2`, wants approximately:

```ts
walkableRadius: Math.ceil(0.6 / 0.2),  // 3 voxels
walkableHeight: Math.ceil(2.0 / 0.2),  // 10 voxels
walkableClimb:  Math.ceil(0.4 / 0.2),  // 2 voxels
```

## A sensible default profile

The Babylon documentation playground historically uses:

```ts
const navParams: INavMeshParameters = {
    cs: 0.2,
    ch: 0.2,
    walkableSlopeAngle: 35,
    walkableHeight: 1,
    walkableClimb: 1,
    walkableRadius: 1,
    maxEdgeLen: 12,
    maxSimplificationError: 1.3,
    minRegionArea: 8,
    mergeRegionArea: 20,
    maxVertsPerPoly: 6,
    detailSampleDist: 6,
    detailSampleMaxError: 1,
};
```

For most prototypes this is a good starting point. Tune `cs`/`ch` if your
world is much larger or smaller than one Babylon unit per metre.

## Concrete example — building from a few meshes

```ts
import { Vector3, MeshBuilder } from "@babylonjs/core";

// 1. Authoring geometry the agent should walk on
const ground   = MeshBuilder.CreateGround("g", { width: 20, height: 20 }, scene);
const platform = MeshBuilder.CreateBox("p", { size: 4 }, scene);
platform.position.y = 1;
platform.position.x = 5;

const ramp = MeshBuilder.CreateBox("r", { width: 3, height: 0.2, depth: 6 }, scene);
ramp.position.set(2.5, 0.5, 0);
ramp.rotation.x = -Math.PI / 12; // shallow incline

// 2. Build navmesh
navPlugin.createNavMesh([ground, platform, ramp], navParams);

// 3. (Optional) visualise
const debug = navPlugin.createDebugNavMesh(scene);
debug.material = new StandardMaterial("navMat", scene);
(debug.material as StandardMaterial).emissiveColor.set(0.1, 0.3, 0.1);
debug.material.alpha = 0.5;
```

## Saving and reloading

A built navmesh can be serialised so you don't have to rebuild at startup:

```ts
// recastJSPlugin.ts:457
const blob: Uint8Array = navPlugin.getNavmeshData();

// later, possibly in another session:
navPlugin.buildFromNavmeshData(blob); // recastJSPlugin.ts:436
```

This reads/writes the raw Detour `NavmeshData` buffer through the Emscripten
heap (`HEAPU8.buffer`), so it is binary-stable across reloads of the same
Recast build but **not** portable across major Recast version bumps.

## Async / worker build

If you registered a worker via `setWorkerURL`, pass a completion:

```ts
navPlugin.createNavMesh(meshes, navParams, (data: Uint8Array) => {
    navPlugin.buildFromNavmeshData(data);
    // navmesh ready
});
```

The worker receives `[positions, offset, indices, indexCount, parameters]`
and posts back the serialised navmesh (`recastJSPlugin.ts:200-205`).
