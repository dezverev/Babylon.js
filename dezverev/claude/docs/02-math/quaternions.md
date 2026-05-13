# Quaternion

Defined at `packages/dev/core/src/Maths/math.vector.ts:4492`. Babylon uses quaternions as the canonical rotation representation: `TransformNode.rotationQuaternion` (when set) wins over `TransformNode.rotation` (Euler vector), animations are slerped, and IK solvers operate on them directly.

```ts
export class Quaternion implements Tensor<Tuple<number, 4>, Quaternion>, IQuaternionLike
```

Internally `_x`, `_y`, `_z`, `_w` are private (`math.vector.ts:4501-4514`) with public getters that set `_isDirty`, mirroring the Vector3 pattern.

## Convention

- **Order:** `(x, y, z, w)`, with `w` last - same as glTF, Three.js, GLM. Default `w = 1` (`math.vector.ts:4573`) so a default-constructed Quaternion is identity.
- **Multiplication:** `q1.multiply(q2)` applies `q2` first then `q1` (left-multiply convention for active rotations). See the formula at `math.vector.ts:4914-4921`.
- **Euler order:** The provided builders use **YXZ** (yaw, then pitch, then roll). Yaw is around Y, pitch around X, roll around Z.

## Construction

```ts
new Quaternion(x, y, z, w);            // math.vector.ts:4573
Quaternion.Zero();                     // (0,0,0,0)                          math.vector.ts:5450
Quaternion.Identity();                 // (0,0,0,1)                          math.vector.ts:5480
Quaternion.IsIdentity(q): boolean;     // math.vector.ts:5489

Quaternion.FromArray(array, offset?);                                         // math.vector.ts:5529
Quaternion.FromArrayToRef(array, offset, result);                             // math.vector.ts:5544
Quaternion.FromFloatsToRef(x, y, z, w, result);                               // math.vector.ts:5562
```

## Factories

### From Euler angles

```ts
Quaternion.FromEulerAngles(x, y, z): Quaternion;             // math.vector.ts:5575
Quaternion.FromEulerAnglesToRef(x, y, z, result);            // math.vector.ts:5590
Quaternion.FromEulerVector(vec3): Quaternion;                // math.vector.ts:5601
Quaternion.FromEulerVectorToRef(vec3, result);               // math.vector.ts:5614
```

These delegate to `RotationYawPitchRoll`. The argument order is `(pitch=x, yaw=y, roll=z)` *but the rotation order is YXZ*, i.e. yaw applied first.

### Yaw / Pitch / Roll directly

```ts
Quaternion.RotationYawPitchRoll(yaw, pitch, roll): Quaternion;        // math.vector.ts:5653
Quaternion.RotationYawPitchRollToRef(yaw, pitch, roll, result);       // math.vector.ts:5668
Quaternion.RotationAlphaBetaGamma(alpha, beta, gamma);                // ZXZ - device-orientation alpha/beta/gamma  math.vector.ts:5697
Quaternion.RotationAlphaBetaGammaToRef(alpha, beta, gamma, result);   // math.vector.ts:5712
```

`RotationAlphaBetaGamma` is for browser `DeviceOrientationEvent` integration.

### Axis-angle

```ts
Quaternion.RotationAxis(axis, angleRadians): Quaternion;     // math.vector.ts:5500
Quaternion.RotationAxisToRef(axis, angleRadians, result);    // math.vector.ts:5512
```

### From / to a rotation matrix

```ts
Quaternion.FromRotationMatrix(mat): Quaternion;              // math.vector.ts:5340
Quaternion.FromRotationMatrixToRef(mat, result);             // math.vector.ts:5353

q.toRotationMatrix(result): Matrix;     // instance method, writes into result
                                        // see also Matrix.FromQuaternionToRef    math.vector.ts:8800
```

`FromRotationMatrixToRef` reads only the upper-left 3x3 and uses the standard "largest diagonal element" branch to avoid numerical issues. It assumes the input is a *pure rotation* (orthonormal, det = +1). If the matrix has scale you must remove it first - typically `Matrix.decompose` does this.

### From basis vectors

```ts
Quaternion.RotationQuaternionFromAxis(axis1, axis2, axis3): Quaternion;        // math.vector.ts:5734
Quaternion.RotationQuaternionFromAxisToRef(axis1, axis2, axis3, result);       // math.vector.ts:5749
```

Treats the three axes as the columns of a rotation matrix.

### Look at

```ts
Quaternion.FromLookDirectionLH(forward, up): Quaternion;            // math.vector.ts:5767
Quaternion.FromLookDirectionLHToRef(forward, up, ref);              // math.vector.ts:5782
Quaternion.FromLookDirectionRH(forward, up): Quaternion;            // math.vector.ts:5797
Quaternion.FromLookDirectionRHToRef(forward, up, ref);              // math.vector.ts:5812
```

Builds the rotation that maps the world's forward axis to the supplied `forward` direction, keeping `up` as close to the world up as possible. Pick LH/RH based on `scene.useRightHandedSystem`.

### From-to vectors

```ts
Quaternion.FromUnitVectorsToRef(vecFrom, vecTo, result, epsilon?);   // math.vector.ts:5628
```

Shortest-arc rotation mapping `vecFrom` to `vecTo`. Both must be unit vectors. Handles the antipodal degenerate case (180° rotation) explicitly.

## Multiplication

```ts
a.multiply(b): Quaternion;             // returns new           math.vector.ts:4901
a.multiplyToRef(b, result): Quaternion;                        // math.vector.ts:4914
a.multiplyInPlace(other): Quaternion;  // = this.multiplyToRef(other, this)
                                       // math.vector.ts:4929
```

The closed-form formula in `multiplyToRef` (`math.vector.ts:4915-4918`):

```
x = a.x*b.w + a.y*b.z - a.z*b.y + a.w*b.x
y = -a.x*b.z + a.y*b.w + a.z*b.x + a.w*b.y
z = a.x*b.y - a.y*b.x + a.z*b.w + a.w*b.z
w = -a.x*b.x - a.y*b.y - a.z*b.z + a.w*b.w
```

`a.multiply(b)` means "rotate by b first, then a". Quaternion division is intentionally unimplemented (throws `ReferenceError`, `math.vector.ts:4946-4964`) - use `inverse`/`conjugate` and `multiply` instead.

## Inverse / conjugate

For unit quaternions, conjugate = inverse:

```ts
q.conjugate(): Quaternion;             // math.vector.ts:5085
q.conjugateInPlace(): Quaternion;      // math.vector.ts:5072
q.conjugateToRef(ref);                 // math.vector.ts:5062

q.invert(): Quaternion;                // robust to non-unit  math.vector.ts:5094
Quaternion.Inverse(q): Quaternion;     // math.vector.ts:5460
Quaternion.InverseToRef(q, result);    // math.vector.ts:5471
```

`q.invert` checks `lengthSquared`; if it is 0 or 1 it returns the conjugate (fast path).

## Length, normalization

Like Vector3:

```ts
q.length();
q.lengthSquared();
q.normalize();                                         // returns this
q.normalizeFromLength(L);
q.normalizeToNew();
q.normalizeToRef(out);
Quaternion.Normalize(q): Quaternion;                  // math.vector.ts:5962
Quaternion.NormalizeToRef(q, out);                    // math.vector.ts:5974
```

After many `multiply` chains, normalize to fight drift.

## Slerp and friends

Spherical linear interpolation - the only sane way to lerp orientations.

```ts
Quaternion.Slerp(left, right, amount): Quaternion;        // math.vector.ts:5826
Quaternion.SlerpToRef(left, right, amount, result);       // math.vector.ts:5843
```

Implementation (`math.vector.ts:5843-5870`):
1. Compute dot. If negative, negate one quaternion (handle double-cover - same orientation, opposite sign).
2. If `dot > 0.999999`, fall back to linear lerp (almost-coincident quaternions, sin(θ) is tiny).
3. Otherwise use `sin((1-t)θ)/sin θ` and `sin(tθ)/sin θ` as weights.

Other interpolators:

```ts
Quaternion.SmoothToRef(source, goal, deltaTime, lerpTime, result);  // frame-rate-independent ease, math.vector.ts:5438
Quaternion.Hermite(v1, t1, v2, t2, amount);                         // math.vector.ts:5883
Quaternion.Hermite1stDerivative(v1, t1, v2, t2, time);              // math.vector.ts:5914
Quaternion.Hermite1stDerivativeToRef(...);                          // math.vector.ts:5939
```

`SmoothToRef` is essentially exponential follow:
```ts
let slerp = lerpTime === 0 ? 1 : deltaTime / lerpTime;
slerp = clamp(slerp, 0, 1);
Quaternion.SlerpToRef(source, goal, slerp, result);
```

## Converting back to Euler

```ts
q.toEulerAngles(): Vector3;          // returns YXZ (yaw, pitch, roll)
q.toEulerAnglesToRef(out: Vector3);
```

(These exist on the class - search around `math.vector.ts` for `toEuler`.) The output order matches what `FromEulerAngles` expects, so the round-trip is consistent.

## Axis-angle conversion

```ts
q.toAxisAngle(): { axis: Vector3; angle: number };       // math.vector.ts:5305
q.toAxisAngleToRef(axis: Vector3): number;               // returns angle in radians, math.vector.ts:5316
```

Handles the `sinHalfAngle === 0` case (zero rotation) by returning angle 0 around `(1,0,0)`.

## Approximate equality

```ts
q.equals(other);                                           // strict, math.vector.ts:4647
q.equalsWithEpsilon(other, epsilon?);                      // math.vector.ts:4658
q.isApprox(other, epsilon?);                               // double-cover-aware, math.vector.ts:4674
Quaternion.AreClose(quat0, quat1, epsilon?);               // math.vector.ts:5422
```

`isApprox` and `AreClose` accept `q` and `-q` as the same rotation (double cover). Use these when comparing animation keys or testing convergence; bare `equals` is wrong for orientations.

## Random / clamp / centre

```ts
Quaternion.Random(min?, max?);              // not necessarily unit  math.vector.ts:6014
Quaternion.RandomToRef(min?, max?, ref);    // math.vector.ts:6025
Quaternion.Clamp(value, min, max);          // math.vector.ts:5988
Quaternion.ClampToRef(value, min, max, r);  // math.vector.ts:6004
Quaternion.Distance(a, b);                  // L2 of (a-b), math.vector.ts:6051
Quaternion.DistanceSquared(a, b);           // math.vector.ts:6060
Quaternion.Center(a, b);                    // half-slerp, math.vector.ts:6075
Quaternion.CenterToRef(a, b, ref);          // math.vector.ts:6086
```

`Random` produces a *quaternion with random components*, not a uniformly distributed orientation - if you need that, sample Euler angles instead, or normalize afterwards.

## Banned operations

Quaternion deliberately throws on dimensionless operations that make no rotational sense (`math.vector.ts:4946-4996`, `5028-5054`):

- `divide` / `divideToRef` / `divideInPlace`
- `minimizeInPlace` / `maximizeInPlace`
- `floor` / `floorToRef` / `fract` / `fractToRef`

The `Tensor` interface requires the methods to exist, but they throw `ReferenceError("Can not divide a quaternion")` etc.

## Worked example: orient a node toward a target

```ts
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

const forward = Vector3.Zero();
const desired = new Quaternion();

scene.onBeforeRenderObservable.add(() => {
    target.subtractToRef(turret.position, forward);
    forward.normalize();
    Quaternion.FromLookDirectionLHToRef(forward, Vector3.UpReadOnly, desired);
    // Smooth follow over 0.3s
    Quaternion.SmoothToRef(
        turret.rotationQuaternion!,
        desired,
        scene.getEngine().getDeltaTime() / 1000,
        0.3,
        turret.rotationQuaternion!
    );
});
```

## Performance gotchas

1. **`TmpVectors.Quaternion`** has three preallocated quaternions (`math.vector.ts:8869`). Use them in hot paths instead of `new Quaternion()`.
2. **Normalize sparingly but periodically.** Every multiply/slerp introduces tiny errors; after many chained ops the length drifts from 1. The engine normalizes at the start of major operations (e.g. `FromRotationMatrixToRef` assumes pure rotation; `Matrix.Compose` *does not* renormalize the rotation).
3. **Don't bag-of-tricks back-and-forth to/from Euler.** Euler conversions have singularities (gimbal lock). Stick to quaternion-space math for chains.
4. **`isApprox` over `equals`** when comparing rotation animations.
5. The constructor pre-runs `static _V8PerformanceHack = new Quaternion(0.5, 0.5, 0.5, 0.5)` (`math.vector.ts:4500`) - same V8 hidden-class trick as Vector3.

## See also

- `vectors.md` - rotating a vector: `v.rotateByQuaternionToRef(q, out)` at `math.vector.ts:2023`.
- `matrices.md` - `Matrix.FromQuaternionToRef`, `Matrix.Compose`.
- `coordinate-systems.md` - which `FromLookDirection*` to pick.
