# Skeleton

`packages/dev/core/src/Bones/skeleton.ts:25`

```ts
export class Skeleton implements IAnimatable {
    public bones: Bone[] = [];                                            // skeleton.ts:29
    public dimensionsAtRest: Vector3;                                     // skeleton.ts:33
    public needInitialSkinMatrix = false;                                 // skeleton.ts:37
    public animations: Array<Animation>;                                  // skeleton.ts:42
    public doNotSerialize = false;                                        // skeleton.ts:79
    public metadata: any = null;                                          // skeleton.ts:141
    public inspectableCustomProperties: IInspectable[];                   // skeleton.ts:115
    public onBeforeComputeObservable = new Observable<Skeleton>();        // skeleton.ts:122

    constructor(public name: string, public id: string, scene: Scene);    // skeleton.ts:149

    public get useTextureToStoreBoneMatrices(): boolean;                  // skeleton.ts:86
    public set useTextureToStoreBoneMatrices(value: boolean);             // skeleton.ts:90
    public get isUsingTextureForMatrices(): boolean;                      // skeleton.ts:127
    public get uniqueId(): number;                                        // skeleton.ts:134
    public get animationPropertiesOverride(): Nullable<AnimationPropertiesOverride>;
    public set animationPropertiesOverride(value: Nullable<AnimationPropertiesOverride>);
}
```

## Construction & lifetime

```ts
const skel = new Skeleton("rigName", "rigId", scene);
// usually you don't construct directly — loaders create them from glTF / .babylon.
```

Adds itself to `scene.skeletons` automatically (`skeleton.ts:161`).

Detects whether the GPU can use a texture for bone matrices in the constructor:

```ts
// skeleton.ts:166
const engineCaps = this._scene.getEngine().getCaps();
this._canUseTextureForBones = engineCaps.textureFloat && engineCaps.maxVertexTextureImageUnits > 0;
```

If both are present (true on all WebGL2 + WebGPU devices), `isUsingTextureForMatrices` will be true at runtime.

## Bones array

`skeleton.bones` is a flat array of `Bone` instances. The tree structure is implicit via each bone's `getParent()`. Root bones have no parent.

```ts
const roots = skel.getChildren();   // bones with no parent
const named = skel.bones.find(b => b.name === "Head");
```

## Transform matrices

The per-bone world-space transform matrices that vertex shaders consume:

```ts
public getTransformMatrices(mesh: Nullable<AbstractMesh>): Float32Array;   // skeleton.ts:192
public getTransformMatrixTexture(mesh: AbstractMesh): Nullable<RawTexture>;
```

`getTransformMatrices(mesh)`:
- If `needInitialSkinMatrix` is true, returns the matrices from `mesh._bonesTransformMatrices` (per-mesh).
- Otherwise returns the skeleton-shared `_transformMatrices`.

The render path normally calls these internally — application code rarely needs them directly. They're useful when you're driving a custom shader or compute pass that reads bone state.

### Texture mode vs uniform mode

- **Texture mode** (default): bones written to a `RawTexture`. Uniform cost: 1 sampler. No hard limit on bone count.
- **Uniform mode**: bones written as a flat `mat4[]` uniform. Limited by `engine.getCaps().maxVertexUniformVectors / 4` — typically 60 or so bones on older WebGL1 devices.

Toggle:

```ts
skel.useTextureToStoreBoneMatrices = false;   // force uniform mode
```

If the hardware doesn't support texture mode, the setter silently keeps the value but `isUsingTextureForMatrices` stays false.

## `needInitialSkinMatrix`

```ts
public needInitialSkinMatrix = false;        // skeleton.ts:37
```

When false (default), every mesh sharing this skeleton uses the same matrix data — fine when all meshes have the same bind pose (typical glTF case).

When true, each `AbstractMesh` gets its own `_bonesTransformMatrices` Float32Array, multiplied by the mesh's bind matrix. Use when one skeleton drives multiple meshes with different bind poses — e.g. attaching a hat or weapon mesh to a character rig where the prop has its own root transform.

## Animations

`Skeleton` implements `IAnimatable`. Animations attached at the skeleton level animate **bone properties directly** (typically `position` / `rotationQuaternion` of each bone).

The conventional way to play a skeletal animation is via `AnimationGroup` (loaded from glTF) or `scene.beginAnimation(skeleton, from, to, loop)`. See `08-animations/animation-group.md`.

Animation ranges (legacy `.babylon` named-range system):

```ts
skel.createAnimationRange("walk", 0, 100);
skel.beginAnimation("walk", true);
skel.getAnimationRange("walk");
skel.copyAnimationRange(other, "walk", true);
```

`AnimationRange` is the older Babylon-native way; glTF `AnimationGroup` is the modern equivalent.

## `onBeforeComputeObservable`

Fires before bone matrices are recomputed each frame. Use to inject IK / look-controller updates **before** the skin transform matrices are uploaded:

```ts
skel.onBeforeComputeObservable.add(() => {
    ikController.update();
    lookController.update();
});
```

If you add IK updates in `scene.onBeforeRenderObservable` instead, they may apply *after* skin matrices are computed for the current frame, lagging the visual by one frame.

## Disposing

```ts
skel.dispose();
```

Removes from scene, releases the `_transformMatrixTexture`, and disposes any animations. Meshes that referenced this skeleton retain their `skeleton` property; clear them manually if you're going to discard the mesh too.

## Cloning

```ts
const copy = skel.clone("newName", "newId");
```

Deep-copies bones and their local matrices. Cloned skeleton starts dirty; first frame recomputes transforms.

## Serialization

```ts
const json = skel.serialize();
const parsed = Skeleton.Parse(json, scene);
```

Skip serialization for a given skeleton with `skel.doNotSerialize = true`.

## Performance checklist

- Keep bone counts reasonable. ≤ 64 is cheap; 64–200 is fine with texture mode; 200+ starts hurting vertex shader perf.
- If you share a rig across many enemies, don't share the *Skeleton instance* (they'd all animate identically). Clone or import per-instance.
- Consider `bakedVertexAnimationManager` (see `05-meshes-and-geometry/baked-vertex-animation.md`) for background characters that don't need IK.
- Avoid calling `prepare()` manually — the render loop does it once per frame.
