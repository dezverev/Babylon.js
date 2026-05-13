# Vectors: Vector2, Vector3, Vector4

All three live in `packages/dev/core/src/Maths/math.vector.ts`. They share a common shape (`Vector<N, I>` interface, `math.vector.ts:24-73`), so reading one teaches you the others. `Vector3` is the most heavily used and the most heavily optimised.

## Class layout

| Class | File:line | Storage | Dirty tracking |
|-------|-----------|---------|----------------|
| `Vector2` | `math.vector.ts:107` | public `x`, `y` numbers | none |
| `Vector3` | `math.vector.ts:1187` | private `_x`, `_y`, `_z`; getters/setters set `_isDirty` | `_isDirty` flag, `math.vector.ts:1227` |
| `Vector4` | `math.vector.ts:3401` | public `x`, `y`, `z`, `w` numbers | none |

`Vector3` is special because `TransformNode.position` listens for changes; assigning `mesh.position.x = 2` flips `_isDirty` so the world matrix knows to recompute. If you mutate the underlying `_x` directly (you shouldn't, but the field is `public` for the engine's own use) you bypass the dirty flag.

## Construction

```ts
import { Vector2, Vector3, Vector4 } from "@babylonjs/core/Maths/math.vector";

// Constructors - all components default to 0 (w defaults to 1 in Quaternion only)
new Vector2();              // {0, 0}                  math.vector.ts:133
new Vector3();              // {0, 0, 0}               math.vector.ts:1265
new Vector4(1, 2, 3, 1);    // homogeneous point       math.vector.ts:3491
```

### Static factories

```ts
Vector3.Zero();             // (0, 0, 0)               math.vector.ts:2391
Vector3.One();              // (1, 1, 1)               math.vector.ts:2398
Vector3.Up();               // (0, 1, 0)               math.vector.ts:2406
Vector3.Down();             // (0, -1, 0)              math.vector.ts:2485
Vector3.Right();            // (1, 0, 0)               math.vector.ts:2511
Vector3.Left();             // (-1, 0, 0)              math.vector.ts:2519
Vector3.Forward(rightHandedSystem?: boolean);   // (0, 0, ±1)  math.vector.ts:2494
Vector3.Backward(rightHandedSystem?: boolean);  // (0, 0, ∓1)  math.vector.ts:2503

Vector3.FromArray(array, offset?);              // math.vector.ts:2330
Vector3.FromFloatArray(typed, offset?);         // math.vector.ts:2341
Vector3.FromArrayToRef(array, offset, result);  // math.vector.ts:2353
Vector3.FromFloatsToRef(x, y, z, result);       // math.vector.ts:2382
Vector3.Random(min?, max?);                     // math.vector.ts:2529
```

### Read-only singletons (never new())

Use these in tight loops and as defaults to avoid allocation. They are *frozen by convention*; mutating them poisons the engine.

```ts
Vector3.ZeroReadOnly       // math.vector.ts:2469
Vector3.OneReadOnly        // math.vector.ts:2476
Vector3.UpReadOnly         // math.vector.ts:2413
Vector3.DownReadOnly       // math.vector.ts:2420
Vector3.LeftReadOnly       // math.vector.ts:2434
Vector3.RightReadOnly      // math.vector.ts:2427
Vector3.LeftHandedForwardReadOnly   // math.vector.ts:2441
Vector3.RightHandedForwardReadOnly  // math.vector.ts:2448
Vector3.LeftHandedBackwardReadOnly  // math.vector.ts:2455
Vector3.RightHandedBackwardReadOnly // math.vector.ts:2462
```

## Common instance operations

Every operation comes in three flavours (`foo`, `fooInPlace`, `fooToRef`). The examples below show Vector3 - V2/V4 mirror them.

### Addition / subtraction

```ts
const a = new Vector3(1, 2, 3);
const b = new Vector3(4, 5, 6);

a.add(b);              // new Vector3(5, 7, 9)         math.vector.ts:1385
a.addInPlace(b);       // mutates a, returns a         math.vector.ts:1355
a.addToRef(b, out);    // writes into out              math.vector.ts:1396

a.subtract(b);                                          // math.vector.ts:1424
a.subtractInPlace(b);                                   // math.vector.ts:1410
a.subtractToRef(b, out);                                // math.vector.ts:1435
a.subtractFromFloats(4, 5, 6);                          // math.vector.ts:1447
a.subtractFromFloatsToRef(4, 5, 6, out);                // math.vector.ts:1460
```

### Scaling and negation

```ts
a.scale(2);                 // returns new
a.scaleInPlace(2);          // mutates
a.scaleToRef(2, out);
a.scaleAndAddToRef(2, out); // out += a * 2  - useful for accumulators

a.negate();           // math.vector.ts:1473
a.negateInPlace();    // math.vector.ts:1482
```

### Length and normalisation

```ts
a.length();           // sqrt(x² + y² + z²)
a.lengthSquared();    // x² + y² + z² - prefer for comparisons (no sqrt)

a.normalize();              // in-place, returns this              math.vector.ts:1994
a.normalizeFromLength(L);   // in-place, skips sqrt if L provided  math.vector.ts:2062
a.normalizeToNew();         // allocates a new Vector3             math.vector.ts:2075
a.normalizeToRef(out);      // writes into out                     math.vector.ts:2085

Vector3.Normalize(v);            // static, allocates    math.vector.ts:2915
Vector3.NormalizeToRef(v, out);                          // math.vector.ts:2928
```

`normalizeFromLength` short-circuits when `len === 0 || len === 1` (`math.vector.ts:2063`). That means **a zero vector stays zero after normalize**, not NaN. This is by design - many call sites rely on it.

### Dot product

```ts
Vector3.Dot(a, b);    // returns a scalar             math.vector.ts:2865
```

There is no instance method; this is intentionally static because the result is a number, not a vector.

### Cross product

Cross is the only common op that fundamentally differs between Vector2 (no cross) and Vector3 (vector cross). It is also handedness-sensitive: in a left-handed scene, `Vector3.Cross(Right, Up)` is `Forward()` (`(0,0,1)`); in RH it is `Backward()`.

```ts
const c = a.cross(b);                          // instance, allocates  math.vector.ts:2051
Vector3.Cross(a, b);                           // static, allocates    math.vector.ts:2886
Vector3.CrossToRef(a, b, out);                 // no allocation        math.vector.ts:2901
```

### Distance / centre / clamp

```ts
Vector3.Distance(a, b);              // math.vector.ts:3159
Vector3.DistanceSquared(a, b);       // math.vector.ts:3170
Vector3.Center(a, b);                // math.vector.ts:3342
Vector3.CenterToRef(a, b, out);      // math.vector.ts:3354

Vector3.Clamp(v, min, max);          // math.vector.ts:2699
Vector3.ClampToRef(v, min, max, o);  // math.vector.ts:2716
Vector3.Minimize(left, right);       // componentwise min  math.vector.ts:3131
Vector3.Maximize(left, right);       // componentwise max  math.vector.ts:3145
v.minimizeInPlace(other);            // in-place variants exist for V3
v.maximizeInPlace(other);
```

### Lerp / Hermite / Catmull-Rom / Slerp

```ts
Vector3.Lerp(start, end, t);                 // math.vector.ts:2835
Vector3.LerpToRef(start, end, t, out);       // math.vector.ts:2850

Vector3.Hermite(p1, t1, p2, t2, amount);     // math.vector.ts:2755
Vector3.Hermite1stDerivative(...);           // math.vector.ts:2785

Vector3.CatmullRom(v1, v2, v3, v4, amount);  // math.vector.ts:2655

Vector3.SlerpToRef(v0, v1, slerp, result);   // spherical lerp of direction
                                             // math.vector.ts:2272
Vector3.SmoothToRef(src, goal, dt, lerpTime, result); // critically-damped follow
                                             // math.vector.ts:2318
```

### Reflection, angles, projection onto triangle

```ts
Vector3.Reflect(direction, normal);                // math.vector.ts:2992
Vector3.ReflectToRef(direction, normal, out);      // math.vector.ts:3003
Vector3.GetAngleBetweenVectors(v0, v1, normal);    // signed angle, math.vector.ts:2183
Vector3.GetAngleBetweenVectorsOnPlane(...);        // math.vector.ts:2208
Vector3.ProjectOnTriangleToRef(v, p0, p1, p2, ref);// math.vector.ts:3191
```

## Transforming vectors by matrices

This is the trickiest API to get right because translation only applies to *coordinates* (points), not to *normals* (directions). Babylon makes the distinction explicit:

```ts
// Treats v as a point (uses the full 4x4 including translation column).
// Divides by w at the end for perspective correctness.
Vector3.TransformCoordinates(vector, matrix);            // math.vector.ts:2552
Vector3.TransformCoordinatesToRef(v, m, out);            // math.vector.ts:2567
Vector3.TransformCoordinatesFromFloatsToRef(x,y,z,m,o);  // math.vector.ts:2583

// Treats v as a direction (ignores translation, no w-divide).
// Use this for normals or basis vectors.
Vector3.TransformNormal(vector, matrix);                 // math.vector.ts:2605
Vector3.TransformNormalToRef(v, m, out);                 // math.vector.ts:2620
Vector3.TransformNormalFromFloatsToRef(x,y,z,m,o);       // math.vector.ts:2636
```

Vector2 has equivalents (`Vector2.Transform`, `math.vector.ts:1068`, `Vector2.TransformToRef`, `math.vector.ts:1080`), Vector4 has its own that promote a Vector3 to a homogeneous point (`Vector4.TransformCoordinates`, `math.vector.ts:4366`).

### Project / Unproject (screen <-> world)

The screen-to-world helpers live on `Vector3`:

```ts
// World -> screen (xy in viewport pixels, z is depth 0..1).
Vector3.Project(vector, world, viewProjection, viewport);             // math.vector.ts:2942
Vector3.ProjectToRef(vector, world, transform, viewport, out);        // math.vector.ts:2958

// Screen -> world. Three overloads:
Vector3.Unproject(source, viewportW, viewportH, world, view, projection); // math.vector.ts:3041
Vector3.UnprojectToRef(source, vw, vh, world, view, projection, out);     // math.vector.ts:3068
Vector3.UnprojectFromTransform(source, vw, vh, world, viewProj);          // math.vector.ts:3020
Vector3.UnprojectFloatsToRef(sx, sy, sz, vw, vh, w, v, p, out);           // math.vector.ts:3095
```

`viewport` is the `Viewport` instance Babylon attaches to each camera. The two-matrix overload is faster when you already have `view * projection` precomputed (the engine caches it on the scene as `scene.getTransformMatrix()`).

### Complete worked example: world-space picking

```ts
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

// One temp from the global pool (see performance-tips.md).
const tmp = Vector3.Zero();
function screenToGroundY(scene, screenX, screenY) {
    const engine = scene.getEngine();
    Vector3.UnprojectToRef(
        new Vector3(screenX, screenY, 0),
        engine.getRenderWidth(),
        engine.getRenderHeight(),
        Matrix.IdentityReadOnly,
        scene.getViewMatrix(),
        scene.getProjectionMatrix(),
        tmp
    );
    // tmp is now in world space at near plane; do a ray-vs-plane from camera.
    return tmp;
}
```

(Use `Scene.createPickingRay` for the high-level version; the snippet above shows what it does under the hood.)

## Vector4 specifics

`Vector4` (`math.vector.ts:3401`) is mostly a homogeneous Vector3. Notable extras:

- `Vector4.FromVector3(v3, w?)` (`math.vector.ts:4466`)
- `Vector4.TransformCoordinates(vec3, matrix)` — takes a Vector3, returns a Vector4 with w (`math.vector.ts:4366`)
- `Vector4.TransformNormal(vec4, matrix)` (`math.vector.ts:4416`)
- No `cross` (the 4D cross does not have one canonical definition).

Vector4 is also used as colour-with-alpha for UVs, tangents (`mesh.tangent`), and skinning matrix indices.

## Vector2 specifics

`Vector2` (`math.vector.ts:107`) has no z, but supports interop with Vector3 via:
- `v2.addVector3(v3)` — adds only x/y (`math.vector.ts:302`)
- `Vector2.PointInTriangle(p, p0, p1, p2)` — barycentric test (`math.vector.ts:1098`)
- `Vector2.DistanceOfPointFromSegment(p, segA, segB)` (`math.vector.ts:1163`)
- `Vector2.Transform(v, matrix4x4)` — multiplies as a 2D vector + w=1 against the 4x4 (`math.vector.ts:1068`)

## Performance gotchas

### Never allocate in render callbacks

```ts
// BAD - allocates two Vector3 per frame per mesh
scene.onBeforeRenderObservable.add(() => {
    mesh.position = mesh.position.add(new Vector3(0.01, 0, 0));
});

// GOOD - one allocation total
const velocity = new Vector3(0.01, 0, 0);
scene.onBeforeRenderObservable.add(() => {
    mesh.position.addInPlace(velocity);
});

// EVEN BETTER - no allocations
import { TmpVectors } from "@babylonjs/core/Maths/math.vector";
scene.onBeforeRenderObservable.add(() => {
    TmpVectors.Vector3[0].set(0.01, 0, 0);
    mesh.position.addInPlace(TmpVectors.Vector3[0]);
});
```

### Prefer `*Squared` for distance comparisons

`Vector3.DistanceSquared` (`math.vector.ts:3170`) avoids a sqrt; comparing squared distances against a squared threshold is mathematically identical.

### Read-only singletons

`Vector3.UpReadOnly` is convention, not a frozen object. Don't pass it where the callee might mutate. The engine treats them as immutable.

### V8 representation lock

When you load the bundle, the first thing `math.vector.ts` does is `static _V8PerformanceHack = new Vector3(0.5, 0.5, 0.5)` (`math.vector.ts:1195`). This is *not* dead code - removing it regresses V8 by forcing later non-integer constructions to invalidate the hidden class. Do not "clean it up".

### `_isDirty` is for the engine, not for you

`Vector3._isDirty` (`math.vector.ts:1227`) lets `TransformNode` skip world-matrix recomputation. If you assemble a position via `.x = ...; .y = ...; .z = ...` instead of `.set(...)` or `.copyFromFloats(...)`, the dirty flag still triggers (because the setters set it). But if you reach into `_x` directly, the parent node will not know.

## See also

- `quaternions.md` — rotating vectors without gimbal lock.
- `matrices.md` — building the transformation matrices fed into `TransformCoordinates`.
- `performance-tips.md` — `TmpVectors` pool and benchmarks.
