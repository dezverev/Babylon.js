# TargetCamera, FollowCamera, ArcFollowCamera

## TargetCamera

Source: `packages/dev/core/src/Cameras/targetCamera.ts` (599 lines).

`TargetCamera extends Camera` (`targetCamera.ts:24`). It is the parent of
`FreeCamera`, `FlyCamera`, `FollowCamera`, `ArcRotateCamera`, and
`ArcFollowCamera`. It introduces:

- A position + Euler `rotation` (or optional `rotationQuaternion`).
- A "current target" that the view matrix looks at.
- Per-frame accumulators `cameraDirection: Vector3` and
  `cameraRotation: Vector2` that inputs push into and the camera consumes.
- An optional `lockedTarget` (mesh or `Vector3`) that the camera keeps
  looking at, even as it moves.

### Key fields

```ts
public cameraDirection = new Vector3(0, 0, 0);   // targetCamera.ts:32
public cameraRotation  = new Vector2(0, 0);      // targetCamera.ts:36
public updateUpVectorFromRotation = false;       // targetCamera.ts:42
public rotation: Vector3;                        // targetCamera.ts:48 — set in ctor
public rotationQuaternion: Nullable<Quaternion>; // targetCamera.ts:53
public speed = 2.0;                              // targetCamera.ts:59
public noRotationConstraint = false;             // targetCamera.ts:65
public invertRotation = false;                   // targetCamera.ts:71
public inverseRotationSpeed = 0.2;               // targetCamera.ts:76
public lockedTarget: any = null;                 // targetCamera.ts:96
```

The constructor (`targetCamera.ts:128-135`) initialises:
- `_referencePoint = Vector3.Forward(useRightHandedSystem)` — the direction
  the camera points before any rotation is applied.
- `rotation = (0, useRightHandedSystem ? π : 0, 0)` — in RH coordinates the
  default rotation is 180° around Y so "forward" matches the LH default.

### Methods

```ts
public setTarget(target: Vector3): void;           // targetCamera.ts:270
public getTarget(): Vector3;                       // targetCamera.ts:312
public getFrontPosition(distance: number): Vector3;// targetCamera.ts:142

public override storeState(): Camera;              // targetCamera.ts:176 — saves pos/rot
public override _restoreStateValues(): boolean;    // targetCamera.ts:191
public override getClassName(): string;            // targetCamera.ts:596 → "TargetCamera"
```

`setTarget(target)`:
1. Normalises `upVector`.
2. Computes `_initialFocalDistance = |target - position|`.
3. Builds a `LookAt{LH,RH}ToRef` matrix into a temp.
4. Inverts it, extracts a quaternion, and converts to Euler.
5. Zeros `rotation.z` to preserve previous behavior.

If you set a mesh-style `lockedTarget` (anything with `absolutePosition`),
`_getViewMatrix` re-applies `setTarget(_getLockedTargetPosition())` each
frame (`targetCamera.ts:460-462`).

### View matrix

```ts
// targetCamera.ts:459
public override _getViewMatrix(): Matrix {
    if (this.lockedTarget) { this.setTarget(this._getLockedTargetPosition()!); }
    this._updateCameraRotationMatrix();         // build _cameraRotationMatrix from rotation/quaternion
    // re-derive upVector from rotation if rotation.z changed (or quaternion changed)
    Vector3.TransformCoordinatesToRef(this._referencePoint,
                                      this._cameraRotationMatrix,
                                      this._transformedReferencePoint);
    this.position.addToRef(this._transformedReferencePoint, this._currentTarget);
    if (this.updateUpVectorFromRotation) { /* rotate Axis.Y by rotation */ }
    this._computeViewMatrix(this.position, this._currentTarget, this.upVector);
    return this._viewMatrix;
}
```

`_computeViewMatrix` (`targetCamera.ts:492-507`) picks
`Matrix.LookAtLHToRef` or `Matrix.LookAtRHToRef`. If the camera is parented
to another node, it multiplies the inverse view by the parent world matrix
and inverts again — effectively re-anchoring the view to the parent.

### Per-frame loop

`_checkInputs` (`targetCamera.ts:343-437`):
1. Snapshot `position`/`rotation` into `_deferredPositionUpdate` /
   `_deferredRotationUpdate`.
2. If `_decideIfNeedsToMove()` true, call `_updatePosition()` which moves
   the camera by `cameraDirection` (transformed into parent space if there
   is a parent — `targetCamera.ts:322-340`).
3. If `cameraRotation.x` or `.y` non-zero, add them (scaled by
   `invertRotation ? -inverseRotationSpeed : 1`) into the rotation. When
   `noRotationConstraint === false`, clamp pitch to `[-π/2, π/2]`
   (`targetCamera.ts:371-380`).
4. Damp `cameraDirection *= inertia` and `cameraRotation *= inertia`,
   clamping near-zero values out.

### Concrete TargetCamera example

```ts
import { TargetCamera, Vector3 } from "@babylonjs/core";

const cam = new TargetCamera("static", new Vector3(0, 5, -10), scene);
cam.setTarget(Vector3.Zero());
// No input manager installed by default — purely static unless you script it.

// You can however lock it to a moving mesh:
cam.lockedTarget = playerMesh;
// Now the camera stays at its position but keeps looking at the player.
```

`TargetCamera` is rarely instantiated directly; use a subclass.

## FollowCamera

Source: `packages/dev/core/src/Cameras/followCamera.ts` (314 lines).

`FollowCamera extends TargetCamera` (`followCamera.ts:25`). A "chase cam"
that smoothly moves toward a position offset from a target mesh.

```ts
public radius: number = 12;                       // followCamera.ts:30
public lowerRadiusLimit:  Nullable<number> = null;// followCamera.ts:38
public upperRadiusLimit:  Nullable<number> = null;// followCamera.ts:45
public rotationOffset: number = 0;                // followCamera.ts:52 — degrees!
public lowerRotationOffsetLimit: Nullable<number>;
public upperRotationOffsetLimit: Nullable<number>;
public heightOffset: number = 4;                  // followCamera.ts:73
public lowerHeightOffsetLimit:  Nullable<number>;
public upperHeightOffsetLimit:  Nullable<number>;
public cameraAcceleration: number = 0.05;         // followCamera.ts:93
public maxCameraSpeed:     number = 20;           // followCamera.ts:99
public override lockedTarget: Nullable<AbstractMesh>; // followCamera.ts:105
```

Constructor (`followCamera.ts:120`) takes `(name, position, scene?, lockedTarget = null)`
and installs keyboard + mouse-wheel + pointer inputs:

```ts
this.inputs = new FollowCameraInputsManager(this);
this.inputs.addKeyboard().addMouseWheel().addPointers();
```

### attachControl / detachControl

```ts
// followCamera.ts:171
public override attachControl(noPreventDefault?: boolean): void;
public override attachControl(ignored: any, noPreventDefault?: boolean): void {
    noPreventDefault = Tools.BackCompatCameraNoPreventDefault(arguments);
    this.inputs.attachElement(noPreventDefault);
    this._reset = () => {};
}

public override detachControl(): void {
    this.inputs.detachElement();
    if (this._reset) { this._reset(); }
}
```

The inputs let the user modify `radius`, `heightOffset`, and `rotationOffset`
on the fly with mouse wheel / drag.

### Follow logic

```ts
// followCamera.ts:130
private _follow(cameraTarget: AbstractMesh) {
    // 1. Extract yaw of target from its absoluteRotationQuaternion
    const rotMatrix = TmpVectors.Matrix[0];
    cameraTarget.absoluteRotationQuaternion.toRotationMatrix(rotMatrix);
    const yRotation = Math.atan2(rotMatrix.m[8], rotMatrix.m[10]);

    // 2. Add rotationOffset (degrees) to that yaw
    const radians = Tools.ToRadians(this.rotationOffset) + yRotation;
    const targetPos = cameraTarget.getAbsolutePosition();

    // 3. Compute desired camera position
    const targetX = targetPos.x + Math.sin(radians) * this.radius;
    const targetZ = targetPos.z + Math.cos(radians) * this.radius;

    // 4. Move toward it with acceleration, clamped to maxCameraSpeed
    let vx = (targetX - position.x) * cameraAcceleration * 2;
    let vy = (targetPos.y + heightOffset - position.y) * cameraAcceleration;
    let vz = (targetZ - position.z) * cameraAcceleration * 2;
    // clamp |vx|,|vy|,|vz| ≤ maxCameraSpeed
    position.addInPlaceFromFloats(vx, vy, vz);
    this.setTarget(targetPos);
}
```

So:
- `radius` is the desired distance between camera and target on the XZ plane.
- `heightOffset` is the vertical separation.
- `rotationOffset` is the angular offset (in **degrees**) around the target —
  the camera trails directly behind when 0, off to one side at 90°, etc.
- `cameraAcceleration` (0–1) controls how aggressively it converges
  (smaller = more "lag").
- `maxCameraSpeed` caps the per-frame Δposition.

The horizontal axes use `* 2` so the camera catches up sideways faster than
vertically — gives a more "filmic" chase feel.

`_checkInputs` (`followCamera.ts:196-203`) reads inputs, enforces limits, then
runs `_follow` if there is a `lockedTarget`.

### FollowCamera example

```ts
import { FollowCamera, Vector3 } from "@babylonjs/core";

const cam = new FollowCamera("chase", new Vector3(0, 10, -10), scene, playerMesh);
cam.radius            = 8;
cam.heightOffset      = 3;
cam.rotationOffset    = 180; // sit behind the player (degrees)
cam.cameraAcceleration = 0.04;
cam.maxCameraSpeed    = 10;
cam.lowerHeightOffsetLimit = 1;
cam.upperHeightOffsetLimit = 8;
cam.lowerRadiusLimit       = 3;
cam.upperRadiusLimit       = 25;
cam.attachControl();
```

## ArcFollowCamera

Source: `packages/dev/core/src/Cameras/followCamera.ts:242` (in the same file).

`ArcFollowCamera extends TargetCamera`. Like an `ArcRotateCamera` whose
target is locked to a mesh and whose alpha/beta/radius are *not* damped — the
camera snaps each frame to the spherical position.

```ts
// followCamera.ts:258
constructor(
    name: string,
    public alpha: number,  // longitudinal angle (radians)
    public beta:  number,  // latitudinal angle (radians)
    public radius: number,
    target: Nullable<AbstractMesh>,
    scene: Scene
)
```

`_follow()` (`followCamera.ts:283-294`):

```ts
_cartesianCoordinates.x = radius * cos(alpha) * cos(beta);
_cartesianCoordinates.y = radius * sin(beta);
_cartesianCoordinates.z = radius * sin(alpha) * cos(beta);
position = targetPosition + _cartesianCoordinates;
setTarget(targetPosition);
```

It is called on every `_checkInputs` and also from `setMeshTarget`. No
inertia. No inputs are installed by default — animate the angles/radius
yourself (e.g. via `scene.onBeforeRenderObservable`).

### ArcFollowCamera example

```ts
import { ArcFollowCamera, Vector3 } from "@babylonjs/core";

const cam = new ArcFollowCamera("orbit", 0, 0.4, 6, hero, scene);

let t = 0;
scene.onBeforeRenderObservable.add(() => {
    t += 0.005;
    cam.alpha = t;          // slow orbit
    cam.beta  = 0.4 + 0.1 * Math.sin(t); // bob up/down
});
```

## When to use what

- **Stay** at a fixed point and **track** something moving → `TargetCamera`
  with `lockedTarget`.
- **Chase** a mesh from behind with smoothing → `FollowCamera`.
- **Orbit** around a moving mesh (e.g. cinematic showpiece) → `ArcFollowCamera`.
- **Orbit** around a static or interactively-set target → `ArcRotateCamera`
  with `targetHost`.

`FollowCamera` does *not* support `attachControl(...)` for camera-relative
movement — its purpose is purely "follow this thing." For player-controlled
movement with smoothing, combine a `TransformNode` (player) plus a
`FollowCamera` watching it.
