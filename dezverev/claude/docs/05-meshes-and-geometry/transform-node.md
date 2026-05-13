# TransformNode

`TransformNode` is the base class for anything that has a pose (position / rotation / scale) but does not necessarily draw. It is also the immediate parent of `AbstractMesh`, so every `Mesh` is also a `TransformNode`.

**Source:** `packages/dev/core/src/Meshes/transformNode.ts` (1646 lines).

## Class shape

```ts
// transformNode.ts:46
export class TransformNode extends Node
```

Constructor:

```ts
// transformNode.ts (look at constructor around the top of the class)
constructor(name: string, scene: Nullable<Scene> = null, isPure = true)
```

`isPure=true` means it will be added to `scene.transformNodes`. `Mesh`/`AbstractMesh` pass `false` so they are added to `scene.meshes` instead.

## Pose

Backing fields are private vectors. The public accessors return live references - mutating them in place is the normal pattern.

| API | Signature | Source |
| --- | --- | --- |
| Local position | `get position(): Vector3 / set position(v)` | `transformNode.ts:192-198` |
| Local Euler rotation | `get rotation(): Vector3 / set rotation(v)` | `transformNode.ts:220-226` |
| Local scale | `get scaling(): Vector3 / set scaling(v)` | `transformNode.ts:233-239` |
| Local quaternion | `get rotationQuaternion(): Nullable<Quaternion>` | `transformNode.ts:246-252` |

### Euler vs Quaternion

If `rotationQuaternion` is non-null, it **overrides** `rotation` when computing the world matrix. The Euler `rotation` vector is the canonical control unless you opt in to quaternions, e.g. `mesh.rotationQuaternion = Quaternion.RotationYawPitchRoll(...)`. There is also `reIntegrateRotationIntoRotationQuaternion` (`transformNode.ts:138`) which lets you keep poking the Euler `rotation` after assigning a quaternion - Babylon mixes both at world-matrix time.

```ts
const node = new TransformNode("root", scene);
node.position.set(0, 1, 0);
node.rotation.y = Math.PI / 4;        // 45 degrees around Y
node.scaling.set(2, 2, 2);
```

### Scaling determinant

`scalingDeterminant` (`transformNode.ts:107`) multiplies all three axes during world matrix composition. Useful for global gameplay multipliers without touching `scaling`.

### Ignore non-uniform scaling

Setting `ignoreNonUniformScaling = true` (`transformNode.ts:132`) skips the engine's automatic normal compensation when a scale is anisotropic - cheaper, but normals will look wrong on lit surfaces if you actually do non-uniform scale.

## Parenting

```ts
// transformNode.ts:784
public setParent(node: Nullable<Node>, preserveScalingSign: boolean = false, updatePivot = false): TransformNode
```

`setParent(null)` detaches and bakes the current world transform into the local transform so the node visually stays where it is. Setting `node.parent = otherNode` directly does **not** preserve world position - it just reparents and the local pose now means "relative to the new parent".

There is also `attachToBone(bone, affectedTransformNode)` (used by skinning).

## Billboard mode

```ts
// transformNode.ts:91
public get billboardMode(): number
public set billboardMode(value: number)
```

Bit flags from constants (`BILLBOARDMODE_NONE=0`, `_X=1`, `_Y=2`, `_Z=4`, `_ALL=7`, `_USE_POSITION`). When a billboard mode is set, the world-matrix composition orients the node's basis to face the active camera on the requested axes. The cache flag `_cache.useBillboardPosition` is updated synchronously when you set the mode so the next world-matrix pass picks it up.

```ts
const label = MeshBuilder.CreatePlane("label", { size: 1 }, scene);
label.billboardMode = TransformNode.BILLBOARDMODE_ALL;  // always faces camera
```

## World matrix

```ts
public computeWorldMatrix(force?: boolean): Matrix      // forces a recompute
public getWorldMatrix(): Matrix
public get worldMatrixFromCache(): Matrix
```

Babylon's render loop calls `computeWorldMatrix()` lazily based on cache invalidation. Things that dirty the cache: setting `position`/`rotation`/`scaling`, parenting changes, billboard, pivot. Direct mutation of the returned `Vector3` is also picked up because `_cache` is compared at compute time.

### Freezing the world matrix

```ts
// transformNode.ts:469
public freezeWorldMatrix(newWorldMatrix: Nullable<Matrix> = null, decompose = false): TransformNode

// transformNode.ts:494
public unfreezeWorldMatrix()
```

`freezeWorldMatrix()` performs one final compute and then sets `_isWorldMatrixFrozen = true`, after which `computeWorldMatrix()` is a no-op. This is the cheapest possible per-frame cost for a node that never moves. The trade: **any** subsequent mutation of position/rotation/scaling is silently ignored at the world-matrix level until you call `unfreezeWorldMatrix()` (which also forces one immediate compute).

Use cases:

1. Static level geometry that never moves (`mesh.freezeWorldMatrix()`).
2. Pre-computed gameplay nodes whose world matrix you generated yourself: `node.freezeWorldMatrix(myMatrix)` (optional `decompose=true` if you also want to refresh `position`/`rotation`/`scaling`).
3. Batched freeze after parsing: `_waitingFreezeWorldMatrix` is set by .babylon parsers (`transformNode.ts:162`) so the freeze can wait until parent links resolve.

```ts
for (const mesh of scene.meshes) {
    if (mesh.metadata?.static) {
        mesh.computeWorldMatrix(true);   // ensure latest
        mesh.freezeWorldMatrix();
    }
}
```

If you also want to skip per-mesh re-checks of materials etc., pair this with `Mesh.alwaysSelectAsActiveMesh = true` (or use `Mesh.freezeActiveMeshes()` at scene scope - see `mesh-and-abstractmesh.md`).

### `infiniteDistance`

```ts
// transformNode.ts:115
public get infiniteDistance(): boolean
public set infiniteDistance(value: boolean)
```

When true, the node's translation is ignored relative to the camera (translation re-centers on the camera each frame). Used by skyboxes so they never get closer to the camera regardless of camera movement.

## Pivot

```ts
public setPivotMatrix(matrix: DeepImmutable<Matrix>, postMultiplyPivotMatrix?: boolean): TransformNode
public setPivotPoint(point: Vector3, space?: Space): TransformNode
public getPivotPoint(): Vector3
```

A pivot matrix is pre-applied so that rotations and scales happen around an offset point. `postMultiplyPivotMatrix` (default `true`) controls whether the pivot is undone after the world transform (which is what you usually want - the mesh ends up where you put it, rotated around the pivot).

## Hierarchy queries

```ts
public getChildTransformNodes(directDescendantsOnly?: boolean, predicate?): TransformNode[]
public getChildMeshes(directDescendantsOnly?: boolean, predicate?): AbstractMesh[]
public getDescendants<T>(directDescendantsOnly?: boolean, predicate?): Node[]
```

`getChildMeshes()` is the one to use for "give me every renderable under this node".

## Cloning

```ts
public clone(name: string, newParent: Nullable<Node>, doNotCloneChildren?: boolean): Nullable<TransformNode>
public instantiateHierarchy(newParent?, options?, onNewNodeCreated?): Nullable<TransformNode>
```

`instantiateHierarchy` is the bulk operation when you have a node tree with meshes underneath - it clones the transforms and, by default, calls `createInstance()` for the meshes (GPU instancing). See [cloning-and-disposing.md](cloning-and-disposing.md).

## When to use `TransformNode` directly

Group meshes under a parent that itself has no geometry: cheaper than a `Mesh` because it skips bounding info, picking, material lookup, etc.

```ts
const group = new TransformNode("vehicleRoot", scene);
chassis.parent = group;
wheelFL.parent = group;
group.position.set(10, 0, 0);   // moves the whole vehicle
```
