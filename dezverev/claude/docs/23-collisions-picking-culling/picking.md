# Picking — CPU & GPU

Two distinct picking paths in Babylon:

| Path | Used by | File |
|---|---|---|
| CPU ray-mesh intersection | `scene.pick(x, y)`, `scene.pickWithRay`, `scene.multiPick` | `packages/dev/core/src/Culling/ray.core.ts` + `ray.ts` |
| GPU color-coded render | `GPUPicker.pickAsync`, `multiPickAsync`, `boxPickAsync` | `packages/dev/core/src/Collisions/gpuPicker.ts` |

Both report which mesh was hit. CPU gives more detail (face, barycentric, UV, normal); GPU is faster for thousands of pickable objects.

## CPU picking

### Scene API

Extensions added by `AddRayExtensions` (`ray.core.ts`):

```ts
scene.pick(x, y, predicate?, fastCheck?, camera?, trianglePredicate?, enableDistantPicking?): PickingInfo;
scene.pickWithRay(ray, predicate?, fastCheck?, trianglePredicate?): PickingInfo;
scene.multiPick(x, y, predicate?, camera?, trianglePredicate?): PickingInfo[];
scene.multiPickWithRay(ray, predicate?, trianglePredicate?): PickingInfo[];
scene.pickWithBoundingInfo(x, y, predicate?, fastCheck?, camera?): PickingInfo;   // bounds-only, fastest
scene.createPickingRay(x, y, world, camera?, cameraViewSpace?): Ray;
scene.createPickingRayToRef(x, y, world, result, camera?, cameraViewSpace?, enableDistantPicking?): Scene;
```

Predicate: `(mesh) => mesh.metadata?.pickable === true` — filter which meshes participate.

Triangle predicate: `(p0, p1, p2, ray, i, j, k) => boolean` — accept/reject hit triangles (e.g. mask-textured leaves).

`fastCheck`: return the first hit (any z order) instead of the closest. Cheaper if you only need "did I hit anything".

`enableDistantPicking`: use higher-precision unprojection for far-away picks (large-world cameras at high coordinates).

### Internal flow (`InternalPick`)

For each scene mesh (or every mesh accepted by `predicate`):

1. Skip if not enabled, not visible, not pickable.
2. Compute world matrix.
3. Transform world-space picking ray into mesh-local space.
4. Call `AbstractMesh.intersects(localRay, fastCheck?, trianglePredicate?, onlyBoundingInfo?, worldToUse?, skipBoundingInfo?)`.

`AbstractMesh.intersects`:
1. Broad-phase: bounding sphere then bounding box (skippable).
2. If `onlyBoundingInfo`, return the bounds-only hit.
3. Else: get submesh candidates via `scene.getIntersectingSubMeshCandidates(mesh, ray)`.
4. For each candidate, `subMesh.canIntersects(ray)` (submesh bounds), then `subMesh.intersects(ray, ...)`:
   - line-list materials → `_intersectLines` / `_intersectUnIndexedLines`
   - triangle-list → `_intersectTriangles` / `_intersectUnIndexedTriangles`
   - triangle-strip → triangle step 1, skipping `0xffffffff` restart markers
   - other fill modes return null

### PickingInfo

```ts
class PickingInfo {
    hit: boolean;
    distance: number;
    pickedPoint: Nullable<Vector3>;        // world space
    pickedMesh: Nullable<AbstractMesh>;
    bu: number;                            // barycentric coord on hit triangle
    bv: number;
    faceId: number;
    subMeshFaceId: number;
    subMeshId: number;
    thinInstanceIndex: number;             // -1 if not a thin instance hit
    ray: Nullable<Ray>;
    originMesh: Nullable<AbstractMesh>;

    getNormal(useWorldCoords?: boolean, useVerticesNormals?: boolean): Nullable<Vector3>;
    getTextureCoordinates(uvSet?: number): Nullable<Vector2>;
}
```

`getNormal(world, fromVertices)`:
- `fromVertices = true`: interpolated vertex normals (smooth-shaded). Requires `mesh.isVerticesDataPresent(NormalKind)`.
- `fromVertices = false`: face normal (flat-shaded).
- The returned normal is flipped to oppose the picking ray.

`getTextureCoordinates(uvSet = 0)`: interpolated UV using stored `bu`/`bv`. Returns null if mesh has no UVs.

### Thin-instance picking

`InternalPick` recognizes thin instances when `mesh.thinInstanceEnablePicking = true`. Each instance's matrix is composed with the mesh world matrix, the ray transformed accordingly, and the same intersection runs per-instance. Winner gets `pickingInfo.thinInstanceIndex` set.

For thousands of thin instances, GPU picking is significantly faster (see below).

### Custom picker hook

```ts
import { PickingCustomization } from "@babylonjs/core/Culling/ray.core";

PickingCustomization.internalPickerForMesh = (mesh, localRay, fastCheck, trianglePredicate, onlyBoundingInfo, world, skipBoundingInfo) => {
    // custom intersection routine (e.g. specialized for terrain heightmaps)
    return /* PickingInfo */;
};
```

Default is `InternalPickForMesh`. Override to plug in domain-specific narrow-phase logic without forking core.

## GPU picking

`packages/dev/core/src/Collisions/gpuPicker.ts`

Color-coded render-target picking. Each pickable object draws into a hidden RTT with a unique RGB id baked into its color. To pick, read back the pixel under the mouse cursor.

```ts
import { GPUPicker } from "@babylonjs/core/Collisions/gpuPicker";

const picker = new GPUPicker();
picker.setPickingList(meshArray);                   // or addPickingList for incremental

const result = await picker.pickAsync(x, y);
// result: IGPUPickingInfo | null
//   { mesh: AbstractMesh, thinInstanceIndex?: number }
```

### When GPU picking wins

- Thousands of pickable objects (CPU picking is O(N) per object).
- Many thin instances (CPU does O(instances) sub-loops).
- Picking is a small fraction of frames (the GPU render cost is recurring).

### When CPU picking wins

- Need barycentric coordinates, UVs, or face id.
- Picking happens every frame (GPU readback latency stacks).
- Few pickable objects (CPU is cheaper than allocating an RTT).

### API surface

```ts
class GPUPicker {
    setPickingList(meshes: AbstractMesh[] | { mesh: AbstractMesh, material?: Material }[]): void;
    addPickingList(...): void;
    removeFromPickingList(mesh: AbstractMesh): void;

    pickAsync(x: number, y: number): Promise<Nullable<IGPUPickingInfo>>;
    multiPickAsync(positions: { x: number, y: number }[]): Promise<Nullable<IGPUMultiPickingInfo>>;
    boxPickAsync(x: number, y: number, width: number, height: number): Promise<Nullable<IGPUMultiPickingInfo>>;

    dispose(): void;
}

interface IGPUPickingInfo {
    mesh: AbstractMesh;
    thinInstanceIndex?: number;
}
```

### Workflow internals

1. `setPickingList` registers meshes (and optional material override per mesh).
2. Each mesh / instance / thin instance is assigned a unique RGB(A) id.
3. On `pickAsync`, a hidden `RenderTargetTexture` renders only the listed meshes with their id-encoded color.
4. `_readTexturePixelsAsync` reads the pixel under (x, y).
5. The encoded RGB maps back to the mesh / instance record.

For thin instances, the picker writes an `instanceMeshID` thin-instance buffer (via `thinInstanceSetBuffer`) so each instance draws with a unique color.

The picker waits for all picking-shader variants to finish compiling before reading the pixel; otherwise an uncompiled variant could leave the pixel clear and produce a false null pick.

### Limitations

- Returns `IGPUPickingInfo`, not `PickingInfo`. No barycentric, no UV, no normal, no face id.
- Picking shader doesn't apply most material features — alpha-test predicates won't trigger correctly unless you provide a custom picking material per mesh.
- One-frame latency (async readback). Don't expect "picked-this-very-frame" results.
- Has its own RTT memory cost — sized to the screen.

### Box / region picks

`boxPickAsync(x, y, w, h)` returns all meshes whose pixels fall inside the rectangle — perfect for "drag-select" UX in editors. CPU equivalent would need many `pickWithRay` calls; GPU does it in one readback.

## Picking rays in detail

`Ray` is in `packages/dev/core/src/Culling/ray.core.ts`. Constructor: `new Ray(origin, direction, length)`.

Core ray tests:
- `intersectsBoxMinMax(min, max, threshold?)` — slab AABB test (doesn't account for `ray.length`).
- `intersectsBox(box, threshold?)` — wraps min/max test.
- `intersectsSphere(sphere, threshold?)` — closest approach.
- `intersectsTriangle(v0, v1, v2)` — barycentric ray-triangle, returns `IntersectionInfo` if `distance` within `ray.length`.
- `intersectsPlane(plane)` — distance along ray or null.
- `intersectionSegment(a, b, threshold)` — for line picking; closest approach.

Coordinate-space discipline: `Ray.intersectsMesh(mesh, ...)` accepts the ray in **world space** and transforms internally. `mesh.intersects(localRay, ...)` accepts the ray already in mesh-local space.

`Ray.update(x, y, viewportWidth, viewportHeight, world, view, projection)`: unproject screen coords. With `enableDistantPicking = true`, ray is first computed with identity world, then transformed to object space — better precision at large coords.

## Bounding-info-only pick

Cheapest fast-path:

```ts
const info = scene.pickWithBoundingInfo(x, y);
```

Skips per-triangle test — only checks if the ray crosses the mesh bounding box / sphere. Use when you don't care about the exact hit point (e.g. mouseover highlighting where bounds are accurate enough).

## Pointer events vs picking

`scene.onPointerObservable` does picking internally per event when `scene.pointerDownPredicate`/etc. are set. For high-frequency mouse-move handlers, you may want to debounce or use a coarser predicate.

```ts
scene.onPointerMove = (evt, pickResult) => {
    // pickResult was generated automatically
};
```

To disable auto-picking for an event:

```ts
scene.pointerMovePredicate = () => false;
```

Then manually pick only when needed (e.g. on a frame timer).
