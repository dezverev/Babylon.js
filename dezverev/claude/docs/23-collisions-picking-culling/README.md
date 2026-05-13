# Collisions, Picking, and Culling

This section documents three **distinct, frequently-confused** subsystems in `@babylonjs/core`. They all live near each other in `packages/dev/core/src/Collisions/` and `packages/dev/core/src/Culling/`, share the math types `Vector3`/`Ray`/`BoundingBox`, and all answer some flavor of the question *"do these two shapes touch?"* — but they serve different purposes, run at different points in the frame, and you usually want only one of them at a time.

---

## 1. Built-in collisions (ellipsoid vs. mesh)

> **Not physics.** No mass, no rigid body, no Cannon/Havok/Ammo. Babylon's built-in collisions are a sliding **ellipsoid-vs-triangle** swept-volume test used to keep a character (or `FreeCamera`) from walking through walls.

- Source: `packages/dev/core/src/Collisions/collider.ts`, `collisionCoordinator.ts`, `meshCollisionData.ts`
- Algorithm: Kasper Fauerby's *"Improved Collision Detection and Response"* (`collider.ts:72-73`)
- Activation: `scene.collisionsEnabled = true` + `camera.checkCollisions = true` + per-mesh `mesh.checkCollisions = true`
- Per-mover shape: `ellipsoid: Vector3` (radius x/y/z) and `ellipsoidOffset: Vector3` on the camera/mesh
- Frame integration: `FreeCamera._updatePosition` → `_collideWithWorld` (`freeCamera.ts:432-439`), or `mesh.moveWithCollisions(displacement, slideOnCollide)` (`abstractMesh.ts:1922-1944`)
- Gravity: `scene.gravity` (default `(0, -9.807, 0)`), applied when `camera.applyGravity = true`
- See `built-in-collisions.md`.

There is **only one coordinator implementation in the current code**: `DefaultCollisionCoordinator` (`collisionCoordinator.ts:25`). A previous *worker* coordinator (`enableWorkerCollisions`) was removed — see notes in `built-in-collisions.md`.

## 2. Picking (ray-cast against scene meshes / sprites)

> *"What is under the mouse cursor?"* / *"What does the player gun hit?"*

- Source: `packages/dev/core/src/Culling/ray.core.ts` (geometry + scene-level pickers), `Collisions/pickingInfo.ts` (result type), `Collisions/intersectionInfo.ts` (triangle hit), `Collisions/gpuPicker.ts` (GPU-side picking).
- Scene API (mixed in by `Culling/ray.ts`):
    - `scene.pick(x, y, predicate?, fastCheck?, camera?, trianglePredicate?, _enableDistantPicking?)` → `PickingInfo`
    - `scene.pickWithRay(ray, predicate?, fastCheck?, trianglePredicate?)` → `PickingInfo | null`
    - `scene.multiPick(x, y, predicate?, camera?, trianglePredicate?)` → `PickingInfo[] | null`
    - `scene.multiPickWithRay(ray, predicate?, trianglePredicate?)` → `PickingInfo[] | null`
    - `scene.pickWithBoundingInfo(x, y, predicate?, fastCheck?, camera?)` — bounding-box-only fast path
    - `scene.createPickingRay(x, y, world, camera, cameraViewSpace?)` → `Ray`
- Sprite picking via `Sprites/spriteSceneComponent.ts`: `scene.pickSprite`, `scene.pickSpriteWithRay`.
- GPU picking: `GPUPicker` in `Collisions/gpuPicker.ts` — render IDs to an off-screen RTT and read back the pixel.
- See `picking.md`, `ray-and-rayhelper.md`, `pointer-events.md`.

## 3. Culling (don't render or test what you can't see)

> Decide each frame which meshes/submeshes are inside the view frustum, optionally accelerated by an octree.

- Frustum math: `packages/dev/core/src/Maths/math.frustum.ts` (`Frustum.GetPlanes`, `GetPlanesToRef`)
- AABB/sphere tests: `packages/dev/core/src/Culling/boundingBox.ts`, `boundingSphere.ts`, `boundingInfo.ts`
- Spatial accel: `packages/dev/core/src/Culling/Octrees/octree.ts`, `octreeBlock.ts`, `octreeSceneComponent.ts`
- Activation hooks on `AbstractMesh`: `alwaysSelectAsActiveMesh`, `cullingStrategy`, `isInFrustum`, `isCompletelyInFrustum`
- Scene hooks: `scene.frustumPlanes` (`scene.ts:1805`), `scene.freezeActiveMeshes(...)` / `scene.unfreezeActiveMeshes()` (`scene.ts:4597`, `4710`), `scene.getActiveMeshCandidates`
- See `frustum-culling.md`, `octree.md`, `bounding-info.md`.

---

## Files

| File | Topic |
|---|---|
| `built-in-collisions.md` | Ellipsoid-vs-mesh, `moveWithCollisions`, FreeCamera collisions, coordinator |
| `mesh-intersection.md` | `mesh.intersectsMesh`, `intersectsPoint`, `BoundingInfo.intersects` |
| `picking.md` | `scene.pick*`, `multiPick`, `pickSprite`, `PickingInfo`, GPU picker |
| `ray-and-rayhelper.md` | `Ray` class, ray vs mesh/box/sphere/plane/triangle, `RayHelper` debug |
| `bounding-info.md` | `BoundingBox`, `BoundingSphere`, `BoundingInfo`, `refreshBoundingInfo` |
| `frustum-culling.md` | `Frustum`, scene auto-culling, `alwaysSelectAsActiveMesh`, `freezeActiveMeshes` |
| `octree.md` | Scene selection octree, per-mesh submesh octree |
| `pointer-events.md` | `scene.onPointer*` observables and predicates |
| `gotchas.md` | High-poly traps, `isPickable`, trigger meshes, layer/mask interactions |

## Three-line decision guide

- **Need a character to stop at walls?** → built-in collisions (`built-in-collisions.md`). If you need stacking, joints, vehicles → switch to a physics engine (see `10-physics`).
- **Need to know what the user clicked?** → `scene.pick(x,y)` / `pointer-events.md`.
- **Frame rate problems with many meshes?** → frustum-culling + octree (`frustum-culling.md`, `octree.md`).
