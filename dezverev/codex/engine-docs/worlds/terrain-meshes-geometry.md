## Table of Contents
- [Terrain, Meshes, and Geometry](#terrain-meshes-and-geometry)
- [Core Source Map](#core-source-map)
- [Mesh, Geometry, VertexData, and SubMesh](#mesh-geometry-vertexdata-and-submesh)
- [Buffers and Vertex Kinds](#buffers-and-vertex-kinds)
- [Procedural Builders](#procedural-builders)
- [Ground and Heightmap Terrain](#ground-and-heightmap-terrain)
- [Terrain Material](#terrain-material)
- [Instances and Thin Instances](#instances-and-thin-instances)
- [LOD and Simplification](#lod-and-simplification)
- [Morph Targets and Bounds](#morph-targets-and-bounds)
- [Reflection Probes](#reflection-probes)

# Terrain, Meshes, and Geometry

This note follows the local source that turns mesh-like world content into vertex buffers, submeshes, terrain grids, heightmap terrain, terrain shading, instances, and LODs. It is source-oriented: paths are repository-local and behavior is described from the code, not from external documentation.

## Core Source Map

| Area | Important local source paths |
| --- | --- |
| Mesh ownership and rendering | `packages/dev/core/src/Meshes/mesh.ts`, `packages/dev/core/src/Meshes/abstractMesh.ts` |
| Geometry storage | `packages/dev/core/src/Meshes/geometry.ts` |
| Vertex payloads and static geometry helpers | `packages/dev/core/src/Meshes/mesh.vertexData.ts`, `packages/dev/core/src/Meshes/mesh.vertexData.functions.ts` |
| Submesh ranges | `packages/dev/core/src/Meshes/subMesh.ts` |
| Builder entry point | `packages/dev/core/src/Meshes/meshBuilder.ts` |
| Builder implementations | `packages/dev/core/src/Meshes/Builders/*.ts` |
| Ground terrain | `packages/dev/core/src/Meshes/Builders/groundBuilder.ts`, `packages/dev/core/src/Meshes/groundMesh.ts` |
| Terrain material | `packages/dev/materials/src/terrain/terrainMaterial.ts`, `packages/dev/materials/src/terrain/terrain.vertex.fx`, `packages/dev/materials/src/terrain/terrain.fragment.fx`, `packages/dev/materials/src/terrain/wgsl/terrain.vertex.fx`, `packages/dev/materials/src/terrain/wgsl/terrain.fragment.fx` |
| Buffers | `packages/dev/core/src/Buffers/buffer.ts`, `packages/dev/core/src/Buffers/dataBuffer.ts`, `packages/dev/core/src/Meshes/buffer.ts` |
| Instances | `packages/dev/core/src/Meshes/instancedMesh.ts`, `packages/dev/core/src/Meshes/thinInstanceMesh.ts` |
| LOD and simplification | `packages/dev/core/src/Meshes/meshLODLevel.ts`, `packages/dev/core/src/Meshes/meshSimplification.ts`, `packages/dev/core/src/Meshes/meshSimplificationSceneComponent.ts` |
| Morph targets | `packages/dev/core/src/Morph/morphTarget.ts`, `packages/dev/core/src/Morph/morphTargetManager.ts` |
| Probes | `packages/dev/core/src/Probes/reflectionProbe.ts` |

## Mesh, Geometry, VertexData, and SubMesh

`Mesh` in `packages/dev/core/src/Meshes/mesh.ts` is the concrete renderable geometry node. It inherits transform, visibility, culling, picking, collision, and bounding behavior from `AbstractMesh` in `packages/dev/core/src/Meshes/abstractMesh.ts`, then adds real geometry ownership through its `_geometry: Nullable<Geometry>` field.

The main relationship is:

| Type | Source path | Role |
| --- | --- | --- |
| `Mesh` | `packages/dev/core/src/Meshes/mesh.ts` | Scene node that can own or share a `Geometry`, create instances, render submeshes, and manage LODs. |
| `Geometry` | `packages/dev/core/src/Meshes/geometry.ts` | Stores vertex buffers, indices, CPU-side cached data, GPU buffers, and the list of meshes using it. |
| `VertexData` | `packages/dev/core/src/Meshes/mesh.vertexData.ts` | Plain geometry payload: positions, normals, tangents, UV sets, colors, skinning arrays, indices, and optional material range info. |
| `SubMesh` | `packages/dev/core/src/Meshes/subMesh.ts` | A contiguous vertex/index range with its own material index, effect cache, bounding info, ray tests, and collision cache. |

`Mesh.setVerticesData(kind, data, updatable, stride)` creates a `Geometry` if the mesh has none, wraps the provided data in `VertexData`, and applies it. If a geometry already exists, it forwards the write to `Geometry.setVerticesData`. `Mesh.setIndices` follows the same pattern for index data. Updating existing data uses `Mesh.updateVerticesData`, which forwards to `Geometry.updateVerticesData` unless `makeItUnique` is set. With `makeItUnique`, `Mesh.makeGeometryUnique()` clones shared geometry before applying the update.

`Geometry` is the reusable storage layer. Its constructor can take a `VertexData` and an optional mesh. `Geometry.applyToMesh(mesh)` releases the mesh from any previous geometry, pushes the geometry into the scene, adds the mesh to `geometry.meshes`, then applies buffers and indices if ready. When a position buffer is set, `Geometry.setVerticesBuffer` updates total vertex count, recomputes local min/max extents, builds mesh `BoundingInfo`, creates or validates a global submesh, recomputes the world matrix, and synchronizes instances.

`VertexData.applyToMesh` and `VertexData.applyToGeometry` are thin dispatchers. The internal apply path writes each non-null attribute under the correct `VertexBuffer.*Kind`, writes indices if present, and can recreate mesh submeshes from `materialInfos`. `VertexData.ExtractFromMesh` and `VertexData.ExtractFromGeometry` reconstruct a portable `VertexData` object from the live buffers and index array.

`SubMesh` describes which part of the geometry draws or intersects. Its constructor takes `materialIndex`, `verticesStart`, `verticesCount`, `indexStart`, and `indexCount`, and normally appends itself to `mesh.subMeshes`. `SubMesh.CreateFromIndices` scans a range of indices to infer the min and max referenced vertex, then constructs a submesh range. `SubMesh.getMaterial()` resolves a regular material or a `MultiMaterial` sub-material by `materialIndex`.

## Buffers and Vertex Kinds

The buffer layer is in `packages/dev/core/src/Buffers/buffer.ts`.

`Buffer` wraps a GPU `DataBuffer` and optional CPU data. It can create static or dynamic vertex buffers, update full data, update ranges directly, create typed `VertexBuffer` views, and manage native buffer references.

`VertexBuffer` describes one attribute stream over a `Buffer` or `DataBuffer`: kind, component size, type, byte stride, byte offset, normalized flag, instancing flag, and instance divisor. It also exposes `getFloatData(totalVertices, forceCopy)` for operations that need CPU-readable float arrays such as bounds, picking, extraction, or cloning.

Important vertex kinds come from `VertexBuffer` in `packages/dev/core/src/Buffers/buffer.ts`:

| Kind | Default stride | Typical use |
| --- | ---: | --- |
| `VertexBuffer.PositionKind` | 3 | Required by meshes, bounds, ray tests, terrain, and most builders. |
| `VertexBuffer.NormalKind` | 3 | Lighting, terrain normals, picking normals, morph normals. |
| `VertexBuffer.TangentKind` | 4 | Tangent-space materials and morph tangents. |
| `VertexBuffer.UVKind` through `UV6Kind` | 2 | Texture coordinates. Terrain material can use UV1 or UV2 through texture coordinate index. |
| `VertexBuffer.ColorKind` | 4 or 3 | Vertex color path; `VertexData` expands 3-component colors when extracting. |
| `VertexBuffer.ColorInstanceKind` | 4 | Instance or thin-instance color data. |
| `VertexBuffer.MatricesIndices*` and `MatricesWeights*` | 4 | Skinning data. |

`packages/dev/core/src/Meshes/buffer.ts` re-exports `VertexBuffer` and `Buffer` for backwards compatibility.

## Procedural Builders

`packages/dev/core/src/Meshes/meshBuilder.ts` exposes the `MeshBuilder` object. It imports and re-exports builder functions from `packages/dev/core/src/Meshes/Builders`, including:

- `CreateBox`, `CreateTiledBox`
- `CreateSphere`, `CreateIcoSphere`, `CreatePolyhedron`
- `CreateCylinder`, `CreateCapsule`
- `CreateTorus`, `CreateTorusKnot`
- `CreatePlane`, `CreateTiledPlane`
- `CreateGround`, `CreateTiledGround`, `CreateGroundFromHeightMap`
- `CreateRibbon`, `CreateTube`, `CreateLathe`, `ExtrudeShape`, `ExtrudeShapeCustom`
- `CreatePolygon`, `ExtrudePolygon`
- `CreateLines`, `CreateLineSystem`, `CreateDashedLines`
- `CreateDecal`, `CreateGeodesic`, `CreateGoldberg`, `CreateText`

The common builder pattern is visible in `packages/dev/core/src/Meshes/Builders/sphereBuilder.ts` and `packages/dev/core/src/Meshes/Builders/boxBuilder.ts`: a `Create*VertexData` function builds arrays for `positions`, `normals`, `uvs`, `indices`, and sometimes colors or custom side data; then `Create*` creates a `Mesh` or specialized mesh, stores the original side orientation when relevant, and calls `vertexData.applyToMesh(mesh, options.updatable)`.

Side orientation is handled at the `VertexData` layer. `VertexData._ComputeSides` in `packages/dev/core/src/Meshes/mesh.vertexData.ts` can leave front-side data unchanged, reverse winding and normals for back-side data, or duplicate positions/indices/normals/UVs for double-sided data.

`VertexData.ComputeNormals` in `packages/dev/core/src/Meshes/mesh.vertexData.ts` is the shared normal generator. It walks triangle index triplets, accumulates face normals into vertex normal slots, and normalizes at the end. Builders that deform a grid, such as heightmap terrain, use this after setting final positions.

## Ground and Heightmap Terrain

Terrain mesh creation is concentrated in `packages/dev/core/src/Meshes/Builders/groundBuilder.ts` and `packages/dev/core/src/Meshes/groundMesh.ts`.

`CreateGroundVertexData(options)` builds a rectangular XZ grid centered around the origin. The grid uses `width`, `height`, `subdivisions`, `subdivisionsX`, and `subdivisionsY`. It emits flat Y=0 positions, up normals, UVs, and two triangles per grid cell.

`CreateGround(name, options, scene)` creates a `GroundMesh`, records subdivisions and extents (`_subdivisionsX`, `_subdivisionsY`, `_width`, `_height`, `_minX`, `_maxX`, `_minZ`, `_maxZ`), applies the generated `VertexData`, and marks the mesh ready.

`CreateTiledGroundVertexData(options)` creates independent tiles across the requested X/Z bounds. It does not create a `GroundMesh`; `CreateTiledGround` returns a plain `Mesh`. The tile builder is useful when each tile needs material ranges or independent vertices rather than a single shared grid.

`CreateGroundFromHeightMapVertexData(options)` samples an RGBA image buffer into a terrain grid. The source path is `packages/dev/core/src/Meshes/Builders/groundBuilder.ts`. For each grid vertex, it:

- maps the X/Z coordinate into image pixel coordinates;
- computes a grayscale gradient from `r * filter.r + g * filter.g + b * filter.b`;
- maps the gradient into `[minHeight, maxHeight]`;
- optionally inverts when `minHeight > maxHeight`;
- treats alpha below `alphaFilter` as hidden by assigning `minHeight - Epsilon`;
- optionally writes the generated height into `heightBuffer`;
- skips triangles whose vertices were hidden by the alpha rule;
- computes normals from the final indices and positions.

`CreateGroundFromHeightMap` accepts either a URL or an object with `{ data, width, height }`. When a URL is used, it adds the ground mesh as pending scene data before loading the image so scene readiness waits until geometry exists. When raw data is supplied, it creates the geometry synchronously through the same `onBufferLoaded` path.

`GroundMesh` in `packages/dev/core/src/Meshes/groundMesh.ts` adds terrain-specific queries:

- `getHeightAtCoordinates(x, z)` transforms a world X/Z point into mesh-local space, finds the grid quad, solves the selected triangle plane, then transforms the height back to world Y.
- `getNormalAtCoordinates` and `getNormalAtCoordinatesToRef` use the same quad lookup and triangle plane normal.
- `updateCoordinateHeights()` recomputes cached triangle planes after vertex data changes.
- `optimize(chunksCount, octreeBlocksSize)` calls `subdivide(chunksCount)` and, if the octree component is available, calls `createOrUpdateSubmeshesOctree(octreeBlocksSize)`.

The height lookup cache is `_heightQuads`, an array of per-cell records containing the separating 2D diagonal line and two 3D plane equations. It is built lazily by `_initHeightQuads()` and `_computeHeightQuads()`.

## Terrain Material

`TerrainMaterial` lives in `packages/dev/materials/src/terrain/terrainMaterial.ts`. It is a `PushMaterial` that blends three diffuse textures using a mix texture. The related shader sources are:

- `packages/dev/materials/src/terrain/terrain.vertex.fx`
- `packages/dev/materials/src/terrain/terrain.fragment.fx`
- `packages/dev/materials/src/terrain/wgsl/terrain.vertex.fx`
- `packages/dev/materials/src/terrain/wgsl/terrain.fragment.fx`

The material exposes:

- `mixTexture`, sampled as `textureSampler`;
- `diffuseTexture1`, `diffuseTexture2`, `diffuseTexture3`;
- optional `bumpTexture1`, `bumpTexture2`, `bumpTexture3`;
- `diffuseColor`, `specularColor`, `specularPower`;
- `disableLighting` and `maxSimultaneousLights`.

`isReadyForSubMesh(mesh, subMesh, useInstances)` checks texture readiness, prepares material defines, chooses attributes, adds bone and instance attributes, sets fallbacks, imports GLSL or WGSL shader modules on first use, and creates the `terrain` effect for the submesh.

`bindForSubMesh(world, mesh, subMesh)` binds world/view/projection matrices, bones, textures, texture transforms, clip planes, point size, log depth, lighting, fog, and final material colors. The GLSL fragment shader samples `mixTexture` into `baseColor`, uses its RGB channels to weight the three diffuse textures, and optionally combines bump maps in the same channel-weighted way.

This material is not tied to `GroundMesh` by type. It only needs the mesh to provide positions and usable UVs. Ground and heightmap builders emit UVs, so they are natural inputs.

## Instances and Thin Instances

Classic instances are represented by `InstancedMesh` in `packages/dev/core/src/Meshes/instancedMesh.ts`.

`Mesh.createInstance(name)` creates an `InstancedMesh` through the `_instancedMeshFactory`. An `InstancedMesh` shares source geometry, material, skeleton, visibility, receive-shadows state, and rendering group with its source mesh. It has its own transform and bounding info. It syncs submeshes from the source via `_syncSubMeshes()`.

When active, an instance registers itself with the current LOD mesh for instanced rendering unless determinant sign differences require it to act as a regular mesh. `InstancedMesh.getLOD(camera)` delegates LOD selection to the source mesh, passing the instance bounding sphere.

Thin instances are implemented as prototype extensions in `packages/dev/core/src/Meshes/thinInstanceMesh.ts`. They are lighter than `InstancedMesh`: the mesh keeps typed arrays and GPU buffers for per-instance matrices and optional custom attributes.

Important thin-instance APIs:

- `thinInstanceAdd(matrixOrMatrices, refresh)`
- `thinInstanceAddSelf(refresh)`
- `thinInstanceSetBuffer(kind, buffer, stride, staticBuffer)`
- `thinInstanceRegisterAttribute(kind, stride)`
- `thinInstanceSetMatrixAt(index, matrix, refresh)`
- `thinInstanceSetAttributeAt(kind, index, value, refresh)`
- `thinInstanceBufferUpdated(kind)`
- `thinInstancePartialBufferUpdate(kind, dataOrLength, offset)`
- `thinInstanceGetWorldMatrices()`
- `thinInstanceRefreshBoundingInfo(forceRefreshParentInfo, applySkeleton, applyMorph)`
- `thinInstanceEnablePicking`

Thin instance matrices are stored under the special `"matrix"` kind. A matrix buffer becomes four instanced vertex buffers named `world0` through `world3`. Custom attributes become instanced `VertexBuffer`s with the requested kind and stride. `thinInstanceRefreshBoundingInfo` expands the parent mesh bounding box by transforming all raw bounding vectors by each thin-instance matrix, then reconstructing the mesh bounds.

## LOD and Simplification

Manual LOD is implemented by `Mesh` and `MeshLODLevel`.

`MeshLODLevel` is a small record in `packages/dev/core/src/Meshes/meshLODLevel.ts` with `distanceOrScreenCoverage` and an optional mesh. `Mesh.addLODLevel(distanceOrScreenCoverage, mesh)` stores levels on `_internalMeshDataInfo._LODLevels`, sets the LOD mesh master mesh, and sorts levels. `Mesh.removeLODLevel(mesh)` removes a level and clears the master mesh reference.

`Mesh.getLOD(camera, boundingSphere?)` chooses the current mesh or a registered LOD. It supports two modes:

- distance mode, comparing camera distance to each level;
- screen coverage mode, enabled by `mesh.useLODScreenCoverage`, comparing estimated projected area against the screen area.

If a selected LOD mesh is delay-loaded, `getLOD` starts or waits for loading and keeps the source mesh for that frame. `scene._evaluateActiveMeshes()` in `packages/dev/core/src/scene.ts` calls `mesh.getLOD(activeCamera)` before active-mesh dispatch.

Generated LODs come from simplification. `packages/dev/core/src/Meshes/meshSimplificationSceneComponent.ts` adds `mesh.simplify(settings, parallelProcessing, simplificationType, successCallback)`, which enqueues work on `scene.simplificationQueue`. `SimplificationQueue` in `packages/dev/core/src/Meshes/meshSimplification.ts` runs `QuadraticErrorSimplification`; each simplification setting can add the generated mesh as an LOD through `task.mesh.addLODLevel(setting.distance, newMesh)`.

## Morph Targets and Bounds

Morph source data is in `packages/dev/core/src/Morph/morphTarget.ts`. A `MorphTarget` can carry positions, normals, tangents, UVs, UV2s, and colors, plus an `influence`.

`MorphTargetManager` in `packages/dev/core/src/Morph/morphTargetManager.ts` owns targets, tracks active influencers, validates vertex counts, and decides whether morph data is stored as extra vertex attributes or in a texture array. Texture mode uses `RawTexture2DArray` when hardware support allows it; vertex-attribute mode is capped by `MaxActiveMorphTargetsInVertexAttributeMode`.

`Mesh._syncGeometryWithMorphTargetManager()` in `packages/dev/core/src/Meshes/mesh.ts` is the mesh bridge. If texture mode is not used, it writes active target data into geometry vertex buffers named from the base kind plus an index, such as `position0`, `normal0`, and `uv_0`. Bounds can include morph and skeleton output when `refreshBoundingInfo` receives options that request those transforms, because `AbstractMesh._getData` can apply morphs and skeletons before bound extraction.

GPU-assisted bound computation is available through `BoundingInfoHelper` in `packages/dev/core/src/Culling/Helper/boundingInfoHelper.ts`, with compute-shader and transform-feedback implementations in:

- `packages/dev/core/src/Culling/Helper/computeShaderBoundingHelper.ts`
- `packages/dev/core/src/Culling/Helper/transformFeedbackBoundingHelper.ts`
- `packages/dev/core/src/Culling/Helper/IBoundingInfoHelperPlatform.ts`

Those helpers are useful when CPU-side bounds are expensive and the engine supports the required platform path.

## Reflection Probes

`ReflectionProbe` is in `packages/dev/core/src/Probes/reflectionProbe.ts`. It is not a mesh or terrain class, but it is a world-facing render primitive that interacts with meshes through a render list or an attached mesh.

A probe owns a cube `RenderTargetTexture`, registers itself in `scene.reflectionProbes`, and renders six faces from `position`. `attachToMesh(mesh)` makes the probe follow the mesh absolute position before each face render. During face rendering, it builds a per-face look-at matrix and a 90-degree perspective projection, updates the scene transform matrix, and restores scene state afterward.

For terrain or large worlds, probes are relevant because they render selected mesh content into environment textures. They do not change mesh geometry, culling bounds, picking, or collision behavior.
