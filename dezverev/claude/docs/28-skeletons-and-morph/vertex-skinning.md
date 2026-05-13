# Vertex skinning

How the GPU actually deforms vertices according to a `Skeleton`. The CPU side is `Skeleton.getTransformMatrices()` (or the bone matrices texture); the GPU side is the vertex shader reading two extra vertex attributes per vertex: **bone indices** and **bone weights**.

## The vertex attributes

For each vertex, four channels:

| Attribute | Type | Meaning |
|---|---|---|
| `MATRICESINDICES` | `vec4 (uint8)` packed in float | Indices of up to 4 bones influencing this vertex |
| `MATRICESWEIGHTS` | `vec4 (float)` | Weights of those 4 bones (typically sum to 1.0) |
| `MATRICESINDICESEXTRA` | `vec4 (uint8)` | Indices of bones 5–8 (optional) |
| `MATRICESWEIGHTSEXTRA` | `vec4 (float)` | Weights of bones 5–8 (optional) |

These appear in `mesh.geometry` under the vertex buffer kinds `VertexBuffer.MatricesIndicesKind`, `VertexBuffer.MatricesWeightsKind`, etc.

```ts
// inspect:
mesh.getVerticesData(VertexBuffer.MatricesIndicesKind);     // Float32Array (encoded indices)
mesh.getVerticesData(VertexBuffer.MatricesWeightsKind);
mesh.getVerticesData(VertexBuffer.MatricesIndicesExtraKind);
mesh.getVerticesData(VertexBuffer.MatricesWeightsExtraKind);
```

The glTF / `.babylon` loaders fill these when they detect skinning data. You rarely build them by hand unless you author meshes programmatically.

## 4 vs 8 influencers per vertex

The default is 4. Most assets fit comfortably — joints, knees, shoulders typically need only 2–3 influencers.

For high-fidelity bipeds (especially at the neck/shoulder where many bones meet), 8 may be needed. The mesh must include the `*EXTRA` vertex buffers. The render path picks up to 8 automatically when the EXTRA buffers exist.

To switch a material to >4 influencers per vertex:

```ts
// `useBoneIndicesAfter4` is detected automatically when EXTRA buffers are present.
// You don't usually toggle it manually — the loader does.
```

## The skin matrix in the vertex shader

The relevant shader include is `packages/dev/core/src/Shaders/ShadersInclude/bonesVertex.fx` (GLSL) and `packages/dev/core/src/ShadersWGSL/ShadersInclude/bonesVertex.fx` (WGSL).

Conceptually:

```glsl
mat4 skinMatrix =
    bones[int(matricesIndices.x)] * matricesWeights.x +
    bones[int(matricesIndices.y)] * matricesWeights.y +
    bones[int(matricesIndices.z)] * matricesWeights.z +
    bones[int(matricesIndices.w)] * matricesWeights.w;

// + extra block when MATRICESINDICESEXTRA is bound:
skinMatrix +=
    bones[int(matricesIndicesExtra.x)] * matricesWeightsExtra.x +
    ... ;

vec4 skinnedPosition = skinMatrix * vec4(position, 1.0);
```

Where `bones[i]` is `Skeleton._finalMatrix[i]` (see `bone.md`).

When `useTextureToStoreBoneMatrices` is true (the default on capable hardware), `bones[i]` is sampled from a `RawTexture` instead of read from a uniform array. The math is identical.

## Mesh hookup

```ts
mesh.skeleton = skeleton;
// mesh must already have the MATRICESINDICES + MATRICESWEIGHTS vertex buffers.
```

Once set, every render pass:
1. `skeleton.prepare()` recomputes `_finalMatrix` for each bone (lazy; only if dirty).
2. The render manager binds either the uniform array or the bone texture.
3. The vertex shader applies `skinMatrix * position` for every vertex.

## NodeMaterial integration

The `BonesBlock` (`packages/dev/core/src/Materials/Node/Blocks/Vertex/bonesBlock.ts:21`) is the NodeMaterial equivalent. Add it to the vertex side of your graph to enable skinning on a custom NodeMaterial.

## Normals and tangents

Skin matrices apply to **positions, normals, and tangents** alike. The shader uses the inverse-transpose of the upper-3x3 of the skin matrix for normals. The render path handles this automatically — you don't need separate weights for normals.

## Sharing a skeleton

Multiple meshes can reference the same `Skeleton`. They animate in lockstep because they read the same matrix data. To animate differently, **clone the skeleton**:

```ts
const skel2 = skel.clone("rig2", "rig2id");
mesh2.skeleton = skel2;
```

Skeletal animation playback (`beginAnimation` on the skeleton) drives whichever skeleton instance you call it on.

## Per-mesh bind matrices (`needInitialSkinMatrix`)

When `skeleton.needInitialSkinMatrix = true`, each mesh maintains its own `_bonesTransformMatrices` Float32Array. The render path multiplies the shared bone matrices by the mesh's bind matrix before uploading. Use case: a single skeleton drives a body mesh and a clothing mesh that has its own bind offset.

When false (default), all meshes share a single matrix array — cheaper, but every mesh must have the same bind pose.

## Performance

| Mesh size | Bones | 4 influencers | 8 influencers |
|---|---|---|---|
| 5K verts | 50 | ~0.1 ms | ~0.2 ms |
| 50K verts | 200 | ~0.5 ms | ~1.0 ms |
| 200K verts | 200 | ~2 ms | ~4 ms |

Rough numbers on a mid-range GPU. The cost is dominated by vertex shader instructions for matrix accumulation. Texture mode for bones adds a small per-vertex sampler cost but enables practically unlimited bone counts.

For static crowd extras, use `BakedVertexAnimationManager` (see `05-meshes-and-geometry/baked-vertex-animation.md`) — vertex animations are precomputed into a texture, the GPU just samples it, and you skip skinning entirely. Doesn't support runtime IK or per-character poses, but ~5–10× cheaper.

## Common authoring mistakes

- **Weights don't sum to 1.0**: causes contraction or expansion at the joint. Normalize during export.
- **Bone index > 255**: indices are typically uint8. For rigs with >256 bones, use the higher-precision `MATRICESINDICESEXTRAKind` channel and ensure the exporter handles it. Most modern exporters do.
- **Different vertex order between mesh and rig**: skinning needs the rig that authored the bind matrices. Re-baking bind in another tool can shift vertex order and break weights.
- **Sharing skeleton across visually distinct rigs**: works, but they animate identically. Clone if you want independent motion.
