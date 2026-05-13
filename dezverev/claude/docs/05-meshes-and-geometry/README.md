# Meshes & Geometry

Everything visible (or pickable) in a Babylon scene that has a transform is rooted in this subsystem. The folder layout in `packages/dev/core/src/Meshes/` is large because the system splits **what is in the world** (TransformNode / AbstractMesh / Mesh) from **what is on the GPU** (Geometry, VertexBuffer, IndicesBuffer) from **how to build a particular shape** (`Meshes/Builders/*`).

## Mental model

```
Node (packages/dev/core/src/node.ts)
 |
 +-- TransformNode (transformNode.ts)               // pose only, no geometry
       |
       +-- AbstractMesh (abstractMesh.ts)           // pose + culling + picking + material slot, no buffers
             |
             +-- Mesh (mesh.ts)                      // owns/binds a Geometry, renders draw calls
             |     |
             |     +-- GroundMesh (groundMesh.ts)
             |     +-- LinesMesh  (linesMesh.ts)
             |     +-- InstancedLinesMesh (linesMesh.ts)
             |     +-- GoldbergMesh (goldbergMesh.ts)
             |     +-- GreasedLineBaseMesh (GreasedLine/greasedLineBaseMesh.ts)
             |     +-- TrailMesh  (trailMesh.ts)
             |
             +-- InstancedMesh (instancedMesh.ts)    // GPU instance of an existing Mesh
```

The first split (TransformNode -> AbstractMesh) is "do I have a bounding box and a material slot?". The second split (AbstractMesh -> Mesh) is "do I have GPU buffers and emit a draw call?". `InstancedMesh` extends AbstractMesh but borrows its `Mesh` source's geometry: it is essentially a transform + override slot that piggybacks on someone else's draw call.

| Concept | Where it lives | What it stores |
| --- | --- | --- |
| Pose (position/rotation/scaling) | `TransformNode` | `_position`, `_rotation`, `_rotationQuaternion`, `_scaling` |
| World matrix / billboard / freeze | `TransformNode` | `_worldMatrix`, `_isWorldMatrixFrozen`, `_billboardMode` |
| Bounding info / culling | `AbstractMesh` | `_boundingInfo`, `alwaysSelectAsActiveMesh`, `layerMask` |
| Material / visibility | `AbstractMesh` | `material`, `visibility`, `isVisible`, `isPickable` |
| SubMeshes (per material range) | `AbstractMesh` (`subMeshes: SubMesh[]`) | offset+count into the index buffer |
| Geometry (vertex buffers + indices) | `Mesh._geometry` -> `Geometry` (`geometry.ts`) | one `Geometry` may be shared across many `Mesh`es |
| Instancing | `InstancedMesh` (high-level), `thinInstanceMesh.ts` (low-level) | matrix per instance on GPU |
| Builders | `Meshes/Builders/*Builder.ts` | factories that emit `Mesh` from `VertexData` |
| Vertex data CPU-side | `mesh.vertexData.ts` -> `VertexData` | typed arrays + helper transforms |

## Reading order

1. [transform-node.md](transform-node.md) - pose, parenting, freezing
2. [mesh-and-abstractmesh.md](mesh-and-abstractmesh.md) - visibility, material, submeshes, picking
3. [geometry-and-vertex-buffers.md](geometry-and-vertex-buffers.md) - the actual GPU side
4. [mesh-builder.md](mesh-builder.md) - cheat sheet for `Create*` factories
5. [instancing.md](instancing.md) - InstancedMesh vs thin instances
6. [lod-and-culling.md](lod-and-culling.md) - LOD swap, screen coverage, active selection
7. [csg-and-procedural.md](csg-and-procedural.md) - boolean ops (`CSG`, `CSG2`), `PolygonMeshBuilder`
8. [lines-trails-greased-lines.md](lines-trails-greased-lines.md) - non-triangle drawing modes
9. [baked-vertex-animation.md](baked-vertex-animation.md) - skeleton-animation baked to a texture
10. [cloning-and-disposing.md](cloning-and-disposing.md) - lifecycle hygiene

## File map (key sources)

| File | Lines | Purpose |
| --- | --- | --- |
| `packages/dev/core/src/Meshes/transformNode.ts` | 1646 | Base transform |
| `packages/dev/core/src/Meshes/abstractMesh.ts` | 2836 | Culling, picking, material, sub-meshes |
| `packages/dev/core/src/Meshes/mesh.ts` | 5988 | Geometry binding + draw + LOD + instancing API |
| `packages/dev/core/src/Meshes/geometry.ts` | 1697 | Owns `VertexBuffer`s and index buffer |
| `packages/dev/core/src/Meshes/instancedMesh.ts` | 911 | GPU-instanced clone of a Mesh |
| `packages/dev/core/src/Meshes/thinInstanceMesh.ts` | 555 | Low-level instance buffer attach |
| `packages/dev/core/src/Buffers/buffer.ts` | 948 | `Buffer` + `VertexBuffer` + kind constants |
| `packages/dev/core/src/Buffers/storageBuffer.ts` | - | WebGPU storage buffer |
| `packages/dev/core/src/Meshes/csg.ts`, `csg2.ts` | - | Boolean ops |
| `packages/dev/core/src/Meshes/polygonMesh.ts` | - | `PolygonMeshBuilder` (2D extrusion) |
| `packages/dev/core/src/Meshes/linesMesh.ts` | - | Line list draw |
| `packages/dev/core/src/Meshes/trailMesh.ts` | - | Trail behind a generator |
| `packages/dev/core/src/Meshes/GreasedLine/` | - | Screen-thick lines |
| `packages/dev/core/src/BakedVertexAnimation/` | - | Bake skeleton to texture |

## Conventions used in this doc set

- Every signature is quoted with `path:line` so you can jump straight to it.
- "Updatable" always refers to `Buffer.isUpdatable()` (a `Buffer` constructed with `updatable=true` is allocated as `gl.DYNAMIC_DRAW` and can receive `update()`/`updateDirectly()` calls).
- "Frozen world matrix" means `TransformNode._isWorldMatrixFrozen === true`; the per-frame `computeWorldMatrix` call short-circuits.
- "Thin instance" is the GPU instance buffer attached via `thinInstanceSetBuffer("matrix", ...)` - there is no `AbstractMesh` per instance.
