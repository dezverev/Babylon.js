# Ray & RayHelper

`packages/dev/core/src/Culling/ray.core.ts` (core class)
`packages/dev/core/src/Culling/ray.ts` (Scene/Camera extension installation)
`packages/dev/core/src/Debug/rayHelper.ts` (visualization)

A `Ray` is an origin point, a normalized direction, and an optional length. Used for picking, line-of-sight checks, debug visualization, and inputs to physics raycasts (V2 raycast accepts world-space rays as well).

## Construction

```ts
new Ray(origin: Vector3, direction: Vector3, length?: number);
```

`length`: distance after which the ray is considered to terminate. Defaults to `Number.MAX_VALUE`. Used by `intersectsTriangle` (rejects hits past the end) but ignored by `intersectsBoxMinMax` and `intersectsSphere` (those test infinite lines through the origin).

## Test methods

```ts
ray.intersectsBoxMinMax(min, max, threshold?): boolean;
ray.intersectsBox(box, threshold?): boolean;
ray.intersectsSphere(sphere, threshold?): boolean;
ray.intersectsTriangle(v0, v1, v2): Nullable<IntersectionInfo>;
ray.intersectsPlane(plane: Plane): Nullable<number>;        // distance or null
ray.intersectionSegment(a, b, threshold): number;            // closest approach
```

### Triangle test details

```ts
interface IntersectionInfo {
    bu: number;          // barycentric coord 1
    bv: number;          // barycentric coord 2
    distance: number;    // along ray
    faceId: number;
    subMeshId: number;
}
```

`intersectsTriangle(v0, v1, v2)` returns null if:
- Ray is parallel to the triangle.
- Hit is behind the ray origin (negative distance).
- Hit is past `ray.length`.

Otherwise returns the barycentric coords + distance. Order of `v0/v1/v2` determines the triangle's normal direction; reversed winding produces the same result (Babylon's test doesn't reject back-facing triangles).

### Plane test details

```ts
const d = ray.intersectsPlane(plane);
if (d !== null) {
    const hit = ray.origin.add(ray.direction.scale(d));
}
```

Returns the distance along the ray to the plane intersection, or null when parallel. Negative distances are valid (plane behind the ray); reject if your use case demands forward-only.

## Mesh ray intersection

```ts
ray.intersectsMesh(mesh, fastCheck?): PickingInfo;
ray.intersectsMeshes(meshes: AbstractMesh[], fastCheck?): PickingInfo[];
```

Two convenience methods that:
1. Compute mesh world matrix.
2. Invert it.
3. Transform `this` ray into mesh-local space.
4. Call `mesh.intersects(localRay, ...)` (the actual mesh broad-phase + narrow-phase pipeline).

If you've already transformed the ray to local space yourself (or you're calling the mesh path many times for the same mesh and want to amortize the transform), call `mesh.intersects(localRay)` directly.

## Picking-ray factories

For screen-space → world ray:

```ts
import { CreatePickingRay, CreatePickingRayToRef, CreatePickingRayInCameraSpace, GetForwardRay } from "@babylonjs/core/Culling/ray.core";

const ray = CreatePickingRay(scene, mouseX, mouseY, /* world */ Matrix.Identity(), camera, /* cameraViewSpace */ false);

// In-place variant (no allocation):
const out = new Ray(Vector3.Zero(), Vector3.Zero());
CreatePickingRayToRef(scene, mouseX, mouseY, Matrix.Identity(), out, camera, false, /* enableDistantPicking */ true);
```

`enableDistantPicking = true`: ray is computed with identity world matrix first, then transformed to scene world — preserves precision when the camera is at large coordinates (>10,000 units from origin). Use for large-world cameras.

For camera-forward rays (line of sight from the player):

```ts
const forwardRay = GetForwardRay(camera, /* length */ 100, /* transform */ Matrix.Identity(), /* origin */ camera.position);
```

`length` controls the ray's `length` field. Useful for finite line-of-sight checks where misses past 100 m should fail.

## RayHelper — visualization

`packages/dev/core/src/Debug/rayHelper.ts`

A debug utility that draws a ray as a colored line in the scene. Indispensable when you can't figure out why a ray misses.

```ts
import { RayHelper } from "@babylonjs/core/Debug/rayHelper";

const helper = new RayHelper(ray);
helper.show(scene, new Color3(1, 0, 0));      // red line in the scene

// Attach to a mesh and direction; helper updates automatically each frame:
helper.attachToMesh(mesh, new Vector3(0, 0, 1), new Vector3(0, 1, 0), 5);

// Hide:
helper.hide();
helper.dispose();
```

`attachToMesh(mesh, direction, origin, length)` makes the helper recompute the ray each frame from the mesh's current transform. Useful for visualizing a "where am I aiming" cone from a moving character.

`show(scene, color)` adds an internal `LinesMesh` to the scene. `hide()` disposes the LinesMesh.

## Updating an existing ray (no-alloc)

```ts
ray.update(x, y, viewportWidth, viewportHeight, world, view, projection);
ray.unprojectRayToRef(viewportW, viewportH, world, view, projection);
```

Reuse the same `Ray` instance across many picks per frame instead of allocating new ones — saves GC pressure.

## Coordinate-space discipline

This bites everyone once. The Ray classes care a lot about which space the ray is in:

| Method | Expected ray space |
|---|---|
| `intersectsBox` / `intersectsBoxMinMax` | Same space as box |
| `intersectsSphere` | Same space as sphere |
| `intersectsTriangle` | Same space as triangle vertices |
| `intersectsPlane` | Same space as plane |
| `intersectsMesh` | World space |
| `mesh.intersects(ray)` | **Local** mesh space |
| `subMesh.intersects(ray)` | Local mesh space |
| `scene.pickWithRay(ray)` | World space |

`CreatePickingRay` always returns a world-space ray. `Ray.intersectsMesh` does the world→local transform for you. Inside `InternalPick`, the engine transforms world→local once per mesh.

If you're getting "ray seems off" results, check the space. Logging `ray.origin` and `ray.direction.length()` (which should be ≈ 1.0) often reveals the issue.

## Reusing the static buffer

For very hot picking code paths:

```ts
import { Ray } from "@babylonjs/core/Culling/ray.core";

const tmp = new Ray(Vector3.Zero(), Vector3.Zero());
function pickEveryFrame(x: number, y: number) {
    CreatePickingRayToRef(scene, x, y, Matrix.Identity(), tmp);
    return scene.pickWithRay(tmp);
}
```

Avoids allocating a new `Ray` and a new picking-ray internal buffer per call. Important inside `scene.onBeforeRenderObservable` callbacks.
