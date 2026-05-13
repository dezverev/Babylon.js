# Bone

`packages/dev/core/src/Bones/bone.ts:16`

```ts
export class Bone extends Node {
    public children: Bone[] = [];                        // bone.ts:24
    public override animations: Animation[] = [];        // bone.ts:27
    public length: number;                               // bone.ts:32
    public _linkedTransformNode: Nullable<TransformNode> = null;   // bone.ts:58 (used for retargeting)

    constructor(
        public override name: string,
        skeleton: Skeleton,
        parentBone: Nullable<Bone> = null,
        localMatrix: Nullable<Matrix> = null,
        restMatrix: Nullable<Matrix> = null,
        bindMatrix: Nullable<Matrix> = null,
        index: Nullable<number> = null,
    );                                                   // bone.ts:95
}
```

A `Bone` is a node in a `Skeleton`'s hierarchy. Internally each bone tracks five matrices:

| Matrix | Space | Purpose |
|---|---|---|
| `_localMatrix` | local | Current transform relative to parent (the one animations write) |
| `_absoluteMatrix` | skeleton-root | `parent._absoluteMatrix * _localMatrix`, computed lazily |
| `_bindMatrix` | local | Bind pose in local space |
| `_absoluteBindMatrix` | skeleton-root | Bind pose in skeleton space |
| `_absoluteInverseBindMatrix` | skeleton-root | Inverse of above; used in skin matrix |
| `_finalMatrix` | skeleton-root | `_absoluteInverseBindMatrix * _absoluteMatrix` — the matrix sent to shaders |
| `_restMatrix` | local | "Rest" pose for user reference; not used internally |

The skin matrix shipped to the vertex shader is `_finalMatrix`. That's what makes mesh vertices follow the rig.

## Construction

You almost never construct bones manually — they come from the glTF / `.babylon` loader. If you do:

```ts
const hip = new Bone("Hip", skel, null);          // root
const knee = new Bone("Knee", skel, hip);         // child of hip
const foot = new Bone("Foot", skel, knee);
```

The constructor pushes the bone into `skeleton.bones` automatically (`bone.ts:119`).

## Reading current transform

```ts
public getPosition(space?: Space, mesh?: AbstractMesh): Vector3;
public getRotation(space?: Space, mesh?: AbstractMesh): Vector3;
public getRotationQuaternion(space?: Space, mesh?: AbstractMesh): Quaternion;
public getScale(): Vector3;

public getAbsolutePosition(mesh?: AbstractMesh): Vector3;
public getDirection(localAxis: Vector3, mesh?: AbstractMesh): Vector3;

public getLocalMatrix(): Matrix;
public getAbsoluteMatrix(): Matrix;
public getBindMatrix(): Matrix;
public getRestMatrix(): Matrix;
public getFinalMatrix(): Matrix;
```

`Space` enum (from `Maths/math.axis.ts`): `LOCAL`, `WORLD`, `BONE`. The `mesh` argument matters when `skeleton.needInitialSkinMatrix = true`, since absolute matrices are then per-mesh.

## Writing current transform

```ts
public setPosition(position: Vector3, space?: Space, mesh?: AbstractMesh): void;
public setRotation(rot: Vector3, space?: Space, mesh?: AbstractMesh): void;
public setRotationQuaternion(quat: Quaternion, space?: Space, mesh?: AbstractMesh): void;
public setScale(scale: Vector3): void;

public setAxisAngle(axis: Vector3, angle: number, space?: Space, mesh?: AbstractMesh): void;
public setYawPitchRoll(yaw: number, pitch: number, roll: number, space?: Space, mesh?: AbstractMesh): void;

public translate(vec: Vector3, space?: Space, mesh?: AbstractMesh): void;
public rotate(axis: Vector3, angle: number, space?: Space, mesh?: AbstractMesh): void;
```

When you write to a bone outside of `onBeforeComputeObservable`, the changes apply for the next compute pass. For mid-frame deterministic IK / look controllers, hook into `skeleton.onBeforeComputeObservable`.

## Parent / children

```ts
public getParent(): Nullable<Bone>;
public setParent(parent: Nullable<Bone>, updateDifferenceMatrix?: boolean): void;
public getChildren(): Bone[];               // returns this.children directly
```

`updateDifferenceMatrix = true` (default) preserves the bone's world-space transform when reparenting. Set false if you want the bone to inherit the new parent's pose.

## Bind matrices

```ts
public getBindMatrix(): Matrix;
public setBindMatrix(matrix: Matrix): void;
public updateMatrix(matrix: Matrix, updateBindMatrix?: boolean, updateRestMatrix?: boolean): void;
```

Rebind is rare; you'd do it after procedurally generating a new rest pose (e.g. retargeted from a different rig).

## `linkedTransformNode` — the retargeting bridge

```ts
public linkTransformNode(transformNode: Nullable<TransformNode>): void;
```

When linked, the bone's local matrix is **driven by** the `TransformNode`'s local matrix each compute pass. Animate the `TransformNode` from any source (an animation group on a *different* skeleton, IK output, motion capture stream, network) and the bone follows.

This is the foundation of cross-rig retargeting in Babylon. See `08-animations/retargeting-and-animator-avatar.md` for the full retargeting story (and the new `AnimatorAvatar` class).

```ts
// Drive the head bone with a separate TransformNode you animate yourself:
const headProxy = new TransformNode("headProxy", scene);
headBone.linkTransformNode(headProxy);
// Now any animation/IK that writes headProxy.rotationQuaternion drives the head bone.
```

## Index in the transform matrix array

```ts
public _index: Nullable<number> = null;     // bone.ts:39
```

Vertex `matricesIndices` reference bones by this index. By default bones are numbered in creation order. Set `_index = -1` to exclude a bone from the matrix array entirely (it still exists in the hierarchy but vertices can't reference it). Useful when importing rigs with helper / control bones that aren't skinned.

## Attaching a mesh to a bone

```ts
mesh.attachToBone(bone, parentMesh);
```

This is on `AbstractMesh`, not `Bone`. The `parentMesh` argument is the mesh that owns the skeleton — typically the character body. After attaching, the child mesh follows the bone in world space:

```ts
sword.attachToBone(handBone, character);
```

## Animation

`bone.animations` is a normal `Animation[]`. Common targets:

- `position` — `Vector3`
- `rotationQuaternion` — `Quaternion`
- `scaling` — `Vector3`

```ts
const wave = new Animation("wave", "rotationQuaternion", 30, Animation.ANIMATIONTYPE_QUATERNION);
wave.setKeys([
    { frame: 0,   value: Quaternion.RotationAxis(Vector3.Forward(), 0) },
    { frame: 30,  value: Quaternion.RotationAxis(Vector3.Forward(), Math.PI / 4) },
    { frame: 60,  value: Quaternion.RotationAxis(Vector3.Forward(), 0) },
]);
armBone.animations.push(wave);
scene.beginAnimation(armBone, 0, 60, true);
```

## Helpers used by controllers

These are used by `BoneIKController` and `BoneLookController` internally but available to your own code:

```ts
public copyAnimationRange(source: Bone, rangeName: string, frameOffset: number, rescaleAsRequired?: boolean, skelDimensionsRatio?: Nullable<Vector3>): boolean;
public computeAbsoluteMatrices(): void;
public computeWorldMatrix(force?: boolean): Matrix;     // inherited from Node
```

## Dispose

`bone.dispose()` removes the bone from its parent's children, but does not remove it from `skeleton.bones` automatically. Clean up bones via `skeleton.dispose()` or by mutating `skeleton.bones` directly.
