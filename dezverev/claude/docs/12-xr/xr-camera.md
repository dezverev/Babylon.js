# WebXRCamera

`packages/dev/core/src/XR/webXRCamera.ts`

A subclass of `FreeCamera` driven entirely by WebXR poses each frame. Position and rotation are **read-only outputs** under normal use — the camera reads `XRViewerPose` from the current `XRFrame` and writes its position/rotation/projection from the device.

```ts
// webXRCamera.ts:15
class WebXRCamera extends FreeCamera {
    rigCameras       : Camera[];                 // one TargetCamera per XRView (eye)
    onXRCameraInitializedObservable : Observable<WebXRCamera>;     // line 35
    onTrackingStateChanged          : Observable<WebXRTrackingState>; // line 53
    trackingState                   : WebXRTrackingState;          // line 132
    realWorldHeight                 : number;    // user height, line 149
    compensateOnFirstFrame          : boolean;   // line 59 — copy non-VR camera pose on first frame
    setTransformationFromNonVRCamera(other, resetRefSpace?): void; // line 175
}
```

## Rig & eyes

XR is **stereo by default**: two views in VR (one per eye), one view in inline / mono devices, up to four with `WebXRSpaceWarp`. Babylon mirrors this by maintaining a `rigCameras` array:

```ts
// webXRCamera.ts:360 — _updateNumberOfRigCameras
while (rigCameras.length < pose.views.length) push new TargetCamera (with isRigCamera = true)
```

Each rig camera:

- Has `isLeftCamera` / `isRightCamera` flags set on first frame based on `XRView.eye`.
- Has its `_projectionMatrix` overwritten from `XRView.projectionMatrix` (with a hand flip for left-handed scenes, line 326).
- Its `outputRenderTarget` is set to the per-view RTT from the layer wrapper (line 352).
- Multiview: when the engine supports `OVR_multiview2`, one render target with array slices is used and **only the parent camera holds `outputRenderTarget`** (line 343).

## Pose update each frame

(`webXRCamera.ts:234-358`, run from `onXRFrameObservable.add(..., undefined, true)` — high priority so other features see the updated camera.)

1. `pose = xrFrame.getViewerPose(referenceSpace)`. If null → `trackingState = NOT_TRACKING`.
2. `trackingState = pose.emulatedPosition ? TRACKING_LOST : TRACKING`.
3. Re-evaluate `depthNear/depthFar` if `minZ`/`maxZ` changed.
4. Read viewer transform → `_referencedPosition`, `_referenceQuaternion`. Scale position by `worldScalingFactor`. Flip z for left-handed scenes.
5. **First-frame compensation** (`_firstFrame`, line 268): height is added but rotation is set to identity so the user starts looking forward at their current world location. Set by `compensateOnFirstFrame` (default `true` for VR, `false` for AR — `webXRExperienceHelper.ts:185`).
6. Subsequent frames: `position.copyFrom(_referencedPosition)`, `rotationQuaternion.copyFrom(_referenceQuaternion)`.
7. For each `XRView` (eye), update the corresponding rig camera's position / rotation / projection matrix / fov / viewport / output render target.

## Position vs. pose

There is a subtle distinction:

| Concept | Where it lives | Meaning |
|---|---|---|
| **Pose** | `_referencedPosition` / `_referenceQuaternion` (private) | Raw `XRViewerPose` of the headset in the **reference space** |
| **Position** | `camera.position` / `camera.rotationQuaternion` (public) | The camera's world-space transform — *equals* the pose after frame update |
| **Reference space** | `sessionManager.referenceSpace` | The frame relative to which the pose is reported. Teleport sets a new offset reference space, effectively "moving the player" without moving the headset. |

**Moving the camera at runtime**: assigning to `camera.position` is allowed — `_updateReferenceSpace` (line 380) detects the discrepancy between desired position and last pose, then **rebuilds the reference space** with the appropriate offset so the next pose lands where you put the camera. This is exactly the trick teleportation uses.

```ts
xr.baseExperience.camera.position.x += 1; // moves the player 1m right next frame
```

## View matrices

The `view` matrix comes from the inverted rig-camera transform (standard `Camera.getViewMatrix`). The `projection` matrix is **provided directly by the device** via `XRView.projectionMatrix` and **frozen** — Babylon does not derive it from fov/near/far. Changing `camera.fov` has no effect in XR.

```ts
// webXRCamera.ts:91-92
this.freezeProjectionMatrix();
this._deferOnly = true;       // defers position writes to xr-frame
```

## Tracking state

```ts
const enum WebXRTrackingState {
    NOT_TRACKING,    // no pose this frame
    TRACKING_LOST,   // pose.emulatedPosition === true (inside-out tracking failed, headset extrapolating)
    TRACKING,        // normal
}
```

Listen for changes:

```ts
xr.baseExperience.camera.onTrackingStateChanged.add(state => {
    if (state === WebXRTrackingState.TRACKING_LOST) showTrackingLostHud();
});
```

## Useful properties

```ts
xr.baseExperience.camera.realWorldHeight        // physical user height in metres (× worldScalingFactor)
xr.baseExperience.camera._lastXRViewerPose      // raw XRViewerPose from last frame (internal)
xr.baseExperience.camera.rigCameras[0]          // left eye
xr.baseExperience.camera.rigCameras[1]          // right eye
xr.baseExperience.camera.rigCameras[i].outputRenderTarget // per-eye RTT
```

## `setTarget` quirk

```ts
// webXRCamera.ts:203
override setTarget(target: Vector3): void   // only rotates Y axis
```

Standard cameras `lookAt` allows pitch/roll; the XR camera ignores them — pitch/roll come from the headset only.

## World scale

`sessionManager.worldScalingFactor` (default 1.0) lets you scale the entire XR experience (e.g. ant view / giant view). Setting it fires `onWorldScaleFactorChangedObservable` and the camera recomputes `depthNear/depthFar`. `realWorldHeight` is multiplied by it (line 152).

## Manual override (not recommended)

You can take over the camera by writing to `position`/`rotationQuaternion` outside the XR frame loop — `_updateReferenceSpace` will rebase the reference space on the next frame. Used by:

- `WebXRControllerTeleportation` — `_teleportForward` writes a new position then sets `rotationQuaternion`.
- `WebXRControllerMovement` — adds an offset to `position` each frame.
- `WebXRWalkingLocomotion` — sets `locomotionTarget.position` (the camera by default).

## Dispose

`dispose()` (line 214) clears the world-scale subscription and the rig children, then calls `FreeCamera.dispose()`.
