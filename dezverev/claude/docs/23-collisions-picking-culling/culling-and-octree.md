# Frustum culling, octrees & scene candidates

The scene `_evaluateActiveMeshes` decides every frame which meshes to render. The default O(N) walk works fine up to ~5K meshes. Beyond that, octrees accelerate broad-phase selection.

## The candidate flow

`packages/dev/core/src/scene.ts`

Each frame:

```
Scene._evaluateActiveMeshes()
  candidate meshes = scene.getActiveMeshCandidates()
  for each candidate:
    skip blocked / disabled / not-ready / zero-scale
    compute world matrix
    pick LOD via mesh.getLOD(activeCamera)
    if not alwaysSelectAsActiveMesh and not skipClipping:
      check visibility, layerMask, isInFrustum
    if mesh has 1 submesh OR mesh is an instance OR alwaysSelectAsActiveMesh OR skipClipping:
      dispatch all submeshes
    else:
      for each submesh in scene.getActiveSubMeshCandidates(mesh):
        if subMesh.isInFrustum(frustumPlanes):
          dispatch
```

Two candidate functions are user-replaceable: `scene.getActiveMeshCandidates` and `scene.getActiveSubMeshCandidates`. The default versions return `scene.meshes` and `mesh.subMeshes`. The octree component swaps them out.

## Frustum planes

`packages/dev/core/src/Maths/math.frustum.ts`

```ts
Frustum.GetPlanesToRef(viewProjection: Matrix, planes: Plane[]): void;
```

Extracts 6 planes (near / far / left / right / top / bottom) from a view-projection matrix. Each plane is normalized after extraction. Scene calls this once per frame after the camera updates.

```ts
Plane.dotCoordinate(point: Vector3): number;     // signed distance
```

The plane test for "is point on the positive side" used inside frustum culling.

## Bounding info

`packages/dev/core/src/Culling/boundingInfo.ts`

```ts
class BoundingInfo {
    boundingBox: BoundingBox;
    boundingSphere: BoundingSphere;

    update(world: Matrix): void;
    isInFrustum(planes: Plane[], strategy?: number): boolean;
    intersects(other: BoundingInfo, precise?: boolean): boolean;
    intersectsPoint(point: Vector3): boolean;
    _checkCollision(collider: Collider): boolean;
}
```

`isInFrustum(planes, strategy)` supports four strategies, defined on `AbstractMesh`:

| Strategy constant | Algorithm |
|---|---|
| `CULLINGSTRATEGY_STANDARD` (default) | Sphere first (cheap reject), then box (precise) |
| `CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY` | Sphere only — slightly conservative (false positives near edges), but cheapest |
| `CULLINGSTRATEGY_OPTIMISTIC_INCLUSION` | If sphere center is inside frustum, accept; else sphere+box |
| `CULLINGSTRATEGY_OPTIMISTIC_INCLUSION_THEN_BSPHERE_ONLY` | If center inside, accept; else sphere only |

Set per-mesh:

```ts
mesh.cullingStrategy = AbstractMesh.CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY;
```

For dense small meshes where false positives are cheap (rendering is fast, but culling math is hot), `BOUNDINGSPHERE_ONLY` wins. For large complex meshes where rendering is expensive, `STANDARD` is correct.

`intersects(other, precise)`: sphere → AABB → optional OBB separating-axis test. Use `precise = true` for accurate mesh-mesh intersection when AABBs touch but OBBs don't.

## BoundingBox internals

`packages/dev/core/src/Culling/boundingBox.ts`

Stores both local (object-space) and world-space data:
- 8 local-space corner vectors
- 8 world-space corner vectors
- World min / max / center / half-extents
- 3 world OBB direction vectors (axes after transform)

`_update(world)`: transforms each corner with the world matrix, then recomputes world min/max from the transformed corners and stores the three OBB directions. Called when `mesh.computeWorldMatrix` produces a new world transform.

## BoundingSphere

`packages/dev/core/src/Culling/boundingSphere.ts`

Stores local + world center + radius. World radius derived from the largest scaled axis to remain conservative under non-uniform scaling.

## Refreshing bounds

After mutating geometry (vertex deformation, skeleton + morph baking):

```ts
mesh.refreshBoundingInfo({ applySkeleton: true, applyMorph: true });
```

Submesh-level:

```ts
subMesh.refreshBoundingInfo(positionsData);
```

If you never call refresh after vertex mutation, the bounds stay stale — meshes can be culled when visible, or vice versa.

For static meshes, `mesh.alwaysSelectAsActiveMesh = true` skips frustum check entirely — your bound doesn't matter.

For skinned meshes, `mesh.doNotSyncBoundingInfo = true` avoids the per-frame skin-baked bound refresh. Save CPU at the cost of slightly stale culling.

## Octrees

`packages/dev/core/src/Culling/Octrees/octree.ts`
`packages/dev/core/src/Culling/Octrees/octreeBlock.ts`
`packages/dev/core/src/Culling/Octrees/octreeSceneComponent.ts`

A generic spatial index. `Octree<T>` accepts any entry type with bounding info; the engine ships factory methods for meshes and submeshes:

- `Octree.CreationFuncForMeshes` — adds enabled, non-blocked meshes whose bounding boxes intersect the block bounds.
- `Octree.CreationFuncForSubMeshes` — adds submeshes whose bounding boxes intersect the block bounds.

### Scene-level octree

```ts
scene.createOrUpdateSelectionOctree(maxCapacity = 64, maxDepth = 2);
```

Builds `scene.selectionOctree` from `scene.meshes` over `scene.getWorldExtends()`. Replaces `getActiveMeshCandidates` to select only meshes whose octree blocks intersect the frustum.

`maxCapacity`: when a block holds more than this many meshes, it subdivides (up to `maxDepth`). Typical scene with ~10K meshes: capacity 64, depth 2–3.

The octree is **not auto-refreshed**. If you add/remove meshes or transform them significantly, call `createOrUpdateSelectionOctree` again or your culling will be wrong.

### Per-mesh submesh octree

For very large meshes (terrain, building interiors) with many submeshes:

```ts
mesh.createOrUpdateSubmeshesOctree(maxCapacity, maxDepth);
mesh.useOctreeForRenderingSelection = true;     // accelerate per-submesh render culling
mesh.useOctreeForPicking = true;                // accelerate picking on this mesh
mesh.useOctreeForCollisions = true;             // accelerate collision tests on this mesh
```

Submesh octrees pay off when:
- The mesh has 64+ submeshes (typical: subdivided terrain ground).
- You frequently pick or collide with a small region of the mesh.

For a 200×200 subdivided ground, submesh octree turns O(submesh-count) into O(log) for each ray test.

### Octree query operations

```ts
Octree.select(frustumPlanes: Plane[]): SmartArray<T>;
Octree.intersects(sphereCenter: Vector3, sphereRadius: number): SmartArray<T>;
Octree.intersectsRay(ray: Ray): SmartArray<T>;
```

`select` returns the contents of blocks inside the frustum plus the octree's `dynamicContent` (entries you want to always include — non-spatial things like skyboxes, fullscreen quads).

## GroundMesh.optimize

`packages/dev/core/src/Meshes/groundMesh.ts`

Terrain-specific shortcut:

```ts
groundMesh.optimize(chunksCount: number, octreeBlocksSize: number);
```

Two steps under the hood:
1. `mesh.subdivide(chunksCount)` — splits the ground into a `chunksCount`-wide grid of submeshes.
2. `createOrUpdateSubmeshesOctree(octreeBlocksSize)` — builds the per-mesh submesh octree.

A 1km terrain subdivided into 16×16 = 256 chunks with octree blocks ~32 makes large-terrain picking/collision tractable.

## When to freeze

For static scene composition (no meshes added/removed/teleported):

```ts
scene.freezeActiveMeshes();
```

Locks the current active mesh list. Culling pays no per-frame cost. To resume:

```ts
scene.unfreezeActiveMeshes();
```

For static mesh world matrices:

```ts
mesh.freezeWorldMatrix();
mesh.unfreezeWorldMatrix();
```

Both pair well with octrees for static-scene rendering — build once, never refresh.

## alwaysSelectAsActiveMesh

```ts
mesh.alwaysSelectAsActiveMesh = true;
```

Skips frustum culling entirely for this mesh — always rendered. Use for:
- Skyboxes (always visible, infinite extent).
- Particle emitters with stale bounds.
- Volumetric / billboard hacks.

## Performance heuristics

| Scene size | Approach |
|---|---|
| <1K meshes | Default scan, no octree |
| 1K–10K static | `scene.createOrUpdateSelectionOctree()` |
| Per-mesh with 100+ submeshes | `mesh.createOrUpdateSubmeshesOctree()` |
| Fully static scene | + `scene.freezeActiveMeshes()` + per-mesh `freezeWorldMatrix()` |
| Animated, hot mesh churn | Default scan; octree refresh cost typically exceeds win |

Profile with `SceneInstrumentation.captureActiveMeshesEvaluationTime` (see `29-performance/scene-instrumentation.md`) before adding an octree — if the time is already < 1 ms, octree won't move the needle.
