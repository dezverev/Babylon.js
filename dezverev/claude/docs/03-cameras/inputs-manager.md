# CameraInputsManager and writing custom inputs

Every camera owns one `CameraInputsManager<TCamera>` that holds a *pluggable*
set of `ICameraInput<TCamera>` instances. Each input listens to a specific
device (keyboard, pointer, gamepad, gyro, ...) and pushes deltas into the
camera each frame. This decouples camera *behavior* (how it interprets
motion) from camera *control* (which devices drive it).

Source: `packages/dev/core/src/Cameras/cameraInputsManager.ts` (306 lines).

## Core types

```ts
// cameraInputsManager.ts:11 — registry of all known input ctors (used by serialisation)
export var CameraInputTypes = {};

// cameraInputsManager.ts:17
export interface ICameraInput<TCamera extends Camera> {
    camera: Nullable<TCamera>;
    getClassName(): string;     // e.g. "ArcRotateCameraMouseWheelInput"
    getSimpleName(): string;    // e.g. "mousewheel" — the slot key
    attachControl(noPreventDefault?: boolean): void;
    detachControl(): void;
    checkInputs?: () => void;   // called every frame if defined
}

// cameraInputsManager.ts:52
export interface CameraInputsMap<TCamera extends Camera> {
    [name: string]: ICameraInput<TCamera>;   // by simpleName
    [idx: number]:  ICameraInput<TCamera>;   // by insertion order
}
```

## The manager

```ts
// cameraInputsManager.ts:68
export class CameraInputsManager<TCamera extends Camera> {
    public attached: CameraInputsMap<TCamera>;
    public attachedToElement: boolean = false;
    public noPreventDefault: boolean;
    public camera: TCamera;
    public checkInputs: () => void;          // dynamic, rebuilt as inputs are added

    constructor(camera: TCamera);
    public add(input: ICameraInput<TCamera>): void;
    public remove(inputToRemove: ICameraInput<TCamera>): void;
    public removeByType(inputType: string): void;
    public attachInput(input: ICameraInput<TCamera>): void;
    public attachElement(noPreventDefault: boolean = false): void;
    public detachElement(disconnect = false): void;
    public rebuildInputCheck(): void;
    public clear(): void;
    public serialize(serializedCamera: any): void;
    public parse(parsedCamera: any): void;
}
```

### `add(input)` (`cameraInputsManager.ts:111`)

1. Reads `input.getSimpleName()` to use as the slot key.
2. Refuses (logs warning) if that slot is already occupied.
3. Sets `input.camera = this.camera`.
4. **Dynamically rewrites `this.checkInputs`** by composing the new input's
   `checkInputs` lambda onto the existing chain. This is the perf-critical
   pattern in `_addCheckInputs` (`cameraInputsManager.ts:169-175`) — closures
   instead of a per-frame loop with type checks:

```ts
private _addCheckInputs(fn: () => void) {
    const current = this.checkInputs;
    return () => { current(); fn(); };
}
```

5. If the manager is already `attachedToElement`, immediately calls
   `input.attachControl(this.noPreventDefault)` on the new input.

### `attachElement(noPreventDefault = false)` (`cameraInputsManager.ts:191`)

Idempotent. Marks `attachedToElement = true`, honors
`Camera.ForceAttachControlToAlwaysPreventDefault` (`camera.ts:115`), then
iterates `attached` and calls `attachControl(noPreventDefault)` on each.

### `detachElement(disconnect = false)` (`cameraInputsManager.ts:209`)

Calls `detachControl()` on every attached input. With `disconnect = true`,
also nulls `input.camera` — useful when destroying a camera so its inputs
can be safely re-attached elsewhere.

### Serialisation (`serialize` / `parse`)

`serialize` walks `attached`, calls `SerializationHelper.Serialize` on each
input, and stores them keyed by their `getClassName()` under
`serializedCamera.inputsmgr`.

`parse` (`cameraInputsManager.ts:269`) first clears existing inputs, then
for each saved entry looks up the constructor via `CameraInputTypes[name]`.
That registry is populated at the bottom of every input file:

```ts
// e.g. Inputs/arcRotateCameraMouseWheelInput.ts (bottom of file)
(<any>CameraInputTypes)["ArcRotateCameraMouseWheelInput"] = ArcRotateCameraMouseWheelInput;
```

Without that registration the input is dropped on parse — fine for runtime,
problematic for round-tripping serialised scenes.

## Per-camera input managers

Each camera type subclasses `CameraInputsManager` to expose `add*` fluent
methods:

| Camera | Manager class | Defaults installed in ctor |
|---|---|---|
| `ArcRotateCamera` | `ArcRotateCameraInputsManager` (`arcRotateCameraInputsManager.ts:12`) | `addKeyboard().addMouseWheel().addPointers()` |
| `FreeCamera` | `FreeCameraInputsManager` (`freeCameraInputsManager.ts:14`) | `addKeyboard().addMouse()` |
| `TouchCamera` (extends FreeCamera) | inherited + `addTouch()` | adds touch |
| `UniversalCamera` (extends TouchCamera) | inherited + `addGamepad()` | adds gamepad |
| `FlyCamera` | `FlyCameraInputsManager` | `addKeyboard().addMouse()` |
| `FollowCamera` | `FollowCameraInputsManager` | `addKeyboard().addMouseWheel().addPointers()` |

`FreeCameraInputsManager` also has typed back-references to the mouse and
mouse-wheel inputs (`_mouseInput`, `_mouseWheelInput` at
`freeCameraInputsManager.ts:18-22`) so `DeviceOrientationCamera` can poke
the mouse input to disable rotation when the gyro takes over.

`ArcRotateCameraInputsManager.addPointers()` etc. simply do
`this.add(new ArcRotateCameraPointersInput()); return this;`
(`arcRotateCameraInputsManager.ts:34-37`).

## Existing input catalog (selected)

### ArcRotate

| Slot | Class | File |
|---|---|---|
| `pointers` | `ArcRotateCameraPointersInput` (extends `OrbitCameraPointersInput`) | `Inputs/arcRotateCameraPointersInput.ts:13` |
| `mousewheel` | `ArcRotateCameraMouseWheelInput` | `Inputs/arcRotateCameraMouseWheelInput.ts:27` |
| `keyboard` | `ArcRotateCameraKeyboardMoveInput` | `Inputs/arcRotateCameraKeyboardMoveInput.ts` |
| `gamepad` (opt-in) | `ArcRotateCameraGamepadInput` | `Inputs/arcRotateCameraGamepadInput.ts` |
| `vrdeviceorientation` (opt-in) | `ArcRotateCameraVRDeviceOrientationInput` | `Inputs/arcRotateCameraVRDeviceOrientationInput.ts` |

### Free / Universal

| Slot | Class | File |
|---|---|---|
| `keyboard` | `FreeCameraKeyboardMoveInput` | `Inputs/freeCameraKeyboardMoveInput.ts:15` |
| `mouse` | `FreeCameraMouseInput` | `Inputs/freeCameraMouseInput.ts:13` |
| `mousewheel` (opt-in) | `FreeCameraMouseWheelInput` (extends `BaseCameraMouseWheelInput`) | `Inputs/freeCameraMouseWheelInput.ts` |
| `touch` (TouchCamera) | `FreeCameraTouchInput` | `Inputs/freeCameraTouchInput.ts` |
| `gamepad` (UniversalCamera) | `FreeCameraGamepadInput` | `Inputs/freeCameraGamepadInput.ts` |
| `virtualJoystick` (opt-in) | `FreeCameraVirtualJoystickInput` | `Inputs/freeCameraVirtualJoystickInput.ts` |
| `deviceOrientation` (opt-in) | `FreeCameraDeviceOrientationInput` | `Inputs/freeCameraDeviceOrientationInput.ts` |

### Follow

| Slot | Class | File |
|---|---|---|
| `keyboard` | `FollowCameraKeyboardMoveInput` | `Inputs/followCameraKeyboardMoveInput.ts` |
| `mousewheel` | `FollowCameraMouseWheelInput` | `Inputs/followCameraMouseWheelInput.ts` |
| `pointers` | `FollowCameraPointersInput` | `Inputs/followCameraPointersInput.ts` |

### Base classes for reuse

- `BaseCameraMouseWheelInput` (`Inputs/BaseCameraMouseWheelInput.ts:15`) —
  abstract base that does the cross-browser wheel-delta normalisation
  (`_normalize = 120`, Firefox line-mode multiplier). Subclass it and read
  `_wheelDeltaX/Y/Z` in your `checkInputs`; the on-change observable
  `onChangedObservable` is also exposed.
- `BaseCameraPointersInput` (`Inputs/BaseCameraPointersInput.ts`) — abstract
  pointer base used by both arc-rotate and follow pointer inputs. Handles
  multi-touch tracking, pinch zoom math, and button mapping.
- `OrbitCameraPointersInput` — concrete base that
  `ArcRotateCameraPointersInput` extends; centralises orbit-style behavior.

## Writing a custom input

A minimal `ICameraInput` implementation for a `FreeCamera` that maps the
spacebar to "jump" (set vertical velocity):

```ts
import {
    ICameraInput, CameraInputTypes
} from "@babylonjs/core/Cameras/cameraInputsManager";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { KeyboardEventTypes, KeyboardInfo } from "@babylonjs/core/Events/keyboardEvents";
import { Observer } from "@babylonjs/core/Misc/observable";
import { Nullable } from "@babylonjs/core/types";

export class JumpInput implements ICameraInput<FreeCamera> {
    public camera!: FreeCamera;
    private _obs: Nullable<Observer<KeyboardInfo>> = null;
    private _jumpQueued = false;

    public getClassName() { return "JumpInput"; }
    public getSimpleName() { return "jump"; }

    public attachControl(_noPreventDefault?: boolean): void {
        this._obs = this.camera.getScene().onKeyboardObservable.add((info) => {
            if (info.type === KeyboardEventTypes.KEYDOWN &&
                info.event.code === "Space") {
                this._jumpQueued = true;
            }
        });
    }

    public detachControl(): void {
        if (this._obs) {
            this.camera.getScene().onKeyboardObservable.remove(this._obs);
            this._obs = null;
        }
        this._jumpQueued = false;
    }

    public checkInputs(): void {
        if (this._jumpQueued) {
            // FreeCamera consumes cameraDirection each frame
            this.camera.cameraDirection.y += 0.5;
            this._jumpQueued = false;
        }
    }
}

// Register so scene serialisation can recreate it:
(CameraInputTypes as any)["JumpInput"] = JumpInput;

// Use it:
camera.inputs.add(new JumpInput());
// camera.attachControl was already called → attachInput auto-wires us.
```

Key contracts when writing your own input:

1. **`getSimpleName`** must be unique among installed inputs for that camera —
   it is the slot key (so `addMouseWheel` then `add(myCustomWheel)` would
   collide if both used `"mousewheel"`).
2. **`attachControl`** is called when the camera's `attachControl` runs (or
   immediately if the camera was already attached). Subscribe to observables
   inside; never poll synchronously.
3. **`detachControl`** must release all observers and reset queued state.
   Anything that survives detach will leak when the camera is disposed.
4. **`checkInputs`** is called once per frame **before** the camera computes
   its view matrix. It is the only place to mutate the camera. Returning
   from `checkInputs` is fine — Babylon does not look at the return value.
5. **Sensibilities** should be plain `@serialize()` fields on the input
   class so users can tune them and so they round-trip through the scene
   serialiser.
6. Register in `CameraInputTypes` if you want serialisation support.

## Composition tricks

Remove an input later:

```ts
camera.inputs.removeByType("FreeCameraMouseInput");  // by class name
// or by instance:
camera.inputs.remove(camera.inputs.attached["mouse"]);
```

Swap an input for a customised one at construction:

```ts
const c = new FreeCamera("c", pos, scene);
c.inputs.removeByType("FreeCameraMouseInput");
c.inputs.add(new MyTunedMouseInput()); // your variant
c.attachControl(false);
```

Make a non-default input available:

```ts
const arc = new ArcRotateCamera(/* ... */);
arc.inputs.addGamepad();          // ArcRotateCameraGamepadInput
import "@babylonjs/core/Cameras/Inputs/arcRotateCameraVRDeviceOrientationInput";
arc.inputs.add(new (BABYLON as any).ArcRotateCameraVRDeviceOrientationInput());
arc.attachControl(false);
```

Importing the input file (or referencing the class by name through
`CameraInputTypes`) is required because tree-shaking otherwise eliminates
inputs that the camera doesn't add by default.

## Why dynamic `checkInputs`?

The classic approach — a `for (const i of attached) i.checkInputs?.()` —
costs a property lookup, an undefined-check, and a method call per input per
frame. Cameras like `UniversalCamera` have 4–5 inputs and `checkInputs`
runs every frame on potentially many cameras (think split-screen). The
closure chain built by `_addCheckInputs` is a single anonymous function with
no dispatch overhead, just `previous(); newFn();` recursion compiled to a
direct call. The cost is paid once at `add`-time and zero per frame.
