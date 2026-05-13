# Math Performance Tips

The Babylon math API was designed under one binding constraint: **the renderer must not allocate per frame**. Garbage collection pauses in WebGL/WebGPU contexts murder framerate. Everything from `*ToRef` variants to the V8 hidden-class hack stems from this.

## 1. The two scratch pools

`packages/dev/core/src/Maths/math.vector.ts:8858-8873`:

```ts
export class TmpVectors {
    /** 3 temp Vector2 at once should be enough */
    public static Vector2 = BuildTuple(3, Vector2.Zero);

    /** 13 temp Vector3 at once should be enough */
    public static Vector3 = BuildTuple(13, Vector3.Zero);

    /** 3 temp Vector4 at once should be enough */
    public static Vector4 = BuildTuple(3, Vector4.Zero);

    /** 3 temp Quaternion at once should be enough */
    public static Quaternion = BuildTuple(3, Quaternion.Zero);

    /** 8 temp Matrices at once should be enough */
    public static Matrix = BuildTuple(8, Matrix.Identity);
}
```

And the internal-only equivalent at `math.vector.ts:8844-8853`:

```ts
class MathTmp {
    public static Vector3 = BuildTuple(11, Vector3.Zero);
    public static Matrix = BuildTuple(2, Matrix.Identity);
    public static Quaternion = BuildTuple(3, Quaternion.Zero);
}
```

`MathTmp` is reserved for the math module itself (`Matrix.decompose`, `Quaternion.toRotationMatrix`, etc.). **Never use `MathTmp` from outside the module** - the math methods assume those slots are free for them.

`TmpVectors` is public, but with a caveat: it is *global, not stack-scoped*. If function A grabs `TmpVectors.Vector3[0]` and calls function B that also grabs `TmpVectors.Vector3[0]`, A's data is corrupted. Document which slots your code uses, and prefer slots that no engine internals call.

For Color3/Color4, the equivalent pool is `TmpColors` at `math.color.ts:1908-1911`:

```ts
export class TmpColors {
    public static Color3: Color3[] = BuildArray(3, Color3.Black);
    public static Color4: Color4[] = BuildArray(3, () => new Color4(0, 0, 0, 0));
}
```

### Usage pattern

```ts
import { TmpVectors, Vector3 } from "@babylonjs/core/Maths/math.vector";

scene.onBeforeRenderObservable.add(() => {
    const delta = TmpVectors.Vector3[0];     // grab slot 0
    target.subtractToRef(player.position, delta);
    delta.normalize();
    delta.scaleAndAddToRef(speed, player.velocity);
});
```

Zero allocations, regardless of how often the callback fires.

## 2. The triplet rule

For every operation, **prefer the form that does not allocate**:

| Allocates a new instance | In-place on `this` | Writes to caller's buffer |
|--------------------------|--------------------|---------------------------|
| `a.add(b)` (`math.vector.ts:1385`) | `a.addInPlace(b)` (`math.vector.ts:1355`) | `a.addToRef(b, out)` (`math.vector.ts:1396`) |
| `Vector3.Lerp(a, b, t)` (`math.vector.ts:2835`) | n/a | `Vector3.LerpToRef(a, b, t, out)` (`math.vector.ts:2850`) |
| `Matrix.Compose(...)` (`math.vector.ts:7465`) | n/a | `Matrix.ComposeToRef(..., out)` (`math.vector.ts:7480`) |
| `Quaternion.Slerp(a, b, t)` (`math.vector.ts:5826`) | n/a | `Quaternion.SlerpToRef(a, b, t, out)` (`math.vector.ts:5843`) |

Search-and-replace `new Vector3()` -> `TmpVectors.Vector3[N]` is one of the fastest perf wins you can apply to a Babylon project.

## 3. Read-only singletons

`Vector3.UpReadOnly` (`math.vector.ts:2413`), `Vector3.ZeroReadOnly` (`math.vector.ts:2469`), `Vector3.OneReadOnly` (`math.vector.ts:2476`), `Vector3.LeftHandedForwardReadOnly` (`math.vector.ts:2441`), etc. They are `DeepImmutable<Vector3>` typed and the engine treats them as immutable - but **TypeScript will not stop you from mutating them at runtime**. If you do, every subsequent caller of `Vector3.UpReadOnly` sees your corrupted value, including the renderer.

Defensive copy when in doubt:

```ts
TmpVectors.Vector3[0].copyFrom(Vector3.UpReadOnly);  // safe scratch
```

## 4. Avoid getter overhead in hot loops

`Vector3` exposes `x`, `y`, `z` via getters/setters that flip `_isDirty` (`math.vector.ts:1230-1257`). For a tight numerical loop, reading `vec._x` directly skips the getter:

```ts
// hot inner loop, e.g. particle accumulator
let sx = 0, sy = 0, sz = 0;
for (let i = 0; i < positions.length; i++) {
    const p = positions[i];
    sx += p._x; sy += p._y; sz += p._z;   // skips getter
}
```

But you **must not write** through `_x` / `_y` / `_z` from outside the engine - the dirty flag stays stale, and parent `TransformNode`s never know they should rebuild the world matrix. Read is fine, write is dangerous.

## 5. `*Squared` over actual length / distance

Wherever you compare distances:

```ts
// BAD - two sqrt calls per comparison
if (Vector3.Distance(a, p) < radius) { ... }

// GOOD - no sqrt
const r2 = radius * radius;
if (Vector3.DistanceSquared(a, p) < r2) { ... }
```

Same for `length()` vs `lengthSquared()`. The savings compound: for 1000 entities you save 1000 sqrt per frame.

## 6. Cache `updateFlag`

```ts
public updateFlag: number = -1;   // math.vector.ts:6147
public markAsUpdated();           // math.vector.ts:6161
```

Every mutating Matrix call bumps `updateFlag`. The shader uniform cache, the world-matrix cache on each TransformNode, and bone palettes all compare flags instead of doing 16-float compares. Your code can play the same trick:

```ts
let lastFlag = -2;
let derivedValue: number;
function compute(mat: Matrix) {
    if (mat.updateFlag !== lastFlag) {
        derivedValue = mat.determinant();
        lastFlag = mat.updateFlag;
    }
    return derivedValue;
}
```

## 7. Identity short-circuits exist; use them

```ts
mat.isIdentity()         // math.vector.ts:6195 - cached
mat.isIdentityAs3x2()    // math.vector.ts:6225 - cached
Matrix.IsIdentity(quat)  // for Quaternion, math.vector.ts:5489
```

`multiplyToRef` (`math.vector.ts:6731-6744`) and `invertToRef` (`math.vector.ts:6522-6534`) already short-circuit when the source is identity. If you wrap your own transform pipeline, replicate this: identity is *the most common* matrix in a scene (any unrotated, unscaled, untranslated node).

## 8. The V8 hack: do not delete

```ts
// math.vector.ts:1195
static _V8PerformanceHack = new Vector3(0.5, 0.5, 0.5) as DeepImmutable<Vector3>;
```

Same trick on `Vector2` (`math.vector.ts:115`), `Vector4` (`math.vector.ts:3489` area), `Quaternion` (`math.vector.ts:4500`), `Matrix` does not need it (typed-array backed), `Color3` (`math.color.ts:42`), `Color4` (`math.color.ts:1027`).

The comment in the source explains it bluntly: if the first instance V8 sees has integer `0` slots, V8 commits the hidden class to Smi (small-integer) storage. The moment a later instance gets `0.5`, V8 falls back to double storage and the *original* instance is now a slow polymorphic-call poison pill that drags down every site that touches it.

The hack forces V8 into double mode immediately by allocating a double-valued instance at module load. Removing it has been measured to regress vector-heavy benchmarks by ~20%.

## 9. Float64 matrices when you need them

```ts
import { PerformanceConfigurator } from "@babylonjs/core/Engines/performanceConfigurator";
PerformanceConfigurator.MatrixUse64Bits = true;   // must be set BEFORE any Matrix is built
```

Halves matrix-multiplication throughput but is required for very large worlds. The flag is read by the `Matrix` constructor (`math.vector.ts:6184`) when it allocates `_m`. Mixed precision in the same scene is not supported.

## 10. Avoid Euler intermediate steps

`mesh.rotation` (Vector3 Euler) is friendly to read in code, but every set requires Euler -> quaternion -> matrix conversion. If you are driving rotations procedurally, keep them as quaternions:

```ts
// SLOW path
mesh.rotation.y += 0.01;          // triggers gimbal-prone conversion each frame

// FAST path
mesh.rotationQuaternion ??= Quaternion.Identity();
const incr = Quaternion.RotationAxis(Vector3.UpReadOnly, 0.01);
mesh.rotationQuaternion.multiplyInPlace(incr);
```

Quaternion-quaternion multiply is 16 multiplies and 12 adds. Quaternion-from-Euler is two sin/cos pairs *plus* the multiplies.

## 11. Don't lerp matrices linearly

`Matrix.Lerp` (`math.vector.ts:7856`) is element-wise and produces sheared garbage halfway through unless start and end are extremely close. Use:

```ts
Matrix.DecomposeLerp(a, b, t);          // math.vector.ts:7894
Matrix.DecomposeLerpToRef(a, b, t, out); // math.vector.ts:7913
```

Which decomposes both matrices, lerps T and S linearly, slerps R, and recomposes. ~3x slower than `Lerp` per call but correct.

## 12. Reuse curves and paths

`new Path3D` runs an O(N) Frenet-frame pass over all your control points. If the path is animated, do not rebuild it:

```ts
path.update(newControlPoints, firstNormal?, alignTangentsWithPath?);  // math.path.ts:741
```

The internal `_curve`, `_tangents`, `_normals`, `_binormals`, `_distances` arrays are reused.

## 13. Bench before you sprinkle `*ToRef`

The biggest perf wins come from:
1. Eliminating allocations inside `onBeforeRender` callbacks (most impactful).
2. Using `DistanceSquared` for proximity queries (very high impact for spatial games).
3. Setting `rotationQuaternion` instead of mutating `rotation`.

Allocation-removal in code paths that run once per scene change does nothing measurable. Use the browser's Performance profiler to find your actual hotspots.

## See also

- `vectors.md` - the `*ToRef` API surface for Vector2/3/4.
- `matrices.md` - identity caches, `updateFlag`, `Use64Bits`.
- `quaternions.md` - `Quaternion.SmoothToRef` for frame-rate-independent easing.
