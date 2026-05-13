# 12. WebXR / VR / AR

Babylon.js implements the W3C **WebXR Device API** to drive immersive VR (headsets like Meta Quest, Pico, Valve Index) and AR (handheld AR-Core / AR-Kit phones, Vision Pro, Hololens) experiences from a single code path. The legacy WebVR/VR-helper stack still exists for compatibility but is deprecated; new code should use the `XR/` module exclusively.

## Source layout

`packages/dev/core/src/XR/`

| File | Role |
|---|---|
| `webXRDefaultExperience.ts` | One-call helper that bundles session + camera + input + UI + pointer + teleport + hand tracking |
| `webXRExperienceHelper.ts` | Mid-level helper: lifecycle (`enterXRAsync`/`exitXRAsync`), state, camera, features manager |
| `webXRSessionManager.ts` | Thin wrapper over `XRSession`. Handles render loop, reference space, frame observable |
| `webXRCamera.ts` | `FreeCamera` subclass driven by `XRViewerPose` each frame; one rig camera per eye |
| `webXRInput.ts` / `webXRInputSource.ts` | Tracks `XRInputSource` collection; instantiates `WebXRInputSource` per controller |
| `webXRFeaturesManager.ts` | Registry + lifecycle of optional features (`enableFeature`/`disableFeature`) |
| `webXREnterExitUI.ts` | Default in-DOM "Enter XR" button overlay |
| `webXRManagedOutputCanvas.ts` | Default render target — the engine canvas |
| `webXRWebGLLayer.ts` / `webXRLayerWrapper.ts` | Abstractions around `XRWebGLLayer` / `XRCompositionLayer` |
| `webXRTypes.ts` | `WebXRState`, `WebXRTrackingState`, `WebXRRenderTarget` interface |
| `features/` | All optional features (hit-test, hand-tracking, plane/mesh detection, light estimation, anchors, depth, layers, locomotion ...) |
| `motionController/` | Motion controller abstractions, gamepad mapping, profile loader |

## Concept map

```
Scene
 └─ createDefaultXRExperienceAsync(opts)            // Helpers/sceneHelpers.ts:210
     └─ WebXRDefaultExperience.CreateAsync         // webXRDefaultExperience.ts:139
         ├─ baseExperience: WebXRExperienceHelper  // entry/exit, state, camera
         │   ├─ sessionManager: WebXRSessionManager
         │   ├─ camera        : WebXRCamera (FreeCamera + rigCameras per eye)
         │   └─ featuresManager: WebXRFeaturesManager
         │        └─ enableFeature("xr-hit-test", "latest", {...})
         ├─ input           : WebXRInput (controllers[]: WebXRInputSource)
         ├─ pointerSelection: WebXRControllerPointerSelection (feature)
         ├─ teleportation   : WebXRMotionControllerTeleportation (feature)
         ├─ nearInteraction : WebXRNearInteraction (feature)
         ├─ enterExitUI     : WebXREnterExitUI (DOM button overlay)
         └─ renderTarget    : WebXRRenderTarget (canvas → XRWebGLLayer)
```

## WebXR ecosystem

- **Spec**: <https://www.w3.org/TR/webxr/> — supersedes WebVR (which was permanently removed).
- **Devices**: Meta Quest 2/3/Pro browser, Pico Browser, Vision Pro Safari (immersive-vr only), Hololens 2 Edge, ARCore-capable Android Chrome, Vision Pro AR via Safari (limited). Desktop browsers (Chrome/Edge/Firefox) support WebXR via headset link.
- **Requirement**: HTTPS (or `localhost`). Without a secure context, `navigator.xr` is `undefined`.
- **Polyfill**: <https://github.com/immersive-web/webxr-polyfill> can emulate basic sessions on non-XR devices; Babylon defers to whatever `navigator.xr` is registered.

## Session types

| `XRSessionMode` | Use | Reference spaces typically requested |
|---|---|---|
| `"immersive-vr"` | Headset VR (Quest, Index, Vive ...) | `local-floor` (room-scale), `bounded-floor`, `local` |
| `"immersive-ar"` | Pass-through AR (Quest 3, ARCore phones, Vision Pro) | `unbounded` (recommended), `local-floor` |
| `"inline"` | Magic-window / non-immersive (mouse / DeviceOrientation in-page) | `viewer`, `local` |

See `webXRExperienceHelper.ts:149` — Babylon warns when entering `immersive-ar` without `"unbounded"`.

## Reference spaces

The reference space is the coordinate frame for poses. Babylon stores both the **current** reference space (which may be replaced when the user teleports) and the **base** (`baseReferenceSpace`, original) so `resetReferenceSpace()` can restore it. See `webXRSessionManager.ts:372` (`setReferenceSpaceTypeAsync`).

| Type | Origin | Notes |
|---|---|---|
| `viewer` | Headset pose | Universally supported, no tracking |
| `local` | Where the user started the session | No floor calibration |
| `local-floor` | Local but with calibrated floor at y=0 | **Default** for VR |
| `bounded-floor` | Local-floor with a polygon defining the safe play area | Use `.boundsGeometry` |
| `unbounded` | Origin moves with the user, world-scale tracking | AR / large environments |

## Minimal example (immersive VR)

```ts
import "@babylonjs/core/Helpers/sceneHelpers";          // patches Scene.prototype
const xr = await scene.createDefaultXRExperienceAsync({
    uiOptions: {
        sessionMode: "immersive-vr",
        referenceSpaceType: "local-floor",
    },
    floorMeshes: [ground],          // enables teleportation
    optionalFeatures: true,         // adds hit-test, anchors, plane-detection, hand-tracking
});
xr.baseExperience.onStateChangedObservable.add(state => {
    // WebXRState.IN_XR, ENTERING_XR, EXITING_XR, NOT_IN_XR
});
```

## WebXR vs the deprecated WebVR helper

The legacy `VRExperienceHelper` (`packages/dev/core/src/Cameras/VR/vrExperienceHelper.ts`) is retained for non-WebXR fallbacks (DeviceOrientation cardboard). Internally, it calls `scene.createDefaultXRExperienceAsync` when WebXR is supported (see `vrExperienceHelper.ts:598`). Do not write new code against it.

## Documentation map

| File | Topic |
|---|---|
| `default-experience.md` | `scene.createDefaultXRExperienceAsync` |
| `session-manager.md` | `WebXRSessionManager` lifecycle, reference spaces |
| `experience-helper.md` | `WebXRExperienceHelper` state machine |
| `xr-camera.md` | `WebXRCamera` rig, eyes, pose |
| `input-and-controllers.md` | `WebXRInput`, `WebXRInputSource`, motion controllers, hand tracking |
| `features-overview.md` | `WebXRFeaturesManager`, all available features |
| `teleportation-and-locomotion.md` | Teleportation, controller movement, walking locomotion |
| `pointer-selection.md` | Laser pointer, GUI interaction |
| `ar-features.md` | Hit-test, anchors, planes, meshes, images, depth, light estimation, DOM overlay |
| `layers-and-spacewarp.md` | `WebXRLayers`, Space-warp / motion reprojection |
| `gotchas.md` | HTTPS, polyfills, foveation, framerate, Quest perf |
