## Table of Contents
- [Culling, Picking, and Collisions](#culling-picking-and-collisions)
- [Core Source Map](#core-source-map)
- [Scene Candidate Flow](#scene-candidate-flow)
- [Bounding Info](#bounding-info)
- [Frustum Culling](#frustum-culling)
- [Octrees](#octrees)
- [Ray Intersections](#ray-intersections)
- [Picking](#picking)
- [GPU Picking](#gpu-picking)
- [Collision System](#collision-system)
- [SubMesh Intersection and Collision Details](#submesh-intersection-and-collision-details)
- [Instances, Thin Instances, and LOD](#instances-thin-instances-and-lod)
- [Terrain-Specific Notes](#terrain-specific-notes)

# Culling, Picking, and Collisions

This note follows the local source paths that decide whether world meshes are visible, pickable, and collidable. The main pattern is shared across rendering, picking, and collisions: broad-phase candidate lists are chosen first, then bounding information filters the list, then submesh or triangle-level work runs only when needed.

## Core Source Map

| Area | Important local source paths |
| --- | --- |
| Mesh-level bounds, culling, picking, collisions | `packages/dev/core/src/Meshes/abstractMesh.ts` |
| Concrete mesh geometry and LOD | `packages/dev/core/src/Meshes/mesh.ts`, `packages/dev/core/src/Meshes/meshLODLevel.ts` |
| Geometry and vertex data used by tests | `packages/dev/core/src/Meshes/geometry.ts`, `packages/dev/core/src/Meshes/mesh.vertexData.ts` |
| Submesh bounds and ray tests | `packages/dev/core/src/Meshes/subMesh.ts` |
| Scene active-mesh evaluation | `packages/dev/core/src/scene.ts` |
| Bounds | `packages/dev/core/src/Culling/boundingInfo.ts`, `packages/dev/core/src/Culling/boundingBox.ts`, `packages/dev/core/src/Culling/boundingSphere.ts` |
| Frustum planes | `packages/dev/core/src/Maths/math.frustum.ts`, `packages/dev/core/src/Maths/math.plane.ts` |
| Octrees | `packages/dev/core/src/Culling/Octrees/octree.ts`, `packages/dev/core/src/Culling/Octrees/octreeBlock.ts`, `packages/dev/core/src/Culling/Octrees/octreeSceneComponent.ts` |
| Rays and scene picking extensions | `packages/dev/core/src/Culling/ray.core.ts`, `packages/dev/core/src/Culling/ray.ts` |
| Picking result types | `packages/dev/core/src/Collisions/pickingInfo.ts`, `packages/dev/core/src/Collisions/intersectionInfo.ts` |
| GPU picking | `packages/dev/core/src/Collisions/gpuPicker.ts` |
| Collision coordinator and collider | `packages/dev/core/src/Collisions/collisionCoordinator.ts`, `packages/dev/core/src/Collisions/collider.ts`, `packages/dev/core/src/Collisions/meshCollisionData.ts` |
| Math helpers for bounds | `packages/dev/core/src/Maths/math.functions.ts`, `packages/dev/core/src/Maths/math.vector.ts` |
| Buffer data required by tests | `packages/dev/core/src/Buffers/buffer.ts`, `packages/dev/core/src/Buffers/dataBuffer.ts` |

## Scene Candidate Flow

The default scene candidate providers live in `packages/dev/core/src/scene.ts`:

- `_getDefaultMeshCandidates()` returns all `scene.meshes`.
- `_getDefaultSubMeshCandidates(mesh)` returns `mesh.subMeshes`.
- `setDefaultCandidateProviders()` wires active mesh, active submesh, intersecting submesh, and colliding submesh candidate functions to those defaults.

The octree scene component in `packages/dev/core/src/Culling/Octrees/octreeSceneComponent.ts` can replace those providers:

- `getActiveMeshCandidates()` selects meshes from `scene.selectionOctree` against `scene.frustumPlanes`.
- `getActiveSubMeshCandidates(mesh)` selects submeshes from `mesh._submeshesOctree` when `mesh.useOctreeForRenderingSelection` is true.
- `getIntersectingSubMeshCandidates(mesh, localRay)` selects submeshes from the submesh octree when `mesh.useOctreeForPicking` is true.
- `getCollidingSubMeshCandidates(mesh, collider)` selects submeshes from the submesh octree when `mesh.useOctreeForCollisions` is true.

Scene render evaluation in `packages/dev/core/src/scene.ts` follows this sequence:

1. Update camera transform and frustum planes.
2. Get mesh candidates.
3. Skip blocked, disabled, not ready, or zero-scale meshes.
4. Compute the mesh world matrix.
5. Select LOD through `mesh.getLOD(activeCamera)`.
6. Check visibility, layer mask, and frustum unless clipping is skipped or `alwaysSelectAsActiveMesh` is true.
7. Dispatch active submeshes after optional submesh-level frustum checks.

## Bounding Info

`BoundingInfo` in `packages/dev/core/src/Culling/boundingInfo.ts` owns both a `BoundingBox` and a `BoundingSphere`. It is the common broad-phase object for frustum culling, mesh intersection, point checks, picking prechecks, and collision prechecks.

`AbstractMesh.getBoundingInfo()` in `packages/dev/core/src/Meshes/abstractMesh.ts` lazily updates dirty bounds and returns the mesh bounds. If the mesh is mastered by another mesh, it returns the master mesh bounds. If thin instances expanded the mesh bounds, `getBoundingInfo()` returns the expanded bounds; `getRawBoundingInfo()` returns `rawBoundingInfo` when present, otherwise the normal bounds.

Bounds are created or updated from vertex positions:

- `Geometry.setVerticesBuffer()` recomputes extents when the buffer kind is `VertexBuffer.PositionKind`.
- `AbstractMesh._refreshBoundingInfo(data, bias)` calls `extractMinAndMax` from `packages/dev/core/src/Maths/math.functions.ts` and reconstructs `BoundingInfo`.
- `SubMesh.refreshBoundingInfo(data)` uses `extractMinAndMaxIndexed` when the submesh is not global.
- `Mesh.refreshBoundingInfo(applySkeletonOrOptions, applyMorph)` can apply skeleton and morph data before extracting extents.

`BoundingBox` in `packages/dev/core/src/Culling/boundingBox.ts` stores local min/max, center, half extents, eight local vectors, eight world vectors, world min/max, world center, world half extents, and three world-space OBB directions. `_update(world)` transforms all local vectors when the world matrix is not identity, then recomputes world min/max and directions.

`BoundingSphere` in `packages/dev/core/src/Culling/boundingSphere.ts` stores local/world center and radius. Its world radius is scaled from the largest transformed normal component so non-uniform scaling remains conservative.

`BoundingInfo.isInFrustum(frustumPlanes, strategy)` supports four culling strategies from `AbstractMesh`:

- `CULLINGSTRATEGY_STANDARD`: sphere first, then box.
- `CULLINGSTRATEGY_BOUNDINGSPHERE_ONLY`: sphere only.
- `CULLINGSTRATEGY_OPTIMISTIC_INCLUSION`: accept if the sphere center is inside the frustum, otherwise sphere then box.
- `CULLINGSTRATEGY_OPTIMISTIC_INCLUSION_THEN_BSPHERE_ONLY`: accept center inclusion, otherwise sphere only.

`BoundingInfo.intersects(other, precise)` first checks sphere overlap, then AABB overlap. If `precise` is true, it runs OBB separating-axis tests using both boxes' directions and cross axes.

## Frustum Culling

Frustum plane extraction is in `packages/dev/core/src/Maths/math.frustum.ts`. `Frustum.GetPlanesToRef(transform, frustumPlanes)` fills six planes from a view-projection transform:

- near
- far
- left
- right
- top
- bottom

Each plane is normalized after extraction. The plane implementation is in `packages/dev/core/src/Maths/math.plane.ts`, where `Plane.dotCoordinate(point)` evaluates the signed distance expression used by culling tests.

Scene transform updates in `packages/dev/core/src/scene.ts` multiply view and projection into `_transformMatrix`, then call `Frustum.GetPlanes` or `Frustum.GetPlanesToRef` to keep `scene.frustumPlanes` current.

Mesh-level culling is `AbstractMesh.isInFrustum(frustumPlanes)`, which delegates to `getBoundingInfo().isInFrustum(frustumPlanes, this.cullingStrategy)`. Submesh-level culling is `SubMesh.isInFrustum(frustumPlanes)`, which uses the submesh `BoundingInfo` and the parent mesh culling strategy.

In `Scene._activeMesh`, submeshes are evaluated through `scene.getActiveSubMeshCandidates(mesh)`. If only one submesh exists or the mesh is instanced, acting as an instance, always selected, or clipping is skipped, the scene forces the submesh through without an additional submesh frustum test. Otherwise `_evaluateSubMesh` calls `subMesh.isInFrustum(scene._frustumPlanes)`.

## Octrees

The octree implementation is generic:

- `Octree<T>` in `packages/dev/core/src/Culling/Octrees/octree.ts`
- `OctreeBlock<T>` in `packages/dev/core/src/Culling/Octrees/octreeBlock.ts`

`Octree.update(worldMin, worldMax, entries)` delegates to `OctreeBlock._CreateBlocks`, which partitions the requested extent into eight child blocks at each level. A block keeps entries until it exceeds capacity and can still subdivide below `maxDepth`.

Block tests:

- `Octree.select(frustumPlanes)` visits blocks whose bounding vectors are in the frustum and returns their entries plus `dynamicContent`.
- `Octree.intersects(sphereCenter, sphereRadius)` selects entries from blocks intersecting a sphere.
- `Octree.intersectsRay(ray)` selects entries from blocks intersecting a ray.

The creation functions define what enters each block:

- `Octree.CreationFuncForMeshes` adds enabled, non-blocked meshes whose bounding boxes intersect the block min/max.
- `Octree.CreationFuncForSubMeshes` adds submeshes whose bounding boxes intersect the block min/max.

The scene-level API is added in `packages/dev/core/src/Culling/Octrees/octreeSceneComponent.ts`:

- `scene.createOrUpdateSelectionOctree(maxCapacity, maxDepth)` builds `scene.selectionOctree` from `scene.meshes` and `scene.getWorldExtends()`.
- `abstractMesh.createOrUpdateSubmeshesOctree(maxCapacity, maxDepth)` builds `mesh._submeshesOctree` from the mesh world bounding box and `mesh.subMeshes`.

`GroundMesh.optimize(chunksCount, octreeBlocksSize)` in `packages/dev/core/src/Meshes/groundMesh.ts` is a terrain-specific shortcut: it subdivides the ground into submeshes and then creates or updates the submesh octree if that extension is loaded.

## Ray Intersections

`Ray` is defined in `packages/dev/core/src/Culling/ray.core.ts` and re-exported plus installed onto `Scene`/`Camera` by `packages/dev/core/src/Culling/ray.ts`.

Core ray tests:

- `intersectsBoxMinMax(minimum, maximum, threshold)` performs a slab-style AABB test. This test intentionally does not account for ray length.
- `intersectsBox(box, threshold)` calls `intersectsBoxMinMax` with a bounding box's local min/max.
- `intersectsSphere(sphere, threshold)` checks whether the ray origin is inside the sphere or whether the closest forward approach falls within radius.
- `intersectsTriangle(v0, v1, v2)` runs a barycentric ray/triangle test and returns `IntersectionInfo` with `bu`, `bv`, and `distance` when distance is within ray length.
- `intersectsPlane(plane)` returns the distance along the ray or null.
- `intersectionSegment(a, b, threshold)` supports line picking by checking the closest approach between the ray and a segment.

Coordinate conversion matters. `Ray.intersectsMesh(mesh, ...)` expects the ray in world space, inverts the mesh world matrix, transforms the ray into mesh-local space, then calls `mesh.intersects(localRay, ...)`.

Picking rays are created by:

- `CreatePickingRay(scene, x, y, world, camera, cameraViewSpace)`
- `CreatePickingRayToRef(scene, x, y, world, result, camera, cameraViewSpace, enableDistantPicking)`
- `CreatePickingRayInCameraSpace`
- `CreatePickingRayInCameraSpaceToRef`
- `GetForwardRay(camera, length, transform, origin)`
- `GetForwardRayToRef(camera, refRay, length, transform, origin)`

`Ray.update(...)` unprojects screen-space coordinates through world, view, and projection matrices. When `enableDistantPicking` is true, it first unprojects with identity world space and then transforms the ray into object space to reduce precision loss with very large transforms.

## Picking

Scene picking extensions are installed by `AddRayExtensions` in `packages/dev/core/src/Culling/ray.core.ts` and `packages/dev/core/src/Culling/ray.ts`. The scene APIs include:

- `scene.pickWithBoundingInfo(x, y, predicate, fastCheck, camera)`
- `scene.pick(x, y, predicate, fastCheck, camera, trianglePredicate, enableDistantPicking)`
- `scene.pickWithRay(ray, predicate, fastCheck, trianglePredicate)`
- `scene.multiPick(x, y, predicate, camera, trianglePredicate)`
- `scene.multiPickWithRay(ray, predicate, trianglePredicate)`
- `scene.createPickingRay(...)`

The CPU picking path is:

1. `InternalPick` iterates `scene.meshes`.
2. A predicate can filter meshes; without a predicate, meshes must be enabled, visible, and pickable.
3. The mesh world matrix is computed.
4. The ray is transformed to mesh-local space.
5. `AbstractMesh.intersects(localRay, ...)` performs broad-phase and submesh tests.
6. Closest hit wins unless `fastCheck` returns the first hit.

`AbstractMesh.intersects` in `packages/dev/core/src/Meshes/abstractMesh.ts` first checks bounding sphere and bounding box unless skipped. With `onlyBoundingInfo`, it returns a hit after the broad-phase test. Otherwise, it builds or reuses the mesh positions array, gets submesh candidates through `scene.getIntersectingSubMeshCandidates(mesh, ray)`, filters by submesh bounds with `subMesh.canIntersects(ray)`, and calls `subMesh.intersects`.

The result type is `PickingInfo` in `packages/dev/core/src/Collisions/pickingInfo.ts`. It stores hit state, distance, picked point, picked mesh, barycentric coordinates, face id, submesh id, thin instance index, and the ray. `getNormal(useWorldCoordinates, useVerticesNormals)` reconstructs the picked normal from vertex normals or face geometry and flips it to oppose the picking ray. `getTextureCoordinates(uvSet)` interpolates UVs using the stored barycentric values.

Thin-instance picking is integrated into `InternalPick`. If a mesh has thin instances and `thinInstanceEnablePicking` is true, Babylon first checks the aggregate mesh bounds. It then loops through thin instance matrices, combines each matrix with the mesh world matrix, optionally prechecks the raw bounding info, and performs the same mesh intersection against that instance transform. The winning `PickingInfo.thinInstanceIndex` is set to the selected thin instance.

`PickingCustomization.internalPickerForMesh` in `packages/dev/core/src/Culling/ray.core.ts` can replace the internal mesh picker. The default is `InternalPickForMesh`.

## GPU Picking

`GPUPicker` in `packages/dev/core/src/Collisions/gpuPicker.ts` uses a color-coded render target instead of CPU ray/triangle testing. It can pick meshes, `InstancedMesh` entries, and thin instances.

The main workflow is:

1. `setPickingList` or `addPickingList` registers pickable meshes or mesh/material pairs.
2. A `RenderTargetTexture` is created at render size.
3. Each mesh or instance receives an encoded picking id.
4. `pickAsync`, `multiPickAsync`, or `boxPickAsync` renders the picking target with scissor bounds.
5. `_readTexturePixelsAsync` reads back the relevant pixel region.
6. The RGB id maps back to a mesh, instance, or thin-instance record.

For thin instances, `GPUPicker` writes an `instanceMeshID` thin-instance buffer through `thinInstanceSetBuffer`. For classic instances, it writes an instanced vertex buffer attribute. The picker waits for all picking shader variants to compile before reading; otherwise an uncompiled variant could leave the pixel clear and produce a false null pick.

This path returns `IGPUPickingInfo` or `IGPUMultiPickingInfo`, not `PickingInfo`. It identifies the mesh and optional thin instance index, but it does not compute barycentric coordinates, picked normals, picked UVs, or triangle face ids.

## Collision System

The collision system in this source area is the ellipsoid/triangle collision engine, not the physics engine.

Mesh collision state is stored by `_MeshCollisionData` in `packages/dev/core/src/Collisions/meshCollisionData.ts`. `AbstractMesh` exposes it through:

- `checkCollisions`
- `collisionMask`
- `collisionGroup`
- `collisionResponse`
- `surroundingMeshes`
- `collider`
- `ellipsoid`
- `ellipsoidOffset`
- `collisionRetryCount`
- `moveWithCollisions(displacement, slideOnCollide)`

`AbstractMesh.moveWithCollisions` in `packages/dev/core/src/Meshes/abstractMesh.ts` computes the old ellipsoid-adjusted position, creates or reuses a `Collider`, assigns the mesh ellipsoid to `collider._radius`, and delegates to `scene.collisionCoordinator.getNewPosition`.

`DefaultCollisionCoordinator` in `packages/dev/core/src/Collisions/collisionCoordinator.ts` scales position and velocity by the ellipsoid radius, initializes the collider, and recursively collides with the world until either no collision remains, movement falls below epsilon, or `maximumRetry` is reached.

During `_collideWithWorld`, candidate meshes are either `excludedMesh.surroundingMeshes` or all `scene.meshes`. A mesh participates only when it is enabled, has `checkCollisions`, has submeshes, is not the excluded moving mesh, and passes the collision mask/group test.

`AbstractMesh._checkCollision(collider)` runs mesh bounding precheck through `getBoundingInfo()._checkCollision(collider)`. If that passes, it scales the mesh world matrix by the inverse ellipsoid radius and calls `_processCollisionsForSubMeshes`.

`Collider` in `packages/dev/core/src/Collisions/collider.ts` implements swept ellipsoid collision against triangles. It tracks the nearest collision point, the collided mesh, and the slide plane normal. `_testTriangle` tests plane intersection, vertex hits, and edge hits, keeping the nearest positive root. `_getResponse` either stops at first collision when `slideOnCollide` is false, or computes the slide-plane response for remaining motion.

When collision response is disabled on a mesh, `Collider._testTriangle` can still set `collidedMesh` without marking `collisionFound`, allowing trigger-like meshes to raise collision events without altering the moving entity's position.

## SubMesh Intersection and Collision Details

`SubMesh` in `packages/dev/core/src/Meshes/subMesh.ts` is where most narrow-phase mesh tests land.

For ray picking:

- `canIntersects(ray)` tests the submesh bounding box.
- `intersects(ray, positions, indices, fastCheck, trianglePredicate)` dispatches based on material fill mode.
- line-list materials use `_intersectLines` or `_intersectUnIndexedLines`.
- triangle materials use `_intersectTriangles` or `_intersectUnIndexedTriangles`.
- triangle strip materials use a step size of 1 and skip `0xffffffff` restart markers.
- unsupported point, line loop, line strip, and triangle fan modes return null.

For collisions:

- `SubMesh._checkCollision(collider)` delegates to the submesh `BoundingInfo`.
- `AbstractMesh._collideForSubMesh` transforms and caches the submesh vertices into ellipsoid-scaled collision space.
- Triangle planes are cached on `subMesh._trianglePlanes`.
- The collider then receives positions, indices, index range, vertex offset, material presence, host mesh, handedness conversion, and triangle-strip state.

Submesh bounds are rebuilt from the geometry position buffer and index range. A global submesh or a mesh with thin instances uses the parent mesh bounds instead of separate submesh bounds.

## Instances, Thin Instances, and LOD

Classic instances are defined in `packages/dev/core/src/Meshes/instancedMesh.ts`. An `InstancedMesh` shares source geometry and material but owns its transform and bounding info. It syncs submeshes from the source mesh, delegates `getVerticesData`, `getIndices`, and `getVertexBuffer` to the source, and uses the source mesh LOD list.

Thin instances are defined as `Mesh` prototype extensions in `packages/dev/core/src/Meshes/thinInstanceMesh.ts`. `thinInstanceRefreshBoundingInfo` expands the mesh bounds over all thin-instance matrices. CPU picking handles thin instances only when `thinInstanceEnablePicking` is true. GPU picking assigns per-thin-instance ids through a custom thin-instance buffer.

LOD selection occurs before active mesh dispatch in `Scene._evaluateActiveMeshes` in `packages/dev/core/src/scene.ts`. `Mesh.getLOD(camera, boundingSphere?)` in `packages/dev/core/src/Meshes/mesh.ts` chooses a registered `MeshLODLevel` by distance or screen coverage. For `InstancedMesh`, `getLOD(camera)` delegates to the source mesh using the instance bounding sphere. LOD affects which mesh renders, but picking and collisions still operate on the mesh being tested unless the caller or scene flow selects a different mesh.

Generated LOD meshes can be created through simplification:

- `packages/dev/core/src/Meshes/meshSimplificationSceneComponent.ts` adds `Mesh.prototype.simplify`.
- `packages/dev/core/src/Meshes/meshSimplification.ts` queues simplification tasks and calls `mesh.addLODLevel(setting.distance, newMesh)` for each generated result with a distance.

## Terrain-Specific Notes

Ground terrain uses the same culling, picking, and collision paths as other meshes once its `VertexData` is applied.

Terrain-specific sources:

- `packages/dev/core/src/Meshes/Builders/groundBuilder.ts`
- `packages/dev/core/src/Meshes/groundMesh.ts`
- `packages/dev/materials/src/terrain/terrainMaterial.ts`

`GroundMesh.optimize(chunksCount, octreeBlocksSize)` is the terrain hook into the culling and collision acceleration path. It calls `Mesh.subdivide(chunksCount)` to split the terrain into multiple submeshes, then calls `createOrUpdateSubmeshesOctree(octreeBlocksSize)` when available. That improves submesh candidate selection for rendering, picking, and collision only when the terrain has enough submesh ranges for the octree overhead to pay off.

Heightmap terrain from `CreateGroundFromHeightMap` produces ordinary indexed triangle geometry. Hidden alpha-filtered heightmap vertices are excluded by skipping triangles that reference them. After generation, bounds, ray tests, picking normals, and ellipsoid collision all use the resulting positions and indices. If terrain vertex heights are changed after creation, call `GroundMesh.updateCoordinateHeights()` for height/normal queries and refresh or update vertex data with bound updates when culling, picking, or collision bounds must follow the deformation.
