# Built-in collisions (ellipsoid vs. mesh)

> **This is not a physics engine.** It is a sweeping **ellipsoid-vs-triangle** collision detector with sliding response. It is meant for FPS-style camera/character movement against static scene geometry. There is no mass, no momentum, no friction, no joints. For those, use the physics plugins documented under `10-physics`.

The algorithm is Kasper Fauerby's "Improved Collision Detection and Response" — see the comment at `packages/dev/core/src/Collisions/collider.ts:72-73`.

## Components

| Class / type | Where | Role |
|---|---|---|
| `Collider` | `packages/dev/core/src/Collisions/collider.ts:71` | Stateful object holding the swept ellipsoid, the closest impact point, and the response logic. Internal — created by the coordinator. |
| `ICollisionCoordinator` | `packages/dev/core/src/Collisions/collisionCoordinator.ts:9` | Interface: `createCollider`, `getNewPosition`, `init(scene)`. |
| `DefaultCollisionCoordinator` | `packages/dev/core/src/Collisions/collisionCoordinator.ts:25` | The only built-in implementation. Iterates `scene.meshes`, recursively retries with the residual velocity after each impact. |
| `_MeshCollisionData` | `packages/dev/core/src/Collisions/meshCollisionData.ts:12` | Per-mesh state (mask, group, collider, surrounding meshes). Stored on `AbstractMesh._internalAbstractMeshDataInfo._meshCollisionData`. |
| `Scene.CollisionCoordinatorFactory` | `packages/dev/core/src/scene.ts:225` (set in `collisionCoordinator.ts:121`) | Lazy factory used by `scene.collisionCoordinator`. Replace it to swap in a custom coordinator. |

## Activation flags

```ts
// 1. Globally enable the subsystem
scene.collisionsEnabled = true;            // packages/dev/core/src/scene.ts:1627
scene.gravity = new Vector3(0, -9.807, 0); // packages/dev/core/src/scene.ts:1645

// 2. Mark which meshes are walls/floors
mesh.checkCollisions = true;               // packages/dev/core/src/Meshes/abstractMesh.ts:1899
mesh.collisionMask = -1;                   // see "Mask/group" below
mesh.collisionGroup = -1;
mesh.collisionResponse = true;             // false = trigger volume (event without push-back)
mesh.surroundingMeshes = null;             // optional whitelist of obstacles for THIS mesh

// 3. Configure the mover (camera or mesh)
camera.checkCollisions = true;             // packages/dev/core/src/Cameras/freeCamera.ts:42
camera.applyGravity = true;                // packages/dev/core/src/Cameras/freeCamera.ts:48
camera.ellipsoid = new Vector3(0.5, 1, 0.5);       // AbstractMesh.ellipsoid at abstractMesh.ts:831
camera.ellipsoidOffset = new Vector3(0, 0, 0);     // abstractMesh.ts:836
```

**Important.** `camera.ellipsoid` describes the half-extents (x/y/z radii) of the bubble around the camera. The default `(0.5, 1, 0.5)` is "0.5 m wide, 2 m tall". Walls thinner than this radius will be ignored or punched through at high speed.

## Frame integration: where it actually runs

The collision step is **not** part of physics — it is called from the camera's input step:

```ts
// packages/dev/core/src/Cameras/freeCamera.ts:432-439
public override _updatePosition(): void {
    if (this.checkCollisions && this.getScene().collisionsEnabled) {
        this._collideWithWorld(this.cameraDirection);
    } else {
        super._updatePosition();
    }
}
```

`_collideWithWorld(displacement)` (`freeCamera.ts:350-380`) does:

1. Subtract `ellipsoid.y` from `globalPosition` (place the ellipsoid's foot at the camera position) and add `ellipsoidOffset`.
2. Lazily build the `Collider`.
3. Add `scene.gravity` to the displacement if `applyGravity` is true.
4. Call `coordinator.getNewPosition(oldPos, displacement, collider, maximumRetry=3, ...)`.
5. The coordinator callback (`_onCollisionPositionChange`, `freeCamera.ts:382-399`) writes the resolved position into `camera.position` and fires `camera.onCollide(collidedMesh)` if anything was hit.

For arbitrary meshes the public entry point is:

```ts
// packages/dev/core/src/Meshes/abstractMesh.ts:1922-1944
mesh.moveWithCollisions(displacement: Vector3, slideOnCollide: boolean = true): AbstractMesh
```

## Inside the coordinator

```ts
// packages/dev/core/src/Collisions/collisionCoordinator.ts:33-56
public getNewPosition(
    position: Vector3,
    displacement: Vector3,
    collider: Collider,
    maximumRetry: number,
    excludedMesh: AbstractMesh,
    onNewPosition: (collisionIndex: number, newPosition: Vector3, collidedMesh: Nullable<AbstractMesh>) => void,
    collisionIndex: number,
    slideOnCollide: boolean = true
): Vector3
```

The recursive heart is `_collideWithWorld` (`collisionCoordinator.ts:66-118`):

```ts
// Coordinates are scaled by 1 / ellipsoid so the test becomes "unit sphere vs triangles".
position.divideToRef(collider._radius, this._scaledPosition);
displacement.divideToRef(collider._radius, this._scaledVelocity);

// One iteration per call; retried up to `maximumRetry` (3 for the FreeCamera).
const meshes = (excludedMesh && excludedMesh.surroundingMeshes) || this._scene.meshes;

for (let index = 0; index < meshes.length; index++) {
    const mesh = meshes[index];
    if (mesh.isEnabled() && mesh.checkCollisions && mesh.subMeshes && mesh !== excludedMesh
        && (collisionMask & mesh.collisionGroup) !== 0) {
        mesh._checkCollision(collider);
    }
}

if (collider.collisionFound) {
    collider._getResponse(position, velocity, slideOnCollide); // sliding plane response
    if (velocity.length() > closeDistance) {
        collider._retry++;
        this._collideWithWorld(...);  // recurse with the leftover slide direction
    }
}
```

Key points:

- **Linear scan over `scene.meshes` every step.** If you have thousands of meshes, opt them out with `mesh.checkCollisions = false` or limit the test set via `excludedMesh.surroundingMeshes` (see `abstractMesh.ts:879-889`).
- **Sliding response** is implemented in `Collider._getResponse` (`collider.ts:503-532`): clip the trajectory at the impact point, then project the leftover velocity onto the contact plane.
- **Triangle test** in `Collider._testTriangle` (`collider.ts:214-410`) is the canonical sphere-sweep-vs-triangle routine: it checks the swept sphere against the triangle plane, then the triangle's three vertices, then the three edges.
- **Submesh accel.** `getCollidingSubMeshCandidates` (`octreeSceneComponent.ts:225`) uses the per-mesh submesh octree if `mesh.useOctreeForCollisions` is true.

## Mask / group

`collisionGroup` and `collisionMask` are 32-bit integers. A pair `(mover, obstacle)` collides only if:

```
(mover.collisionMask & obstacle.collisionGroup) !== 0
```

Both default to `-1` (all bits set), which means "collide with everything". Use this to keep e.g. the player out of enemy AI navmeshes while still picking them.

## Trigger volumes — `collisionResponse = false`

```ts
// packages/dev/core/src/Collisions/collider.ts:390-409
if (hostMesh.collisionResponse) {
    // standard: record nearest hit + intersection point
} else {
    // collidedMesh is still set so onCollide observers fire,
    // but collisionFound stays false and there is no push-back.
}
```

This is the canonical way to build a "walk-through trigger" (`mesh.collisionResponse = false; camera.onCollide = (m) => ...`).

## CollisionCoordinator: default vs. worker

The interface `ICollisionCoordinator` was originally designed to allow a **WebWorker** implementation that ran the entire mesh scan off the main thread (`scene.workerCollisions = true` in older versions). **That worker coordinator no longer exists in the current source tree.** Only `DefaultCollisionCoordinator` is registered:

```ts
// packages/dev/core/src/Collisions/collisionCoordinator.ts:121-123
Scene.CollisionCoordinatorFactory = () => {
    return new DefaultCollisionCoordinator();
};
```

A `grep` for `workerCollisions` / `enableWorkerCollisions` in `packages/dev/core/src` returns no source results (only some `.babylon` sample-file fields, which the loader ignores). The factory hook is still useful: you can install your own implementation:

```ts
import { Scene } from "@babylonjs/core";
import type { ICollisionCoordinator } from "@babylonjs/core/Collisions/collisionCoordinator";

Scene.CollisionCoordinatorFactory = () => new MyCoordinator();
```

A custom coordinator must implement `init(scene)`, `createCollider()`, and `getNewPosition(...)` (`collisionCoordinator.ts:9-22`). It typically delegates the per-triangle work to `mesh._checkCollision(collider)`, which is what `_MeshCollisionData` / `Collider._testTriangle` are designed for.

## Example: FPS-style camera with collisions and gravity

```ts
import { Engine, Scene, FreeCamera, Vector3, HemisphericLight, MeshBuilder } from "@babylonjs/core";

const engine = new Engine(canvas, true);
const scene = new Scene(engine);

// Scene-level collision/gravity setup
scene.collisionsEnabled = true;
scene.gravity = new Vector3(0, -9.81 / 60, 0);  // per-frame integration at 60Hz

// Player camera
const camera = new FreeCamera("player", new Vector3(0, 1.7, -5), scene);
camera.attachControl(canvas, true);

camera.checkCollisions = true;
camera.applyGravity = true;
camera.ellipsoid = new Vector3(0.4, 0.9, 0.4);  // narrower, ~1.8m tall
camera.ellipsoidOffset = new Vector3(0, 0, 0);
camera.speed = 0.4;

camera.keysUp.push(87);    // W
camera.keysDown.push(83);  // S
camera.keysLeft.push(65);  // A
camera.keysRight.push(68); // D

new HemisphericLight("h", new Vector3(0, 1, 0), scene);

// World colliders
const ground = MeshBuilder.CreateGround("g", { width: 50, height: 50 }, scene);
ground.checkCollisions = true;

const wall = MeshBuilder.CreateBox("wall", { width: 10, height: 4, depth: 0.5 }, scene);
wall.position.set(0, 2, 5);
wall.checkCollisions = true;

// Trigger volume
const zone = MeshBuilder.CreateBox("zone", { size: 4 }, scene);
zone.position.set(8, 1, 0);
zone.checkCollisions = true;
zone.collisionResponse = false;  // walk through it, but fire onCollide
zone.visibility = 0.3;

camera.onCollide = (collided) => {
    if (collided === zone) console.log("entered zone");
};

engine.runRenderLoop(() => scene.render());
```

## Example: moving a non-camera mesh with collisions

```ts
const robot = MeshBuilder.CreateBox("robot", { size: 1 }, scene);
robot.checkCollisions = false;        // robot is the mover, not a wall
robot.ellipsoid = new Vector3(0.5, 0.5, 0.5);

scene.onBeforeRenderObservable.add(() => {
    robot.moveWithCollisions(new Vector3(0.05, scene.gravity.y, 0));
});
```

`moveWithCollisions` retries up to `mesh.collisionRetryCount` times (default 3) when sliding leaves residual velocity. Set `slideOnCollide = false` to make it stop dead at the first wall.

## Tuning checklist

- **High-poly walls slow you down.** The coordinator iterates *every* triangle of every `checkCollisions` mesh inside the sphere's swept AABB. Use a low-poly proxy mesh (invisible, `checkCollisions = true`) sitting next to the visible mesh (`checkCollisions = false`).
- **Use `mesh.surroundingMeshes`** when the mover only cares about a known small set of walls; the coordinator will skip the rest entirely (`collisionCoordinator.ts:89`).
- **`useOctreeForCollisions = true`** + `mesh.createOrUpdateSubmeshesOctree()` makes single very-dense meshes (e.g. a level geometry blob) much faster (`octreeSceneComponent.ts:225-233`).
- **`AbstractEngine.CollisionsEpsilon`** controls the "close distance" used to back away from the contact plane (`collisionCoordinator.ts:75`). Increase it if you see jitter, decrease it if you see hovering.
- **`Collider.DoubleSidedCheck`** (`collider.ts:91`) — when `true`, back-facing triangles are skipped (faster for opaque single-sided shells); when `false` (default) they're counted twice (safer for paper-thin walls).

## Common bugs

- *"Camera floats above the ground"* → forgot `applyGravity = true`, or `ellipsoid.y` is wrong relative to camera height.
- *"Camera punches through walls when moving fast"* → wall thinner than `ellipsoid` radius, or framerate dip making `displacement` larger than wall thickness. Increase max retries, lower step size, or thicken walls.
- *"Performance tanks with many meshes"* → see "Tuning checklist". Most likely you have `checkCollisions = true` on imported scenery you don't actually walk against.
- *"Trigger fires but mesh still blocks me"* → set `mesh.collisionResponse = false`, not `mesh.checkCollisions = false` (the latter silences the event too).
