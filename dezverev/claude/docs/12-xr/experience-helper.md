# WebXRExperienceHelper

`packages/dev/core/src/XR/webXRExperienceHelper.ts`

A mid-level orchestrator. It owns the `WebXRSessionManager`, the `WebXRCamera` and the `WebXRFeaturesManager`, and exposes a state machine and `enterXRAsync` / `exitXRAsync` to start/stop the session safely.

Use it directly when the default experience is too opinionated (no DOM button, no auto-teleport, custom AR setup).

## Construction

```ts
// webXRExperienceHelper.ts:90
static CreateAsync(scene: Scene): Promise<WebXRExperienceHelper>
```

The private constructor builds the three subsystems in order:

```ts
// webXRExperienceHelper.ts:75-83
this.sessionManager  = new WebXRSessionManager(scene);
this.camera          = new WebXRCamera("webxr", scene, this.sessionManager);
this.featuresManager = new WebXRFeaturesManager(this.sessionManager);
```

## Public API

```ts
class WebXRExperienceHelper implements IDisposable {
    sessionManager : WebXRSessionManager;
    camera         : WebXRCamera;
    featuresManager: WebXRFeaturesManager;
    state          : WebXRState;
    onStateChangedObservable    : Observable<WebXRState>;
    onInitialXRPoseSetObservable: Observable<WebXRCamera>;

    enterXRAsync(
        sessionMode         : XRSessionMode,
        referenceSpaceType  : XRReferenceSpaceType,
        renderTarget?       : WebXRRenderTarget,
        sessionCreationOptions?: XRSessionInit,
    ): Promise<WebXRSessionManager>;

    exitXRAsync(): Promise<void>;

    enableSpectatorMode(opts?: WebXRSpectatorModeOption): void; // line 256
    disableSpecatatorMode(): void;                              // line 266 (sic - typo preserved)
}
```

## State machine (`WebXRState`)

`webXRTypes.ts:7`

```ts
const enum WebXRState {
    ENTERING_XR,   // requestSession in flight, reference space being negotiated
    EXITING_XR,    // session.end() called, cleanup in progress
    IN_XR,         // first XR frame received, presenting
    NOT_IN_XR,     // initial / final
}
```

The helper fires `onStateChangedObservable` at every transition (`_setState`, line 341). `IN_XR` is set only after the first `XRFrame` arrives (line 223), so observables won't see it until the headset is actually rendering.

## `enterXRAsync` walkthrough

(`webXRExperienceHelper.ts:132-233`)

1. Throws if `!_supported` (i.e. `navigator.xr` was missing when `CreateAsync` ran).
2. Sets `ENTERING_XR`.
3. Adds the reference-space type to `sessionCreationOptions.optionalFeatures` (except `viewer` / `local` which are universally available).
4. Calls `featuresManager._extendXRSessionInitObject(sessionCreationOptions)` which adds every enabled feature's `xrNativeFeatureName` to `requiredFeatures`/`optionalFeatures` based on its `required` flag (`webXRFeaturesManager.ts:588`).
5. Warns if AR is requested without `unbounded` (line 149).
6. `sessionManager.initializeSessionAsync(mode, opts)` — actually creates the `XRSession`.
7. `sessionManager.setReferenceSpaceTypeAsync(type)`.
8. Initialises the base layer (skipped when `WebXRLayers` feature owns it, line 164).
9. `sessionManager.updateRenderState({ baseLayer, depthNear: camera.minZ, depthFar: camera.maxZ || 10000 })`.
10. `sessionManager.runXRRenderLoop()`.
11. **Caches** the previous active camera, detaches it, swaps `scene.activeCamera = this.camera`.
12. For VR sessions: copies the previous camera's transform onto the XR camera (`_nonXRToXRCamera`, line 336).
13. For AR sessions: resets the XR camera to origin, sets `autoClear = false` so the real world shows through, sets `compensateOnFirstFrame = false`.
14. Resumes the audio context (Vision Pro suspends it, line 193).
15. Registers a session-end cleanup that restores `activeCamera`, `autoClear`, and reattaches controls.
16. Sets `IN_XR` after the first frame.

If anything throws, state reverts to `NOT_IN_XR` and the error propagates.

## `exitXRAsync`

(`webXRExperienceHelper.ts:239-246`) — guarded so it only runs when state is `IN_XR`. Sets `EXITING_XR`, calls `sessionManager.exitXRAsync()` which calls `session.end()`. The session-end handler from `enterXRAsync` (registered with `addOnce`) restores camera state.

## Spectator mode

Desktop-only convenience: while in VR, render a third UniversalCamera to the page canvas so onlookers see the player's view. Has a performance cost (extra render) and is **not recommended on standalone HMDs** (Quest does not benefit).

```ts
helper.enableSpectatorMode({ fps: 30, preferredCameraIndex: 0 });
```

Implementation copies `rigCameras[i].globalPosition / absoluteRotation` to a `UniversalCamera` named `"webxr-spectator"` at the requested rate (`webXRExperienceHelper.ts:282-334`).

## Custom AR example (no default UI)

```ts
const helper = await WebXRExperienceHelper.CreateAsync(scene);
helper.featuresManager.enableFeature(WebXRFeatureName.HIT_TEST, "latest");
helper.featuresManager.enableFeature(WebXRFeatureName.ANCHOR_SYSTEM, "latest");

button.addEventListener("click", async () => {
    try {
        await helper.enterXRAsync("immersive-ar", "unbounded", undefined, {
            requiredFeatures: ["hit-test", "local-floor"],
        });
    } catch (e) {
        console.warn("AR rejected", e);
    }
});
```

## Disposal

`dispose()` (line 110):

1. `exitXRAsync()` (no-op if not in XR).
2. Disposes camera, session manager, spectator camera.
3. Clears observables.
4. Restores `scene.activeCamera = nonVRCamera` if cached.

Also auto-triggered on `scene.onDisposeObservable`.
