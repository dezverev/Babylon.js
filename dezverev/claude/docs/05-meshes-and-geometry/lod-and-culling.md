# LOD and Culling

Two distinct mechanisms live in this subsystem:

1. **LOD** - per-mesh "swap in a simpler version when far away".
2. **Culling** - per-frame "should this mesh be drawn at all?", driven by `AbstractMesh._isInFrustum`, `alwaysSelectAsActiveMesh`, `layerMask`, `isVisible`, `isOccluded`.

## LOD on Mesh

Source: `packages/dev/core/src/Meshes/mesh.ts`, `meshLODLevel.ts`.

```ts
// mesh.ts:1142
public addLODLevel(distanceOrScreenCoverage: number, mesh: Nullable<Mesh>): Mesh

// mesh.ts:1166
public getLODLevelAtDistance(distance: number): Nullable<Mesh>

// mesh.ts:1184
public removeLODLevel(mesh: Nullable<Mesh>): Mesh

// mesh.ts:1206
public override getLOD(camera: Camera, boundingSphere?: BoundingSphere): Nullable<AbstractMesh>
```

Each level is a `MeshLODLevel { distanceOrScreenCoverage, mesh }`. The list is sorted: by default by descending distance (so at large distance you get the lower-detail mesh; pass `null` as the mesh at the farthest distance to hide it entirely beyond that distance).

```ts
const high = MeshBuilder.CreateSphere("hi", { segments: 32 }, scene);
const med  = MeshBuilder.CreateSphere("md", { segments: 16 }, scene);
const low  = MeshBuilder.CreateSphere("lo", { segments: 8 }, scene);

high.addLODLevel(20, med);       // beyond 20 units, use med
high.addLODLevel(50, low);       // beyond 50 units, use low
high.addLODLevel(100, null);     // beyond 100, hide entirely
```

### Screen coverage vs distance

```ts
// mesh.ts:368
public get useLODScreenCoverage(): boolean
public set useLODScreenCoverage(value: boolean)
```

When true, `addLODLevel(value, ...)` interprets `value` as a fraction of `camera.screenArea` covered by the mesh's bounding sphere. The list is sorted descending - the level whose threshold is just **above** current coverage wins. This is FOV-aware: zooming in (smaller FOV) keeps high-detail at greater distance.

```ts
mesh.useLODScreenCoverage = true;
mesh.addLODLevel(0.10, med);     // when mesh covers >= 10% of screen
mesh.addLODLevel(0.02, low);     // when mesh covers >= 2% of screen
mesh.addLODLevel(0.001, null);   // hide when virtually a pixel
```

### LOD callback

```ts
// mesh.ts:513
public onLODLevelSelection: (distance: number, mesh: Mesh, selectedLevel: Nullable<Mesh>) => void
```

Set this to react when a LOD swap actually happens (e.g. to also swap a particle system).

### Implementation note: bounding sphere

`getLOD` uses `boundingSphere.centerWorld.subtract(camera.globalPosition).length()` (`mesh.ts:1214`). For orthographic cameras it uses `camera.minZ` instead (orthographic distance is constant). For screen coverage it uses the bounding sphere radius vs the camera screen area.

## Culling-related flags

### Frustum / bounding selection

`AbstractMesh._evaluateActiveMeshes()` (called by `Scene._evaluateActiveMeshes`) tests each mesh:

```
visible (isVisible && visibility > 0)
 && (layerMask & camera.layerMask)
 && (alwaysSelectAsActiveMesh || _isInFrustum(frustumPlanes))
```

| Flag | Source | Effect |
| --- | --- | --- |
| `isVisible` | `abstractMesh.ts` | hard skip |
| `visibility` | `abstractMesh.ts:529` | 0 = invisible; > 0 = drawn (and used in alpha) |
| `layerMask` | `abstractMesh.ts:798` | bitwise AND with camera mask |
| `alwaysSelectAsActiveMesh` | `abstractMesh.ts:814` | skip frustum test |
| `cullingStrategy` | `abstractMesh.ts` | `CULLINGSTRATEGY_STANDARD` / `OPTIMISTIC_INCLUSION` / `BOUNDINGSPHERE_ONLY` / `OPTIMISTIC_INCLUSION_THEN_BSPHERE_ONLY` |
| `isOccluded` | `abstractMesh.ts` | populated by occlusion queries |

Setting `mesh.cullingStrategy = AbstractMesh.CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY` skips the bounding-box test - faster but more conservative (more false positives, fewer culled).

### Active mesh freezing (scene-wide)

If you know the set of meshes doesn't change frame-to-frame:

```ts
scene.freezeActiveMeshes();    // populate activeMeshes once, reuse every frame
scene.unfreezeActiveMeshes();
```

Combined with `mesh.freezeWorldMatrix()`, this is the fastest path for static scenes.

## Instance count culling

For thin instances, the source mesh's bounding info defaults to the source's geometry box. Bypass with:

```ts
mesh.thinInstanceRefreshBoundingInfo();   // aggregate bounds over all instances
```

You can also limit how many instances are drawn:

```ts
mesh.thinInstanceCount = 500;             // draw 500 of 10000
```

`thinInstanceCount` is a hard ceiling: even if you pushed 10 000 matrices, only `thinInstanceCount` are submitted.

For `InstancedMesh`, just set `instance.isVisible = false` to skip an individual instance, or remove from `mesh.instances`.

## Occlusion queries

```ts
mesh.occlusionType = AbstractMesh.OCCLUSION_TYPE_STRICT;
mesh.occlusionQueryAlgorithmType = AbstractMesh.OCCLUSION_ALGORITHM_TYPE_ACCURATE;
mesh.isOcclusionQueryInProgress    // readonly
mesh.isOccluded                    // result, used by culling next frame
```

`OCCLUSION_TYPE_OPTIMISTIC` means "if a query is in flight, assume not occluded". `STRICT` means "if a query is in flight, treat as occluded" (skip draws while waiting). Queries cost a frame of latency.

## Cullable bounding info refresh - common gotcha

After you mutate vertex positions yourself, the bounding info still reflects the old geometry until you call `refreshBoundingInfo()`. If the new positions extend further out, the mesh gets clipped wrong; if they shrink, you waste GPU time drawing it when off-screen.

```ts
mesh.updateVerticesData(VertexBuffer.PositionKind, newPositions);
mesh.refreshBoundingInfo();    // CRITICAL
```

For thin instances after mutation: `mesh.thinInstanceRefreshBoundingInfo(true)`.

## When to deviate from defaults

| Situation | Setting |
| --- | --- |
| Static level | `mesh.freezeWorldMatrix(); scene.freezeActiveMeshes();` |
| Huge skybox | `mesh.alwaysSelectAsActiveMesh = true; mesh.infiniteDistance = true;` |
| Picking-only UI mesh | `mesh.isVisible = false; mesh.isPickable = true;` |
| Per-camera filter | `mesh.layerMask = 0x10000000; camera.layerMask = 0x10000000;` |
| Many small meshes far away | `useLODScreenCoverage = true` with `null` at low coverage |
| 100k grass blades | thin instances + `mesh.thinInstanceCount` animated for spawn |
