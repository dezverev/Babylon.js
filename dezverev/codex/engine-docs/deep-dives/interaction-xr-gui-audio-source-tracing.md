# Interaction, XR, GUI, and Audio Source Tracing

## Table of Contents

1. [Audience and Scope](#audience-and-scope)
2. [Mental Model](#mental-model)
3. [Source Tracing Walkthrough](#source-tracing-walkthrough)
4. [Device Input and Camera Controls](#device-input-and-camera-controls)
5. [Scene Pointer Events and Picking](#scene-pointer-events-and-picking)
6. [GUI Rendering and Input](#gui-rendering-and-input)
7. [WebXR Session and Feature Model](#webxr-session-and-feature-model)
8. [Audio V1 and V2 Runtime Shape](#audio-v1-and-v2-runtime-shape)
9. [Hot Paths](#hot-paths)
10. [Extension Points](#extension-points)
11. [Failure Modes](#failure-modes)
12. [Code Review Checklist](#code-review-checklist)
13. [Source Files to Read First](#source-files-to-read-first)

## Audience and Scope

This page is for engineers working on input, camera controls, GUI, XR, audio, or application integration. These systems sit at the boundary between browser/native platform events and Babylon's scene/render lifecycle, so bugs often look like rendering issues even when the root cause is event ownership, picking, focus, session lifecycle, or async permission state.

## Mental Model

Interaction has five layers:

1. Platform event capture: browser/native input.
2. Device abstraction: normalized device sources and observables.
3. Scene interpretation: pointer info, picking, camera input managers, GUI hit testing.
4. Feature systems: XR features, behaviors, actions, GUI controls, audio attachment.
5. Application policy: gameplay commands, editor actions, replicated input, accessibility behavior.

Keep those layers separate. A camera input plugin should not own gameplay state. A GUI control should not become the authoritative domain model. XR feature code should not assume non-XR camera semantics.

## Source Tracing Walkthrough

Start with device input:

1. `packages/dev/core/src/DeviceInput/webDeviceInputSystem.ts` captures browser events.
2. `packages/dev/core/src/DeviceInput/internalDeviceSourceManager.ts` coordinates internal device state.
3. `packages/dev/core/src/DeviceInput/InputDevices/deviceSourceManager.ts` exposes public device connect/disconnect and input observables.
4. Camera input classes under `packages/dev/core/src/Cameras/Inputs` consume device state.
5. `packages/dev/core/src/scene.ts` handles pointer event dispatch and picking.

For XR:

1. `packages/dev/core/src/XR/webXRDefaultExperience.ts` builds a high-level default setup.
2. `packages/dev/core/src/XR/webXRExperienceHelper.ts` coordinates session setup.
3. `packages/dev/core/src/XR/webXRSessionManager.ts` owns the browser XR session.
4. `packages/dev/core/src/XR/webXRFeaturesManager.ts` attaches feature modules.
5. Feature implementations live in `packages/dev/core/src/XR/features`.

For GUI:

1. `packages/dev/gui/src/2D/advancedDynamicTexture.ts` is the main 2D GUI render surface.
2. Controls live in `packages/dev/gui/src/2D/controls`.
3. GUI instrumentation lives in `packages/dev/gui/src/2D/adtInstrumentation.ts`.

For audio:

1. V1 starts with `packages/dev/core/src/Audio/audioEngine.ts`.
2. V2 starts with `packages/dev/core/src/AudioV2/abstractAudio/audioEngineV2.ts`.
3. WebAudio V2 implementation is under `packages/dev/core/src/AudioV2/webAudio`.

## Device Input and Camera Controls

`DeviceSourceManager` is the public device aggregation layer. It is engine-owned and reference-counted through `InternalDeviceSourceManager`, so disposal matters when engines are created/destroyed in tests, editors, or embedded canvases.

Camera input is deliberately compositional. `CameraInputsManager<TCamera>` owns a list of input plugins; each plugin translates a device class into camera state changes.

Examples:

- `packages/dev/core/src/Cameras/freeCamera.ts`
- `packages/dev/core/src/Cameras/freeCameraInputsManager.ts`
- `packages/dev/core/src/Cameras/arcRotateCamera.ts`
- `packages/dev/core/src/Cameras/arcRotateCameraInputsManager.ts`
- `packages/dev/core/src/Cameras/Inputs/freeCameraKeyboardMoveInput.ts`
- `packages/dev/core/src/Cameras/Inputs/arcRotateCameraPointersInput.ts`

Senior-level rule: create a new input plugin when changing how input maps to an existing camera. Create a new camera only when camera state and projection behavior genuinely differ.

## Scene Pointer Events and Picking

Pointer events often trigger scene picking. That links interaction cost to spatial data structures and mesh flags.

Review:

- `packages/dev/core/src/scene.ts`
- `packages/dev/core/src/Events/pointerEvents.ts`
- `packages/dev/core/src/Collisions/pickingInfo.ts`
- `packages/dev/core/src/Culling/ray.ts`
- `packages/dev/core/src/Culling/ray.core.ts`

Picking-sensitive fields include mesh enabled state, visibility, pickability, layer masks, bounding info, and predicates. GUI can also intercept pointer input before scene consumers see it.

For editor tooling, keep interaction predicates explicit. A "pick anything" path is useful for debugging but dangerous in high-object-count scenes.

## GUI Rendering and Input

Babylon GUI is rendered through engine resources, not DOM layout. `AdvancedDynamicTexture` extends dynamic texture behavior and owns a control tree.

Read:

- `packages/dev/gui/src/2D/advancedDynamicTexture.ts`
- `packages/dev/gui/src/2D/controls`
- `packages/dev/gui/src/2D/adtInstrumentation.ts`
- `packages/dev/gui/src/3D`

GUI cost usually comes from:

- Control tree layout.
- Dynamic texture invalidation.
- Text measurement and rendering.
- Frequent control creation/destruction.
- Pointer hit testing over complex control trees.

GUI is powerful in XR and fullscreen canvas apps because it participates in the engine rendering path. The tradeoff is that DOM assumptions do not apply.

## WebXR Session and Feature Model

XR is feature-based. `WebXRFeaturesManager` registers feature constructors and enables them by feature name/version. `WebXRFeatureName` centralizes known feature strings.

Feature modules implement an attach/detach/dispose lifecycle and can contribute XR session init extensions. Some features depend on native browser support and optional session features.

Read:

- `packages/dev/core/src/XR/webXRFeaturesManager.ts`
- `packages/dev/core/src/XR/features/WebXRAbstractFeature.ts`
- `packages/dev/core/src/XR/webXRSessionManager.ts`
- `packages/dev/core/src/XR/webXRCamera.ts`
- `packages/dev/core/src/XR/webXRInput.ts`
- `packages/dev/core/src/XR/webXRInputSource.ts`
- `packages/dev/core/src/XR/motionController`

Senior-level rule: XR availability is runtime data. Code should handle unsupported features, failed session creation, permission constraints, and attach/detach transitions without corrupting the non-XR scene path.

## Audio V1 and V2 Runtime Shape

V1 audio is centered on:

- `packages/dev/core/src/Audio/audioEngine.ts`
- `packages/dev/core/src/Audio/sound.ts`
- `packages/dev/core/src/Audio/soundTrack.ts`
- `packages/dev/core/src/Audio/audioSceneComponent.ts`

V2 separates engine, buses, sounds, main output, and WebAudio node graph:

- `packages/dev/core/src/AudioV2/abstractAudio/audioEngineV2.ts`
- `packages/dev/core/src/AudioV2/webAudio/webAudioEngine.ts`
- `packages/dev/core/src/AudioV2/webAudio/webAudioBus.ts`
- `packages/dev/core/src/AudioV2/webAudio/webAudioStaticSound.ts`
- `packages/dev/core/src/AudioV2/webAudio/webAudioStreamingSound.ts`
- `packages/dev/core/src/AudioV2/webAudio/subNodes`
- `packages/dev/core/src/AudioV2/webAudio/subProperties`

Audio loading uses network customization in some paths. For example, V2 audio utilities reference `WebRequest.CustomRequestHeaders` and modifiers so authenticated audio assets can share request policy with other assets.

## Hot Paths

- Pointer move with picking enabled.
- Camera controls that allocate per input event.
- GUI layout/measurement invalidated every frame.
- GUI dynamic texture redraws.
- XR frame loop with feature updates.
- Controller/hand mesh loading during session start.
- Audio graph node churn.
- Streaming audio URL customization on every source.

Treat input and GUI code as frame-adjacent even when it is not inside the draw call path.

## Extension Points

- Add device-level behavior through `DeviceSourceManager` consumers.
- Add camera controls as camera input plugins.
- Add scene interactions through pointer observables and explicit picking predicates.
- Add GUI controls under the GUI package, keeping rendering/input contracts clear.
- Add XR behavior as a feature module when it needs session attach/detach semantics.
- Add audio graph behavior through V2 bus/subnode patterns where possible.
- Add inspector support separately from runtime behavior.

## Failure Modes

- Device listeners leak after engine disposal.
- Camera input plugin assumes a canvas or device source exists.
- Pointer picking is accidentally enabled for thousands of meshes.
- GUI consumes events that scene code expects.
- GUI dynamic texture redraws every frame due to mutable control state.
- XR feature attach fails but application assumes the feature exists.
- XR controller meshes load asynchronously and race with feature setup.
- Audio starts before browser unlock/autoplay policy allows it.
- Spatial audio listener is not synchronized with the active camera.
- V1 and V2 audio assumptions are mixed in the same feature.

## Code Review Checklist

- Does the change keep platform input, camera behavior, and gameplay policy separated?
- Are observables removed or cleared on disposal?
- Is picking cost bounded by predicates, layers, or mesh flags?
- Does GUI code avoid per-frame control creation?
- Does XR code handle unsupported features and failed session starts?
- Are XR attach/detach/dispose paths symmetric?
- Does audio code respect browser unlock/autoplay constraints?
- Does V2 audio code use bus/subnode abstractions instead of bypassing graph ownership?
- Is inspector/editor behavior kept out of core runtime dependencies?

## Source Files to Read First

- `packages/dev/core/src/DeviceInput/InputDevices/deviceSourceManager.ts`
- `packages/dev/core/src/DeviceInput/internalDeviceSourceManager.ts`
- `packages/dev/core/src/DeviceInput/webDeviceInputSystem.ts`
- `packages/dev/core/src/Cameras/cameraInputsManager.ts`
- `packages/dev/core/src/Cameras/freeCamera.ts`
- `packages/dev/core/src/Cameras/arcRotateCamera.ts`
- `packages/dev/core/src/Cameras/Inputs`
- `packages/dev/core/src/Events`
- `packages/dev/gui/src/2D/advancedDynamicTexture.ts`
- `packages/dev/gui/src/2D/controls`
- `packages/dev/core/src/XR/webXRDefaultExperience.ts`
- `packages/dev/core/src/XR/webXRSessionManager.ts`
- `packages/dev/core/src/XR/webXRFeaturesManager.ts`
- `packages/dev/core/src/XR/features`
- `packages/dev/core/src/Audio/audioEngine.ts`
- `packages/dev/core/src/AudioV2/abstractAudio/audioEngineV2.ts`
- `packages/dev/core/src/AudioV2/webAudio`
