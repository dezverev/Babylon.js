# Babylon.js Math Subsystem

This is a deep-dive into the math primitives that underpin every other system in Babylon.js: meshes, cameras, animations, physics, post-processes. If a function takes a number that points into 3-space, it lives in this module.

All source lives under `packages/dev/core/src/Maths/` and is re-exported through `Maths/index.ts`.

## What is in the library

| File | Exports |
|------|---------|
| `math.vector.ts` | `Vector2`, `Vector3`, `Vector4`, `Quaternion`, `Matrix`, `TmpVectors` |
| `math.color.ts` | `Color3`, `Color4`, `TmpColors` |
| `math.path.ts` | `Path2`, `Path3D`, `Curve3`, `BezierCurve`, `Angle`, `Arc2` |
| `math.plane.ts` | `Plane` (ax + by + cz + d = 0) |
| `math.frustum.ts` | `Frustum` (six-plane camera volume) |
| `math.scalar.ts` / `math.scalar.functions.ts` | `Scalar` object plus tree-shakeable functions (`Lerp`, `Clamp`, `Hermite`, `SmoothStep`, ...) |
| `math.constants.ts` | `Epsilon`, `ToGammaSpace`, `ToLinearSpace`, `PHI` |
| `math.axis.ts` | `Axis.X/Y/Z`, `Space` enum (`LOCAL`/`WORLD`/`BONE`), `Coordinate` enum |
| `math.size.ts` | `Size`, `ISize` |
| `math.viewport.ts` | `Viewport` (used by `Project`/`Unproject`) |
| `math.geospatial.ts` / `math.geospatial.functions.ts` | WGS84 / cartographic helpers |
| `math.isovector.ts` | Integer (i, j) icosahedron lattice |
| `math.polar.ts` | Polar/spherical coordinates |
| `math.like.ts` | `IVector*Like` / `IMatrixLike` / `IQuaternionLike` shape interfaces |
| `tensor.ts` | Internal `Tensor<N, I>` generic the vectors implement |
| `halton2DSequence.ts` | Low-discrepancy 2D sequence (used for TAA/jitter) |

Pointer files (e.g. `vectors.md`, `matrices.md`, etc.) drill into the key types.

## Design philosophy

### Object-of-properties, not struct-of-arrays

A `Vector3` is a plain object with `x`, `y`, `z` (or `_x/_y/_z` plus getters that mark dirty — see `math.vector.ts:1217-1257`). `Matrix` holds a private `Tuple<number, 16>` typed array (`Float32Array` or `Float64Array` depending on `PerformanceConfigurator.MatrixUse64Bits`, `math.vector.ts:6149`, `math.vector.ts:6132-6134`). This is friendly to V8 hidden-class optimisation and to engine consumers that read `.x`/`.y`/`.z` directly. There is no SIMD path.

The V8 "performance hack" is real and visible: every public vector class declares e.g. `static _V8PerformanceHack = new Vector3(0.5, 0.5, 0.5)` (`math.vector.ts:1195`, `math.vector.ts:115`, `math.vector.ts:4500`, `math.color.ts:42`). This forces V8 to commit the hidden class to *floats* immediately, so subsequent `new Vector3(...)` calls do not deopt the original instances.

### Three flavours of every operation

Babylon's math API is built around the trade-off between expression and allocation:

| Suffix | Allocates | Mutates | Example |
|--------|-----------|---------|---------|
| `foo(other)` | yes - returns new | no | `a.add(b)` (`math.vector.ts:1385`) |
| `fooInPlace(other)` | no | this | `a.addInPlace(b)` (`math.vector.ts:1355`) |
| `fooToRef(other, result)` | no | result | `a.addToRef(b, out)` (`math.vector.ts:1396`) |

Same pattern at the static level: `Vector3.TransformCoordinates` vs `TransformCoordinatesToRef` (`math.vector.ts:2552`, `math.vector.ts:2567`), `Vector3.Lerp` vs `Vector3.LerpToRef` (`math.vector.ts:2835`, `math.vector.ts:2850`), `Matrix.Compose` vs `Matrix.ComposeToRef` (`math.vector.ts:7465`, `math.vector.ts:7480`), etc.

**Rule of thumb:** anything inside `Scene.onBeforeRenderObservable`, `Animatable._animate`, a physics callback, or a tight `for` loop should be using `*ToRef` and a preallocated buffer (see `TmpVectors`, covered in `performance-tips.md`).

### Tensor base type

All vector classes implement the internal `Tensor<N, I>` (`tensor.ts`). `Vector3.dimension` is `[3]`, `Matrix.dimension` is `[4, 4]`, `rank` is `1` for vectors and `2` for matrices (`math.vector.ts:1210-1215`, `math.vector.ts:6122-6127`). This is mostly used for type-level shape constraints; in practice you call concrete methods.

### Tree-shakeable scalars

`math.scalar.functions.ts` exports the actual algorithms as plain functions: `Clamp` (`math.scalar.functions.ts:134`), `Lerp` (`math.scalar.functions.ts:53`), `Hermite` (`math.scalar.functions.ts:100`), `SmoothStep` (`math.scalar.functions.ts:278`), `NormalizeRadians` (`math.scalar.functions.ts:143`), `RandomRange` (`math.scalar.functions.ts:39`), `MoveTowards`, `LerpAngle`, etc. `math.scalar.ts:9` then bundles them as a `Scalar` namespace with extra `TwoPi`, `Sign`, `Log2`. Prefer the function imports for bundle size.

## Coordinate system: left-handed by default

A new `Scene` is left-handed. The flag is `scene.useRightHandedSystem` (`scene.ts:1316-1329`). In LH:

- X to the right
- Y up
- Z **into** the screen (i.e. `Vector3.Forward()` returns `(0, 0, 1)`, `math.vector.ts:2494`)
- Triangle winding for front faces is clockwise

Set `scene.useRightHandedSystem = true` to switch the renderer to RH (Z out of the screen, glTF / Blender / Three.js / OpenGL convention). The flag flips projection matrix construction (`Matrix.PerspectiveFovLH` vs `Matrix.PerspectiveFovRH`, `math.vector.ts:8405`, `math.vector.ts:8512`), view matrix construction (`Matrix.LookAtLH`/`LookAtRH`, `math.vector.ts:7946`, `math.vector.ts:8005`), and culling order; it does **not** mirror your meshes - you are responsible for choosing the right `Forward()`/`Backward()` overload (`math.vector.ts:2494`, `math.vector.ts:2503`). See `coordinate-systems.md` for details and glTF interop.

`Axis.X`, `Axis.Y`, `Axis.Z` (`math.axis.ts:14-21`) are absolute world basis vectors — `Axis.Z` is `(0,0,1)` regardless of handedness, so when you pass it to `Quaternion.RotationAxis` keep in mind which way "forward" actually is.

## Epsilon

`Epsilon = 0.001` (`math.constants.ts:25`). It is exported as `let` (with a comment) so build pipelines and `BABYLON.Epsilon` overrides can globally retune it. Default is generous compared to FP machine epsilon, intentionally - it is calibrated for visual identity, not numeric identity.

## Where each topic is covered

- `vectors.md` — `Vector2`/`Vector3`/`Vector4`
- `matrices.md` — `Matrix`, projection/view, decomposition
- `quaternions.md` — `Quaternion`, Euler/axis-angle conversions, Slerp
- `color.md` — `Color3`/`Color4`, gamma/linear, HSV
- `curves-and-paths.md` — `Curve3`, `Path3D`, Bezier/Hermite/CatmullRom
- `coordinate-systems.md` — handedness, glTF, conversion
- `performance-tips.md` — `TmpVectors`, `*ToRef` discipline, V8 caveats
