# Input, Controllers and Hand Tracking

WebXR inputs are exposed through three layers:

```
WebXRInput                    XR/webXRInput.ts
 └─ controllers: WebXRInputSource[]      XR/webXRInputSource.ts
     └─ motionController: WebXRAbstractMotionController
         └─ components[id]: WebXRControllerComponent
            (button | trigger | squeeze | thumbstick | touchpad)
```

`WebXRHandTracking` is a separate feature (not part of `WebXRInput`) but consumes the same `WebXRInput` to know which `XRInputSource` has a `hand` property.

## WebXRInput

`packages/dev/core/src/XR/webXRInput.ts:50`.

```ts
class WebXRInput implements IDisposable {
    controllers: WebXRInputSource[];
    onControllerAddedObservable  : Observable<WebXRInputSource>;   // line 62
    onControllerRemovedObservable: Observable<WebXRInputSource>;   // line 66
    constructor(
        sessionManager: WebXRSessionManager,
        xrCamera      : WebXRCamera,
        options?      : IWebXRInputOptions,
    );
}
```

`IWebXRInputOptions` (line 12):

| Option | Effect |
|---|---|
| `doNotLoadControllerMeshes` | Skip GLB controller-model loading. You'll get pointer/grip meshes only. |
| `forceInputProfile` | Force a profile id (e.g. `"oculus-touch-v3"`) regardless of what the device reports. |
| `disableOnlineControllerRepository` | Don't fetch from <https://github.com/immersive-web/webxr-input-profiles/>. Use only Babylon's built-in profiles. |
| `customControllersRepositoryURL` | Mirror URL for the profile repository. |
| `disableControllerAnimation` | Don't animate component meshes (button press visuals). |
| `controllerOptions` | Passed through to each `WebXRInputSource`. |

It subscribes to `session.inputsourceschange` (line 99) to add/remove `WebXRInputSource` instances and updates them each frame from the XR pose (line 102-107 → `controller.updateFromXRFrame`).

## WebXRInputSource

`packages/dev/core/src/XR/webXRInputSource.ts:43`.

```ts
class WebXRInputSource {
    inputSource     : XRInputSource;             // raw native object
    pointer         : AbstractMesh;              // pose at "targetRaySpace" (ray origin)
    grip?           : AbstractMesh;              // pose at "gripSpace" (hand-held mesh anchor)
    motionController?: WebXRAbstractMotionController;  // populated when profile loaded
    uniqueId        : string;
    onDisposeObservable             : Observable<WebXRInputSource>;        // line 63
    onMeshLoadedObservable          : Observable<AbstractMesh>;            // line 69
    onMotionControllerInitObservable: Observable<WebXRAbstractMotionController>; // line 73
    getWorldPointerRayToRef(result: Ray, gripIfAvailable?: boolean): void; // line 178
}
```

Per-frame update (line 193):

- `pointer` is moved to `XRInputSource.targetRaySpace` — this is what you ray-cast from for laser pointers.
- `grip` is moved to `XRInputSource.gripSpace` (if the input source has a physical handle). The controller model is parented to `grip || pointer`.
- `motionController.updateFromXRFrame(xrFrame)` pulls the latest button/axis values from `inputSource.gamepad`.

## Motion controllers and profiles

`packages/dev/core/src/XR/motionController/` houses the profile system.

```ts
abstract class WebXRAbstractMotionController implements IDisposable {
    profileId      : string;
    handedness     : "none" | "left" | "right";
    rootMesh       : AbstractMesh | null;
    components     : { [id: string]: WebXRControllerComponent };
    onModelLoadedObservable: Observable<WebXRAbstractMotionController>;

    getComponent(id: string): WebXRControllerComponent;          // line 352
    getComponentIds(): string[];
    getComponentOfType(type: MotionControllerComponentType): WebXRControllerComponent | null;
    getAllComponentsOfType(type: MotionControllerComponentType): WebXRControllerComponent[];
    getMainComponent(): WebXRControllerComponent;                // line 377 — the .selectComponentId from layout
    loadModel(): Promise<boolean>;
    pulse?(value: number, duration: number): Promise<boolean>;   // via hapticActuators
}
```

Component types (`webXRAbstractMotionController.ts:19`):

```ts
type MotionControllerComponentType = "trigger" | "squeeze" | "touchpad" | "thumbstick" | "button";
```

### Profile selection

`WebXRMotionControllerManager` (motionController/webXRMotionControllerManager.ts) tries, in order:

1. Builtin profile classes registered via `RegisterController`:
   - `WebXROculusTouchMotionController` (oculus-touch / oculus-touch-v2 / v3)
   - `WebXRMicrosoftMixedRealityController`
   - `WebXRHTCViveMotionController`
   - `WebXRGenericTriggerMotionController`
2. The online profiles repository (`https://immersive-web.github.io/webxr-input-profiles/packages/assets/profiles/`) → `WebXRProfiledMotionController` is constructed from the JSON `layout.json` + `model.glb`.
3. Fallback generic controller (`WebXRGenericTriggerMotionController`).

Override:

```ts
new WebXRInput(sm, cam, { forceInputProfile: "oculus-touch-v3" });
```

### Hapt feedback

```ts
xrInputSource.motionController?.pulse?.(intensity /*0..1*/, durationMs);
```

(Where supported; not all profiles wire up `hapticActuators`.)

## WebXRControllerComponent

`packages/dev/core/src/XR/motionController/webXRControllerComponent.ts:57`.

```ts
class WebXRControllerComponent implements IDisposable {
    id     : string;
    type   : MotionControllerComponentType;
    value  : number;    // 0..1 for trigger / squeeze, 0 or 1 for buttons
    pressed: boolean;
    touched: boolean;
    axes   : { x: number; y: number };  // thumbstick / touchpad
    changes: IWebXRMotionControllerComponentChanges;     // previous/current per dimension
    onAxisValueChangedObservable    : Observable<{ x: number; y: number }>;
    onButtonStateChangedObservable  : Observable<WebXRControllerComponent>;
    static BUTTON_TYPE / SQUEEZE_TYPE / THUMBSTICK_TYPE / TOUCHPAD_TYPE / TRIGGER_TYPE;
}
```

### Component IDs (xr-standard mapping)

| ID | Type |
|---|---|
| `xr-standard-trigger` | `trigger` |
| `xr-standard-squeeze` | `squeeze` |
| `xr-standard-thumbstick` | `thumbstick` |
| `xr-standard-touchpad` | `touchpad` (legacy controllers) |
| `a-button` / `b-button` / `x-button` / `y-button` / `thumbrest` | `button` |
| `menu` | `button` |

The exact ids come from the controller profile's `layout.json`.

## Custom controllers

Two ways:

1. **Override the profile** — provide your own `WebXRAbstractMotionController` subclass and register it via `WebXRMotionControllerManager.RegisterController(id, factory)`. The factory is matched against `inputSource.profiles[]`.
2. **Replace the mesh only** — keep the default motion controller class but set `doNotLoadControllerMesh: true`, then in `onMotionControllerInitObservable` attach your own mesh to `controller.grip || controller.pointer`.

```ts
xr.input.onControllerAddedObservable.add(c => {
    c.onMotionControllerInitObservable.add(mc => {
        const mesh = MeshBuilder.CreateSphere("hand", { diameter: 0.05 }, scene);
        mesh.parent = c.grip ?? c.pointer;
    });
});
```

## Hand tracking (WebXRHandTracking)

`packages/dev/core/src/XR/features/WebXRHandTracking.ts`.

Hand tracking is a **feature**, not part of `WebXRInput`. It tracks 25 joints per hand using `XRInputSource.hand` and optionally rigs a hand mesh to them.

### Enable

```ts
const handTracking = xr.baseExperience.featuresManager.enableFeature(
    WebXRFeatureName.HAND_TRACKING,
    "latest",
    {
        xrInput: xr.input,
        jointMeshes: {
            invisible: false,                 // show small spheres at each joint
            scaleFactor: 1,
            enablePhysics: false,
        },
        handMeshes: {
            disableDefaultMeshes: false,      // load Babylon's rigged hand GLB
            disposeOnSessionEnd: true,
        },
    } satisfies IWebXRHandTrackingOptions,
);

handTracking.onHandAddedObservable.add(hand => console.log("hand added", hand.xrController.inputSource.handedness));
```

The default experience auto-enables hand tracking unless `disableHandTracking: true` is set (`webXRDefaultExperience.ts:224`).

### Per-hand API

```ts
// internal class - one per detected hand
class WebXRHand implements IDisposable {
    xrController : WebXRInputSource;
    handMesh     : AbstractMesh | null;
    getHandPartMeshes(part: HandPart): AbstractMesh[];                // wrist / thumb / index / middle / ring / little
    getJointMesh(jointName: WebXRHandJoint): AbstractMesh;            // e.g. INDEX_FINGER_TIP
    setHandMesh(mesh: AbstractMesh, rigMapping: XRHandMeshRigMapping | null): void;
}
```

Joint names (`webXRHandTracking.ts:169-…`) follow the spec — `WRIST`, `THUMB_METACARPAL`, …, `LITTLE_FINGER_TIP` (25 total).

`HandPart` enum (line 138):

```ts
const enum HandPart { WRIST, THUMB, INDEX, MIDDLE, RING, LITTLE }
```

### Get a hand at runtime

```ts
const right = handTracking.getHandByHandedness("right");        // line 842
const left  = handTracking.getHandByControllerId(controllerId); // line 833
const indexTip = right?.getJointMesh(WebXRHandJoint.INDEX_FINGER_TIP);
```

### Default hand mesh

A rigged GLB with NME hand shader is loaded from Babylon's CDN (`Tools.GetAssetUrl(...)`); if the headset has its own visual, you can supply `handMeshes.customMeshes` + `customRigMappings` per hand. `disableHandShader: true` falls back to a `StandardMaterial`.

## Common patterns

### React to trigger pulled

```ts
xr.input.onControllerAddedObservable.add(c => {
    c.onMotionControllerInitObservable.add(mc => {
        mc.getComponentOfType("trigger")?.onButtonStateChangedObservable.add(comp => {
            if (comp.changes.pressed?.current) onTriggerDown(mc.handedness);
        });
    });
});
```

### Read thumbstick each frame

```ts
scene.onBeforeRenderObservable.add(() => {
    for (const c of xr.input.controllers) {
        const stick = c.motionController?.getComponentOfType("thumbstick");
        if (stick) {
            // stick.axes.x in [-1,1], stick.axes.y in [-1,1]
        }
    }
});
```

### Pointing ray (laser, raycast against scene)

```ts
const ray = new Ray(Vector3.Zero(), Vector3.One());
controller.getWorldPointerRayToRef(ray);                // webXRInputSource.ts:178
const hit = scene.pickWithRay(ray);
```
