# Camera Behaviors

All three core camera behaviors target `ArcRotateCamera` and live under `packages/dev/core/src/Behaviors/Cameras/`.

## AutoRotationBehavior

```ts
// packages/dev/core/src/Behaviors/Cameras/autoRotationBehavior.ts:14
export class AutoRotationBehavior implements Behavior<ArcRotateCamera>
```

Rotates the camera around its target at idle (no user input). Subscribes to `scene.onPrePointerObservable` to detect pointer down/up and to `camera.onAfterCheckInputsObservable` to step rotation per-frame.

### Configurable properties

| Property | Default | Meaning |
|----------|---------|---------|
| `idleRotationSpeed` | `0.05` | Radians per second when fully spun up |
| `idleRotationWaitTime` | `2000` ms | Idle delay after last interaction before rotation begins |
| `idleRotationSpinupTime` | `2000` ms | Time to ramp from 0 → `idleRotationSpeed` |
| `zoomStopsAnimation` | `false` | If true, only stops rotation when zoom hits a radius limit (instead of any zoom interaction) |
| `targetAlpha` | `null` | Optional stop angle — once reached the behavior idles |

### Methods

- `resetLastInteractionTime(customTime?)` (line 184) — force the idle wait to restart (handy when programmatic changes shouldn't count as "interaction").
- `rotationInProgress` (line 91) — `true` while `_cameraRotationSpeed > 0`.

### Example

```ts
const camera = new ArcRotateCamera("cam", -Math.PI/2, Math.PI/3, 6, Vector3.Zero(), scene);
camera.attachControl(canvas, true);

const auto = new AutoRotationBehavior();
auto.idleRotationSpeed = 0.2;       // faster
auto.idleRotationWaitTime = 3500;   // wait longer after user input
camera.addBehavior(auto);
```

## BouncingBehavior

```ts
// packages/dev/core/src/Behaviors/Cameras/bouncingBehavior.ts:16
export class BouncingBehavior implements Behavior<ArcRotateCamera>
```

Bounces the camera back when its `radius` hits `lowerRadiusLimit` or `upperRadiusLimit`. Uses an internal `BackEase` (`bouncingBehavior.ts:27`) and animates the `radius` property via `Animation.TransitionTo`.

### Configurable properties

| Property | Default | Meaning |
|----------|---------|---------|
| `transitionDuration` | `450` ms | Duration of the bounce animation |
| `lowerRadiusTransitionRange` | `2` | Distance moved past `lowerRadiusLimit` during the bounce |
| `upperRadiusTransitionRange` | `-2` | Distance moved past `upperRadiusLimit` (negative because it goes inward) |
| `autoTransitionRange` | `false` | When true, sets the two ranges to ~5 % of the target mesh's bounding-box diagonal when `camera.onMeshTargetChangedObservable` fires |

### Statics

- `BouncingBehavior.EasingFunction` (line 27) — a `BackEase(0.3)`. Replace it (e.g. with a `BounceEase`) to change feel.
- `BouncingBehavior.EasingMode` (line 32) — defaults to `EasingFunction.EASINGMODE_EASEOUT`.

### Methods

- `stopAllAnimations()` (line 224) — kills the current bounce animatable; used internally on detach.

### Example

```ts
camera.lowerRadiusLimit = 2;
camera.upperRadiusLimit = 10;

const bounce = new BouncingBehavior();
bounce.transitionDuration = 600;
bounce.autoTransitionRange = true;
camera.addBehavior(bounce);
```

## FramingBehavior

```ts
// packages/dev/core/src/Behaviors/Cameras/framingBehavior.ts:20
export class FramingBehavior implements Behavior<ArcRotateCamera>
```

The most feature-rich of the three. When the camera's target changes (`camera.onMeshTargetChangedObservable`) it animates the camera to frame the new target's bounding box, optionally returns the camera to a default beta after idle, and clamps the camera below a virtual horizon.

### Modes

```ts
public static readonly FitFrustumSidesMode = 0;
public static readonly IgnoreBoundsSizeMode = 1;
```

Use `framingBehavior.mode = FramingBehavior.IgnoreBoundsSizeMode` to disable automatic radius computation.

### Key properties

| Property | Default | Meaning |
|----------|---------|---------|
| `mode` | `FitFrustumSidesMode` | Framing algorithm |
| `radiusScale` | `1.0` | Multiplier on the computed framing radius |
| `positionScale` | `0.5` | Y-axis focus position within the bounding box (0.5 = center) |
| `defaultElevation` | `0.3` rad | Beta to return to when idle |
| `elevationReturnTime` | `1500` ms | Duration of the return-to-default-beta animation (negative = disabled) |
| `elevationReturnWaitTime` | `1000` ms | Idle wait before returning |
| `framingTime` | `1500` ms | Duration of the framing animation when target changes |
| `zoomStopsAnimation` | `false` | Same semantics as on `AutoRotationBehavior` |
| `autoCorrectCameraLimitsAndSensibility` | `true` | When true, framing updates `lowerRadiusLimit` / `upperRadiusLimit` / `wheelPrecision` / `pinchPrecision` |

### Observable

```ts
// framingBehavior.ts:31
public onTargetFramingAnimationEndObservable = new Observable<void>();
```

Fires when the "zoom-to-target" animation completes (useful for triggering UI fade-ins after the camera settles).

### Methods (selection)

- `zoomOnMesh(mesh, focusOnOriginXZ?, onAnimationEnd?)` — frame a specific mesh.
- `zoomOnMeshHierarchy(mesh, focusOnOriginXZ?, onAnimationEnd?)` — frame mesh + descendants.
- `zoomOnMeshesHierarchy(meshes, focusOnOriginXZ?, onAnimationEnd?)` — frame an arbitrary mesh array.
- `zoomOnBoundingInfo(minimumWorld, maximumWorld, focusOnOriginXZ?, onAnimationEnd?)` — frame an explicit AABB.

### Example

```ts
const framing = new FramingBehavior();
framing.framingTime = 800;
framing.radiusScale = 1.2;
framing.elevationReturnTime = -1;    // disable return-to-default
camera.addBehavior(framing);

framing.onTargetFramingAnimationEndObservable.add(() => {
    console.log("Camera finished framing");
});

camera.setTarget(playerMesh);        // triggers framing automatically
// or framing.zoomOnMeshHierarchy(rootMesh);
```

## Related (not in the original task list but in the same folder)

- `interpolatingBehavior.ts` — generic property-interpolation helper used by other behaviors.
- `geospatialClippingBehavior.ts` — clips the camera against geospatial planes (used by viewers).
