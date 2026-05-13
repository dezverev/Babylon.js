# Default XR Experience

The fastest way to add WebXR to a scene. `scene.createDefaultXRExperienceAsync(options?)` constructs a `WebXRDefaultExperience` — a bundle of pre-wired sub-systems (session, camera, input, pointer selection, teleportation, near interaction, hand tracking, default DOM UI).

Prototype installed on `Scene` by `packages/dev/core/src/Helpers/sceneHelpers.ts:210`.

## Signature

```ts
// Helpers/sceneHelpers.ts:90
createDefaultXRExperienceAsync(options?: WebXRDefaultExperienceOptions): Promise<WebXRDefaultExperience>;
```

Implementation forwards to:

```ts
// XR/webXRDefaultExperience.ts:139
WebXRDefaultExperience.CreateAsync(scene: Scene, options: WebXRDefaultExperienceOptions = {}): Promise<WebXRDefaultExperience>
```

## Options (`WebXRDefaultExperienceOptions`)

Defined at `XR/webXRDefaultExperience.ts:17`.

| Option | Type | Effect |
|---|---|---|
| `disableDefaultUI` | `boolean` | Skip the DOM "Enter XR" button (`WebXREnterExitUI`) |
| `disablePointerSelection` | `boolean` | Skip laser-pointer feature (also disables teleportation, since it depends on selection) |
| `disableTeleportation` | `boolean` | Skip teleport feature |
| `disableNearInteraction` | `boolean` | Skip near-interaction (poking GUI with fingers/controllers) |
| `disableHandTracking` | `boolean` | Skip the hand-tracking feature |
| `floorMeshes` | `AbstractMesh[]` | Meshes the teleport ray treats as floor |
| `ignoreNativeCameraTransformation` | `boolean` | Don't copy current camera pose into XR camera on first frame (AR sessions usually want this) |
| `inputOptions` | `Partial<IWebXRInputOptions>` | Controller profile/repo overrides |
| `pointerSelectionOptions` | `Partial<IWebXRControllerPointerSelectionOptions>` | Pointer-selection tuning |
| `nearInteractionOptions` | `Partial<IWebXRNearInteractionOptions>` | Near-interaction tuning |
| `handSupportOptions` | `Partial<IWebXRHandTrackingOptions>` | Hand-tracking visuals / physics |
| `teleportationOptions` | `Partial<IWebXRTeleportationOptions>` | Snap points, ray styling, etc. |
| `outputCanvasOptions` | `WebXRManagedOutputCanvasOptions` | Mirror canvas tuning |
| `uiOptions` | `Partial<WebXREnterExitUIOptions>` | Session mode, reference-space type, custom buttons |
| `useStablePlugins` | `boolean` | Load `"stable"` feature versions rather than `"latest"` |
| `renderingGroupId` | `number` | Render-group id for teleport ring / laser meshes |
| `optionalFeatures` | `boolean \| string[]` | `true` adds `["hit-test", "anchors", "plane-detection", "hand-tracking"]` (`webXRDefaultExperience.ts:152`); or pass a custom list |

## Return shape (`WebXRDefaultExperience`)

```ts
class WebXRDefaultExperience {
    baseExperience  : WebXRExperienceHelper;                   // session + camera + state
    enterExitUI     : WebXREnterExitUI;                        // DOM button overlay
    input           : WebXRInput;                              // controllers[]
    pointerSelection: WebXRControllerPointerSelection;         // laser pointer feature
    renderTarget    : WebXRRenderTarget;                       // canvas / native target
    teleportation   : WebXRMotionControllerTeleportation;      // teleport feature
    nearInteraction : WebXRNearInteraction;                    // near-touch feature
    dispose(): void;
}
```

Source: `XR/webXRDefaultExperience.ts:100`.

## What it does internally

Sequence inside `CreateAsync` (`webXRDefaultExperience.ts:139-251`):

1. Build the DOM enter-exit overlay (`WebXREnterExitUI`).
2. Construct `WebXRExperienceHelper`, which constructs `WebXRSessionManager`, `WebXRCamera`, `WebXRFeaturesManager`.
3. Construct `WebXRInput` (subscribes to `inputsourceschange` events).
4. Enable `WebXRControllerPointerSelection` via the features manager (unless disabled).
5. Enable `WebXRMotionControllerTeleportation` (unless disabled). Wires `setSelectionFeature(pointerSelection)` so the laser dims while teleporting.
6. Enable `WebXRNearInteraction` (unless disabled).
7. Enable `WebXRHandTracking` (unless disabled). Last argument `false` means *do not require* the feature — sessions on non-hand-tracking devices still start.
8. Build the render target (canvas-managed by default; native if running under BabylonNative).
9. Attach `enterExitUI.setHelperAsync(baseExperience, renderTarget)` so the button knows where to enter.

## Concrete example — default VR session

```ts
import "@babylonjs/core/Helpers/sceneHelpers";

const ground = MeshBuilder.CreateGround("ground", { width: 10, height: 10 }, scene);

const xr = await scene.createDefaultXRExperienceAsync({
    floorMeshes: [ground],                                 // teleport target
    uiOptions:   { sessionMode: "immersive-vr", referenceSpaceType: "local-floor" },
    optionalFeatures: ["hand-tracking"],                   // request hand tracking
});

xr.baseExperience.onStateChangedObservable.add(s => {
    if (s === WebXRState.IN_XR) console.log("Entered VR");
});

xr.input.onControllerAddedObservable.add(controller => {
    controller.onMotionControllerInitObservable.add(mc => {
        const trigger = mc.getComponent("xr-standard-trigger");
        trigger?.onButtonStateChangedObservable.add(c => {
            if (c.pressed) console.log("Trigger pressed on", mc.handedness);
        });
    });
});
```

## When NOT to use the default experience

Use the more explicit `WebXRExperienceHelper` + `WebXRFeaturesManager` directly when:

- You want to customise the **session creation** (require / disallow specific features at the spec level — e.g. *require* `hit-test`).
- You don't want a DOM-based enter button (e.g. you control the UI in a GUI canvas / 3D mesh).
- You're building an **AR** experience and want to disable teleportation/near-interaction entirely (and enable hit-test + anchors instead).
- You're embedding XR inside an existing camera-management system and don't want the default camera-swap behaviour.
- You're running under BabylonNative and want explicit control over the `NativeXRRenderTarget`.

Custom setup (skeleton):

```ts
const helper  = await WebXRExperienceHelper.CreateAsync(scene);
const input   = new WebXRInput(helper.sessionManager, helper.camera);

// enable only what you need:
helper.featuresManager.enableFeature(WebXRFeatureName.HIT_TEST, "latest", { /* ... */ });
helper.featuresManager.enableFeature(WebXRFeatureName.ANCHOR_SYSTEM, "latest");

// trigger from your own button:
await helper.enterXRAsync("immersive-ar", "unbounded");
```

## Cleanup

`xr.dispose()` (`webXRDefaultExperience.ts:256`) calls `exitXRAsync()`, disposes input, UI and render target. Also auto-disposed when the scene is disposed.
