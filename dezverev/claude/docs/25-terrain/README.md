# Terrain Ecosystem in Babylon.js

Babylon.js has no monolithic "Terrain" subsystem. What people call "terrain" is
assembled from four orthogonal pieces that live in different folders of the
repo:

| Concern              | Module                                                                                            | Public name(s)                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Flat / heightmap geometry | `packages/dev/core/src/Meshes/Builders/groundBuilder.ts`                                     | `CreateGround`, `CreateTiledGround`, `CreateGroundFromHeightMap` |
| Per-ground utilities | `packages/dev/core/src/Meshes/groundMesh.ts`                                                      | `GroundMesh`, `getHeightAtCoordinates`, `optimize`              |
| Splat shading        | `packages/dev/materials/src/terrain/terrainMaterial.ts`                                           | `TerrainMaterial` (3-way RGB splat)                              |
| Grid overlay         | `packages/dev/materials/src/grid/gridMaterial.ts`                                                 | `GridMaterial`                                                  |
| Physics              | `packages/dev/core/src/Physics/v2/physicsShape.ts`                                                | `PhysicsShapeHeightField`, `PhysicsShapeGroundMesh`             |

There is **no in-tree `DynamicTerrain`** in this repository (`grep -i dynamicTerrain` returns zero matches). It has historically lived in the
external [BabylonJS/Extensions](https://github.com/BabylonJS/Extensions/tree/master/DynamicTerrain) repo and on npm as
`babylonjs-dynamic-terrain`. See [`dynamic-terrain.md`](./dynamic-terrain.md) for an integration recipe.

## Which builder for which use-case?

```
                     fixed size, flat?           -> CreateGround
                     fixed size, displaced?      -> CreateGroundFromHeightMap
                     fixed size, want submeshes? -> CreateTiledGround OR CreateGround + GroundMesh.optimize()
                     infinite scrolling world?   -> external DynamicTerrain extension
                     true streaming / chunked LOD-> roll your own (see streaming-and-chunking.md)
```

### Trade-offs cheat sheet

| Builder                  | Geometry                                | Single mesh? | Submeshes (culling/octree)               | Heightmap source                       |
| ------------------------ | --------------------------------------- | ------------ | ---------------------------------------- | -------------------------------------- |
| `CreateGround`           | regular grid `(subdivisions+1)^2` verts | yes          | no, unless you call `.optimize(N)`       | none (flat); displace verts manually   |
| `CreateTiledGround`      | grid of tiles, each tile its own quad list inside one mesh | yes (single `Mesh`) | yes, one submesh per tile | none |
| `CreateGroundFromHeightMap` | regular grid displaced from PNG     | yes (`GroundMesh`) | no                                  | URL or `{data, width, height}`         |
| `GroundMesh.optimize(N)` | post-hoc subdivide a `GroundMesh`       | yes          | yes + optional octree                    | n/a                                    |
| `PhysicsShapeHeightField`| no visual; pure collision heightfield   | n/a          | n/a                                      | `Float32Array` row-major heights       |

## Files in this folder

- [`ground-builders.md`](./ground-builders.md) — API & options for the three builder entry points and their `VertexData` cousins.
- [`ground-mesh.md`](./ground-mesh.md) — `GroundMesh` class: height/normal queries, world bounds, `optimize`.
- [`terrain-material.md`](./terrain-material.md) — 3-way splat `TerrainMaterial`, shader behavior, properties.
- [`grid-material.md`](./grid-material.md) — `GridMaterial` for prototype/editor grids.
- [`dynamic-terrain.md`](./dynamic-terrain.md) — `DynamicTerrain` (not in-tree); where it lives and integration recipe.
- [`terrain-from-heightmap-workflow.md`](./terrain-from-heightmap-workflow.md) — end-to-end heightmap pipeline.
- [`streaming-and-chunking.md`](./streaming-and-chunking.md) — tiled / async chunk patterns.
- [`physics-on-terrain.md`](./physics-on-terrain.md) — `PhysicsShapeHeightField`, `PhysicsShapeGroundMesh`, classic collisions.
- [`gotchas.md`](./gotchas.md) — CORS, alpha vs luminance, normals, picking.

## Two paths: visual vs collision

You almost always have two parallel "terrains":

1. **Visual**: a `GroundMesh` with a `TerrainMaterial` or `PBRMaterial` rendered every frame.
2. **Collision**: either Babylon's built-in `mesh.checkCollisions = true` (works on `GroundMesh` and tiled), or a `PhysicsShapeHeightField` fed from the same height data.

Keeping the two driven by the **same heightmap buffer** (use the `passHeightBufferInCallback` option of `CreateGroundFromHeightMap`) is the safest way to avoid drift between what the player sees and what they collide with — see [`physics-on-terrain.md`](./physics-on-terrain.md).
