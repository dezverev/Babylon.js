# Mesh Behaviors

All under `packages/dev/core/src/Behaviors/Meshes/`.

---

## PointerDragBehavior

```ts
// packages/dev/core/src/Behaviors/Meshes/pointerDragBehavior.ts:22
export class PointerDragBehavior implements Behavior<AbstractMesh> {
    constructor(options?: { dragAxis?: Vector3; dragPlaneNormal?: Vector3 });
}
```

The workhorse drag-with-mouse behavior. Used both directly (drag a mesh) and internally by every axis/plane gizmo.

### Options (constructor)

- `dragAxis` — constrain motion to a single axis in world space (or the mesh's local space if `useObjectOrientationForDragging` is true).
- `dragPlaneNormal` — constrain motion to a plane defined by this normal.
- *Neither* — the drag plane always faces the camera (free in-screen movement).

Specifying both throws ("Multiple drag modes specified", line 180).

### Important fields

| Field | Default | Meaning |
|-------|---------|---------|
| `moveAttached` | `true` | If false, the mesh isn't moved — useful when a higher-level behavior reads `lastDragPosition` (e.g. `MultiPointerScaleBehavior`) |
| `dragDeltaRatio` | `0.2` | Smoothing factor (1 = no smoothing) |
| `updateDragPlane` | `true` | If false the plane is locked to its starting orientation |
| `useObjectOrientationForDragging` | `true` | Transform `dragAxis` by the mesh's world rotation |
| `startAndReleaseDragOnPointerEvents` | `true` | Auto-start on POINTERDOWN over the mesh, auto-end on POINTERUP |
| `detachCameraControls` | `true` | Detach camera controls while dragging |
| `dragButtons` | `[0,1,2]` | Pointer buttons that begin a drag |
| `maxDragAngle` | `0` | Max angle between ray and drag plane (0 = no limit) |
| `validateDrag(target)` | `() => true` | Predicate to veto target positions (used by gizmos for collision/snap) |
| `currentDraggingPointerId` | `-1` | -1 when not dragging |
| `dragging` | `false` | Live state flag |
| `enabled` | `true` | Disable to ignore pointer input (fires `onEnabledObservable`) |
| `additionalTransformNode` | `undefined` | Inverse-transforms drag axis; used by `GizmoManager.additionalTransformNode` |

### Observables

```ts
public onDragStartObservable: Observable<DragStartEndEvent>;
public onDragObservable:      Observable<DragEvent>;
public onDragEndObservable:   Observable<DragStartEndEvent>;
public onEnabledObservable:   Observable<boolean>;
```

`DragEvent` / `DragStartEndEvent` are at `pointerDragEvents.ts:8`:

```ts
export type DragEvent = {
    delta: Vector3;          // world-space delta this frame
    dragPlanePoint: Vector3; // where the ray currently hits the drag plane
    dragPlaneNormal: Vector3;
    dragDistance: number;    // accumulated distance along the axis
    pointerId: number;
    pointerInfo: Nullable<PointerInfo>;
};
export type DragStartEndEvent = Pick<DragEvent, "dragPlanePoint" | "pointerId" | "pointerInfo">;
```

### Examples

**Free 3D drag along a screen-facing plane:**

```ts
const drag = new PointerDragBehavior();
drag.useObjectOrientationForDragging = false;
drag.dragDeltaRatio = 1;          // no smoothing
mesh.addBehavior(drag);
```

**X-axis only drag with a snap:**

```ts
const drag = new PointerDragBehavior({ dragAxis: new Vector3(1, 0, 0) });
const snap = 0.5;
drag.onDragObservable.add(ev => {
    mesh.position.x = Math.round(mesh.position.x / snap) * snap;
});
mesh.addBehavior(drag);
```

**Drag on a horizontal plane with validation:**

```ts
const drag = new PointerDragBehavior({ dragPlaneNormal: new Vector3(0, 1, 0) });
drag.validateDrag = (target) => target.x > -5 && target.x < 5 && target.z > -5 && target.z < 5;
mesh.addBehavior(drag);
```

### Public methods

- `startDrag(pointerId?, fromRay?, startPickedPoint?)` — programmatically start the drag.
- `releaseDrag()` — programmatically end it.

---

## SixDofDragBehavior

```ts
// packages/dev/core/src/Behaviors/Meshes/sixDofDragBehavior.ts:13
export class SixDofDragBehavior extends BaseSixDofDragBehavior
```

Full six-degrees-of-freedom drag designed for VR/AR motion controllers (also works with mouse/touch). Inherits multi-pointer plumbing from `BaseSixDofDragBehavior`.

### Important fields

- `dragDeltaRatio` (default `0.2`) — same smoothing.
- `rotateDraggedObject` (default `true`) — rotate the mesh to face the drag origin.
- `rotateAroundYOnly` (default `false`) — restrict that rotation to yaw.
- `rotateWithMotionController` (default `true`) — 1:1 rotation with the XR controller.
- `disableMovement` (default `false`) — track the target but don't actually move the mesh.
- `faceCameraOnDragStart` (default `false`) — snap orientation on grab.

### Observables

- `onDragStartObservable` (from base) — pointerId + position.
- `onDragObservable` (from base).
- `onDragEndObservable` (from base).
- `onPositionChangedObservable: Observable<{position: Vector3}>` — fires every frame the position changes (line 27).

### Example

```ts
const sixDof = new SixDofDragBehavior();
sixDof.rotateAroundYOnly = true;
sixDof.dragDeltaRatio = 0.5;
mesh.addBehavior(sixDof);

sixDof.onPositionChangedObservable.add(({ position }) => {
    debugUI.setPosition(position);
});
```

In XR, attaching this behavior sets `mesh.isNearGrabbable = true` on the mesh and all its children (line 75-80) so the XR hand-tracking module knows the mesh can be grabbed.

---

## MultiPointerScaleBehavior

```ts
// packages/dev/core/src/Behaviors/Meshes/multiPointerScaleBehavior.ts:12
export class MultiPointerScaleBehavior implements Behavior<Mesh>
```

Pinch-to-scale: composes two child `PointerDragBehavior`s (with `moveAttached = false`) and scales the host mesh proportionally to the distance between the two active pointer rays.

The scale ratio is `currentDistance / startDistance` applied to the initial scale captured on the second pointer down. Smoothing is fixed to `0.1` per frame.

```ts
const scale = new MultiPointerScaleBehavior();
mesh.addBehavior(scale);
// pinch with two fingers / two mouse buttons to scale
```

There are no public observables; if you need to react, subscribe to `mesh.onAfterRenderObservable` and read `mesh.scaling`, or wrap your own behavior around it.

---

## AttachToBoxBehavior

```ts
// packages/dev/core/src/Behaviors/Meshes/attachToBoxBehavior.ts:24
export class AttachToBoxBehavior implements Behavior<Mesh> {
    constructor(_ui: TransformNode);
}
```

Pins a UI transform node to the face of a box closest to the active camera every frame.

### Fields

- `distanceAwayFromFace` (default `0.15`) — offset along the face normal.
- `distanceAwayFromBottomOfFace` (default `0.15`) — offset along the face's local bottom edge.

### Example

```ts
const uiPanel = new TransformNode("ui", scene);
new GUIBuilder().build(uiPanel);

const attach = new AttachToBoxBehavior(uiPanel);
attach.distanceAwayFromFace = 0.25;
boxMesh.addBehavior(attach);
// uiPanel now snaps to whichever face of boxMesh faces the camera
```

Internally it picks the face whose outward normal has the smallest angle to the camera-to-box vector (`_closestFace`, line 73).

---

## SurfaceMagnetismBehavior

```ts
// packages/dev/core/src/Behaviors/Meshes/surfaceMagnetismBehavior.ts:15
export class SurfaceMagnetismBehavior implements Behavior<Mesh>
```

Sticks a mesh to a surface that the pointer is hovering over (XR / spatial-mapping use case).

### Fields

- `hitNormalOffset` (default `0.05`) — offset along the hit normal.
- `meshes: AbstractMesh[]` — the surfaces to test against; you must populate this (e.g. with spatial-mapping meshes).
- `interpolatePose` (default `true`) — lerp position/rotation toward target.
- `lerpTime` (default `250` ms) — higher = slower / more damped.
- `keepOrientationVertical` (default `true`) — keep yaw, drop pitch/roll.
- `enabled` (default `true`).
- `maxStickingDistance` (default `0.8`) — beyond this distance the mesh stops sticking.

### Example

```ts
const magnet = new SurfaceMagnetismBehavior();
magnet.meshes = [floorMesh, wallMesh];
magnet.lerpTime = 80;     // snappier
hologramMesh.addBehavior(magnet);
```

---

## HandConstraintBehavior

```ts
// packages/dev/core/src/Behaviors/Meshes/handConstraintBehavior.ts:83
export class HandConstraintBehavior implements Behavior<TransformNode>
```

Pins a UI transform node to a position relative to the user's hand in WebXR.

### Enums

```ts
// handConstraintBehavior.ts:17
export const enum HandConstraintZone {
    ABOVE_FINGER_TIPS, RADIAL_SIDE, ULNAR_SIDE, BELOW_WRIST,
}
// handConstraintBehavior.ts:39
export const enum HandConstraintOrientation { LOOK_AT_CAMERA, HAND_ROTATION }
// handConstraintBehavior.ts:53
export const enum HandConstraintVisibility { ALWAYS_VISIBLE, PALM_UP, GAZE_FOCUS, PALM_AND_GAZE }
```

### Key fields

| Field | Default | Meaning |
|-------|---------|---------|
| `targetZone` | `ULNAR_SIDE` | Where on the hand to anchor |
| `targetOffset` | `0.1` m | Distance off the hand surface |
| `zoneOrientationMode` | `HAND_ROTATION` | How target zone is positioned |
| `nodeOrientationMode` | `HAND_ROTATION` | How the node itself faces |
| `handConstraintVisibility` | `PALM_AND_GAZE` | Visibility predicate |
| `palmUpStrictness` | `0.95` | 0=always, 1=palm must directly face the user |
| `gazeProximityRadius` | `0.15` m | Radius the user's gaze must fall within |
| `handedness` | `"none"` | `"left"`, `"right"`, or `"none"` (prefers left) |

### Method

- `linkToXRExperience(xr: WebXRExperienceHelper, featuresManager: WebXRFeaturesManager)` — call this after creating your XR helper so the behavior can find `WebXRHandTracking` / `WebXREyeTracking` features.

### Example

```ts
const xr = await scene.createDefaultXRExperienceAsync({});
const menu = new TransformNode("menu", scene);

const handConstraint = new HandConstraintBehavior();
handConstraint.targetZone = HandConstraintZone.ULNAR_SIDE;
handConstraint.handConstraintVisibility = HandConstraintVisibility.PALM_AND_GAZE;
menu.addBehavior(handConstraint);
handConstraint.linkToXRExperience(xr.baseExperience, xr.baseExperience.featuresManager);
```

---

## FollowBehavior

```ts
// packages/dev/core/src/Behaviors/Meshes/followBehavior.ts:15
export class FollowBehavior implements Behavior<TransformNode>
```

Makes a transform node follow the active (or specified) camera with damping, dead-zones and clamps. Originally designed for mixed-reality "billboarded UI" panels.

### Important fields

| Field | Default | Meaning |
|-------|---------|---------|
| `followedCamera` | active camera | Camera to follow (setter writes to `_followedCamera`) |
| `interpolatePose` | `true` | Smooth lerp |
| `lerpTime` | `500` ms | Higher = slower |
| `defaultDistance` / `minimumDistance` / `maximumDistance` | `0.8` / `0.3` / `2` | Sphere radius around the eye |
| `maxViewVerticalDegrees` / `maxViewHorizontalDegrees` | `30` / `30` | Angular clamp |
| `orientToCameraDeadzoneDegrees` | `60` | Below this angle the node doesn't reorient |
| `ignoreCameraPitchAndRoll` | `false` | Project follow vector onto horizontal |
| `pitchOffset` | `15` | Tilt offset (only with the above) |
| `useFixedVerticalOffset` / `fixedVerticalOffset` | `false` / `0` | Lock Y to camera Y + offset |
| `ignoreDistanceClamp` / `ignoreAngleClamp` | `false` | Disable individual clamps |

### Methods

- `recenter()` — forces the node back to `defaultDistance` straight ahead on the next update.

### Example

```ts
const panel = new TransformNode("hud", scene);
const follow = new FollowBehavior();
follow.lerpTime = 250;
follow.defaultDistance = 1.5;
follow.ignoreCameraPitchAndRoll = true;
panel.addBehavior(follow);
```

---

## FadeInOutBehavior

```ts
// packages/dev/core/src/Behaviors/Meshes/fadeInOutBehavior.ts:11
export class FadeInOutBehavior implements Behavior<Mesh>
```

Animates `mesh.visibility` (and all child meshes' visibility) from 0→1 or 1→0 on demand. Uses a `scene.onBeforeRenderObservable` observer that auto-detaches once the animation finishes (`_detachObserver`, line 174).

### Fields

- `fadeInDelay` / `fadeOutDelay` (default `0`) — ms.
- `fadeInTime` / `fadeOutTime` (default `300`) — ms.
- `delay` — getter/setter that mirrors both delays at once (line 36-43).

### Methods

- `fadeIn(fadeIn = true)` (line 96) — begin the animation. `false` = fade out.
- `fadeOut()` (line 128) — equivalent to `fadeIn(false)`.

### Example — hover fade

```ts
const fade = new FadeInOutBehavior();
fade.fadeInTime = 200;
fade.fadeOutTime = 400;
tooltip.addBehavior(fade);

tooltipAnchor.actionManager = new ActionManager(scene);
tooltipAnchor.actionManager.registerAction(
    new ExecuteCodeAction(ActionManager.OnPointerOverTrigger, () => fade.fadeIn())
);
tooltipAnchor.actionManager.registerAction(
    new ExecuteCodeAction(ActionManager.OnPointerOutTrigger, () => fade.fadeOut())
);
```

Note: visibility is propagated recursively to children (`_setAllVisibility`, line 158). The mesh starts hidden (`visibility = 0`) immediately on `attach` — call `fade.fadeIn()` after attach if you want it visible.
