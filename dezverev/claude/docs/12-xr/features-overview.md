# Features Overview

WebXR is plug-in oriented. Anything non-essential is a **feature** managed by `WebXRFeaturesManager` (`packages/dev/core/src/XR/webXRFeaturesManager.ts:277`). Each feature implements `IWebXRFeature` and:

- Knows its own `xrNativeFeatureName` (the spec-level string, e.g. `"hit-test"`) which the manager auto-adds to the session's `requiredFeatures` / `optionalFeatures`.
- Can be enabled before or during a session.
- Has its own attach/detach lifecycle tied to session start/end.

## Architecture

```ts
class WebXRFeaturesManager implements IDisposable {
    constructor(sm: WebXRSessionManager);

    static AddWebXRFeature(name, ctor, version, stable);
    static ConstructFeature(name, version, sm, opts): () => IWebXRFeature;
    static GetAvailableFeatures(): string[];
    static GetAvailableVersions(name): string[];
    static GetStableVersionOfFeature(name): number;
    static GetLatestVersionOfFeature(name): number;

    enableFeature<T extends WebXRFeatureNameType>(
        name           : T | { Name: T },
        version        : number | "stable" | "latest" = "latest",
        moduleOptions  : ResolveWebXRFeatureOptions<T> = {},
        attachIfPossible = true,
        required       = true,
    ): ResolveWebXRFeature<T>;

    disableFeature(name: string | { Name: string }): boolean;
    attachFeature(name: string): void;
    detachFeature(name: string): void;
    getEnabledFeature<T>(name: T): ResolveWebXRFeature<T>;
    getEnabledFeatures(): string[];
}
```

(Lines 278-617.)

### Versioning

Features publish multiple **implementation versions** (Babylon-internal, unrelated to WebXR spec versions). Each is registered with `AddWebXRFeature(name, ctor, version, stable)`. `enableFeature(name, "stable")` picks the highest `stable` version; `"latest"` picks the absolute highest. Use `"stable"` in production.

### Required vs optional

The fifth argument to `enableFeature` is `required` (default `true`). At session creation, `_extendXRSessionInitObject` (line 588) pushes each feature's `xrNativeFeatureName` into either `requiredFeatures` (session fails if unsupported) or `optionalFeatures` (silently skipped).

```ts
// Hand tracking should not fail the session if the device doesn't support it:
fm.enableFeature(WebXRFeatureName.HAND_TRACKING, "latest", { xrInput }, true, /*required*/ false);
```

### Dependencies & conflicts

```ts
constructed.dependsOn?: string[]   // checked at enableFeature time (line 527)
```

Conflicts are hard-coded in `WebXRFeaturesManager._ConflictingFeatures` (line 298):

| Feature | Conflicts with |
|---|---|
| `TELEPORTATION` | `MOVEMENT` |
| `MOVEMENT` | `TELEPORTATION` |

Enabling one while the other is enabled throws.

### Lifecycle hooks

On `sessionManager.onXRSessionInit` (line 310): for every enabled feature whose impl is not yet attached and `!disableAutoAttach`, call `attach()`. On `onXRSessionEnded` (line 321): `detach()` every attached feature (without disabling them — they re-attach on next session).

## Feature catalog (`WebXRFeatureName`)

`webXRFeaturesManager.ts:98`. Constants double as type-safe keys and string values.

| Constant | String | Class | Native feature | Purpose |
|---|---|---|---|---|
| `ANCHOR_SYSTEM` | `xr-anchor-system` | `WebXRAnchorSystem` | `anchors` | Persistent world anchors |
| `BACKGROUND_REMOVER` | `xr-background-remover` | `WebXRBackgroundRemover` | – | Hide skybox/ground when entering AR |
| `BODY_TRACKING` | `xr-body-tracking` | `WebXRBodyTracking` | `body-tracking` | Full-body skeletal tracking |
| `DEPTH_SENSING` | `xr-depth-sensing` | `WebXRDepthSensing` | `depth-sensing` | Per-pixel real-world depth |
| `DOM_OVERLAY` | `xr-dom-overlay` | `WebXRDomOverlay` | `dom-overlay` | HTML overlay over the AR view |
| `EYE_TRACKING` | `xr-eye-tracking` | `WebXREyeTracking` | `eye-tracking` | Gaze direction |
| `FEATURE_POINTS` | `xr-feature-points` | `WebXRFeaturePointSystem` | – | Sparse 3D points (Hololens) |
| `HAND_TRACKING` | `xr-hand-tracking` | `WebXRHandTracking` | `hand-tracking` | 25-joint per-hand skeleton |
| `HIT_TEST` | `xr-hit-test` | `WebXRHitTest` | `hit-test` | Real-world ray-casting |
| `IMAGE_TRACKING` | `xr-image-tracking` | `WebXRImageTracking` | `image-tracking` | Recognise 2-D images |
| `LAYERS` | `xr-layers` | `WebXRLayers` | `layers` | Composition layers (projection / quad / cubemap) |
| `LIGHT_ESTIMATION` | `xr-light-estimation` | `WebXRLightEstimation` | `light-estimation` | Ambient light probe |
| `MESH_DETECTION` | `xr-mesh-detection` | `WebXRMeshDetector` | `mesh-detection` | Reconstructed-world triangle meshes |
| `MOVEMENT` | `xr-controller-movement` | `WebXRControllerMovement` | – | Smooth thumbstick locomotion |
| `NEAR_INTERACTION` | `xr-near-interaction` | `WebXRNearInteraction` | – | Poke/grab UI at close range |
| `PHYSICS_CONTROLLERS` | `xr-physics-controller` | `WebXRControllerPhysics` | – | Physics impostors on controllers |
| `PLANE_DETECTION` | `xr-plane-detection` | `WebXRPlaneDetector` | `plane-detection` | Detected real-world flat planes |
| `POINTER_SELECTION` | `xr-controller-pointer-selection` | `WebXRControllerPointerSelection` | – | Laser-pointer ray selection |
| `RAW_CAMERA_ACCESS` | `xr-raw-camera-access` | `WebXRRawCameraAccess` | `camera-access` | RGB texture from AR camera |
| `SPACE_WARP` | `xr-space-warp` | `WebXRSpaceWarp` | `space-warp` | Quest motion-reprojection |
| `TELEPORTATION` | `xr-controller-teleportation` | `WebXRMotionControllerTeleportation` | – | Parabolic teleport ray |
| `WALKING_LOCOMOTION` | `xr-walking-locomotion` | `WebXRWalkingLocomotion` | – | In-place walking → forward motion |

### Type-safe enableFeature

`IWebXRFeatureNameTypeMap` (line 191) maps each `WebXRFeatureName.X` to its class type; `IWebXRFeatureNameOptionsMap` (line 219) maps it to its options interface. As a result:

```ts
const hit = fm.enableFeature(
    WebXRFeatureName.HIT_TEST,                  // T = "xr-hit-test"
    "latest",
    { offsetRay: new Vector3() }                // strongly typed IWebXRHitTestOptions
);                                              // hit: WebXRHitTest
```

## Enable / disable patterns

### Enable at construction time (before session start)

```ts
const fm = xr.baseExperience.featuresManager;
fm.enableFeature(WebXRFeatureName.HIT_TEST, "latest", { /* opts */ });
// Now enterXRAsync will include "hit-test" in optionalFeatures.
```

### Enable mid-session (already in XR)

```ts
fm.enableFeature(WebXRFeatureName.LIGHT_ESTIMATION, "latest");
// The feature constructs, isCompatible() is checked, attach() runs immediately.
```

(But: native features must be declared in `XRSession.requiredFeatures/optionalFeatures` *before* `requestSession`. Enabling mid-session works for compute-only features. For native features, request them up front via the session options.)

### Disable

```ts
fm.disableFeature(WebXRFeatureName.TELEPORTATION); // detaches + disposes the impl
```

### Toggle attached without disabling

```ts
fm.detachFeature("xr-controller-pointer-selection"); // hide laser pointer
fm.attachFeature("xr-controller-pointer-selection"); // show again
```

### Per-feature observable subscriptions

Every feature has:

```ts
feature.onFeatureAttachObservable : Observable<IWebXRFeature>;
feature.onFeatureDetachObservable : Observable<IWebXRFeature>;
```

(`WebXRAbstractFeature.ts`.) Plus feature-specific observables — see the individual chapters.

## Listing features at runtime

```ts
WebXRFeaturesManager.GetAvailableFeatures();    // every registered name
fm.getEnabledFeatures();                        // currently enabled
fm.getEnabledFeature(WebXRFeatureName.HIT_TEST); // -> WebXRHitTest | undefined
sessionManager.enabledFeatures;                  // UA-reported list (after session start)
```

## Registering your own feature

```ts
import { WebXRFeaturesManager } from "@babylonjs/core/XR/webXRFeaturesManager";
import { WebXRAbstractFeature } from "@babylonjs/core/XR/features/WebXRAbstractFeature";

class MyFeature extends WebXRAbstractFeature {
    public static readonly Name = "my-custom-feature";
    public static readonly Version = 1;
    constructor(sm, public options: { hello: string }) { super(sm); }
    isCompatible() { return true; }
    // override attach()/detach()/_onXRFrame() as needed
}

WebXRFeaturesManager.AddWebXRFeature(
    MyFeature.Name,
    (sm, opts) => () => new MyFeature(sm, opts),
    MyFeature.Version,
    /*stable*/ true,
);
```

After registration, callers can `fm.enableFeature("my-custom-feature", "latest", { hello: "world" })`.
