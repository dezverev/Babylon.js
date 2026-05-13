# Skeletons, Bones, Skinning & Morph Targets

This subsystem covers **how meshes deform at runtime**. Two distinct mechanisms:

| Mechanism | Class | What it does | Typical use |
|---|---|---|---|
| Skeletal skinning | `Skeleton` + `Bone` | Hierarchical rig drives per-vertex skinning matrices | Character / creature animation |
| Morph targets (blendshapes) | `MorphTargetManager` + `MorphTarget` | Per-vertex displacement deltas blended by weight | Facial expressions, body shape variants |

Both can be combined on the same mesh. The render path concatenates skin matrix → morph delta in the vertex shader.

## Key files

- `packages/dev/core/src/Bones/skeleton.ts:25` — `Skeleton`
- `packages/dev/core/src/Bones/bone.ts:16` — `Bone`
- `packages/dev/core/src/Bones/boneIKController.ts:12` — `BoneIKController`
- `packages/dev/core/src/Bones/boneLookController.ts:12` — `BoneLookController`
- `packages/dev/core/src/Morph/morphTargetManager.ts:17` — `MorphTargetManager`
- `packages/dev/core/src/Morph/morphTarget.ts:19` — `MorphTarget`
- `packages/dev/core/src/Materials/Node/Blocks/Vertex/bonesBlock.ts:21` — bone block for NodeMaterial
- `packages/dev/core/src/Materials/Node/Blocks/Vertex/morphTargetsBlock.ts:20` — morph block for NodeMaterial
- Shader includes: `packages/dev/core/src/Shaders/ShadersInclude/bonesDeclaration.fx`, `bonesVertex.fx`, `morphTargetsDeclaration.fx`, `morphTargetsVertex.fx`

## Reading order

1. **[skeleton.md](skeleton.md)** — the `Skeleton` class: bones array, transform matrices, texture mode
2. **[bone.md](bone.md)** — `Bone`: local/absolute transforms, parent chain, `linkedTransformNode`
3. **[vertex-skinning.md](vertex-skinning.md)** — vertex buffer kinds (`MATRICESINDICES`, `MATRICESWEIGHTS`), 4 vs 8 influencers
4. **[bone-controllers.md](bone-controllers.md)** — `BoneIKController` (2-bone IK), `BoneLookController` (aim)
5. **[morph-target-manager.md](morph-target-manager.md)** — managing N targets, texture mode for large counts
6. **[morph-target.md](morph-target.md)** — per-target positions/normals/tangents/uvs/colors
7. **[loading-rigs-from-gltf.md](loading-rigs-from-gltf.md)** — how the glTF loader maps skinning + morphs

## Quick start

### Apply skeletal animation

```ts
const { meshes, skeletons, animationGroups } = await SceneLoader.ImportMeshAsync("", "/", "wizard.glb", scene);
const ag = animationGroups[0];
ag.start(true);            // loop
```

### Drive a morph target

```ts
const mesh = scene.getMeshByName("face")!;
const manager = mesh.morphTargetManager!;
const smile = manager.getTarget(2);
smile.influence = 0.7;     // 70% blended in
```

### Add 2-bone IK

```ts
const ik = new BoneIKController(handMesh, forearmBone, {
    targetMesh: targetMesh,
    poleTargetMesh: elbowHintMesh,
    poleAngle: Math.PI,
});
scene.onBeforeRenderObservable.add(() => ik.update());
```

### Aim a bone at a target

```ts
const look = new BoneLookController(headMesh, headBone, targetPosition, {
    adjustYaw: 0, adjustPitch: 0, adjustRoll: 0,
    maxYaw: Math.PI / 4, minYaw: -Math.PI / 4,
});
scene.onBeforeRenderObservable.add(() => { look.target = playerPos; look.update(); });
```

## Mental model

```
+---- AbstractMesh ----+
|                      |
|   .skeleton  -------------+
|                      |    |
|   .morphTargetManager ----+
|                      |    |
+----------------------+    |
                            v
            +--------- Skeleton ---------+
            |  bones[] (Bone tree)       |
            |  transformMatrices Float32 |  (uniform array OR texture)
            +----------------------------+
                            ^
            +-- MorphTargetManager --+
            |  targets[]             |
            |  influences Float32    |
            |  position/normal/uv    |  (per-target deltas, in texture if many)
            +------------------------+

vertex shader (per vertex):
   p' = morphDelta(positions, influences) + skin(world, indices, weights, p)
```

## Performance notes

- **Texture mode for bones** (`skeleton.useTextureToStoreBoneMatrices = true`) — default `true`. Bypasses the uniform-array limit (engine caps `maxVertexUniformVectors`), allowing rigs with hundreds of bones. Requires `textureFloat` + at least one vertex texture unit. Auto-fallback to uniform-array if unsupported (`skeleton.ts:166`).
- **Texture mode for morphs** (`manager.useTextureToStoreTargets`) — needed when `numTargets > numMaxInfluencers` and influencers > 4. See [morph-target-manager.md](morph-target-manager.md).
- **`mesh.skeleton.needInitialSkinMatrix`** — set to `true` when the skeleton drives multiple meshes and each mesh has its own bind pose offset.
- **Skinning is not cheap.** For background NPCs, consider baked vertex animation textures (see `05-meshes-and-geometry/`) instead — they trade memory for zero CPU bone updates.
