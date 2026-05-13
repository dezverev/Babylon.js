# ArcRotateCamera

`ArcRotateCamera extends TargetCamera` (`arcRotateCamera.ts:71`). An "orbital"
camera: it always looks at a point and is parameterized in spherical
coordinates around that point:

- `alpha` (radians, longitudinal angle around the up axis)
- `beta` (radians, latitudinal angle from the up axis)
- `radius` (distance from the target)
- `target: Vector3` (or `targetHost: TransformNode`)

This is the camera you reach for in 95% of model-viewer / configurator use
cases.

## Constructor

```ts
// arcRotateCamera.ts:768
constructor(
    name: string,
    alpha: number,
    beta: number,
    radius: number,
    target: Vector3,
    scene?: Scene,
    setActiveOnSceneIfNoneActive = true
)
```

Initialises three default inputs (`arcRotateCamera.ts:781-782`):

```ts
this.inputs = new ArcRotateCameraInputsManager(this);
this.inputs.addKeyboard().addMouseWheel().addPointers();
```

So out of the box you get keyboard, mouse-wheel zoom, and pointer
drag/pinch with no extra wiring.

## Coordinate system

Given target `T`, up vector `U` (default `(0,1,0)`), radius `r`, the camera's
position relative to target (before applying any custom up-vector rotation) is:

```
P = T + ( r·cos(α)·sin(β),  r·cos(β),  r·sin(α)·sin(β) )
```

This is encoded in `_getViewMatrix` (`arcRotateCamera.ts:1352-1399`):

```ts
const cosa = Math.cos(this.alpha);
const sina = Math.sin(this.alpha);
const cosb = Math.cos(this.beta);
let sinb = Math.sin(this.beta);
this._computationVector.copyFromFloats(
    this.radius * cosa * sinb,
    this.radius * cosb,
    this.radius * sina * sinb
);
// then rotate by _yToUpMatrix if upVector ≠ Y
target.addToRef(this._computationVector, this._newPosition);
```

When `upVector` is overridden, the setter rebuilds two rotation matrices
(`_yToUpMatrix`, `_upToYMatrix`) used to go between Y-up canonical space
and the camera's up space (`arcRotateCamera.ts:155-181`).

## Target

```ts
public override get target(): Vector3; // arcRotateCamera.ts:106
public override set target(value: Vector3);
public setTarget(
    target: TransformNode | Vector3,
    toBoundingCenter = false,
    allowSamePosition = false,
    cloneAlphaBetaRadius = false
): void;                                // arcRotateCamera.ts:1320
```

`setTarget` accepts a `Vector3` *or* a `TransformNode` (a mesh).
Mesh-targeting sets `_targetHost`, which causes `_getTargetPosition`
(`arcRotateCamera.ts:811`) to re-read the host's absolute position every
frame. With `toBoundingCenter = true`, the offset becomes the mesh's
bounding-box center.

**Important caveat**: assigning a `targetHost` (mesh) disables panning, since
the mesh — not the camera — controls where the target lives.

`rebuildAnglesAndRadius()` (`arcRotateCamera.ts:1271`) recomputes
`alpha/beta/radius` from the camera's current `position` and the target,
which is what gets called automatically by `setPosition()` and by
`setTarget()` (unless `cloneAlphaBetaRadius` was true).

## Limits

```ts
// arcRotateCamera.ts:209-252
public lowerAlphaLimit:   Nullable<number> = null;
public upperAlphaLimit:   Nullable<number> = null;
public lowerBetaLimit:    Nullable<number> = 0.01;
public upperBetaLimit:    Nullable<number> = Math.PI - 0.01;
public lowerRadiusLimit:  Nullable<number> = null;
public upperRadiusLimit:  Nullable<number> = null;
public lowerTargetYLimit: number = -Infinity;
```

Enforced once per frame by `_checkLimits()` (`arcRotateCamera.ts:1228-1266`).
The default beta range `[0.01, π - 0.01]` keeps the camera from snapping
to the singularities at the poles. Set `allowUpsideDown = true`
(`arcRotateCamera.ts:572`) to permit `beta` to wrap below 0 / above π
(this is what lets you "flip" the camera upside down).

The `panningDistanceLimit` (`arcRotateCamera.ts:279`) clamps how far the
target itself can pan from `panningOriginTarget`. Combine with
`mapPanning = true` (`arcRotateCamera.ts:612`) to keep panning along the
camera's up-aligned plane (good for top-down editors).

## Inertia

```ts
public inertialAlphaOffset  = 0;  // arcRotateCamera.ts:188
public inertialBetaOffset   = 0;  // arcRotateCamera.ts:195
public inertialRadiusOffset = 0;  // arcRotateCamera.ts:202
public inertialPanningX = 0;      // arcRotateCamera.ts:258
public inertialPanningY = 0;      // arcRotateCamera.ts:264
public panningInertia = 0.9;      // arcRotateCamera.ts:292
public inertia = 0.9;             // inherited from Camera, camera.ts:302
```

Each input pushes onto an `inertial*Offset`; `_checkInputs()`
(`arcRotateCamera.ts:1036-1226`) applies them to `alpha/beta/radius`,
multiplies the offsets by `inertia` (or `panningInertia` for panning), then
clamps to zero below a threshold. Setting `inertia = 0` produces snappy,
non-decaying behavior.

## Zoom / focus / framing

```ts
public zoomOn(meshes?: AbstractMesh[], doNotUpdateMaxZ = false): void;  // arcRotateCamera.ts:1446
public focusOn(meshesOrMinMax: ..., doNotUpdateMaxZ = false): void;     // arcRotateCamera.ts:1474
```

`zoomOn(meshes)` computes the bounding sphere, finds the minimum
radius from `_calculateLowerRadiusFromModelBoundingSphere` (uses both
horizontal and vertical frustum slopes — `arcRotateCamera.ts:1563-1581`),
multiplies by `zoomOnFactor` (default `1`), sets `radius`, then calls
`focusOn`. In orthographic mode it sets the four ortho extents using the
engine aspect ratio (`arcRotateCamera.ts:1456-1463`).

For richer behaviors:

```ts
camera.useFramingBehavior  = true; // arcRotateCamera.ts:675-687 — auto-fit with smoothing
camera.useBouncingBehavior = true; // arcRotateCamera.ts:643-655 — overshoot bounce
camera.useAutoRotationBehavior = true; // arcRotateCamera.ts:707-719 — slow auto orbit
```

Each behavior is implemented under
`packages/dev/core/src/Behaviors/Cameras/`.

## Interpolation

```ts
public interpolateTo(
    alpha = this.alpha,
    beta = this.beta,
    radius = this.radius,
    target = this.target,
    targetScreenOffset = this.targetScreenOffset,
    interpolationFactor?: number
): void; // arcRotateCamera.ts:906
public stopInterpolation(): void; // arcRotateCamera.ts:887
public get isInterpolating(): boolean;
```

Per-frame interpolation lives in `_checkInputs` (`arcRotateCamera.ts:1128-1219`).
Notably:
- Rotations interpolate via quaternion slerp on
  `Quaternion.RotationAlphaBetaGammaToRef(α, β, 0, ...)` so flipping across
  ±π is smooth.
- `target` uses `Vector3.LerpToRef`.
- `radius` uses scalar lerp.
- Each axis ends independently — pass `NaN` for an axis to *not* start or
  stop interpolating it, allowing overlapping interpolations.
- Any user input cancels all interpolation via `stopInterpolation()`.

`restoreStateInterpolationFactor` (`arcRotateCamera.ts:584`) — if non-zero and
in `(0, 1)`, double-tapping (when `useInputToRestoreState = true`) animates
back to the stored state instead of snapping.

## Collisions

```ts
public checkCollisions = false;             // arcRotateCamera.ts:735
public collisionRadius = new Vector3(.5,.5,.5); // arcRotateCamera.ts:742
public onCollide: (mesh: AbstractMesh) => void; // arcRotateCamera.ts:729
```

When `checkCollisions === true` and `scene.collisionsEnabled === true`,
`_getViewMatrix()` (`arcRotateCamera.ts:1376-1385`) does NOT snap directly
to the new orbital position. Instead it submits a collision query to the
scene `collisionCoordinator`, which is asynchronous; until the callback
`_onCollisionPositionChange` (`arcRotateCamera.ts:1402-1439`) fires, the
camera holds its previous position and any new `_checkInputs` returns
early via the `_collisionTriggered` guard (`arcRotateCamera.ts:1036-1040`).

`collisionRadius` is a `Vector3` (used as ellipsoid radii) — the
collider treats it like a sphere of those half-extents.

## attachControl / detachControl

```ts
// arcRotateCamera.ts:963-1022 — multiple overloads
public override attachControl(noPreventDefault?: boolean): void;
public override attachControl(
    noPreventDefault: boolean,
    useCtrlForPanning: boolean
): void;
public override attachControl(
    noPreventDefault: boolean,
    useCtrlForPanning: boolean,
    panningMouseButton: number
): void;
public override detachControl(): void; // arcRotateCamera.ts:1027
```

- `useCtrlForPanning` (default `true`): require Ctrl held to pan; otherwise
  the configured `panningMouseButton` initiates panning directly.
- `panningMouseButton` (default `2` = right mouse button).

The implementation simply stores both onto private members and calls
`this.inputs.attachElement(noPreventDefault)`. `detachControl` calls
`inputs.detachElement()` then runs the `_reset` lambda which zeroes all five
inertial accumulators.

## Inputs (pluggable)

`ArcRotateCameraInputsManager` (`arcRotateCameraInputsManager.ts`) wires three
default inputs:

| Slot key       | Class                                      | File                                                |
|----------------|--------------------------------------------|-----------------------------------------------------|
| `"pointers"`   | `ArcRotateCameraPointersInput`             | `Inputs/arcRotateCameraPointersInput.ts:13`         |
| `"mousewheel"` | `ArcRotateCameraMouseWheelInput`           | `Inputs/arcRotateCameraMouseWheelInput.ts:27`       |
| `"keyboard"`   | `ArcRotateCameraKeyboardMoveInput`         | `Inputs/arcRotateCameraKeyboardMoveInput.ts`        |
| `"gamepad"`    | `ArcRotateCameraGamepadInput`              | `Inputs/arcRotateCameraGamepadInput.ts` (opt-in)    |
| `"vrdeviceorientation"` | `ArcRotateCameraVRDeviceOrientationInput` | `Inputs/arcRotateCameraVRDeviceOrientationInput.ts` |

Add or remove them:

```ts
camera.inputs.addGamepad();
camera.inputs.removeByType("ArcRotateCameraKeyboardMoveInput");
```

`ArcRotateCamera` exposes a heap of "passthrough" getters/setters that simply
read/write the corresponding property on the right input — convenient when
you don't want to fish through `camera.inputs.attached["pointers"]`:

| Camera property          | Resolves to (input slot.field)                             | Default |
|--------------------------|------------------------------------------------------------|---------|
| `angularSensibilityX`    | `pointers.angularSensibilityX`                             | 1000    |
| `angularSensibilityY`    | `pointers.angularSensibilityY`                             | 1000    |
| `pinchPrecision`         | `pointers.pinchPrecision`                                  | 12      |
| `pinchDeltaPercentage`   | `pointers.pinchDeltaPercentage`                            | 0       |
| `useNaturalPinchZoom`    | `pointers.useNaturalPinchZoom`                             | false   |
| `panningSensibility`     | `pointers.panningSensibility`                              | 1000    |
| `wheelPrecision`         | `mousewheel.wheelPrecision`                                | 3       |
| `wheelDeltaPercentage`   | `mousewheel.wheelDeltaPercentage`                          | 0       |
| `zoomToMouseLocation`    | `mousewheel.zoomToMouseLocation`                           | false   |
| `keysUp/Down/Left/Right` | `keyboard.keysUp/Down/Left/Right`                          | [38,40,37,39] |

`useNaturalPinchZoom = true` makes a pinched object stay locked to fingers
(see `arcRotateCameraPointersInput.ts:108-119`).

## State save / restore

```ts
public override storeState(): Camera; // arcRotateCamera.ts:846
public override _restoreStateValues(): boolean; // arcRotateCamera.ts:860
```

`storeState` captures `alpha`, `beta`, `radius`, target, target screen offset
(plus base `fov`). With `restoreStateInterpolationFactor` set, `restoreState`
calls `interpolateTo` instead of snapping.

## Rig (stereo / VR) overrides

`createRigCamera(name, cameraIndex)` (`arcRotateCamera.ts:1503`) creates a
new `ArcRotateCamera` offset by `±stereoHalfAngle` in alpha (or the
mirrored sign for cross-eyed). `_updateRigCameras`
(`arcRotateCamera.ts:1537-1558`) keeps the two eyes synchronized with the
parent's alpha/beta each frame.

## Concrete example

```ts
import { ArcRotateCamera, Vector3 } from "@babylonjs/core";

const cam = new ArcRotateCamera(
    "viewer",
    -Math.PI / 2,   // alpha: looking down +Z
    Math.PI / 2.5,  // beta: slightly above the equator
    8,              // radius
    Vector3.Zero(), // target
    scene
);
cam.attachControl(/* noPreventDefault */ false);

// Constrain to a half-sphere with a small zoom range:
cam.lowerBetaLimit   = 0.1;
cam.upperBetaLimit   = Math.PI / 2 - 0.1;
cam.lowerRadiusLimit = 3;
cam.upperRadiusLimit = 25;
cam.wheelDeltaPercentage = 0.01; // 1% of radius per wheel tick

// Frame the whole scene on click:
cam.useFramingBehavior = true;
cam.zoomOn(scene.meshes); // immediate fit

// Smoothly interpolate to a different pose:
cam.storeState();
cam.interpolateTo(Math.PI, 1.2, 10, new Vector3(2, 0, 0), undefined, 0.2);

// ... later, smoothly go back:
cam.restoreStateInterpolationFactor = 0.2;
cam.restoreState();
```
