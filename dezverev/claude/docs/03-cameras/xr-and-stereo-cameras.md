# XR, VR, and Stereoscopic Cameras

There are two generations of immersive cameras in Babylon.js:

- **Legacy "rigged" cameras** in `packages/dev/core/src/Cameras/VR/` and
  `packages/dev/core/src/Cameras/Stereoscopic/` — they reuse the base
  `Camera` rig system (`RIG_MODE_*`) to produce left/right eye sub-cameras
  for cardboard-style VR, anaglyph 3D, or side-by-side/over-under output.
- **Modern WebXR** in `packages/dev/core/src/XR/` (`WebXRDefaultExperience`,
  `WebXRCamera`, `WebXRSessionManager`, etc.) — this is the recommended
  path for headsets, hand tracking, AR, and controllers. It is NOT
  documented here; see `xr/` documentation instead.

This file covers the rig-based cameras and the underlying machinery in
`Cameras/RigModes/`.

## Rig modes in the base class

```ts
// camera.ts:80-110
Camera.RIG_MODE_NONE                             = 0;
Camera.RIG_MODE_STEREOSCOPIC_ANAGLYPH             = 10;
Camera.RIG_MODE_STEREOSCOPIC_SIDEBYSIDE_PARALLEL  = 11;
Camera.RIG_MODE_STEREOSCOPIC_SIDEBYSIDE_CROSSEYED = 12;
Camera.RIG_MODE_STEREOSCOPIC_OVERUNDER            = 13;
Camera.RIG_MODE_STEREOSCOPIC_INTERLACED           = 14;
Camera.RIG_MODE_VR                                = 20;
Camera.RIG_MODE_CUSTOM                            = 22;
```

`setCameraRigMode(mode, rigParams)` (`camera.ts:1298`) disposes existing rig
cameras and calls `createRigCamera(name + "_L", 0)` /
`createRigCamera(name + "_R", 1)` from the subclass. It then invokes the
protected `_setRigMode(rigParams)` which each rig-aware subclass binds to a
helper in `Cameras/RigModes/`.

`interaxialDistance` defaults to `0.0637 m` (`camera.ts:1314`) — the average
human interpupillary distance. It is converted to `stereoHalfAngle` (radians)
via `Tools.ToRadians(interaxialDistance / 0.0637)`.

## Anaglyph rig (red/cyan)

Helper: `_SetStereoscopicAnaglyphRigMode(camera)` in
`Cameras/RigModes/stereoscopicAnaglyphRigMode.ts:8`.

```ts
camera._rigCameras[0]._rigPostProcess = new PassPostProcess(name + "_passthru", 1.0, camera._rigCameras[0]);
camera._rigCameras[1]._rigPostProcess = new AnaglyphPostProcess(name + "_anaglyph", 1.0, camera._rigCameras);
```

The left eye uses a pass-through post-process (so its output texture is
available); the right eye runs `AnaglyphPostProcess` which combines the two
textures into a red-cyan composite that gets blitted to the canvas. Both
eyes share the parent's viewport (this is enforced in
`Camera._updateRigCameras`, `camera.ts:1395-1397`).

Subclasses:

| Class | Base | Source |
|---|---|---|
| `AnaglyphFreeCamera` | `FreeCamera` | `Stereoscopic/anaglyphFreeCamera.ts:16` |
| `AnaglyphUniversalCamera` | `UniversalCamera` | `Stereoscopic/anaglyphUniversalCamera.ts` |
| `AnaglyphArcRotateCamera` | `ArcRotateCamera` | `Stereoscopic/anaglyphArcRotateCamera.ts:16` |
| `AnaglyphGamepadCamera` | `GamepadCamera` | `Stereoscopic/anaglyphGamepadCamera.ts` |

Each constructor calls `setCameraRigMode(Camera.RIG_MODE_STEREOSCOPIC_ANAGLYPH,
{ interaxialDistance })` and overrides `_setRigMode` to point at the helper:

```ts
// anaglyphFreeCamera.ts:24
constructor(name: string, position: Vector3, interaxialDistance: number, scene?: Scene) {
    super(name, position, scene);
    this.interaxialDistance = interaxialDistance;
    this.setCameraRigMode(Camera.RIG_MODE_STEREOSCOPIC_ANAGLYPH, { interaxialDistance });
}
protected override _setRigMode = () => _SetStereoscopicAnaglyphRigMode(this);
```

## Side-by-side / over-under / interlaced rigs

Helper: `_SetStereoscopicRigMode(camera)` in
`Cameras/RigModes/stereoscopicRigMode.ts:9`.

For interlaced (passive 3D monitors):

```ts
camera._rigCameras[0]._rigPostProcess =
    new PassPostProcess(name + "_passthru", 1.0, camera._rigCameras[0]);
camera._rigCameras[1]._rigPostProcess =
    new StereoscopicInterlacePostProcessI(name + "_stereoInterlace",
                                          camera._rigCameras, false, true);
```

For side-by-side / over-under, the helper instead assigns viewports:

```ts
// stereoscopicRigMode.ts:21-27
camera._rigCameras[0].viewport = new Viewport(0, 0, isHoriz ? 0.5 : 1.0, isHoriz ? 1.0 : 0.5);
camera._rigCameras[1].viewport = new Viewport(
    isHoriz ? 0.5 : 0,
    isHoriz ? 0 : 0.5,
    isHoriz ? 0.5 : 1.0,
    isHoriz ? 1.0 : 0.5
);
```

`isCrossEye` swaps which sub-camera lands on which half.

Subclasses:

| Class | Base | Source |
|---|---|---|
| `StereoscopicFreeCamera` | `FreeCamera` | `Stereoscopic/stereoscopicFreeCamera.ts:16` |
| `StereoscopicUniversalCamera` | `UniversalCamera` | `Stereoscopic/stereoscopicUniversalCamera.ts` |
| `StereoscopicArcRotateCamera` | `ArcRotateCamera` | `Stereoscopic/stereoscopicArcRotateCamera.ts:16` |
| `StereoscopicGamepadCamera` | `GamepadCamera` | `Stereoscopic/stereoscopicGamepadCamera.ts` |

The constructor parameter `isStereoscopicSideBySide` chooses between
`RIG_MODE_STEREOSCOPIC_SIDEBYSIDE_PARALLEL` and `RIG_MODE_STEREOSCOPIC_OVERUNDER`
(see `stereoscopicArcRotateCamera.ts:32`).

### StereoscopicScreenUniversalCamera

A specialised variant in `Stereoscopic/stereoscopicScreenUniversalCamera.ts:14`
designed for desktop stereo monitors (rather than a single user). Instead of
rotating each eye, it physically offsets them along the local X axis by
`±distanceBetweenEyes / 2` and applies a per-eye projection-plane skew via
a pivot matrix (`stereoscopicScreenUniversalCamera.ts:98-107`):

```ts
const b = this.distanceBetweenEyes / 2;
const z = b / this.distanceToProjectionPlane;
camera.position.copyFrom(this.position);
camera.position.addInPlaceFromFloats(cameraIndex === 0 ? -b : b, 0, -this._distanceToProjectionPlane);
const m = transform.getPivotMatrix();
m.setTranslationFromFloats(cameraIndex === 0 ? b : -b, 0, 0);
m.setRowFromFloats(2, cameraIndex === 0 ? z : -z, 0, 1, 0);
```

This is what gives a *true* off-axis projection (each eye looks "through" the
screen at a slightly different angle) rather than the parallel/converged
toy-rig used by the other stereoscopic cameras.

## Legacy VR rig (cardboard / DK1-style)

Helper: `_SetVrRigMode(camera, rigParams)` in
`Cameras/RigModes/vrRigMode.ts:12`.

For each eye:

```ts
camera._rigCameras[i]._cameraRigParams.vrMetrics = metrics;
camera._rigCameras[i].viewport = new Viewport(0 | 0.5, 0, 0.5, 1.0);
camera._rigCameras[i]._cameraRigParams.vrWorkMatrix     = new Matrix();
camera._rigCameras[i]._cameraRigParams.vrHMatrix        = metrics.{left|right}HMatrix;
camera._rigCameras[i]._cameraRigParams.vrPreViewMatrix  = metrics.{left|right}PreViewMatrix;
camera._rigCameras[i].getProjectionMatrix = camera._rigCameras[i]._getVRProjectionMatrix;
```

Each eye gets a half-viewport. The "H matrix" applies a horizontal lens-center
shift in clip space (`vrCameraMetrics.ts:85-101`), and the "pre-view matrix"
applies an interpupillary translation in world space
(`vrCameraMetrics.ts:106-114`).

`_getVRProjectionMatrix` (`camera.ts:1345-1356`):

```ts
Matrix.PerspectiveFovLHToRef(
    this._cameraRigParams.vrMetrics.aspectRatioFov,
    this._cameraRigParams.vrMetrics.aspectRatio,
    this.minZ,
    this.ignoreCameraMaxZ ? 0 : this.maxZ,
    this._cameraRigParams.vrWorkMatrix,
    true,
    this.getEngine().isNDCHalfZRange
);
this._cameraRigParams.vrWorkMatrix.multiplyToRef(
    this._cameraRigParams.vrHMatrix,
    this._projectionMatrix
);
```

So the per-eye projection is "perspective × lens-shift".

If `metrics.compensateDistortion === true` (the default), each eye also gets a
`VRDistortionCorrectionPostProcess` to undo lens pincushion distortion
(`vrRigMode.ts:42-45`).

`metrics.multiviewEnabled` is a (rarely-used) opt-in for WebGL2 multiview,
which renders both eyes in a single draw call into a 2-layer texture array
and then uses `VRMultiviewToSingleviewPostProcess` to blit each layer out
(`vrRigMode.ts:32-40`).

### VRCameraMetrics

Source: `Cameras/VR/vrCameraMetrics.ts:6`.

Public fields are the physical optics of the headset:

```ts
hResolution, vResolution         // headset display res
hScreenSize, vScreenSize, vScreenCenter
eyeToScreenDistance
lensSeparationDistance, interpupillaryDistance
distortionK: number[];           // 4 coefficients (radial distortion polynomial)
chromaAbCorrection: number[];    // 4 coefficients for color fringe correction
postProcessScaleFactor: number;  // upsample factor for distortion pre-render
lensCenterOffset: number;
compensateDistortion = true;
multiviewEnabled = false;
```

`VRCameraMetrics.GetDefault()` (`vrCameraMetrics.ts:121-138`) returns
the Oculus DK1-era defaults.

### Legacy VR camera subclasses

| Class | Base | Source |
|---|---|---|
| `VRDeviceOrientationFreeCamera` | `DeviceOrientationCamera` | `VR/vrDeviceOrientationFreeCamera.ts:17` |
| `VRDeviceOrientationArcRotateCamera` | `ArcRotateCamera` | `VR/vrDeviceOrientationArcRotateCamera.ts` |
| `VRDeviceOrientationGamepadCamera` | `VRDeviceOrientationFreeCamera` | `VR/vrDeviceOrientationGamepadCamera.ts` |
| `WebVRFreeCamera` | (DEPRECATED) | history; replaced by WebXR |

Constructor pattern (`vrDeviceOrientationFreeCamera.ts:26`):

```ts
constructor(name, position, scene?,
            compensateDistortion = true,
            vrCameraMetrics = VRCameraMetrics.GetDefault()) {
    super(name, position, scene);
    vrCameraMetrics.compensateDistortion = compensateDistortion;
    this.setCameraRigMode(Camera.RIG_MODE_VR, { vrCameraMetrics });
}
protected override _setRigMode = (rigParams: any) => _SetVrRigMode(this, rigParams);
```

`DeviceOrientationCamera` feeds the device-orientation sensor into a
`rotationQuaternion`, which both eye sub-cameras inherit via
`TargetCamera._updateRigCameras` (`targetCamera.ts:559-571`).

There is also `VRExperienceHelper` (`VR/vrExperienceHelper.ts`) — a legacy
"enter VR" button utility built on top of WebVR. It is deprecated; use
`WebXRDefaultExperience` instead.

## Why "legacy"

WebVR (the browser API) is no longer supported in modern browsers. Anything
under `Cameras/VR/` works for desktop side-by-side fake-VR, but for real
HMDs you must use the WebXR subsystem (`packages/dev/core/src/XR/`).
Anaglyph and side-by-side stereo cameras remain useful (no API
deprecation) — they are pure rendering tricks that do not rely on browser
VR APIs.

## attachControl / detachControl behavior

These rig cameras don't override `attachControl` themselves; they inherit
from their base (e.g. `ArcRotateCamera.attachControl` for
`AnaglyphArcRotateCamera`). Control is attached to the parent camera —
the rig sub-cameras are passive observers driven by `_updateRigCameras`.

## Concrete examples

### Anaglyph (red/cyan glasses, no headset required)

```ts
import { AnaglyphArcRotateCamera, Vector3 } from "@babylonjs/core";

const cam = new AnaglyphArcRotateCamera(
    "anaglyph",
    -Math.PI / 2, Math.PI / 3,
    8,
    Vector3.Zero(),
    0.0637, // interaxial distance, meters
    scene
);
cam.attachControl(canvas, false);
```

### Side-by-side mobile-style stereo

```ts
import { StereoscopicFreeCamera, Vector3 } from "@babylonjs/core";

const cam = new StereoscopicFreeCamera(
    "stereo",
    new Vector3(0, 1.7, -5),
    0.064,        // IPD
    /* isStereoscopicSideBySide = */ true,
    scene
);
cam.attachControl(false);
// Phone in landscape → put inside a Cardboard viewer.
```

### Over-under

Construct exactly like above with `isStereoscopicSideBySide = false`. The
helper allocates viewports `(0, 0, 1, 0.5)` and `(0, 0.5, 1, 0.5)`.

### Legacy VR with phone gyro

```ts
import { VRDeviceOrientationFreeCamera, Vector3, VRCameraMetrics }
    from "@babylonjs/core";

const metrics = VRCameraMetrics.GetDefault();
metrics.compensateDistortion = true;  // lens-warp post-process

const cam = new VRDeviceOrientationFreeCamera(
    "phonevr",
    new Vector3(0, 1.6, 0),
    scene,
    /* compensateDistortion */ true,
    metrics
);
// Tilt the device to look around.
```

For anything beyond toys, prefer `WebXRDefaultExperience` from
`packages/dev/core/src/XR/`.

## RIG_MODE_CUSTOM

If none of the built-ins fits, set `cameraRigMode = Camera.RIG_MODE_CUSTOM`
and manually populate `camera._rigCameras` with whatever you need, then
implement `_updateRigCameras` (or just leave it — the base class will copy
`minZ`/`maxZ`/`fov`/`upVector` to each). Each rig sub-camera gets its own
`renderPassId`, viewport, and post-process chain.
