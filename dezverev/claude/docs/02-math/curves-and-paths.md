# Curves and Paths

All in `packages/dev/core/src/Maths/math.path.ts`. These types are *logical* (not meshes): they produce arrays of points you then feed into `MeshBuilder.CreateLines`, `CreateRibbon`, `CreateTube`, or animation paths.

## Hierarchy

| Type | Purpose |
|------|---------|
| `BezierCurve` (`math.path.ts:19`) | Pure utility - 2D timing curve interpolation. |
| `Angle` (`math.path.ts:57`) | Radians/degrees wrapper with constructors from points or vectors. |
| `Arc2` (`math.path.ts:138`) | Circular arc through three 2D points. |
| `Path2` (`math.path.ts:214`) | Polyline / shape in 2D space, with line/arc/Bezier "lineTo" semantics. |
| `Path3D` (`math.path.ts:498`) | A 3D polyline, with computed Frenet frame (tangent, normal, binormal). |
| `Curve3` (`math.path.ts:979`) | Static factories for parametric 3D curves: Bezier, Hermite, Catmull-Rom, Arc. |
| `Orientation` (`math.path.ts:9`) | enum `{ CW = 0, CCW = 1 }` |

## Curve3 - parametric 3D curves

`Curve3` is the entry point for everything spline-shaped. It is a thin wrapper around `Vector3[]` plus a cached length. The interesting code is in the static factories:

### Quadratic Bezier

```ts
Curve3.CreateQuadraticBezier(v0, v1, v2, nbPoints): Curve3;
// math.path.ts:991
```

- `v0` start point
- `v1` control point (the curve does NOT pass through it)
- `v2` end point
- `nbPoints` total samples. Clamped to a minimum of 3 (`math.path.ts:992`).

Outputs `nbPoints + 1` Vector3s.

### Cubic Bezier

```ts
Curve3.CreateCubicBezier(v0, v1, v2, v3, nbPoints): Curve3;
// math.path.ts:1013
```

- `v0` start, `v3` end (curve passes through these)
- `v1`, `v2` control points (curve does not)
- `nbPoints` clamped to minimum 4 (`math.path.ts:1014`)

### Hermite spline

```ts
Curve3.CreateHermiteSpline(p1, t1, p2, t2, nSeg): Curve3;
// math.path.ts:1035
```

- `p1` start, `p2` end (passes through)
- `t1` tangent at start, `t2` tangent at end (direction *and* magnitude both matter; the magnitude controls how "wide" the curve is around the endpoints)

Internally just samples `Vector3.Hermite` (`math.vector.ts:2755`) at `i/nSeg`.

### Catmull-Rom spline

```ts
Curve3.CreateCatmullRomSpline(points, nbPoints, closed?): Curve3;
// math.path.ts:1051
```

- `points` array of at least 4 control points; the spline passes through *all of them*.
- `nbPoints` segments *between each pair* of control points (so the total point count is roughly `points.length * nbPoints`).
- `closed` true wraps the spline back to the first point.

The non-closed case duplicates the first and last control points (`math.path.ts:1068-1071`) so the curve has well-defined tangents at the endpoints (otherwise you would need phantom neighbours).

### Arc through three points

```ts
Curve3.ArcThru3Points(first, second, third, steps?, closed?, fullCircle?): Curve3;
// math.path.ts:1097
```

- Three points pin a circle in 3D space (assuming they are not colinear; otherwise returns an empty curve).
- `steps` resolution. Default 32.
- `closed = true` adds a chord from `third` back to `first`.
- `fullCircle = true` traces the entire circle, not just the arc segment.

### Concatenation

```ts
curveA.continue(curveB): Curve3;
// math.path.ts:1180
```

Translates `curveB` so its first point lands on `curveA`'s last point, then appends - useful for chaining bezier segments to a Hermite, etc.

## Path3D - polyline with Frenet frame

```ts
new Path3D(path: Vector3[], firstNormal?: Vector3 | null, raw?: boolean, alignTangentsWithPath?: boolean);
// math.path.ts:529
```

What it computes (during construction and in `update`):

- `_tangents[i]` (`math.path.ts:573` accessor) - unit vector pointing along the curve at point i.
- `_normals[i]` (`math.path.ts:581`) - unit vector perpendicular, propagated to be smooth.
- `_binormals[i]` (`math.path.ts:589`) - `tangent x normal`.
- `_distances[i]` (`math.path.ts:597`) - cumulative arclength from start.

Parameters:

- `firstNormal` - the engine cannot know which way "up" is around an arbitrary tangent. If you pass `null` (default), it picks an arbitrary perpendicular; the rest of the path is propagated via parallel transport. If you pass `Vector3.Up()`, the very first normal is whatever component of `(0,1,0)` is perpendicular to the first tangent.
- `raw = true` skips the per-point normalisation of tangents (so the magnitudes encode speed). Useful for representing acceleration along a path.
- `alignTangentsWithPath = true` uses the *forward* segment direction at each point instead of the average of prev/next - sharper corners.

### Interpolation API

```ts
path.getCurve(): Vector3[];                  // math.path.ts:550 - raw control points
path.getPoints(): Vector3[];                 // math.path.ts:558 - alias of getCurve
path.length(): number;                       // math.path.ts:565 - total arclength
path.getDistances(): number[];               // math.path.ts:597
path.getTangents(): Vector3[];               // math.path.ts:573
path.getNormals(): Vector3[];                // math.path.ts:581
path.getBinormals(): Vector3[];              // math.path.ts:589

// All "At" calls take a normalised position in [0, 1] along arclength.
path.getPointAt(position): Vector3;          // math.path.ts:606
path.getTangentAt(position, interpolated?);  // math.path.ts:616
path.getNormalAt(position, interpolated?);   // math.path.ts:627
path.getBinormalAt(position, interpolated?); // math.path.ts:638
path.getDistanceAt(position): number;        // math.path.ts:648 — just length * position
path.getPreviousPointIndexAt(position);      // math.path.ts:657
path.getSubPositionAt(position);             // math.path.ts:667 - 0..1 between the two control points

path.getClosestPositionTo(target: Vector3);  // math.path.ts:677 - inverse of getPointAt
path.slice(start, end);                      // math.path.ts:701 - returns a sub-Path3D

path.update(path, firstNormal?, alignTangentsWithPath?);
// math.path.ts:741 - in-place reuse for animation
```

`interpolated = true` gives a smoothly interpolated frame between the two surrounding control points (uses an interpolation matrix); `false` (default) snaps to the previous control point's frame.

### Worked example: orient a mesh along a tube

```ts
import { Path3D, Vector3, Quaternion } from "@babylonjs/core/Maths/math.vector"; // and math.path

const points = [/* ... 50 Vector3s ... */];
const path = new Path3D(points, Vector3.Up());

const tube = MeshBuilder.CreateTube("t", { path: points, radius: 0.3 }, scene);
const car = scene.getMeshByName("car")!;
car.rotationQuaternion ??= Quaternion.Identity();

let t = 0;
scene.onBeforeRenderObservable.add(() => {
    t = (t + 0.002) % 1;
    car.position.copyFrom(path.getPointAt(t));
    // Build orientation from the Frenet frame.
    const fwd = path.getTangentAt(t, true);
    const up  = path.getNormalAt(t, true);
    Quaternion.FromLookDirectionLHToRef(fwd, up, car.rotationQuaternion);
});
```

## Path2 - 2D polylines / shapes

```ts
new Path2(x, y);                      // math.path.ts:228
Path2.StartingAt(x, y);               // math.path.ts:489 - same thing, prettier syntax

path.addLineTo(x, y);                 // math.path.ts:238
path.addArcTo(midX, midY, endX, endY, numberOfSegments = 36);   // math.path.ts:258
path.addQuadraticCurveTo(controlX, controlY, endX, endY, numberOfSegments = 36); // math.path.ts:292
path.addBezierCurveTo(otX, otY, dtX, dtY, endX, endY, numberOfSegments = 36);    // math.path.ts:322
path.close();                         // math.path.ts:408

path.length(): number;                // math.path.ts:416
path.area(): number;                  // signed (shoelace), math.path.ts:431
path.getPoints(): Vector2[];          // math.path.ts:446
path.getPointAtLengthPosition(t);     // math.path.ts:455
path.isPointInside(point: Vector2);   // math.path.ts:354
```

`Path2` is the building block for `MeshBuilder.CreatePolygon`, `ExtrudePolygon`, and the GUI line API. The `isPointInside` uses a standard horizontal raycast through the polygon edges, with care for edge-coincident points.

## BezierCurve.Interpolate

```ts
BezierCurve.Interpolate(t, x1, y1, x2, y2): number;     // math.path.ts:29
```

This is the "timing curve" you would write in CSS as `cubic-bezier(x1, y1, x2, y2)`. `t` is the *x* you want; the routine does five Newton iterations to invert the curve and return the corresponding *y*. It assumes the start point is `(0,0)` and the end is `(1,1)`, matching CSS easing convention. Use it for animation easings; for spatial curves use `Curve3.CreateCubicBezier`.

## Angle

```ts
new Angle(radians);                          // math.path.ts:64 - wraps into [0, 2π)
Angle.FromRadians(r): Angle;                 // math.path.ts:122
Angle.FromDegrees(d): Angle;                 // math.path.ts:130
Angle.BetweenTwoPoints(a: Vector2, b: Vector2);  // math.path.ts:93
Angle.BetweenTwoVectors(a, b);               // works for V2/V3/V4, math.path.ts:105

angle.degrees(): number;                     // math.path.ts:75
angle.radians(): number;                     // math.path.ts:83
```

## Arc2

```ts
new Arc2(startPoint, midPoint, endPoint);    // math.path.ts:166
arc.centerPoint;                             // math.path.ts:142
arc.radius;                                  // math.path.ts:146
arc.angle: Angle;                            // arc sweep, math.path.ts:150
arc.startAngle: Angle;                       // math.path.ts:154
arc.orientation: Orientation;                // CW / CCW, math.path.ts:158
```

The constructor solves the circumscribed circle of three points using the standard determinant formula (`math.path.ts:174-184`). Orientation is decided by which way around the circle you travel between the three points.

## When to use which

- Drawing a UI shape with curves and arcs: **Path2** + `MeshBuilder.CreatePolygon` or `ExtrudePolygon`.
- Animating a camera or vehicle along a spline: build a **Curve3** (e.g. `CreateCatmullRomSpline`), wrap it in a **Path3D**, then sample.
- A tube/ribbon mesh that follows a curve: pass the **Curve3** points to `MeshBuilder.CreateTube` / `CreateRibbon`. Use **Path3D** if you also need the normal/binormal frame.
- An easing function for time-based animation: **BezierCurve.Interpolate**.
- The cheap parametric `Vector3.Hermite` / `Vector3.CatmullRom` when you do not want a whole curve object - call them yourself inside a loop.

## See also

- `vectors.md` - `Vector3.Hermite`, `Vector3.CatmullRom`, `Vector3.SlerpToRef`.
- `quaternions.md` - building orientations from a Frenet frame.
- `coordinate-systems.md` - tangent direction sign flips with handedness.
