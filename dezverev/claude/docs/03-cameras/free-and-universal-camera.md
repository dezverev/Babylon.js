# FreeCamera, UniversalCamera, TouchCamera, FlyCamera

Four first-person-style cameras share a "position + rotation, push WASD/arrow
keys + mouse-look" model. They all extend `TargetCamera` (covered in
`follow-and-target-cameras.md`) and differ mostly in which inputs they install
by default.

## FreeCamera

Source: `packages/dev/core/src/Cameras/freeCamera.ts` (459 lines).

```ts
// freeCamera.ts:21
export class FreeCamera extends TargetCamera {
    public ellipsoid       = new Vector3(0.5, 1, 0.5); // freeCamera.ts:28
    public ellipsoidOffset = new Vector3(0, 0, 0);     // freeCamera.ts:36
    public checkCollisions = false;                    // freeCamera.ts:42
    public applyGravity    = false;                    // freeCamera.ts:48
    public onCollide: (collidedMesh: AbstractMesh) => void;
    // ...
}
```

The constructor (`freeCamera.ts:295`) installs keyboard + mouse inputs:

```ts
constructor(name, position, scene?, setActiveOnSceneIfNoneActive = true) {
    super(name, position, scene, setActiveOnSceneIfNoneActive);
    this.inputs = new FreeCameraInputsManager(this);
    this.inputs.addKeyboard().addMouse();
}
```

### attachControl / detachControl

```ts
// freeCamera.ts:305-321
public override attachControl(noPreventDefault?: boolean): void;
public override attachControl(ignored: any, noPreventDefault?: boolean): void;
public override attachControl(ignored?: any, noPreventDefault?: boolean): void {
    noPreventDefault = Tools.BackCompatCameraNoPreventDefault(arguments);
    this.inputs.attachElement(noPreventDefault);
}

// freeCamera.ts:326
public override detachControl(): void {
    this.inputs.detachElement();
    this.cameraDirection = new Vector3(0, 0, 0);
    this.cameraRotation  = new Vector2(0, 0);
}
```

`detachControl` zeroes the residual motion accumulators so the camera comes
to an immediate stop.

### Movement / rotation pipeline

Every frame the engine calls `camera.update()` -> `_checkInputs()`:

1. `FreeCamera._checkInputs` (`freeCamera.ts:402`) calls
   `this.inputs.checkInputs()` (which runs every attached input's
   `checkInputs` lambda, accumulating `cameraDirection` and `cameraRotation`),
   then defers to `super._checkInputs()` (`targetCamera.ts:343`).
2. `TargetCamera._checkInputs` decides whether to move and rotate, applies
   inertia (`*= this.inertia`), and updates `this.position` and
   `this.rotation` via `_updatePosition` and `_updateCameraRotationMatrix`.
3. `FreeCamera._updatePosition` (`freeCamera.ts:433`) routes through
   `_collideWithWorld(cameraDirection)` if collisions are enabled, otherwise
   defers to `TargetCamera._updatePosition`.

### Collisions

```ts
// freeCamera.ts:350
public _collideWithWorld(displacement: Vector3): void
```

Pseudo-code of the path:

```
oldPosition = globalPosition - (0, ellipsoid.y, 0) + ellipsoidOffset
collider._radius        = ellipsoid       (Vector3 used as half-extents)
collider.collisionMask  = this.collisionMask
actualDisplacement = applyGravity
    ? displacement.add(scene.gravity)
    : displacement
coordinator.getNewPosition(oldPosition, actualDisplacement, collider,
                           3 /* iterations */, null /* exclude */,
                           _onCollisionPositionChange, uniqueId)
```

The collision response is asynchronous (`coordinator` may be the WebWorker
variant). `_onCollisionPositionChange` (`freeCamera.ts:382-399`) writes the
new position into `_deferredPositionUpdate` and either copies it to
`this.position` immediately or buffers it depending on `_deferOnly`.
If `onCollide` is set and we actually hit a mesh, it's called with that mesh.

The `ellipsoid` represents the camera "body" — typical values:
- `(0.5, 0.8, 0.5)` = small humanoid (default `(0.5, 1, 0.5)` ≈ 2m tall).
- `(0.2, 0.5, 0.2)` = small probe.

The `ellipsoidOffset` shifts the ellipsoid center from the camera position;
useful if the camera is "at head height" and the body extends downward.

```ts
public collisionMask: number; // freeCamera.ts:339 — bitmask vs mesh.collisionMask
```

`mesh.collisionMask & camera.collisionMask !== 0` is required for the camera
to collide with a mesh.

### Gravity

```ts
public applyGravity = false;       // freeCamera.ts:48
public needMoveForGravity = false; // freeCamera.ts:417 — set via .needMoveForGravity = true
```

Gravity is only applied during a collision pass, so by default an idle camera
won't fall. Setting `needMoveForGravity = true` *or* having non-zero
`cameraDirection` makes `_decideIfNeedsToMove` return true
(`freeCamera.ts:428`), which then runs `_collideWithWorld` and adds
`scene.gravity` to the displacement. `scene.gravity` is typically
`new Vector3(0, -0.98, 0)` (units per frame).

To get classic FPS-with-gravity-but-no-input-stops-falling:

```ts
scene.gravity = new Vector3(0, -0.9, 0);
scene.collisionsEnabled = true;
camera.checkCollisions = true;
camera.applyGravity    = true;
camera.needMoveForGravity = true;
```

### Keyboard mapping (defaults)

`FreeCameraKeyboardMoveInput` (`Inputs/freeCameraKeyboardMoveInput.ts`):

```ts
keysUp       = [38];   // ArrowUp     — forward
keysUpward   = [33];   // PageUp      — fly up
keysDown     = [40];   // ArrowDown   — backward
keysDownward = [34];   // PageDown    — fly down
keysLeft     = [37];   // ArrowLeft   — strafe left
keysRight    = [39];   // ArrowRight  — strafe right
keysRotateLeft/Right/Up/Down = []; // off by default
rotationSpeed = 0.5;
```

WASD: assign `camera.keysUp = [87 /* W */]; camera.keysDown = [83 /* S */];`
etc. — the camera-level setters proxy to the keyboard input
(`freeCamera.ts:82-267`).

`FreeCameraMouseInput.angularSensibility = 2000.0` (`freeCameraMouseInput.ts:29`)
— higher values = slower rotation.

### Concrete FreeCamera example

```ts
import { FreeCamera, Vector3 } from "@babylonjs/core";

const cam = new FreeCamera("fps", new Vector3(0, 1.7, -8), scene);
cam.setTarget(Vector3.Zero());
cam.attachControl(false);

// WASD remap
cam.keysUp    = [87]; // W
cam.keysDown  = [83]; // S
cam.keysLeft  = [65]; // A
cam.keysRight = [68]; // D

// Body + gravity + collisions
cam.ellipsoid       = new Vector3(0.4, 0.9, 0.4);
cam.ellipsoidOffset = new Vector3(0, 0.4, 0);
cam.applyGravity    = true;
cam.checkCollisions = true;
scene.collisionsEnabled = true;
scene.gravity = new Vector3(0, -0.9, 0);

// World setup: walls must opt-in to collisions
ground.checkCollisions = true;
walls.checkCollisions  = true;

cam.onCollide = (mesh) => console.log("bumped", mesh.name);
```

## TouchCamera

Source: `packages/dev/core/src/Cameras/touchCamera.ts` (94 lines).

`TouchCamera extends FreeCamera` (`touchCamera.ts:17`). Adds a touch input on
top of the FreeCamera default set:

```ts
// touchCamera.ts:67
constructor(name, position, scene?) {
    super(name, position, scene);
    this.inputs.addTouch();
    this._setupInputs(); // disables touch in mouse input if a touch input is present
}
```

`_setupInputs` (`touchCamera.ts:83-93`) is reentrant — `UniversalCamera` calls
it after adding the gamepad. It mediates between the mouse input's touch
fallback (`touchEnabled` on `FreeCameraMouseInput`) and the dedicated
`FreeCameraTouchInput` to avoid double-processing touch events.

Exposes `touchAngularSensibility` / `touchMoveSensibility` as proxies to the
touch input.

## UniversalCamera

Source: `packages/dev/core/src/Cameras/universalCamera.ts` (85 lines).

```ts
// universalCamera.ts:20
export class UniversalCamera extends TouchCamera {
    constructor(name, position, scene?) {
        super(name, position, scene);
        this.inputs.addGamepad();
    }
}
```

It adds `FreeCameraGamepadInput`. That is the only difference vs `TouchCamera`.
This is the **default camera produced when the scene serializer encounters an
unknown camera type** — `camera.ts:50` declares
`Camera._CreateDefaultParsedCamera`, and `universalCamera.ts:83` overrides it
to return a `UniversalCamera`. So merely importing `UniversalCamera` opts you
into "the modern default."

Exposes `gamepadAngularSensibility` and `gamepadMoveSensibility` as proxies.

## FlyCamera

Source: `packages/dev/core/src/Cameras/flyCamera.ts` (455 lines).

`FlyCamera extends TargetCamera` (`flyCamera.ts:20`). Same collision-aware
behavior as `FreeCamera` but with a quaternion-based rotation pipeline and
support for **roll** (banking).

```ts
public ellipsoid       = new Vector3(1, 1, 1);   // flyCamera.ts:27
public ellipsoidOffset = new Vector3(0, 0, 0);   // flyCamera.ts:35
public checkCollisions = false;                  // flyCamera.ts:41
public applyGravity    = false;                  // flyCamera.ts:47
public rotationQuaternion: Nullable<Quaternion>; // flyCamera.ts:58 — overrides rotation

// Banking / roll specifics
public _trackRoll: number = 0;          // flyCamera.ts:63
public rollCorrect: number = 100;       // flyCamera.ts:68 — higher = slower correction
public bankedTurn: boolean = false;     // flyCamera.ts:74 — auto-roll on yaw
public bankedTurnLimit: number = Math.PI / 2; // flyCamera.ts:79
public bankedTurnMultiplier: number = 1;      // flyCamera.ts:85
```

Constructor (`flyCamera.ts:270`) installs keyboard + mouse, mapping to
`FlyCameraKeyboardInput` (which uses `keysForward/Backward/Up/Down/Left/Right`
instead of `keysUp/Down`).

`attachControl`/`detachControl` (`flyCamera.ts:280-299`) match `FreeCamera`'s
pattern exactly.

### FlyCamera example

```ts
import { FlyCamera, Vector3 } from "@babylonjs/core";

const cam = new FlyCamera("ship", new Vector3(0, 50, 0), scene);
cam.attachControl(false);
cam.bankedTurn = true;
cam.bankedTurnLimit = Math.PI / 4; // max 45° roll on turn
cam.rollCorrect = 10;              // fast roll-back to level
cam.speed = 1.0;
cam.applyGravity = false;          // it flies
```

## Comparing the four

| Feature | FreeCamera | TouchCamera | UniversalCamera | FlyCamera |
|---|---|---|---|---|
| Keyboard input | yes | yes | yes | yes (forward/back/up/down/left/right) |
| Mouse-look | yes | yes | yes | yes |
| Mouse wheel | yes (`addMouseWheel()`) | yes | yes | no by default |
| Touch | partial (via mouse input fallback) | yes (dedicated input) | yes | no |
| Gamepad | no | no | yes | no |
| Ellipsoid collisions | yes | yes (inherited) | yes (inherited) | yes |
| Gravity | yes | yes | yes | yes |
| Roll / banking | no | no | no | yes |
| Rotation representation | Euler `rotation` (optional quaternion) | Euler | Euler | Quaternion |
| Default `ellipsoid` | (0.5, 1, 0.5) | (0.5, 1, 0.5) | (0.5, 1, 0.5) | (1, 1, 1) |

## DeviceOrientationCamera (related)

`DeviceOrientationCamera extends FreeCamera` (`deviceOrientationCamera.ts:19`).
Listens to `deviceorientation` events and writes a quaternion into the camera
each frame. On the first sensor event it (by default) disables mouse-rotation
to prevent the two from fighting (`deviceOrientationCamera.ts:38-55`).
`enableHorizontalDragging(dragFactor = 1/300)` re-enables a touch-drag
contribution around the Y axis on top of the gyro
(`deviceOrientationCamera.ts:74-76`).

## GamepadCamera (back-compat)

`GamepadCamera extends UniversalCamera` (`gamepadCamera.ts:14`) and only exists
for legacy code; behavior is identical to `UniversalCamera`.
