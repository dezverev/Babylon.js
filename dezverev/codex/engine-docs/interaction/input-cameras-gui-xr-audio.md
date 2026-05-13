# Input, Cameras, GUI, XR, and Audio

## Table of Contents

1. [Interaction Stack](#interaction-stack)
2. [Device Input](#device-input)
3. [Camera Model](#camera-model)
4. [Pointer and Scene Events](#pointer-and-scene-events)
5. [GUI](#gui)
6. [WebXR](#webxr)
7. [Audio V1 and Audio V2](#audio-v1-and-audio-v2)
8. [Integration Patterns](#integration-patterns)
9. [Source Paths](#source-paths)

## Interaction Stack

Babylon interaction is layered:

1. Browser/native input events enter the engine.
2. Device input systems normalize device state.
3. Camera input managers convert device state into camera movement.
4. Scene pointer/input observables expose events to application code.
5. GUI controls consume pointer/keyboard state when UI is in front.
6. XR has a parallel session/controller feature stack.
7. Audio reacts to scene/camera/listener position and application events.

That layering keeps cameras, GUI, XR, and game systems from all owning raw browser events directly.

## Device Input

Device input lives under `packages/dev/core/src/DeviceInput`.

Important classes:

- `DeviceSourceManager` tracks connected devices and exposes connect/disconnect observables.
- `InternalDeviceSourceManager` connects engine-level input collection to public managers.
- `DeviceSource` represents one keyboard, mouse, touch, or gamepad source.
- `webDeviceInputSystem.ts` implements browser input collection.
- `nativeDeviceInputSystem.ts` handles native host input.

`DeviceSourceManager` is reference-counted through the engine. It registers itself with the internal manager and disposes when the engine disposes. This is important for tests and embedded canvases: do not leak input listeners after engine teardown.

## Camera Model

Core cameras live in `packages/dev/core/src/Cameras`.

Common camera types:

- `Camera`: base camera contract.
- `TargetCamera`: camera aimed toward a target direction.
- `FreeCamera`: first-person/free movement style.
- `ArcRotateCamera`: orbit camera around a target.
- `UniversalCamera`: common all-purpose input camera.
- `FollowCamera`: follows a target transform.
- `FlyCamera`, `TouchCamera`, `DeviceOrientationCamera`, `VirtualJoysticksCamera`.
- Stereoscopic, anaglyph, and legacy VR camera variants.

Camera input managers compose input plugins:

- `freeCameraInputsManager.ts`
- `arcRotateCameraInputsManager.ts`
- `cameraInputsManager.ts`
- `Cameras/Inputs/*`

This is the extension point for custom camera controls. Prefer a camera input plugin over subclassing a full camera when the behavior is only input translation.

## Pointer and Scene Events

Scene pointer behavior is centered in `packages/dev/core/src/scene.ts` and event types under `packages/dev/core/src/Events`.

Typical flow:

1. Engine captures canvas input.
2. Scene performs picking when pointer interactions require a mesh target.
3. Pointer info objects are sent through scene observables.
4. Behaviors, GUI, and application code react.

For high-frequency interactions, be careful with per-pointer picking cost. Picking can involve bounding checks, ray intersections, and mesh predicates. Use layers, predicates, or simplified colliders when possible.

## GUI

The GUI package lives in `packages/dev/gui/src`. The core 2D surface is `AdvancedDynamicTexture` in `packages/dev/gui/src/2D/advancedDynamicTexture.ts`.

GUI concepts:

- `AdvancedDynamicTexture` renders controls to a dynamic texture.
- 2D controls live under `packages/dev/gui/src/2D/controls`.
- 3D controls and managers live under `packages/dev/gui/src/3D`.
- GUI instrumentation is in `packages/dev/gui/src/2D/adtInstrumentation.ts`.

GUI is part of the scene render story. It is not DOM UI, even when it feels panel-like. It consumes Babylon input and renders through engine textures/materials, which makes it useful in fullscreen canvas and XR contexts.

## WebXR

XR source lives under `packages/dev/core/src/XR`.

Key files:

- `webXRDefaultExperience.ts`
- `webXRExperienceHelper.ts`
- `webXRSessionManager.ts`
- `webXRFeaturesManager.ts`
- `webXRCamera.ts`
- `webXRInput.ts`
- `webXRInputSource.ts`
- `features/*`
- `motionController/*`

`WebXRFeaturesManager` registers and enables feature modules. Feature names include anchors, hit test, hand tracking, pointer selection, teleportation, movement, light estimation, layers, depth sensing, raw camera access, body tracking, and more.

The XR pattern is feature-based rather than monolithic. A session manager owns the browser session, a camera represents XR views, input sources represent controllers/hands, and features attach behavior based on browser support and session options.

## Audio V1 and Audio V2

Audio has two generations:

- V1: `packages/dev/core/src/Audio`
- V2: `packages/dev/core/src/AudioV2`

V1 includes `AudioEngine`, `Sound`, `SoundTrack`, and `Analyser`.

V2 adds a more structured Web Audio graph:

- `AudioEngineV2` abstract base.
- `webAudioEngine.ts`
- `webAudioBus.ts`
- `webAudioMainBus.ts`
- `webAudioMainOut.ts`
- `webAudioStaticSound.ts`
- `webAudioStreamingSound.ts`
- spatial subnodes and parameter components.

Use V2 concepts when new code needs explicit buses, static versus streaming sound separation, and richer graph control. Check package exports before moving public API usage, because compatibility requirements may keep V1 in use.

## Integration Patterns

For game/application input:

- Keep raw input capture local.
- Convert input into application commands.
- Apply commands to cameras, character controllers, GUI, or network messages.
- Avoid hard-coding gameplay behavior directly inside camera input classes.

For XR:

- Treat XR feature availability as runtime-variable.
- Keep fallback non-XR camera/input paths.
- Use observables for attach/detach and session lifecycle.

For GUI:

- Keep GUI state separate from scene object state.
- Avoid rebuilding controls every frame.
- Use texture/control instrumentation when GUI becomes a frame-time issue.

For audio:

- Keep sound lifetime tied to scene/entity lifetime.
- Prefer streaming for large media and static decoded buffers for short repeated sounds.
- Account for browser autoplay/unmute requirements.

## Source Paths

- `packages/dev/core/src/DeviceInput`
- `packages/dev/core/src/Cameras`
- `packages/dev/core/src/Cameras/Inputs`
- `packages/dev/core/src/Inputs`
- `packages/dev/core/src/Events`
- `packages/dev/core/src/Gamepads`
- `packages/dev/core/src/XR`
- `packages/dev/core/src/Audio`
- `packages/dev/core/src/AudioV2`
- `packages/dev/gui/src`
