## Table of Contents

1. [Audience and Scope](#audience-and-scope)
2. [Mental Model](#mental-model)
3. [Source Tracing Walkthrough](#source-tracing-walkthrough)
4. [VertexData to Geometry to Mesh](#vertexdata-to-geometry-to-mesh)
5. [Buffer Ownership and Update Paths](#buffer-ownership-and-update-paths)
6. [SubMesh Partitioning](#submesh-partitioning)
7. [Procedural Builders](#procedural-builders)
8. [Ground and Heightmap Terrain](#ground-and-heightmap-terrain)
9. [Terrain Material Blending](#terrain-material-blending)
10. [Instances and Thin Instances](#instances-and-thin-instances)
11. [LOD and Simplification](#lod-and-simplification)
12. [Morph Targets and Bounds](#morph-targets-and-bounds)
13. [Bounding Info Invalidation](#bounding-info-invalidation)
14. [Octree and Culling Flow](#octree-and-culling-flow)
15. [Picking, Rays, and Intersection Testing](#picking-rays-and-intersection-testing)
16. [GPU Picker](#gpu-picker)
17. [Collision Coordinator and Collider](#collision-coordinator-and-collider)
18. [Spatial Scale and Geospatial Implications](#spatial-scale-and-geospatial-implications)
19. [Reflection Probes and Spatial Content](#reflection-probes-and-spatial-content)
20. [Hot Paths](#hot-paths)
21. [Memory and Buffer Ownership](#memory-and-buffer-ownership)
22. [Extension Points](#extension-points)
23. [Failure Modes](#failure-modes)
24. [Code Review Checklist](#code-review-checklist)
25. [Source Files to Read First](#source-files-to-read-first)

# Geometry, Terrain, and Spatial Source Tracing

## Audience and Scope

This deep dive is for senior engineers joining the Babylon.js engine team who need to reason from source, not API summaries. It follows the local code paths that create mesh data, move that data into CPU and GPU buffers, partition it into submeshes, cull it, pick it, collide against it, instance it, morph it, simplify it, and keep it usable at large spatial scales.

The primary local sources are under:

- `packages/dev/core/src/Meshes`
- `packages/dev/core/src/Meshes/Builders`
- `packages/dev/core/src/Buffers`
- `packages/dev/core/src/Culling`
- `packages/dev/core/src/Collisions`
- `packages/dev/core/src/Maths`
- `packages/dev/core/src/Morph`
- `packages/dev/core/src/Probes`
- `packages/dev/materials/src/terrain`

Existing world-level docs inspected first:

- `dezverev/codex/engine-docs/worlds/terrain-meshes-geometry.md`
- `dezverev/codex/engine-docs/worlds/culling-picking-collisions.md`

This page intentionally goes below those overview docs. It focuses on ownership, invalidation, per-frame path shape, precision tradeoffs, and review risks.

## Mental Model

Most world geometry flows through this chain:

1. A producer creates arrays: positions, indices, normals, UVs, colors, skinning attributes, morph payloads, or instance attributes.
2. `VertexData` in `packages/dev/core/src/Meshes/mesh.vertexData.ts` gives those arrays names and writes them by `VertexBuffer` kind.
3. `Mesh` in `packages/dev/core/src/Meshes/mesh.ts` owns scene-node behavior and points at a `Geometry`.
4. `Geometry` in `packages/dev/core/src/Meshes/geometry.ts` owns shared vertex buffers, index buffers, total counts, extent extraction, and the list of meshes using it.
5. `Buffer` and `VertexBuffer` in `packages/dev/core/src/Buffers/buffer.ts` bridge JavaScript arrays, typed arrays, `DataBuffer`, and engine GPU buffer APIs.
6. `SubMesh` in `packages/dev/core/src/Meshes/subMesh.ts` partitions a mesh by material and index range, then becomes the unit used by rendering dispatch, picking, and collision narrow phase.
7. `BoundingInfo` in `packages/dev/core/src/Culling/boundingInfo.ts` is the shared broad-phase primitive. It owns a `BoundingBox` and `BoundingSphere`.
8. `Scene` active mesh evaluation in `packages/dev/core/src/scene.ts` selects mesh and submesh candidates. Octree hooks can replace the default full-array providers.
9. Picking uses `Ray` in `packages/dev/core/src/Culling/ray.core.ts` and returns `PickingInfo` from `packages/dev/core/src/Collisions/pickingInfo.ts`.
10. Built-in collisions use `DefaultCollisionCoordinator` and `Collider` in `packages/dev/core/src/Collisions`, not the physics engine.

The important rule is that rendering, picking, and collision all depend on the same geometry, submesh, and bounding data. A "small" geometry update can become a culling, picking, collision, LOD, morph, or instance bug if the update path does not refresh the right derived state.

## Source Tracing Walkthrough

Start with plain mesh creation:

1. `packages/dev/core/src/Meshes/Builders/sphereBuilder.ts` or `packages/dev/core/src/Meshes/Builders/boxBuilder.ts` creates raw arrays in `Create*VertexData`.
2. The builder creates a `Mesh`, records builder side orientation where relevant, and calls `vertexData.applyToMesh(mesh, options.updatable)`.
3. `VertexData._applyToCoroutine` in `packages/dev/core/src/Meshes/mesh.vertexData.ts` writes non-null arrays to `setVerticesData(VertexBuffer.*Kind, ...)`, writes indices through `setIndices`, and can rebuild submeshes from `materialInfos`.
4. `Mesh.setVerticesData` in `packages/dev/core/src/Meshes/mesh.ts` creates a `Geometry` if the mesh does not have one. Existing geometry writes are forwarded to `Geometry.setVerticesData`.
5. `Geometry.setVerticesData` wraps the data in a `VertexBuffer`; `Geometry.setVerticesBuffer` stores the buffer, recomputes position extents when the kind is `position`, rebuilds mesh bounding info, recreates a global submesh, recomputes world matrices, and synchronizes instances.

Trace terrain:

1. `packages/dev/core/src/Meshes/Builders/groundBuilder.ts` builds grid positions, normals, UVs, and indices in `CreateGroundVertexData`, `CreateTiledGroundVertexData`, or `CreateGroundFromHeightMapVertexData`.
2. `CreateGround` and `CreateGroundFromHeightMap` create a `GroundMesh` from `packages/dev/core/src/Meshes/groundMesh.ts`, set its subdivisions and local X/Z extents, then apply the `VertexData`.
3. `GroundMesh.getHeightAtCoordinates` and `getNormalAtCoordinatesToRef` transform world X/Z into mesh-local space and use cached per-cell triangle planes in `_heightQuads`.
4. `TerrainMaterial` in `packages/dev/materials/src/terrain/terrainMaterial.ts` is independent of `GroundMesh`; it only needs mesh attributes and textures.

Trace culling:

1. Default scene candidate providers in `packages/dev/core/src/scene.ts` return `scene.meshes` and `mesh.subMeshes`.
2. `packages/dev/core/src/Culling/Octrees/octreeSceneComponent.ts` can replace those providers for active meshes, active submeshes, picking submeshes, and collision submeshes.
3. `Scene._evaluateActiveMeshes` computes world matrices, selects LOD, checks visibility/layer/frustum, then dispatches submeshes through `_activeMesh` and `_evaluateSubMesh`.
4. `BoundingInfo.isInFrustum` tests sphere and box according to the mesh culling strategy. Plane extraction is in `packages/dev/core/src/Maths/math.frustum.ts`.

Trace picking:

1. `packages/dev/core/src/Culling/ray.ts` installs picking methods onto `Scene` and `Camera` by calling `AddRayExtensions`.
2. `Scene.pick`, `pickWithRay`, `multiPick`, and related methods route into `InternalPick` in `packages/dev/core/src/Culling/ray.core.ts`.
3. `InternalPick` iterates `scene.meshes`, applies the predicate or enabled/visible/pickable defaults, computes each mesh world matrix, transforms the ray into mesh-local space, and calls `AbstractMesh.intersects`.
4. `AbstractMesh.intersects` first checks bounding sphere and box, then iterates submesh candidates, then calls `SubMesh.intersects`.
5. `SubMesh.intersects` selects line or triangle testing by material fill mode. Triangle tests call `Ray.intersectsTriangle` and keep the nearest result unless `fastCheck` is set.

Trace collisions:

1. `AbstractMesh.moveWithCollisions` in `packages/dev/core/src/Meshes/abstractMesh.ts` offsets the mesh position by `ellipsoidOffset`, creates or reuses a `Collider`, sets the collider radius to `mesh.ellipsoid`, and calls `scene.collisionCoordinator.getNewPosition`.
2. `DefaultCollisionCoordinator.getNewPosition` in `packages/dev/core/src/Collisions/collisionCoordinator.ts` scales position and velocity into ellipsoid space, initializes the collider, and calls `_collideWithWorld`.
3. `_collideWithWorld` scans either `excludedMesh.surroundingMeshes` or `scene.meshes`, filters by enabled state, `checkCollisions`, submesh presence, exclusion, and mask/group, then calls `mesh._checkCollision`.
4. `AbstractMesh._checkCollision` does the mesh bounding precheck, multiplies the mesh world matrix by inverse ellipsoid scale, asks the scene for colliding submesh candidates, and sends transformed vertices into `Collider._collide`.
5. `Collider._testTriangle` checks plane, vertex, and edge hits, records the nearest hit, and lets `_getResponse` stop or slide depending on `slideOnCollide`.

Trace large-world behavior:

1. `packages/dev/core/src/Maths/math.geospatial.ts` defines lat/lon/alt and ellipsoid interfaces.
2. `packages/dev/core/src/Maths/math.geospatial.functions.ts` exposes WGS84, degree-to-radian conversion, ECEF normal calculation, and latitude/longitude/altitude to ECEF conversion.
3. `Ray.update` in `packages/dev/core/src/Culling/ray.core.ts` has an `enableDistantPicking` path that avoids multiplying large world matrices into the unprojection matrix before inversion.
4. `packages/dev/core/src/Engines/performanceConfigurator.ts` controls whether matrix backing arrays use 64-bit JavaScript arrays or `Float32Array`.

## VertexData to Geometry to Mesh

`VertexData` is a transport object, not a scene resource. It can contain positions, normals, tangents, UV sets, colors, matrix indices/weights, indices, and optional material ranges. The important write method is `_applyToCoroutine` in `packages/dev/core/src/Meshes/mesh.vertexData.ts`. It calls `setVerticesData` for each populated attribute, then `setIndices`. When `materialInfos` has more than one range and the target has `subMeshes`, it clears `mesh.subMeshes` and creates `SubMesh` instances for those ranges.

`Mesh` is the public renderable node. The `setVerticesData` implementation in `packages/dev/core/src/Meshes/mesh.ts` has two very different paths:

- No `_geometry`: construct a new `VertexData`, set only the requested kind, and create `new Geometry(..., vertexData, updatable, this)`.
- Existing `_geometry`: forward to `this._geometry.setVerticesData(kind, data, updatable, stride)`.

This means a single attribute write can create a whole geometry object. It also means later writes mutate shared geometry unless the caller explicitly uses a unique-geometry path.

`Geometry` is the shared storage object. Its constructor stores `_meshes`, `_vertexBuffers`, `_indices`, engine, scene, total counts, and optional delay/loading state. `Geometry.applyToMesh(mesh)` releases previous geometry, assigns `mesh._geometry = this` before buffer application, pushes itself into the scene, appends the mesh to `_meshes`, and then calls `_applyToMesh` if ready. That order matters because `_applyToMesh` can create the mesh global submesh.

Position writes are special. `Geometry.setVerticesBuffer` checks `kind === VertexBuffer.PositionKind`, sets `_totalVertices`, extracts local min/max from the buffer, resets point caches, builds or reconstructs mesh `BoundingInfo`, creates a global submesh, computes the world matrix, and synchronizes instances. Non-position attributes still notify updates and dispose VAOs, but they do not rebuild extents.

Index writes are also special. `Geometry.setIndices` releases the old index buffer, stores `_indices`, creates a GPU index buffer when meshes are attached, recreates global submeshes, synchronizes instances, and notifies geometry updates. `Geometry.updateIndices` can update the GPU buffer in place only when the index buffer is updatable; if the length changes, meshes recreate global submeshes.

The shared geometry escape hatch is `Mesh.makeGeometryUnique` in `packages/dev/core/src/Meshes/mesh.ts`. It returns early if only one mesh uses the geometry; otherwise it copies the geometry, releases the mesh from the old geometry, and applies the copy to that mesh. Any review of `updateVerticesData(..., makeItUnique)` should verify that the intent is to mutate only one mesh rather than every mesh sharing the geometry.

## Buffer Ownership and Update Paths

The core buffer types are:

- `DataBuffer` in `packages/dev/core/src/Buffers/dataBuffer.ts`: underlying engine buffer metadata with `references`, `capacity`, `is32Bits`, and `uniqueId`.
- `Buffer` in `packages/dev/core/src/Buffers/buffer.ts`: wrapper that owns CPU data when available, GPU buffer creation/update, updatability, instancing flag, divisor, byte stride, and disposal.
- `VertexBuffer` in `packages/dev/core/src/Buffers/buffer.ts`: typed attribute view over a `Buffer` or `DataBuffer`, with kind, size, type, normalized flag, byte stride, byte offset, instancing, divisor, and ownership flag.

`Geometry.setVerticesData` creates a `VertexBuffer` with `postponeInternalCreation: this._meshes.length === 0`. Detached geometry can accumulate vertex data before creating GPU buffers. When a mesh is later attached, `Geometry._applyToMesh` calls `vertexBuffer.create()` for buffers without native buffers.

`VertexBuffer` may own its wrapper `Buffer` or merely view one. The constructor sets `_ownsBuffer = true` when it wraps raw data in a new `Buffer`; if given an existing `Buffer`, ownership follows `takeBufferOwnership`. Disposal only disposes the underlying `Buffer` when `_ownsBuffer` is true.

`Geometry.setVerticesBuffer` increments references when `buffer._buffer` exists and `buffer._ownsBuffer` is true. `Buffer._increaseReferences` treats the first ownership claim as already owned and increments the underlying `DataBuffer.references` on later claims. This reference model matters when a single native buffer backs multiple attribute views or meshes.

Update behavior splits three ways:

- `Geometry.updateVerticesData` calls `vertexBuffer.update(data)`. `Buffer.update` calls `create(data)`, which updates dynamic buffers but does nothing for an already-created non-updatable buffer.
- `Geometry.updateVerticesDataDirectly` calls `vertexBuffer.updateDirectly(data, offset, useBytes)`. `Buffer.updateDirectly` updates only if the underlying buffer exists and is updatable. Full offset-zero updates keep `_data`; partial updates clear `_data`.
- `VertexBuffer.getFloatData(totalVertices, forceCopy)` returns CPU-readable float data only if the wrapper still has CPU data. Bounds, picking position caches, extraction, and cloning depend on CPU-readable data unless a specialized path supplies bounds.

The source therefore distinguishes "GPU memory has changed" from "CPU source data is still available." Any change that uses partial direct updates should be reviewed for later code that expects `getVerticesData` or `getFloatData` to succeed.

## SubMesh Partitioning

`SubMesh` in `packages/dev/core/src/Meshes/subMesh.ts` is a material/index/vertex range over a rendering mesh. Its constructor stores:

- `materialIndex`
- `verticesStart`
- `verticesCount`
- `indexStart`
- `indexCount`
- owning mesh and optional rendering mesh
- per-submesh bounding info
- line index buffer cache
- triangle plane cache for collisions
- draw/effect caches

`SubMesh.CreateFromIndices` scans the index range to infer the minimum and maximum referenced vertex, then constructs a submesh with that vertex range. This is why submesh index ranges and vertex ranges must stay coherent when manually updating indices.

`SubMesh.getMaterial` resolves the mesh material. If it is a `MultiMaterial`, `materialIndex` selects the sub-material and a material change resets draw cache. If no material is found, callers can fall back to the default material where allowed.

Bounding is per submesh unless the submesh is global. `refreshBoundingInfo` reads position data, reads indices, and uses either the parent mesh bounding info for a full-range submesh or `extractMinAndMaxIndexed` from `packages/dev/core/src/Maths/math.functions.ts` for a partial range. Global submeshes and thin-instance cases can use mesh-level bounds instead of separate ranges.

For picking, `canIntersects(ray)` tests the submesh bounding box. `intersects(ray, positions, indices, ...)` branches by material fill mode:

- line-list fill modes use line segment intersection.
- triangle fill and triangle strip modes use triangle intersection.
- point list, line loop, line strip, and triangle fan return null in this path.
- triangle strips use step size 1 and skip `0xffffffff` restart markers.

For collisions, `SubMesh._trianglePlanes` caches plane equations. `AbstractMesh._collideForSubMesh` transforms the submesh vertices once per transform matrix and sends them with the index range into `Collider._collide`.

## Procedural Builders

`packages/dev/core/src/Meshes/meshBuilder.ts` is a re-export facade over builders in `packages/dev/core/src/Meshes/Builders`. The common pattern is:

1. `Create*VertexData(options)` produces arrays.
2. `Create*(name, options, scene)` creates a `Mesh` or a specialized mesh such as `GroundMesh`.
3. Side orientation is normalized by `Mesh._GetDefaultSideOrientation` where needed.
4. The generated `VertexData` is applied to the mesh with the requested `updatable` flag.

Examples:

- `packages/dev/core/src/Meshes/Builders/sphereBuilder.ts` creates a parametric ellipsoid grid, supports `arc`, `slice`, `dedupTopBottomIndices`, and passes arrays through `VertexData._ComputeSides`.
- `packages/dev/core/src/Meshes/Builders/boxBuilder.ts` builds per-face positions, normals, UVs, optional colors, optional wrapping, and side-orientation transforms.
- `packages/dev/core/src/Meshes/Builders/groundBuilder.ts` builds flat grid, tiled grid, and heightmap grid terrain.

Side orientation is centralized in `VertexData._ComputeSides` in `packages/dev/core/src/Meshes/mesh.vertexData.ts`:

- front side leaves indices and normals unchanged.
- back side flips triangle winding and negates normals.
- double side duplicates positions, reverses the duplicated triangle winding, negates duplicated normals, duplicates UVs, and remaps front/back UV rectangles.

`VertexData.ComputeNormals` is the shared normal generator. It resets normals, walks index triplets, computes face normals from two triangle edges, optionally records facet data, accumulates normals into vertices, then normalizes. Heightmap terrain and mesh facet-data paths both depend on this function.

## Ground and Heightmap Terrain

Terrain mesh generation lives in `packages/dev/core/src/Meshes/Builders/groundBuilder.ts`; terrain queries live in `packages/dev/core/src/Meshes/groundMesh.ts`.

`CreateGroundVertexData` builds a rectangular grid centered on the origin. It uses `width`, `height`, `subdivisions`, `subdivisionsX`, and `subdivisionsY`. Positions are laid out on X/Z with Y fixed at 0. Normals are `(0, 1, 0)`. UV V orientation uses `useOpenGLOrientationForUV` from `packages/dev/core/src/Compat/compatibilityOptions`.

`CreateGround` creates a `GroundMesh`, records subdivisions and local extents (`_minX`, `_maxX`, `_minZ`, `_maxZ`), applies the vertex data, and marks the mesh ready. `GroundMesh` is a `Mesh`; after creation it uses the same geometry, culling, picking, rendering, and collision systems as any other mesh.

`CreateTiledGroundVertexData` creates independent tile vertex blocks across `xmin`, `xmax`, `zmin`, and `zmax`. It applies per-tile precision and subdivisions. This is useful when material ranges or tile-local vertices matter more than vertex sharing.

`CreateGroundFromHeightMapVertexData` samples RGBA image data:

- It maps each grid vertex to an image pixel.
- It computes a gradient from RGB through `colorFilter`, defaulting to `(0.3, 0.59, 0.11)`.
- It maps the gradient into `[minHeight, maxHeight]`.
- If `minHeight > maxHeight`, it swaps them and inverts RGB before computing the gradient.
- It treats alpha below `alphaFilter` as hidden by assigning `minHeight - Epsilon`.
- It can fill an optional `heightBuffer`.
- It skips triangles that include hidden vertices.
- It computes normals after indices are final.

`CreateGroundFromHeightMap` accepts a URL or `{ data, width, height }`. For URL input, it calls `scene.addPendingData(ground)` before image loading and removes pending data after the geometry path finishes or errors. This is important because an unloaded heightmap ground has no submeshes yet.

`GroundMesh.getHeightAtCoordinates(x, z)` transforms the world X/Z point into mesh-local space, rejects points outside local ground extents, lazily builds `_heightQuads`, chooses the quad and one of its two triangle planes, solves Y from the plane equation, then transforms that Y back to world space. `getNormalAtCoordinatesToRef` uses the same quad selection and transforms the plane normal by the world matrix.

`GroundMesh.updateCoordinateHeights()` recomputes `_heightQuads` after geometry deformation. It does not itself update geometry buffers or bounding info. When terrain vertices change, callers must update vertex data and refresh bounds separately when culling, picking, or collisions need the new extents.

`GroundMesh.optimize(chunksCount, octreeBlocksSize)` sets subdivisions to the chunk count, calls `subdivide(chunksCount)`, and then calls `createOrUpdateSubmeshesOctree(octreeBlocksSize)` when the octree extension is present. This is a terrain-specific helper for submesh-level rendering, picking, and collision candidate reduction.

## Terrain Material Blending

`TerrainMaterial` is in `packages/dev/materials/src/terrain/terrainMaterial.ts`. Shader sources are:

- `packages/dev/materials/src/terrain/terrain.vertex.fx`
- `packages/dev/materials/src/terrain/terrain.fragment.fx`
- `packages/dev/materials/src/terrain/wgsl/terrain.vertex.fx`
- `packages/dev/materials/src/terrain/wgsl/terrain.fragment.fx`

It is a `PushMaterial` with:

- `mixTexture`
- `diffuseTexture1`, `diffuseTexture2`, `diffuseTexture3`
- optional `bumpTexture1`, `bumpTexture2`, `bumpTexture3`
- `diffuseColor`, `specularColor`, `specularPower`
- `disableLighting`
- `maxSimultaneousLights`

`isReadyForSubMesh(mesh, subMesh, useInstances)` checks texture readiness, sets defines, prepares misc/lights/frame attributes, builds the attribute list, adds bone and instance attributes, prepares uniforms and samplers, imports GLSL or WGSL shader modules, and creates the `terrain` effect.

The vertex shader selects UV1 or UV2 based on `vTextureInfos.x`, applies `textureMatrix`, supports bones, baked vertex animation, instances, vertex colors, clip planes, fog, shadows, and log depth. It is a regular mesh material path; no terrain-specific vertex structure is required beyond the attributes selected by defines.

The fragment shader samples `mixTexture` into `baseColor`. The RGB channels control the blend:

- diffuse 1 is multiplied by the red channel.
- diffuse 2 is mixed into that result by the green channel.
- diffuse 3 is mixed into that result by the blue channel.

When all three bump textures exist and bump mapping is enabled, `perturbNormal` samples each bump texture using the corresponding diffuse scale and blends bump colors through the same mix channels. Alpha testing code exists behind `ALPHATEST`, but `TerrainMaterial.needAlphaTesting()` returns false in the class.

Because the material depends on UVs and normals through material defines, terrain generation and terrain material are coupled by attributes, not by class type. A non-`GroundMesh` can use `TerrainMaterial` if it supplies compatible attributes and textures.

## Instances and Thin Instances

Classic instances are `InstancedMesh` objects in `packages/dev/core/src/Meshes/instancedMesh.ts`. `Mesh.createInstance` in `packages/dev/core/src/Meshes/mesh.ts` delegates through `_instancedMeshFactory`. The instance shares source geometry, material, light sources, skeleton, receive-shadows state, rendering group, and several source-mesh behaviors. It owns transform and bounding info.

The `InstancedMesh` constructor calls `source.addInstance(this)`, copies transform state from the source, creates or refreshes bounding info, and calls `_syncSubMeshes`. Submesh synchronization clones source submesh ranges for the instance. `InstancedMesh.getLOD(camera)` delegates to the source mesh with the instance bounding sphere.

Thin instances are prototype extensions in `packages/dev/core/src/Meshes/thinInstanceMesh.ts`. They are stored on the source mesh rather than as scene nodes. The main state is `_thinInstanceDataStorage` on `Mesh`, plus optional `_userThinInstanceBuffersStorage` for custom per-instance attributes.

Important thin-instance methods:

- `thinInstanceAdd(matrixOrMatrices, refresh)`
- `thinInstanceSetBuffer(kind, buffer, stride, staticBuffer)`
- `thinInstanceSetMatrixAt(index, matrix, refresh)`
- `thinInstanceSetAttributeAt(kind, index, value, refresh)`
- `thinInstanceBufferUpdated(kind)`
- `thinInstancePartialBufferUpdate(kind, dataOrLength, offset)`
- `thinInstanceGetWorldMatrices()`
- `thinInstanceRefreshBoundingInfo(forceRefreshParentInfo, applySkeleton, applyMorph)`

The special `"matrix"` buffer has stride 16 and is split into four instanced vertex buffers named `world0`, `world1`, `world2`, and `world3`. `"previousMatrix"` becomes `previousWorld0..3`. Custom attributes become instanced `VertexBuffer`s with the supplied stride. `VertexBuffer.ColorKind` is remapped to `VertexBuffer.ColorInstanceKind` for compatibility.

`thinInstanceSetBuffer("matrix", buffer, stride, staticBuffer)` disposes the previous matrix buffer, stores the CPU matrix data, sets `instancesCount`, creates the four world buffers, and refreshes aggregate bounds unless `doNotSyncBoundingInfo` is set. Passing null clears instances and refreshes normal mesh bounds.

`thinInstanceRefreshBoundingInfo` uses raw parent mesh bounds plus all thin-instance matrices. It stores raw mesh bounds in `rawBoundingInfo`, transforms each raw bounding vector by each thin-instance matrix, accumulates min/max, reconstructs mesh `BoundingInfo`, and updates world-space bounds. This makes thin-instance bounds conservative but can be expensive for large instance counts.

CPU picking handles thin instances only when `thinInstanceEnablePicking` is true. The path in `InternalPick` first checks aggregate mesh bounds, then loops thin matrices, combines each with the mesh world matrix, optionally prechecks raw bounds, and runs the regular mesh intersection path with `thinInstanceIndex` recorded on `PickingInfo`.

## LOD and Simplification

Manual LOD state is stored in `_internalMeshDataInfo._LODLevels` on `Mesh` and represented by `MeshLODLevel` in `packages/dev/core/src/Meshes/meshLODLevel.ts`.

`Mesh.addLODLevel(distanceOrScreenCoverage, mesh)` rejects a mesh already used as another LOD, creates a `MeshLODLevel`, stores it, sets the LOD mesh `_masterMesh`, and sorts the list. `Mesh.removeLODLevel` removes the level and clears the master reference.

`Mesh.getLOD(camera, boundingSphere?)` chooses either the source mesh or a registered LOD. The comparison value is either:

- camera distance to the bounding sphere center, or
- screen coverage when `mesh.useLODScreenCoverage` is true.

For screen coverage, source calculates an approximate projected mesh area from `radiusWorld`, `camera.minZ`, distance, and `camera.screenArea`, then compares coverage fraction. Screen coverage reverses sort direction.

If a selected LOD mesh is delay-loaded, `getLOD` starts or waits for loading and returns the source mesh for that frame. If selected, an LOD mesh receives `_preActivate()` and `_updateSubMeshesBoundingInfo(this.worldMatrixFromCache)`.

Scene selection calls LOD before active dispatch. `Scene._evaluateActiveMeshes` in `packages/dev/core/src/scene.ts` computes the world matrix, calls either `customLODSelector(mesh, activeCamera)` or `mesh.getLOD(activeCamera)`, stores the current LOD in a per-camera map, and then dispatches the selected mesh.

Generated LODs come from:

- `packages/dev/core/src/Meshes/meshSimplificationSceneComponent.ts`
- `packages/dev/core/src/Meshes/meshSimplification.ts`

`Mesh.prototype.simplify` enqueues a task on `scene.simplificationQueue`. `SimplificationQueue.runSimplification` creates the simplifier, runs each setting, and if `setting.distance !== undefined`, calls `task.mesh.addLODLevel(setting.distance, newMesh)`.

Review note: LOD affects active rendering selection. It does not automatically mean application picking or collision will use the simplified mesh unless the caller is explicitly operating on the LOD mesh or the scene path selected it.

## Morph Targets and Bounds

Morph target sources:

- `packages/dev/core/src/Morph/morphTarget.ts`
- `packages/dev/core/src/Morph/morphTargetManager.ts`
- `packages/dev/core/src/Meshes/mesh.ts`
- `packages/dev/core/src/Meshes/abstractMesh.ts`

`MorphTarget` stores optional positions, normals, tangents, UVs, UV2s, colors, and an `influence`. Changing `influence` notifies observers with a boolean indicating whether the active/inactive boundary changed. Data setters notify `_onDataLayoutChanged` when a target gains or loses a kind.

`MorphTargetManager` owns targets, active target lists, influence arrays, texture storage decisions, and data-layout support flags. `numInfluencers` and `influences` synchronize active targets when dirty. Texture mode is allowed only when texture storage is enabled, requested, platform-supported, and not disabled by engine caps. Attribute mode is capped by `MaxActiveMorphTargetsInVertexAttributeMode`.

`Mesh._syncGeometryWithMorphTargetManager` is the bridge into geometry. If there is no geometry, it returns. It marks submeshes as attributes dirty. If the manager has a vertex count, it verifies that target vertex count equals `mesh.getTotalVertices()`. If texture storage is active, it returns without writing extra vertex attributes. Otherwise it writes active target data into geometry under generated kinds such as:

- `position0`
- `normal0`
- `tangent0`
- `uv_0`
- `uv2_0`
- `color0`

When no active morph data exists, the method removes generated morph vertex buffers from geometry.

Bounds can include morph and skeleton output through `AbstractMesh._getData` in `packages/dev/core/src/Meshes/abstractMesh.ts`. When `refreshBoundingInfo` is called with options that set `applyMorph` or `applySkeleton`, `_getData` clones or uses cached data, applies morph, applies skeleton matrices when available, and returns the transformed positions for extent extraction.

GPU-assisted bounding exists in `packages/dev/core/src/Culling/Helper/boundingInfoHelper.ts`, with platform implementations in:

- `packages/dev/core/src/Culling/Helper/computeShaderBoundingHelper.ts`
- `packages/dev/core/src/Culling/Helper/transformFeedbackBoundingHelper.ts`
- `packages/dev/core/src/Culling/Helper/IBoundingInfoHelperPlatform.ts`

The helper selects compute shaders when supported, otherwise transform feedback, otherwise it throws. The source comment warns that GPU-assisted bounds can be slower for many meshes with few vertices and better for few meshes with many vertices.

## Bounding Info Invalidation

`BoundingInfo` in `packages/dev/core/src/Culling/boundingInfo.ts` owns a `BoundingBox` and `BoundingSphere`. It supports reconstruction, world update, frustum tests, point tests, precise box intersection, and collision broad phase.

`BoundingBox` in `packages/dev/core/src/Culling/boundingBox.ts` stores local vectors, world vectors, local/world min/max, local/world center, local/world extents, and three direction vectors extracted from the world matrix. `_update(world)` transforms all 8 local vectors when the world matrix is not identity, then recomputes world min/max and extents.

`BoundingSphere` in `packages/dev/core/src/Culling/boundingSphere.ts` reconstructs center and radius from local min/max. `_update(worldMatrix)` transforms the center and computes `radiusWorld` from the largest absolute component of transforming `(1, 1, 1)` as a normal. This is conservative under non-uniform scale.

The main invalidation paths are:

- `Geometry.setVerticesBuffer(position)` extracts local extents and rebuilds mesh bounds.
- `Geometry.updateVerticesData(position, data, updateExtends)` updates GPU data and, only when `updateExtends` is true, recomputes extents and refreshes submesh bounds.
- `AbstractMesh._afterComputeWorldMatrix` sets `_boundingInfoIsDirty` unless `doNotSyncBoundingInfo` is true.
- `AbstractMesh.getBoundingInfo()` lazily calls `_updateBoundingInfo` when dirty.
- `AbstractMesh._refreshBoundingInfo(data, bias)` reconstructs mesh bounds from extracted min/max and refreshes submeshes.
- `SubMesh.refreshBoundingInfo(data)` reconstructs submesh bounds from indexed position ranges.
- `thinInstanceRefreshBoundingInfo` reconstructs aggregate bounds from per-instance matrices.

Two sharp edges:

- `Mesh.updateMeshPositions` calls `updateVerticesData(VertexBuffer.PositionKind, positions, false, false)`, so extents are not recomputed by that helper. It recomputes normals if requested, but bounding extents require a separate refresh when positions move outside old bounds.
- `Geometry.updateVerticesDataDirectly` notifies updates but does not recompute bounding extents. It is a GPU write path, not a full spatial invalidation path.

`Geometry.useBoundingInfoFromGeometry` changes extent behavior. When true and class-level `_boundingInfo` exists, geometry uses that bounding info instead of extracting min/max from position data.

## Octree and Culling Flow

Default candidate providers in `packages/dev/core/src/scene.ts` are simple:

- `_getDefaultMeshCandidates()` returns `scene.meshes`.
- `_getDefaultSubMeshCandidates(mesh)` returns `mesh.subMeshes`.
- `setDefaultCandidateProviders()` wires active mesh, active submesh, picking submesh, and collision submesh candidates to those defaults.

`packages/dev/core/src/Culling/Octrees/octreeSceneComponent.ts` installs alternative providers when an octree is created:

- `getActiveMeshCandidates()` selects from `scene.selectionOctree` against `scene.frustumPlanes`.
- `getActiveSubMeshCandidates(mesh)` uses `mesh._submeshesOctree` when `mesh.useOctreeForRenderingSelection` is true.
- `getIntersectingSubMeshCandidates(mesh, localRay)` uses the submesh octree when `mesh.useOctreeForPicking` is true.
- `getCollidingSubMeshCandidates(mesh, collider)` uses the submesh octree when `mesh.useOctreeForCollisions` is true.

`Octree<T>` in `packages/dev/core/src/Culling/Octrees/octree.ts` stores blocks and `dynamicContent`. It supports `select(frustumPlanes)`, `intersects(sphereCenter, sphereRadius)`, and `intersectsRay(ray)`.

`OctreeBlock<T>` in `packages/dev/core/src/Culling/Octrees/octreeBlock.ts` stores entries until capacity is exceeded and depth allows subdivision. `_CreateBlocks` partitions the input world min/max into eight child blocks. Each child asks the creation function whether an entry belongs in the block.

Creation functions are in `Octree`:

- `CreationFuncForMeshes` adds enabled, non-blocked meshes whose bounding boxes intersect the block.
- `CreationFuncForSubMeshes` adds submeshes whose bounding boxes intersect the block.

The frame culling flow is in `Scene._evaluateActiveMeshes`:

1. Early exits for snapshot fast mode, frozen active meshes, or no active camera.
2. Reset active mesh/rendering/particle/skeleton/material target arrays.
3. Get mesh candidates from `getActiveMeshCandidates`.
4. Skip blocked meshes.
5. Add total vertex count before readiness filtering.
6. Skip not ready, disabled, or zero-scale meshes.
7. Compute world matrix.
8. Track action-manager intersection candidates.
9. Select LOD.
10. Skip null LOD.
11. Pre-activate mesh.
12. Check visibility, visibility scalar, layer mask, and frustum unless skipped or always-selected.
13. Push active mesh, activate LOD/mesh, and call `_activeMesh`.
14. `_activeMesh` prepares skeletons, gets submesh candidates, force-pushes when appropriate, and calls `_evaluateSubMesh`.
15. `_evaluateSubMesh` performs submesh frustum testing unless forced, runs stage hooks, gathers render target textures from materials, and dispatches to the rendering manager.

The culling strategy is on `AbstractMesh` and consumed by `BoundingInfo.isInFrustum`. The supported strategies are standard sphere-then-box, sphere-only, optimistic center inclusion, and optimistic center inclusion followed by sphere-only.

## Picking, Rays, and Intersection Testing

Ray code is split between:

- `packages/dev/core/src/Culling/ray.core.ts`
- `packages/dev/core/src/Culling/ray.ts`

`ray.ts` imports the core helpers and installs scene/camera prototype methods:

- `scene.createPickingRayToRef`
- `scene.createPickingRayInCameraSpace`
- `scene.pickWithBoundingInfo`
- `scene.pick`
- `scene.pickWithRay`
- `scene.multiPick`
- `scene.multiPickWithRay`

`Ray` supports:

- AABB slab test through `intersectsBoxMinMax`.
- bounding sphere test through `intersectsSphere`.
- triangle barycentric intersection through `intersectsTriangle`.
- plane intersection.
- segment intersection for line picking.
- unprojection from viewport coordinates through `update` and `unprojectRayToRef`.
- transformation through `Ray.TransformToRef`.

`intersectsBoxMinMax` intentionally does not account for ray length. It is a broad-phase box rejection method. `intersectsTriangle` does enforce ray length and rejects negative distances.

`CreatePickingRayToRef` converts screen coordinates into the active camera viewport, applies hardware scaling, and calls `Ray.update` with world, view, and projection matrices. `PickWithRay` instead inverts each mesh world matrix and transforms the caller-provided world ray into mesh-local space.

`AbstractMesh.intersects` expects a mesh-local ray. It:

1. Creates a `PickingInfo`.
2. Finds line/greased-line intersection threshold when applicable.
3. Gets mesh bounding info.
4. Rejects by bounding sphere or bounding box unless skipped.
5. Returns bounding-only hit if requested.
6. Builds the positions array through `_generatePointsArray`.
7. Gets submesh candidates from `scene.getIntersectingSubMeshCandidates(this, ray)`.
8. Checks whether any submesh material supports the intersection mode.
9. Optionally falls back to bounding hit when no submesh supports narrow-phase picking.
10. For each candidate, optionally checks submesh bounds and calls `subMesh.intersects`.
11. Converts the local hit back to world coordinates with `worldToUse`.
12. Fills distance, picked point, mesh, barycentric coordinates, face id, and submesh id.

`PickingInfo` in `packages/dev/core/src/Collisions/pickingInfo.ts` stores hit data and helper methods. `getNormal(useWorldCoordinates, useVerticesNormals)` can interpolate vertex normals or compute face normals. It also handles thin-instance matrices before mesh world transformation and flips the result to oppose the picking ray. `getTextureCoordinates(uvSet)` interpolates UVs from barycentric coordinates.

`PickingCustomization.internalPickerForMesh` in `packages/dev/core/src/Culling/ray.core.ts` can replace the default mesh picker. This is the source-level hook for custom broad/narrow-phase picking without replacing all scene APIs.

## GPU Picker

`GPUPicker` in `packages/dev/core/src/Collisions/gpuPicker.ts` performs ID-buffer picking through a render target. It returns `IGPUPickingInfo` or `IGPUMultiPickingInfo`, not `PickingInfo`. The GPU path identifies a mesh and optional thin instance index; it does not compute barycentric coordinates, picked point, face id, normal, or UVs.

Core state:

- `_AttributeName = "instanceMeshID"`
- `_MaxPickingId = 0x00ffffff`
- `_pickingTexture: RenderTargetTexture`
- `_idMap` from encoded color id to pickable mesh index
- `_thinIdMap` from encoded color id to `{ meshId, thinId }`
- `_meshUniqueIdToPickerId`
- `_pickingMaterialCache`
- `_meshMaterialMap`
- `_readbuffer`

`setPickingList` clears previous state and calls `addPickingList`. `addPickingList` creates or resizes the render target, installs scene before-render handling, maps meshes to picking materials, sets render-list entries, and assigns encoded ids.

For thin instances, `addPickingList` builds a `Float32Array` of ids and calls `thinInstanceSetBuffer("instanceMeshID", instanceIdData, 1)`. For classic instances, it creates an instanced `VertexBuffer` on the source mesh. Non-instanced meshes set `meshID` as a uniform during material bind.

`pickAsync`, `multiPickAsync`, and `boxPickAsync`:

1. Prevent concurrent picks with `_pickingInProgress`.
2. Convert CSS/screen coordinates by device pixel ratio.
3. Prepare a scissored picking render.
4. Wait for picking material variants to compile through `_waitForPickingMaterialsReadyAsync`.
5. Read pixels with `_readTexturePixelsAsync`.
6. Decode RGB id back to mesh or thin instance.
7. Optionally dispose resources.

The shader-readiness wait is important. The code explicitly polls every render-list mesh because one shader material can produce different effect variants for instances, thin instances, vertex colors, and related defines.

`GPUPicker` also has special Gaussian splatting handling through `GaussianSplattingGpuPickingMaterialPlugin`, but that path is separate from standard mesh geometry picking.

## Collision Coordinator and Collider

The built-in collision system is an ellipsoid-vs-triangle system. It is not the physics engine.

Collision state storage:

- `packages/dev/core/src/Collisions/meshCollisionData.ts`
- collision accessors and movement in `packages/dev/core/src/Meshes/abstractMesh.ts`
- coordinator in `packages/dev/core/src/Collisions/collisionCoordinator.ts`
- narrow phase in `packages/dev/core/src/Collisions/collider.ts`

Key public mesh fields and properties:

- `ellipsoid`
- `ellipsoidOffset`
- `collisionMask`
- `collisionGroup`
- `collisionResponse`
- `surroundingMeshes`
- `checkCollisions`
- `collisionRetryCount`
- `moveWithCollisions(displacement, slideOnCollide)`

Mask logic in `_collideWithWorld` uses `(collisionMask & mesh.collisionGroup) !== 0`. `surroundingMeshes` narrows the candidate list for a moving mesh; if it is null, all `scene.meshes` are scanned.

`DefaultCollisionCoordinator.getNewPosition` divides position and displacement by collider radius, clears previous collision state, stores initial scaled velocity/position, and calls `_collideWithWorld`. The returned final position is multiplied by the radius before calling the mesh callback.

`Collider._initialize` stores scaled velocity, normalized velocity, scaled world-space base point, world velocity, world velocity length, epsilon, and resets `collisionFound`.

`Collider._canDoCollision` is the broad phase used by `BoundingInfo._checkCollision`. It rejects when the moving ellipsoid cannot reach the mesh bounding sphere or when an axis-aligned box/sphere test against the expanded travel sphere fails.

`AbstractMesh._checkCollision` performs mesh bounding rejection, builds a matrix that scales mesh world space into ellipsoid space, and calls `_processCollisionsForSubMeshes`. The scene candidate provider may return all submeshes or octree-filtered submeshes. Each candidate runs submesh bounding rejection when there is more than one candidate.

`Collider._collide` iterates triangles in indexed, unindexed, and triangle-strip layouts. It handles handedness inversion and strip winding. `_testTriangle` computes or reuses a triangle plane, applies front-facing rules, tests plane intersection, then tests embedded plane, vertices, and edges for the earliest valid hit.

`Collider._getResponse` handles final response. With `slideOnCollide === false`, it moves to just before the collision and zeros velocity in the coordinator. With sliding enabled, it moves to the collision point, offsets by epsilon, computes a slide plane from the intersection point, and replaces velocity with the remaining slide vector.

If `hostMesh.collisionResponse` is false, `_testTriangle` can set `collidedMesh` without setting `collisionFound`. That allows trigger-like collision events without positional response.

## Spatial Scale and Geospatial Implications

The engine source has two relevant large-scale mechanisms in this area:

- geospatial conversion helpers in `packages/dev/core/src/Maths/math.geospatial.ts` and `packages/dev/core/src/Maths/math.geospatial.functions.ts`
- distant picking support in `packages/dev/core/src/Culling/ray.core.ts`

`math.geospatial.functions.ts` defines `Wgs84Ellipsoid`, `LatLonFromDegreesToRef`, `LatLonToNormalToRef`, and `EcefFromLatLonAltToRef`. These helpers can produce Earth-centered coordinates with values around millions of meters. That scale is useful for data import and geospatial anchoring, but it stresses regular world-matrix math, bounds, and picking if used directly as scene coordinates.

`Ray.update(..., enableDistantPicking)` documents the source-level mitigation for picking precision. Instead of unprojecting through a large world matrix, it unprojects with identity world space and then transforms the ray by the inverse world matrix. The source notes this is slower because it uses two matrix inversions instead of one, but preserves precision for large transforms. The flag is exposed per mesh as `AbstractMesh.enableDistantPicking`.

`PerformanceConfigurator.SetMatrixPrecision` in `packages/dev/core/src/Engines/performanceConfigurator.ts` can switch matrix backing storage between `Float32Array` and JavaScript arrays through `MatrixUse64Bits`. This changes matrix storage precision, but it does not change GPU vertex precision, index limits, spatial data structure extents, or shader arithmetic. Review large-world changes as full pipeline changes, not only math-class changes.

Large-world review implications:

- Prefer local origins for renderable geometry and use higher-level transforms or application origin rebasing for global positioning.
- Keep terrain chunks spatially bounded so bounding boxes, octree blocks, and frustum planes remain numerically stable.
- Use `enableDistantPicking` for meshes with very large position or scale when CPU picking must remain accurate.
- Do not assume geospatial ECEF coordinates can be uploaded as ordinary mesh positions without precision loss in GPU and shader paths.
- Rebuild selection octrees after world extents or chunk placement changes; octree blocks are built from the provided min/max at update time.
- Watch collision ellipsoid scaling with large positions. Collision broad phase and triangle transforms use world matrices and vector distances.

## Reflection Probes and Spatial Content

Reflection probes are not geometry containers, but they are spatial render participants. Source is `packages/dev/core/src/Probes/reflectionProbe.ts`.

`ReflectionProbe` owns a cube `RenderTargetTexture`, stores `position`, optional `_attachedMesh`, per-face view/projection matrices, and registers itself in `scene.reflectionProbes`. `attachToMesh(mesh)` makes the probe copy the mesh absolute position before each face render.

On each cube face, the probe chooses a face direction, updates its target, builds a look-at matrix using left-handed or right-handed scene conventions, builds a 90-degree perspective matrix from the active camera near/far range, calls `scene.setTransformMatrix`, and sets `scene._forcedViewPosition`. After unbind, it restores scene UBO and transform matrix state.

For terrain and large worlds, probe render lists and attachment positions deserve review. A probe rendering an unbounded world or following a large-coordinate mesh inherits the same culling, precision, and render-target cost concerns as the main camera path.

## Hot Paths

- `Geometry.setVerticesBuffer(VertexBuffer.PositionKind, ...)`: extent extraction, bounding rebuild, global submesh creation, world-matrix computation, instance synchronization.
- `Geometry.updateVerticesData` with position updates and `updateExtends = true`: extent extraction and submesh bounding refresh.
- `Scene._evaluateActiveMeshes`: per-frame mesh candidate iteration, readiness checks, world matrices, LOD, mesh culling, submesh dispatch.
- `SubMesh.isInFrustum` and `BoundingInfo.isInFrustum`: repeated for visible multi-submesh meshes unless force-pushed.
- `AbstractMesh.intersects`: mesh bounds, point-array generation, submesh candidate iteration, triangle tests.
- `InternalPick` with thin instances enabled: per-instance matrix combination plus mesh picking.
- `GPUPicker.pickAsync`: render target render, shader variant readiness polling, pixel readback.
- `DefaultCollisionCoordinator._collideWithWorld`: candidate mesh scan and recursive collision retries.
- `Collider._collide`: triangle iteration and plane/edge/vertex tests.
- `thinInstanceRefreshBoundingInfo`: transforms all raw bounding vectors by all thin-instance matrices.
- `GroundMesh.getHeightAtCoordinates` before `_heightQuads` are initialized or after coordinate heights are recomputed.
- `VertexData.ComputeNormals`: every triangle contributes to normal accumulation; terrain heightmap and facet-data paths depend on it.

## Memory and Buffer Ownership

- `Geometry` can be shared by multiple meshes. Mutating geometry mutates all users unless `Mesh.makeGeometryUnique` is used.
- `Geometry.getVerticesData(kind, copyWhenShared, forceCopy)` can copy when geometry is shared. Review callers that mutate returned arrays.
- `Geometry.getIndices(copyWhenShared, forceCopy)` follows the same shared-copy rule for indices.
- `Buffer` may hold CPU data or only a native `DataBuffer`. Partial direct updates clear CPU data when the wrapper cannot cheaply keep it coherent.
- Static buffers are not updated by `Buffer.create(data)` after native creation. Dynamic/updatable buffers are updated.
- `VertexBuffer.dispose()` disposes the wrapper buffer only when `_ownsBuffer` is true.
- `DataBuffer.references` protects native buffers shared by multiple buffer views.
- `Geometry.removeVerticesData(kind)` disposes the old vertex buffer and clears VAOs.
- `Geometry.setIndices` releases the old index buffer before creating a new one.
- Thin-instance custom buffers are real vertex buffers on the mesh geometry. Registering/removing custom attributes affects the mesh vertex buffer set and attribute dirty state.
- `GPUPicker` temporarily adds `instanceMeshID` buffers for instances and thin instances; `clearPickingList` removes them.
- `rawBoundingInfo` on thin-instanced meshes preserves non-instance bounds so aggregate bounds can be rebuilt.
- Morph attribute mode writes extra generated vertex buffers into `Geometry`; texture mode does not.

## Extension Points

- Add procedural mesh families by following `packages/dev/core/src/Meshes/Builders/*Builder.ts`: produce `VertexData`, normalize side orientation, apply to a `Mesh`, and register deprecated static shims only if compatibility requires it.
- Add terrain query behavior on `GroundMesh` only when it depends on grid topology. General mesh deformation should remain on `Mesh`, `VertexData`, or builders.
- Add material-level terrain behavior in `packages/dev/materials/src/terrain/terrainMaterial.ts` and matching GLSL/WGSL shaders. Keep attribute requirements expressed through material defines.
- Add spatial broad-phase behavior by replacing scene candidate providers, as `OctreeSceneComponent` does, rather than adding ad hoc scans inside render/pick/collision loops.
- Add custom picking through `PickingCustomization.internalPickerForMesh` when mesh-specific picking must bypass the default CPU triangle path.
- Use `trianglePredicate` to filter faces without replacing the whole picking pipeline.
- Use `BoundingInfoHelper` for GPU-assisted bounds only after checking workload shape and platform support.
- Use `Mesh.simplify` and `SimplificationQueue` when generated LODs should integrate with existing LOD selection.
- Extend collision behavior carefully: the built-in coordinator is tightly coupled to ellipsoid scaling and `Collider` internals.
- Use reflection probe render lists to bound probe cost instead of assuming probes should render all scene content.

## Failure Modes

- Position data is updated with `updateExtends = false`, leaving culling, picking broad phase, or collision broad phase stale.
- Direct GPU buffer updates make CPU vertex data unavailable for later extraction, bounds, picking, or clone paths.
- Shared `Geometry` is mutated when the intended change was per mesh.
- Submesh index ranges are not updated after index-buffer length or ordering changes.
- `materialIndex` no longer matches a `MultiMaterial` sub-material after material reordering.
- `GroundMesh.updateCoordinateHeights()` is called after deformation, but mesh bounds are not refreshed.
- Heightmap alpha filtering removes triangles unexpectedly because any hidden vertex suppresses the affected triangle.
- Terrain material is used on a mesh without the UV set selected by `mixTexture.coordinatesIndex`.
- Thin-instance bounds are stale after matrix buffer mutation without `thinInstanceBufferUpdated` and `thinInstanceRefreshBoundingInfo`.
- Thin-instance picking is expected but `thinInstanceEnablePicking` is false.
- `GPUPicker` result is treated as if it had CPU `PickingInfo` fields such as barycentric coordinates or face id.
- Collision trigger meshes set `collisionResponse = false`, and reviewers expect movement response rather than events only.
- `surroundingMeshes` is an empty array, so `moveWithCollisions` tests against no meshes.
- Octree selection is used after large scene extents change without rebuilding the octree.
- Large ECEF-like coordinates are used directly as mesh positions, causing matrix, ray, bound, or shader precision issues.
- LOD meshes have different bounds/submeshes/material assumptions from the source mesh and only fail when selected.
- Morph target vertex count does not match mesh vertex count; `Mesh._syncGeometryWithMorphTargetManager` logs an error and clears the manager.

## Code Review Checklist

- Does the change identify whether it mutates `VertexData`, `Mesh`, `Geometry`, `Buffer`, or `VertexBuffer` ownership?
- If geometry is shared, is the mutation intended for every user? If not, is `makeGeometryUnique` used before mutation?
- For position changes, are mesh and submesh bounds refreshed when extents can change?
- Are CPU data expectations valid after direct or partial GPU buffer updates?
- Are index count and submesh ranges still coherent?
- Are material ranges and `MultiMaterial` indices preserved?
- Does a new builder apply side orientation through `VertexData._ComputeSides` where existing builders do?
- Does terrain deformation update both coordinate-height caches and spatial bounds?
- Does a heightmap path handle async scene pending data and error cleanup?
- Does terrain material code update both GLSL and WGSL shaders when shader behavior changes?
- Are instance and thin-instance paths considered separately?
- Are thin-instance matrix buffers, custom attributes, bounds, and picking flags updated together?
- Does LOD selection preserve bounds, material readiness, and submesh assumptions?
- Do morph target changes handle texture-storage mode and attribute mode?
- Are octree providers rebuilt or invalidated when world extents, mesh bounds, or submesh layout changes?
- Does picking code avoid unbounded full-scene scans on pointer-move paths?
- Does custom picking preserve `fastCheck`, `trianglePredicate`, thin-instance index, and world/local ray semantics?
- Does GPU picking cleanup remove temporary instance attributes and render targets?
- Does collision code respect `collisionMask`, `collisionGroup`, `collisionResponse`, `surroundingMeshes`, and retry limits?
- For large-world work, is there an explicit origin/precision strategy beyond toggling matrix precision?
- Are reflection probe render lists bounded and attachment positions numerically reasonable?

## Source Files to Read First

Geometry and mesh ownership:

- `packages/dev/core/src/Meshes/mesh.ts`
- `packages/dev/core/src/Meshes/abstractMesh.ts`
- `packages/dev/core/src/Meshes/geometry.ts`
- `packages/dev/core/src/Meshes/mesh.vertexData.ts`
- `packages/dev/core/src/Meshes/subMesh.ts`
- `packages/dev/core/src/Buffers/buffer.ts`
- `packages/dev/core/src/Buffers/dataBuffer.ts`

Builders and terrain:

- `packages/dev/core/src/Meshes/meshBuilder.ts`
- `packages/dev/core/src/Meshes/Builders/groundBuilder.ts`
- `packages/dev/core/src/Meshes/Builders/boxBuilder.ts`
- `packages/dev/core/src/Meshes/Builders/sphereBuilder.ts`
- `packages/dev/core/src/Meshes/groundMesh.ts`
- `packages/dev/materials/src/terrain/terrainMaterial.ts`
- `packages/dev/materials/src/terrain/terrain.vertex.fx`
- `packages/dev/materials/src/terrain/terrain.fragment.fx`
- `packages/dev/materials/src/terrain/wgsl/terrain.vertex.fx`
- `packages/dev/materials/src/terrain/wgsl/terrain.fragment.fx`

Instances, LOD, and morph:

- `packages/dev/core/src/Meshes/instancedMesh.ts`
- `packages/dev/core/src/Meshes/thinInstanceMesh.ts`
- `packages/dev/core/src/Meshes/meshLODLevel.ts`
- `packages/dev/core/src/Meshes/meshSimplification.ts`
- `packages/dev/core/src/Meshes/meshSimplificationSceneComponent.ts`
- `packages/dev/core/src/Morph/morphTarget.ts`
- `packages/dev/core/src/Morph/morphTargetManager.ts`

Culling, picking, and collisions:

- `packages/dev/core/src/scene.ts`
- `packages/dev/core/src/Culling/boundingInfo.ts`
- `packages/dev/core/src/Culling/boundingBox.ts`
- `packages/dev/core/src/Culling/boundingSphere.ts`
- `packages/dev/core/src/Culling/ray.core.ts`
- `packages/dev/core/src/Culling/ray.ts`
- `packages/dev/core/src/Culling/Octrees/octree.ts`
- `packages/dev/core/src/Culling/Octrees/octreeBlock.ts`
- `packages/dev/core/src/Culling/Octrees/octreeSceneComponent.ts`
- `packages/dev/core/src/Collisions/pickingInfo.ts`
- `packages/dev/core/src/Collisions/intersectionInfo.ts`
- `packages/dev/core/src/Collisions/gpuPicker.ts`
- `packages/dev/core/src/Collisions/collisionCoordinator.ts`
- `packages/dev/core/src/Collisions/collider.ts`
- `packages/dev/core/src/Collisions/meshCollisionData.ts`

Math, helpers, probes, and scale:

- `packages/dev/core/src/Maths/math.functions.ts`
- `packages/dev/core/src/Maths/math.frustum.ts`
- `packages/dev/core/src/Maths/math.plane.ts`
- `packages/dev/core/src/Maths/math.vector.ts`
- `packages/dev/core/src/Maths/math.geospatial.ts`
- `packages/dev/core/src/Maths/math.geospatial.functions.ts`
- `packages/dev/core/src/Engines/performanceConfigurator.ts`
- `packages/dev/core/src/Culling/Helper/boundingInfoHelper.ts`
- `packages/dev/core/src/Culling/Helper/computeShaderBoundingHelper.ts`
- `packages/dev/core/src/Culling/Helper/transformFeedbackBoundingHelper.ts`
- `packages/dev/core/src/Culling/Helper/IBoundingInfoHelperPlatform.ts`
- `packages/dev/core/src/Probes/reflectionProbe.ts`
