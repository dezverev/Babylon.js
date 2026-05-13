# Matrix

Defined in `packages/dev/core/src/Maths/math.vector.ts:6118`. Babylon's `Matrix` is a `4x4` homogeneous matrix used for everything: world transforms, view, projection, bone palettes, texture matrices (when used as 3x2), and reflection matrices.

```ts
export class Matrix implements Tensor<Tuple<Tuple<number, 4>, 4>, Matrix>, IMatrixLike
```

## Storage and layout

```ts
private readonly _m: Tuple<number, 16>;      // math.vector.ts:6149
public get m(): DeepImmutable<Tuple<number, 16>>;  // math.vector.ts:6154
```

Internally the matrix is a 16-element typed array. Whether it is `Float32Array` or `Float64Array` is decided at construction time by `PerformanceConfigurator.MatrixCurrentType` (`math.vector.ts:6184`). `Matrix.Use64Bits` (`math.vector.ts:6132`) reports the current precision globally; switching after matrices have been built leaves the existing ones at their original precision.

### Memory layout: row-major (but stored as columns of a row-major)

Babylon stores entries in *row-major order*: indices 0..3 are the first row, 4..7 the second, etc.

```
indices       transform of (x,y,z,1)
  0  1  2  3      |
  4  5  6  7      v
  8  9 10 11   right-multiplied: result = M * v
 12 13 14 15
```

Crucially, the **translation lives at indices 12, 13, 14** (last row), not the last column. See `setTranslationFromFloats` at `math.vector.ts:6569-6575` and `getTranslation` at `math.vector.ts:6609`. This means: under the hood Babylon multiplies `v * M`, not `M * v` (row-vector convention, like DirectX). Equivalently, you can think of it as column-major with transposed semantics — but every public method (`multiply`, `multiplyToRef`, `TransformCoordinates`) takes care of the order so you almost never have to think about it.

### Dirty / identity tracking

```ts
private _isIdentity = false;                 // math.vector.ts:6138
private _isIdentityDirty = true;             // math.vector.ts:6139
private _isIdentity3x2 = true;               // math.vector.ts:6140
public updateFlag: number = -1;              // math.vector.ts:6147
public markAsUpdated();                      // math.vector.ts:6161
public isIdentity(): boolean;                // math.vector.ts:6195
public isIdentityAs3x2(): boolean;           // math.vector.ts:6225
```

`updateFlag` is bumped every time a matrix mutates; consumers (cameras, transform nodes, materials) compare it instead of doing an element-by-element compare. `isIdentity` lazily computes and caches; `multiplyToRef` (`math.vector.ts:6731-6744`) short-circuits when either operand is identity.

## Construction

```ts
new Matrix();                       // all zeros, _isDirty true        math.vector.ts:6179
Matrix.Zero();                      // all zeros                       math.vector.ts:7552
Matrix.Identity();                  // identity                        math.vector.ts:7531
Matrix.IdentityToRef(out);          // overwrite                       math.vector.ts:7542

Matrix.FromArray(array, offset?);                                      // math.vector.ts:7278
Matrix.FromArrayToRef(array, offset, result);                          // math.vector.ts:7292
Matrix.FromFloat32ArrayToRefScaled(array, offset, scale, result);      // math.vector.ts:7309
Matrix.FromValues(m00, m01, ..., m33);                                 // math.vector.ts:7417
Matrix.FromValuesToRef(m00, m01, ..., m33, result);                    // math.vector.ts:7357
```

`Matrix.IdentityReadOnly` (private but accessible via `Matrix._IdentityReadOnly`, see `math.vector.ts:6136`) is the engine's pre-baked identity used as a default world matrix.

## Compose / Decompose

These are the workhorse converters between Babylon's TRS (translation, rotation-as-quaternion, scale) model and a raw 4x4.

```ts
Matrix.Compose(scale, rotationQuat, translation): Matrix;           // math.vector.ts:7465
Matrix.ComposeToRef(scale, rotationQuat, translation, result);      // math.vector.ts:7480
```

`Compose` builds `S * R * T` (scale first, then rotate, then translate) in Babylon's row-vector convention.

```ts
matrix.decompose(scale?, rotation?, translation?, preserveScalingNode?, useAbsoluteScaling?): boolean;
                                                                    // math.vector.ts:6983
matrix.decomposeToTransformNode(node): boolean;                     // math.vector.ts:6969
```

`decompose` handles the negative-determinant case (mirroring) by flipping the Y scale unless `preserveScalingNode` says otherwise. It uses two slots from `MathTmp` for scratch space, so it is cheap to call. It returns `false` when scale collapses (any axis is zero); the rotation in that case is set to identity.

```ts
// Worked example: snapshot a transform, then apply it
const s = new Vector3();
const r = new Quaternion();
const t = new Vector3();
mesh.getWorldMatrix().decompose(s, r, t);

const restored = Matrix.Compose(s, r, t);
```

## Multiplication

```ts
A.multiply(B);              // returns new Matrix, A.multiplyToRef(B, ...)  math.vector.ts:6669
A.multiplyToRef(B, result); // no allocation                                math.vector.ts:6731
A.multiplyToArray(B, array, offset); // write to raw buffer                 math.vector.ts:6753
```

**Order convention:** `A.multiply(B)` means "apply B to A". The JSDoc on `multiply` is explicit (`math.vector.ts:6664-6668`): the result is `B * A` in standard math notation, i.e. transformations chain by post-multiplication. To compose "scale, then rotate, then translate":

```ts
const M = scaleMat.multiply(rotMat).multiply(translMat);
// equivalent to: T * R * S in math notation
// applied to a vector v: v -> S -> R -> T
```

There is a footgun: `multiplyInPlace` (`math.vector.ts:6681`) is **componentwise**, not matrix multiplication. Same for `multiplyByFloats` (`math.vector.ts:6697`). For chaining, use `multiplyToRef` with a temp result, then `copyFrom`.

## Rotation / scale / translation factories

```ts
Matrix.RotationX(angle): Matrix;                  // math.vector.ts:7564
Matrix.RotationY(angle): Matrix;                  // math.vector.ts:7604
Matrix.RotationZ(angle): Matrix;                  // math.vector.ts:7632
Matrix.RotationXToRef(angle, result);             // math.vector.ts:7589
Matrix.RotationAxis(axis, angle): Matrix;         // math.vector.ts:7661
Matrix.RotationAxisToRef(axis, angle, result);    // math.vector.ts:7675
Matrix.RotationAlignToRef(from, to, result, useYAxisForCoplanar?);  // math.vector.ts:7716
Matrix.RotationYawPitchRoll(yaw, pitch, roll);    // math.vector.ts:7768

Matrix.Scaling(x, y, z): Matrix;                  // math.vector.ts:7797
Matrix.ScalingToRef(x, y, z, result);             // math.vector.ts:7812

Matrix.Translation(x, y, z): Matrix;              // math.vector.ts:7827
Matrix.TranslationToRef(x, y, z, result);         // math.vector.ts:7842
```

For runtime mutation:
```ts
m.setTranslation(vec3);                           // math.vector.ts:6600
m.setTranslationFromFloats(x, y, z);              // math.vector.ts:6569
m.addTranslationFromFloats(x, y, z);              // math.vector.ts:6586
m.getTranslation();        // returns new Vector3 math.vector.ts:6609
m.getTranslationToRef(out);                       // math.vector.ts:6619
```

## View matrices (camera)

```ts
Matrix.LookAtLH(eye, target, up): Matrix;                    // math.vector.ts:7946
Matrix.LookAtLHToRef(eye, target, up, result);               // math.vector.ts:7963
Matrix.LookAtRH(eye, target, up): Matrix;                    // math.vector.ts:8005
Matrix.LookAtRHToRef(eye, target, up, result);               // math.vector.ts:8022

Matrix.LookDirectionLH(forward, up): Matrix;                 // math.vector.ts:8062
Matrix.LookDirectionLHToRef(forward, up, result);            // math.vector.ts:8077
Matrix.LookDirectionRH(forward, up): Matrix;                 // math.vector.ts:8097
Matrix.LookDirectionRHToRef(forward, up, result);            // math.vector.ts:8112
```

`scene.useRightHandedSystem` decides which one the built-in cameras call internally.

## Projection matrices

Left-handed and right-handed variants. `halfZRange` controls clip space Z mapping (true: `[0, 1]` for WebGPU/D3D, false: `[-1, 1]` for WebGL).

### Orthographic
```ts
Matrix.OrthoLH(w, h, znear, zfar, halfZRange?);                                 // math.vector.ts:8131
Matrix.OrthoLHToRef(w, h, znear, zfar, result, halfZRange?);                    // math.vector.ts:8148
Matrix.OrthoOffCenterLH(l, r, b, t, znear, zfar, halfZRange?);                  // math.vector.ts:8179
Matrix.OrthoOffCenterLHToRef(l, r, b, t, znear, zfar, result, halfZRange?);     // math.vector.ts:8198
Matrix.OrthoOffCenterRH(l, r, b, t, znear, zfar, halfZRange?);                  // math.vector.ts:8283
Matrix.OrthoOffCenterRHToRef(l, r, b, t, znear, zfar, result, halfZRange?);     // math.vector.ts:8302
Matrix.ObliqueOffCenterLHToRef(...);                                            // math.vector.ts:8243
Matrix.ObliqueOffCenterRHToRef(...);                                            // math.vector.ts:8332
```

### Perspective
```ts
Matrix.PerspectiveLH(w, h, znear, zfar, halfZRange?, projectionPlaneTilt?);          // math.vector.ts:8371
Matrix.PerspectiveFovLH(fov, aspect, znear, zfar, halfZRange?, projectionPlaneTilt?, reverseDepthBufferMode?); // math.vector.ts:8405
Matrix.PerspectiveFovLHToRef(...result, ...);                                        // math.vector.ts:8433
Matrix.PerspectiveFovReverseLHToRef(...);                                            // math.vector.ts:8477
Matrix.PerspectiveFovRH(...);                                                        // math.vector.ts:8512
Matrix.PerspectiveFovRHToRef(...);                                                   // math.vector.ts:8540
Matrix.PerspectiveFovReverseRHToRef(...);                                            // math.vector.ts:8589
```

`PerspectiveFovReverse*` swap near/far for reverse-z depth buffers (used by `Engine.useReverseDepthBuffer`), which improves depth precision drastically.

## Inversion and adjoints

```ts
m.invert();                       // in place                          math.vector.ts:6379
m.invertToRef(target);            // math.vector.ts:6522
Matrix.Invert(source): Matrix;    // math.vector.ts:7576
m.transpose(): Matrix;            // math.vector.ts:7107
m.transposeToRef(result);         // math.vector.ts:7119
Matrix.Transpose(m): Matrix;      // math.vector.ts:8673
Matrix.TransposeToRef(m, out);    // math.vector.ts:8686
m.toNormalMatrix(ref);            // inverse-transpose, no scale       math.vector.ts:7202
m.determinant();                  // math.vector.ts:6259
```

`invertToRef` short-circuits when the source is identity (`math.vector.ts:6523-6526`) - copying identity is much cheaper than running cofactor expansion. It also falls back to a copy if the underlying numerical inversion fails (singular matrix).

## Rows, columns, sub-matrices

```ts
m.getRow(index): Nullable<Vector4>;            // math.vector.ts:7065
m.getRowToRef(index, target): T;               // math.vector.ts:7080
m.setRow(index, vec4);                         // math.vector.ts:7098
m.setRowFromFloats(index, x, y, z, w);         // math.vector.ts:7134
Matrix.GetAsMatrix2x2(m): Float32Array | number[]; // math.vector.ts:8651
Matrix.GetAsMatrix3x3(m): Float32Array | number[]; // math.vector.ts:8661
```

## Handedness toggles

```ts
m.toggleModelMatrixHandInPlace();      // math.vector.ts:7245
m.toggleProjectionMatrixHandInPlace(); // math.vector.ts:7260
```

These flip the appropriate signs to reinterpret a matrix from LH to RH (or vice versa). The engine uses them when, e.g., mirroring a probe in a scene of opposite handedness.

## Reflection matrix

```ts
Matrix.Reflection(plane): Matrix;              // math.vector.ts:8738
Matrix.ReflectionToRef(plane, result);         // math.vector.ts:8751
```

Builds the householder reflection through the plane.

## Lerp / DecomposeLerp

```ts
Matrix.Lerp(a, b, t): Matrix;                  // math.vector.ts:7856 — naive element-wise
Matrix.LerpToRef(a, b, t, result);             // math.vector.ts:7871
Matrix.DecomposeLerp(a, b, t): Matrix;         // math.vector.ts:7894 — decomposes, lerps T/S, slerps R
Matrix.DecomposeLerpToRef(a, b, t, result);    // math.vector.ts:7913
```

Always prefer `DecomposeLerp` when interpolating *transforms*. Naive `Matrix.Lerp` will skew/shear partway through (rotation matrices do not lerp linearly).

## Frustum extraction

For visibility culling you want the six clip planes of a view-projection matrix:

```ts
import { Frustum } from "@babylonjs/core/Maths/math.frustum";

const planes = Frustum.GetPlanes(viewProjection);     // math.frustum.ts:14
Frustum.GetPlanesToRef(viewProjection, existingArray); // math.frustum.ts:112
Frustum.IsPointInFrustum(point, planes);              // math.frustum.ts:138
Frustum.GetNearPlaneToRef(vp, plane);                 // math.frustum.ts:28
// ...similar Far, Left, Right, Top, Bottom
```

## Worked example: full world matrix from TRS

```ts
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

const scratch = new Matrix();
function buildWorld(pos: Vector3, eulerYXZ: Vector3, scale: Vector3): Matrix {
    const q = Quaternion.RotationYawPitchRoll(eulerYXZ.y, eulerYXZ.x, eulerYXZ.z);
    Matrix.ComposeToRef(scale, q, pos, scratch);
    return scratch;       // beware: caller does not own this; clone() if persisting
}
```

In a real scene, `TransformNode` does all of the above automatically and caches the result keyed on `updateFlag`.

## Performance tips

1. **Always use `*ToRef`** in render-time math. `multiply` allocates a `new Matrix()`, which means a 16-slot Float32Array — frequent GC pressure.
2. **Skip work on identity.** `multiplyToRef` already does (`math.vector.ts:6731-6744`); your code can too via `m.isIdentity()`.
3. **Use `updateFlag`** to cache derived values: `if (lastUpdate !== mat.updateFlag) recompute(mat); lastUpdate = mat.updateFlag;`.
4. **`TmpVectors.Matrix`** gives you eight ready-to-use scratch matrices (`math.vector.ts:8872`). For the engine's *internal* use there is also `MathTmp.Matrix` (a smaller pool at `math.vector.ts:8849`) — do not touch it from user code.
5. For **64-bit precision**, set `PerformanceConfigurator.MatrixUse64Bits = true` *before* you build any scene. Halves the throughput but is essential for very large worlds (planet-scale).

## See also

- `quaternions.md` — building rotation parts before `Matrix.Compose`.
- `vectors.md` — `TransformCoordinates` / `TransformNormal` apply matrices.
- `coordinate-systems.md` — which `LookAt*` and `Perspective*` to pick.
