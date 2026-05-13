# Coordinate Systems

Babylon.js is **left-handed (LH) and Y-up by default**. The renderer can be switched to right-handed (RH) per scene, but you cannot mix - the scene-wide flag determines what projection and view matrices come out of the engine.

## The flag

```ts
// packages/dev/core/src/scene.ts:1316-1329
private _useRightHandedSystem = false;
public set useRightHandedSystem(value: boolean) {
    if (this._useRightHandedSystem === value) {
        return;
    }
    this._useRightHandedSystem = value;
    this.markAllMaterialsAsDirty(Constants.MATERIAL_MiscDirtyFlag);
}
public get useRightHandedSystem(): boolean {
    return this._useRightHandedSystem;
}
```

Setting it dirties all materials (the GLSL needs to flip a sign somewhere in lighting); make the call once, at scene creation:

```ts
const scene = new Scene(engine);
scene.useRightHandedSystem = true;     // RH (glTF, Three.js, Blender)
// scene.useRightHandedSystem = false; // LH default (Unity, DirectX)
```

## What changes

### Forward direction

```ts
// math.vector.ts:2494
public static Forward(rightHandedSystem: boolean = false): Vector3 {
    return new Vector3(0.0, 0.0, rightHandedSystem ? -1.0 : 1.0);
}
// math.vector.ts:2503
public static Backward(rightHandedSystem: boolean = false): Vector3 {
    return new Vector3(0.0, 0.0, rightHandedSystem ? 1.0 : -1.0);
}
```

- LH: `Forward()` = `(0, 0, +1)`, Z goes into the screen.
- RH: `Forward()` = `(0, 0, -1)`, Z comes out of the screen.

The read-only singletons follow suit: `Vector3.LeftHandedForwardReadOnly` (`math.vector.ts:2441`), `Vector3.RightHandedForwardReadOnly` (`math.vector.ts:2448`), and the backward equivalents.

### View / look-at matrices

The engine picks the right one based on the flag. If you build yours by hand:

```ts
// LH
Matrix.LookAtLH(eye, target, up): Matrix;             // math.vector.ts:7946
Matrix.LookAtLHToRef(eye, target, up, result);        // math.vector.ts:7963
Matrix.LookDirectionLH(forward, up): Matrix;          // math.vector.ts:8062
Matrix.LookDirectionLHToRef(forward, up, result);     // math.vector.ts:8077

// RH
Matrix.LookAtRH(eye, target, up): Matrix;             // math.vector.ts:8005
Matrix.LookAtRHToRef(eye, target, up, result);        // math.vector.ts:8022
Matrix.LookDirectionRH(forward, up): Matrix;          // math.vector.ts:8097
Matrix.LookDirectionRHToRef(forward, up, result);     // math.vector.ts:8112
```

### Projection matrices

Every projection helper has both flavours:

```ts
Matrix.PerspectiveFovLH(fov, aspect, near, far, halfZRange?, projectionPlaneTilt?, reverseDepth?);
// math.vector.ts:8405
Matrix.PerspectiveFovRH(fov, aspect, near, far, halfZRange?, projectionPlaneTilt?, reverseDepth?);
// math.vector.ts:8512

Matrix.OrthoLH(...);              // math.vector.ts:8131
Matrix.OrthoRH(...);              // not directly named, but OrthoOffCenterRH is at math.vector.ts:8283
Matrix.OrthoOffCenterLH(...);     // math.vector.ts:8179
Matrix.OrthoOffCenterRH(...);     // math.vector.ts:8283
```

### Quaternion from-look helpers

```ts
Quaternion.FromLookDirectionLH(forward, up): Quaternion;    // math.vector.ts:5767
Quaternion.FromLookDirectionLHToRef(forward, up, ref);      // math.vector.ts:5782
Quaternion.FromLookDirectionRH(forward, up): Quaternion;    // math.vector.ts:5797
Quaternion.FromLookDirectionRHToRef(forward, up, ref);      // math.vector.ts:5812
```

### Cross product direction

`Vector3.Cross(a, b)` is the same vector formula regardless of handedness - but **what it represents** flips. In LH:
- `Cross(Right, Up)` = `(0, 0, 1)` = `Forward(false)`

In RH:
- `Cross(Right, Up)` = `(0, 0, 1)` = `Backward(true)`

So if you derive a normal from two tangents, the sign of the resulting "outward" depends on which handedness you assumed when you ordered the tangents.

### Triangle winding

LH scenes render counter-clockwise triangles as back-facing by default. RH scenes invert. If you import a mesh authored for the opposite handedness, you typically see it "inside out" - flip normals or invert winding (`mesh.flipFaces(true)`).

## What does NOT change

- `Vector3.Up()` is always `(0, 1, 0)`, `Down()` always `(0, -1, 0)`, `Right()` always `(1, 0, 0)`, `Left()` always `(-1, 0, 0)`. Only `Forward`/`Backward` care about handedness.
- `Axis.X`, `Axis.Y`, `Axis.Z` (`math.axis.ts:14-21`) are absolute and never change.
- All matrix multiplication formulas, quaternion multiplication formulas, dot product, length, etc. - pure algebra, same in either system.
- `Epsilon`, `ToGammaSpace`, scalar functions in `math.scalar.functions.ts` - independent of handedness.

## Y-up convention

Babylon is **Y-up**. There is no flag to switch to Z-up. If you import Z-up content (Blender's native, many CAD packages):

```ts
// Rotate the root TransformNode by -90° around X to remap Z-up -> Y-up
mesh.rotation.x = -Math.PI / 2;
// Or: bake the rotation into the imported transform.
```

Some loaders (`SceneLoader.ImportMesh` with .glb/.gltf) handle this automatically because glTF declares its own axis convention.

## glTF interop

glTF 2.0 uses:
- Right-handed
- Y-up
- Forward = `-Z`
- CCW front-facing winding

Babylon's `glTF` loader (`packages/loaders/src/glTF/`) does NOT silently flip your scene to RH. Instead, the loader bakes a transformation into the root node so the glTF content displays correctly in whichever handedness your scene is. If you want native glTF semantics (so that, e.g., debugging tangents matches Blender's view), set `scene.useRightHandedSystem = true` before loading.

Practical recipe:

```ts
const scene = new Scene(engine);
scene.useRightHandedSystem = true;       // before SceneLoader.Append
await SceneLoader.AppendAsync("/", "model.glb", scene);
// Now Forward() returns (0,0,-1) - matches glTF
camera.target = Vector3.Zero();
camera.position = new Vector3(0, 1, -5);
```

## Converting between LH and RH

If you have a matrix or vector authored in the other handedness, the conversion is a Z-flip:

```ts
// Flip a position
v.z *= -1;

// Flip a direction
dir.z *= -1;

// Flip a quaternion (LH <-> RH)
q.z *= -1;
q.w *= -1;
// or equivalently:
q.x *= -1;
q.y *= -1;

// Flip a 4x4 model matrix in place
matrix.toggleModelMatrixHandInPlace();        // math.vector.ts:7245
// (negates m[2], m[6], m[8], m[9], m[14])

// Flip a 4x4 projection matrix in place
matrix.toggleProjectionMatrixHandInPlace();   // math.vector.ts:7260
// (negates m[8], m[9], m[10], m[11])
```

The two `toggle*` methods are what the engine uses internally when re-rendering a mirror/probe scene whose source is the opposite handedness.

## Picking the right handedness

| Use case | Pick |
|----------|------|
| Default Babylon, Unity-style content | LH (`useRightHandedSystem = false`) |
| glTF, Three.js, Blender, OpenGL pipelines | RH (`useRightHandedSystem = true`) |
| WebXR, AR | RH - the WebXR spec and underlying device APIs are right-handed. |
| 2D-only or top-down | Either; LH is fine. |

You can mix asset coordinate spaces with `TransformNode.scaling.z = -1` plus `mesh.flipFaces(true)` on a node-by-node basis, but this is fragile - many materials assume positive scale, and tangents will be wrong. Setting `useRightHandedSystem` once is much safer.

## Common gotchas

1. **`Axis.Z` is not "forward".** It is the world Z axis. In a LH scene `Axis.Z` happens to coincide with `Forward()`; in RH it is `Backward()`. Prefer `Vector3.Forward(scene.useRightHandedSystem)` for orientation math.
2. **Cross products in the wrong order.** When computing a "right" vector from forward and up: in LH it is `Cross(up, forward)`, in RH it is `Cross(forward, up)`. Get this wrong and your tangent basis is inverted.
3. **Cameras built before flipping the flag.** Always set `scene.useRightHandedSystem` before instantiating cameras and lights - changing it later does *not* retro-actively rebuild their internal matrices.
4. **`Matrix.LookAtLH` in an RH scene** will produce a view that flips Z. Use the matching pair.
5. **Bone/skinning matrices** are baked at import - they inherit whatever handedness the source file used. If you stitch an LH skeleton with an RH mesh expect chaos.

## See also

- `vectors.md` - `Forward`/`Backward` and read-only singletons.
- `matrices.md` - `LookAt*`, `Perspective*`, `toggle*HandInPlace`.
- `quaternions.md` - `FromLookDirection*` LH/RH variants.
