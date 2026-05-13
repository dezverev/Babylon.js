# WebXRSessionManager

`packages/dev/core/src/XR/webXRSessionManager.ts`

A `Scene`-bound facade over the native `XRSession`. It is responsible for:

- Calling `navigator.xr.requestSession(...)`.
- Selecting the reference space (`requestReferenceSpace` with a graceful `viewer` fallback when the requested type fails).
- Driving the engine render loop using `XRSession.requestAnimationFrame` instead of `window.requestAnimationFrame`.
- Exposing per-frame `XRFrame` / `XRViewerPose` to higher-level objects (`WebXRCamera`, `WebXRInput`, every feature).
- Tracking the current `WebXRLayerWrapper` (base / projection / composition layer) and creating per-eye render targets.
- Foveation, frame-rate selection, world-scale.

## Construction

```ts
// webXRSessionManager.ts:119
constructor(scene: Scene)
```

You rarely instantiate this directly — `WebXRExperienceHelper.CreateAsync` does it for you (`webXRExperienceHelper.ts:76`). `initializeAsync()` just verifies `navigator.xr` exists.

## Lifecycle

```ts
// webXRSessionManager.ts:260
initializeSessionAsync(mode: XRSessionMode = "immersive-vr", init: XRSessionInit = {}): Promise<XRSession>
// webXRSessionManager.ts:372
setReferenceSpaceTypeAsync(type: XRReferenceSpaceType = "local-floor"): Promise<XRReferenceSpace>
// webXRSessionManager.ts:325
runXRRenderLoop(): void                    // wires engine's customAnimationFrameRequester
// webXRSessionManager.ts:185
exitXRAsync(): Promise<void>
```

The high-level `WebXRExperienceHelper.enterXRAsync` orchestrates these in order (`webXRExperienceHelper.ts:132`):

1. `initializeSessionAsync(mode, init)` — calls `navigator.xr.requestSession`.
2. `setReferenceSpaceTypeAsync(type)` — falls back to `viewer` + height compensation if the requested space is unsupported (`webXRSessionManager.ts:382`).
3. `updateRenderState({ baseLayer, depthNear, depthFar })`.
4. `runXRRenderLoop()` — swaps `engine.customAnimationFrameRequester` so frames are paced by the headset.

## Reference space types

The session manager keeps three:

| Property | Purpose |
|---|---|
| `referenceSpace` | The active reference space (may be replaced when the user teleports — teleportation sets a new `getOffsetReferenceSpace` then re-assigns). |
| `baseReferenceSpace` | The original from `setReferenceSpaceTypeAsync`. Used by `resetReferenceSpace()` (`webXRSessionManager.ts:318`). |
| `viewerReferenceSpace` | The `"viewer"` space (always available). Used by hit-test to ray-cast from the head. |

Setting `referenceSpace = X` fires `onXRReferenceSpaceChanged` (line 148-151).

```ts
// what teleport does internally to "move" the player:
const offset = new XRRigidTransform({ x: dx, y: 0, z: dz });
sessionManager.referenceSpace = sessionManager.referenceSpace.getOffsetReferenceSpace(offset);
```

## Observables

| Observable | Notify when | Source |
|---|---|---|
| `onXRSessionInit` | `requestSession` resolved (session created, not yet rendering) | line 60 |
| `onXRReferenceSpaceInitialized` | The reference space is set | line 65 |
| `onXRReady` | First `XRFrame` has fired | line 70 |
| `onXRFrameObservable` | Every frame, with the `XRFrame` payload | line 48 |
| `onXRSessionEnded` | The browser or user ended the session | line 56 |
| `onXRReferenceSpaceChanged` | `referenceSpace` setter ran | line 52 |
| `onWorldScaleFactorChangedObservable` | `worldScalingFactor` was changed | line 94 |

## Useful runtime state

```ts
inXRSession      : boolean            // line 87 — session active?
inXRFrameLoop    : boolean            // line 83 — currently inside renderLoop?
currentFrame     : XRFrame | null     // line 37
currentTimestamp : number             // line 39
session          : XRSession          // line 74
sessionMode      : XRSessionMode      // getter line 156
isNative         : boolean            // BabylonNative backend?
currentFrameRate : number | undefined // headset reported framerate
supportedFrameRates : Float32Array | undefined
enabledFeatures  : string[] | null    // features the UA granted (line 542)
```

## Foveation

WebXR exposes a single "fixed foveation" scalar 0–1. Babylon proxies through the layer wrapper:

```ts
sessionManager.isFixedFoveationSupported     // line 514
sessionManager.fixedFoveation = 1            // line 530, clamped to [0,1]
```

When `WebXRLayers` is enabled, foveation is per-projection-layer.

## Frame-rate

```ts
const rates = sessionManager.supportedFrameRates;
if (rates && rates.includes(90)) await sessionManager.updateTargetFrameRate(90);
```

(Line 494.) Pick from `supportedFrameRates` only — passing an unsupported value throws.

## Spawning a render target

```ts
// webXRSessionManager.ts:230
getWebXRRenderTarget(options?: WebXRManagedOutputCanvasOptions): WebXRRenderTarget
```

Returns either a `WebXRManagedOutputCanvas` (browser) or `NativeXRRenderTarget` (Babylon Native). Default options use the engine's existing rendering canvas (mirrors the headset onto the page).

## Static support check (call before entering a session)

```ts
WebXRSessionManager.IsSessionSupportedAsync("immersive-vr"); // Promise<boolean>
```

(Line 447.) Returns `false` if `navigator.xr` is missing or `isSessionSupported` throws.

## `runInXRFrame`

```ts
sessionManager.runInXRFrame(() => {
    // executed inside the next XR frame (where session.requestAnimationFrame is active)
}, /* ignoreIfNotInSession */ true);
```

(Line 503.) Use when you must invoke a WebXR API that requires the frame loop context — e.g. creating layers.

## End-to-end manual setup

```ts
const sm = new WebXRSessionManager(scene);
await sm.initializeAsync();                      // checks navigator.xr
await sm.initializeSessionAsync("immersive-vr", {
    requiredFeatures: ["local-floor"],
    optionalFeatures: ["hand-tracking", "hit-test"],
});
await sm.setReferenceSpaceTypeAsync("local-floor");

const rt = sm.getWebXRRenderTarget();
const baseLayer = await rt.initializeXRLayerAsync(sm.session);
sm.updateRenderState({ baseLayer, depthNear: 0.1, depthFar: 1000 });
sm.runXRRenderLoop();

sm.onXRSessionEnded.add(() => console.log("exited XR"));
```

(In practice always use `WebXRExperienceHelper.enterXRAsync` so the camera and feature lifecycle are managed.)
