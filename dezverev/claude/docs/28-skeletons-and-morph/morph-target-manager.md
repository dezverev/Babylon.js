# MorphTargetManager

`packages/dev/core/src/Morph/morphTargetManager.ts:17`

```ts
export class MorphTargetManager implements IDisposable {
    public get numMaxInfluencers(): number;                  // morphTargetManager.ts:160
    public set numMaxInfluencers(value: number);             // morphTargetManager.ts:167
    public get areUpdatesFrozen(): boolean;                  // morphTargetManager.ts:119
    public set areUpdatesFrozen(block: boolean);             // morphTargetManager.ts:105

    public get uniqueId(): number;                           // morphTargetManager.ts:180
    public get vertexCount(): number;                        // morphTargetManager.ts:187
    public get supportsPositions(): boolean;
    public get supportsNormals(): boolean;
    public get supportsTangents(): boolean;
    public get supportsUVs(): boolean;
    public get supportsUV2s(): boolean;
    public get supportsColors(): boolean;

    public get hasPositions(): boolean;
    public get hasNormals(): boolean;
    public get hasTangents(): boolean;
    public get hasUVs(): boolean;
    public get hasUV2s(): boolean;
    public get hasColors(): boolean;

    public get numTargets(): number;
    public get numInfluencers(): number;
    public get influences(): Float32Array;

    public get useTextureToStoreTargets(): boolean;          // morphTargetManager.ts:307
    public set useTextureToStoreTargets(value: boolean);     // morphTargetManager.ts:311
    public get isUsingTextureForTargets(): boolean;          // morphTargetManager.ts:323

    constructor(scene?: Nullable<Scene>);

    public addTarget(target: MorphTarget): void;
    public removeTarget(target: MorphTarget): void;
    public getTarget(index: number): MorphTarget;
    public getTargetByName(name: string): Nullable<MorphTarget>;
    public clone(): MorphTargetManager;
    public dispose(): void;
}
```

Owns a list of `MorphTarget`s plus a Float32Array of per-target influences. Attached to a mesh via `mesh.morphTargetManager`.

## Attach to a mesh

```ts
const manager = new MorphTargetManager(scene);
mesh.morphTargetManager = manager;

const smile = MorphTarget.FromMesh(smileMesh, "smile", 0);
manager.addTarget(smile);
```

`MorphTarget.FromMesh(srcMesh, name, influence)` is a convenience that computes positions/normals/tangents/uvs deltas from the difference between `srcMesh` and the bound mesh. The source mesh can be discarded after.

## Influences

```ts
manager.getTarget(0).influence = 0.4;
manager.getTarget(1).influence = 0.7;
// internal Float32Array `influences` is rebuilt each time a target's influence changes
```

`numInfluencers` is the count of targets currently with non-zero influence — that's what the shader iterates over.

## `numMaxInfluencers`

The vertex shader has to know the *maximum* number of simultaneous active targets at compile time, because it unrolls the morph loop. Default is `0` — meaning "however many targets are loaded". Higher values cost more vertex shader instructions; lower values clip blending if exceeded.

For face rigs with 50+ shapes where you typically blend ≤ 8 at once, set:

```ts
manager.numMaxInfluencers = 8;
```

This caps the shader cost regardless of `numTargets`. The 8 most-influential targets get priority each frame.

## Texture mode

For rigs with many targets (≥ 8 active influencers, or many targets total when using texture mode), packing them into a uniform array hits the same hardware limit as bones do. Texture mode stores per-vertex per-target deltas in a 2D RawTexture.

```ts
manager.useTextureToStoreTargets = true;     // morphTargetManager.ts:311
```

Constraints:
- Requires WebGL2 or WebGPU (float textures + vertex texture units).
- Higher initial memory cost — one texture sized `vertexCount × numTargets`.
- After enabling, you cannot dynamically `addTarget` cheaply — texture is rebuilt.

`isUsingTextureForTargets` reflects whether the GPU actually supports it.

## Freezing updates

When batch-modifying multiple targets:

```ts
manager.areUpdatesFrozen = true;
// modify many targets... no shader rebuild yet
manager.areUpdatesFrozen = false;
// one rebuild happens here
```

## Supports-flags

`supportsPositions`, `supportsNormals`, etc. report whether ALL targets in the manager have data for that attribute. The render path skips delta application for any attribute that no target provides — saves shader instructions.

## Per-attribute global flags

```ts
public enablePositionMorphing: boolean;
public enableNormalMorphing: boolean;
public enableTangentMorphing: boolean;
public enableUVMorphing: boolean;
public enableUV2Morphing: boolean;
public enableColorMorphing: boolean;
```

Even if a target has normal data, you can disable normal morphing globally (for performance) by setting `enableNormalMorphing = false`. The `has*` getters then return false.

## Serialization

```ts
const json = manager.serialize();
const parsed = MorphTargetManager.Parse(json, scene);
```

Embed in `.babylon` JSON by serializing the parent mesh; the loader walks back to recreate the manager.

## Clone & dispose

```ts
const copy = manager.clone();        // deep-clones targets
manager.dispose();                   // disposes RawTexture if used, breaks mesh link
```

After `dispose()`, set `mesh.morphTargetManager = null` to clear the reference; otherwise the mesh's render path still tries to access it.

## Performance checklist

- Cap `numMaxInfluencers` aggressively. Face rigs rarely blend more than 6–8 at once.
- Use texture mode when `numTargets * vertexCount * 4` (bytes per attribute) exceeds ~1 MB. Below that, uniform mode is faster.
- Disable unused attributes (`enableNormalMorphing = false` if you don't morph normals).
- Animate target weights via standard `Animation` on the `influence` property of each target.
