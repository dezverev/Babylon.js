# Cameras Subsystem

The Cameras module sits in `packages/dev/core/src/Cameras/` and provides the
viewer/observer abstraction. Every camera inherits from `Camera` (`camera.ts:45`)
which itself extends `Node`. Cameras compute a **view matrix** (world -> camera
space) and a **projection matrix** (camera space -> clip space). The
scene-renderer reads `scene.activeCamera` (singular) or `scene.activeCameras`
(multi-cam composition) and calls `camera.update()` + `camera.getViewMatrix()`
+ `camera.getProjectionMatrix()` each frame
(`scene.ts:5587-5606`).

This README is the entry point. Follow-up files cover each family in depth.

## Class hierarchy

```
Node
└─ Camera                                       [camera.ts:45]
   ├─ TargetCamera                              [targetCamera.ts:24]
   │  ├─ ArcRotateCamera                        [arcRotateCamera.ts:71]
   │  │  ├─ AnaglyphArcRotateCamera             [Stereoscopic/anaglyphArcRotateCamera.ts:16]
   │  │  ├─ StereoscopicArcRotateCamera         [Stereoscopic/stereoscopicArcRotateCamera.ts:16]
   │  │  └─ VRDeviceOrientationArcRotateCamera  [VR/vrDeviceOrientationArcRotateCamera.ts]
   │  ├─ FreeCamera                             [freeCamera.ts:21]
   │  │  ├─ TouchCamera                         [touchCamera.ts:17]
   │  │  │  └─ UniversalCamera                  [universalCamera.ts:20]
   │  │  │     ├─ GamepadCamera (back-compat)   [gamepadCamera.ts:14]
   │  │  │     ├─ AnaglyphUniversalCamera       [Stereoscopic/anaglyphUniversalCamera.ts]
   │  │  │     ├─ StereoscopicUniversalCamera   [Stereoscopic/stereoscopicUniversalCamera.ts]
   │  │  │     └─ StereoscopicScreenUniversalCam[Stereoscopic/stereoscopicScreenUniversalCamera.ts:14]
   │  │  ├─ DeviceOrientationCamera             [deviceOrientationCamera.ts:19]
   │  │  │  └─ VRDeviceOrientationFreeCamera    [VR/vrDeviceOrientationFreeCamera.ts:17]
   │  │  ├─ AnaglyphFreeCamera                  [Stereoscopic/anaglyphFreeCamera.ts]
   │  │  ├─ StereoscopicFreeCamera              [Stereoscopic/stereoscopicFreeCamera.ts]
   │  │  └─ VirtualJoysticksCamera              [virtualJoysticksCamera.ts]
   │  ├─ FlyCamera                              [flyCamera.ts:20]
   │  ├─ FollowCamera                           [followCamera.ts:25]
   │  ├─ ArcFollowCamera                        [followCamera.ts:242]
   │  └─ GeospatialCamera                       [geospatialCamera.ts]
```

## "Which camera do I use?" decision guide

| Use case | Camera | Why |
|---|---|---|
| 3D model viewer / product configurator | `ArcRotateCamera` | Orbits around target with alpha/beta/radius; perfect for inspecting a single object. |
| First-person walk / FPS / desktop demo | `UniversalCamera` | Inherits FreeCamera + Touch + Gamepad; the default `Scene` parse target (`camera.ts:50`, `universalCamera.ts:83`). |
| Pure first-person, no gamepad | `FreeCamera` | WASD/arrow keys + mouse-look, ellipsoid collision + gravity (`freeCamera.ts:333-380`). |
| Mobile / touch-first FPS | `TouchCamera` | FreeCamera + touch input but no gamepad. |
| Flight sim / space shooter (roll matters) | `FlyCamera` | Quaternion-based; supports banked turns, roll correction (`flyCamera.ts:60-85`). |
| Chase cam following a moving object | `FollowCamera` | Smooth lerp to a position offset from a locked mesh. |
| Orbit-style follow (cinematic) | `ArcFollowCamera` | Spherical follow at alpha/beta/radius around a target mesh. |
| Look at a fixed point that doesn't move | `TargetCamera` | Bare metal target-tracking; usually you want a subclass. |
| Mobile-tilt / phone-VR | `DeviceOrientationCamera` | Reads `deviceorientation` events into a quaternion. |
| 3D anaglyph (red/cyan glasses) | `Anaglyph*Camera` | Adds a `RIG_MODE_STEREOSCOPIC_ANAGLYPH` rig with an `AnaglyphPostProcess`. |
| Side-by-side / over-under 3D / passive interlaced | `Stereoscopic*Camera` | Two viewports or interlace post process. |
| Cardboard-style VR (LEGACY) | `VRDeviceOrientation*Camera` | Pre-WebXR; uses `VRCameraMetrics` lens distortion. Use the XR/ subsystem for new code. |
| Modern XR (WebXR, hand tracking, controllers) | `WebXRDefaultExperience` (NOT in this module) | See `packages/dev/core/src/XR/`. |
| Split-screen / multi-viewport | Any subclass + `scene.activeCameras = [...]` + per-camera `viewport` | See `multiview-and-multicam.md`. |

## Reading order

1. `camera-base.md` — `Camera`: projection/view, ortho vs persp, viewport, layerMask, rig basics.
2. `arc-rotate-camera.md` — Orbital camera (alpha/beta/radius), the most-used camera.
3. `free-and-universal-camera.md` — FPS-style cameras, collisions, gravity.
4. `follow-and-target-cameras.md` — TargetCamera/FollowCamera/ArcFollowCamera.
5. `xr-and-stereo-cameras.md` — Rig-based cameras (anaglyph, side-by-side, legacy VR).
6. `inputs-manager.md` — How `CameraInputsManager` and pluggable inputs work.
7. `multiview-and-multicam.md` — Split-screen and per-camera composition.

## Module conventions

- Right-handed vs left-handed projection: every camera respects
  `scene.useRightHandedSystem`. The base picks `Matrix.PerspectiveFovRHToRef`
  / `OrthoOffCenterRHToRef` vs their LH counterparts in
  `Camera.getProjectionMatrix` (`camera.ts:980-1054`).
- Reverse-Z depth buffers swap `minZ`/`maxZ` automatically when
  `engine.useReverseDepthBuffer` is true (`camera.ts:988-990`).
- All scene-additions happen in the `Camera` constructor
  (`camera.ts:474-486`) — including pushing the camera onto `scene.cameras`
  and auto-promoting it to `scene.activeCamera` when there is no active one.
- Each subclass registers a node-constructor (e.g.
  `Node.AddNodeConstructor("ArcRotateCamera", ...)` at `arcRotateCamera.ts:26`)
  and itself with `RegisterClass("BABYLON.ArcRotateCamera", ArcRotateCamera)`
  at the bottom of the file, so the serializer can recreate it from JSON.
