# Input Subsystem

Babylon.js exposes input in **three stacked layers**. Code typically uses the
highest layer that fits, drops one level down only when it needs more control,
and reaches the bottom layer only for native/XR or per-device polling.

```
┌──────────────────────────────────────────────────────────────────┐
│ Layer 3  scene.onPointerObservable / onKeyboardObservable        │
│          (PointerEventTypes, KeyboardEventTypes, pickInfo)       │
│          + scene.onPointerDown/Up/Move convenience setters       │
│          + ActionManager triggers (per-mesh)                     │
│          + Camera input classes (ICameraInput<T>)                │
├──────────────────────────────────────────────────────────────────┤
│ Layer 2  DeviceSourceManager / DeviceSource<T> / IDeviceInputSystem│
│          (Mouse, Keyboard, Touch, Xbox, DualShock, DualSense...) │
│          getInput(inputIndex), polling + onInputChangedObservable │
│          GamepadManager (legacy, navigator.getGamepads())        │
├──────────────────────────────────────────────────────────────────┤
│ Layer 1  Browser DOM events                                      │
│          PointerEvent / KeyboardEvent / WheelEvent / GamepadEvent│
│          on the canvas element (or `window` for keyboard)        │
└──────────────────────────────────────────────────────────────────┘
```

## Three layers, mapped to source

| Layer | Owner | Entry point | File |
| --- | --- | --- | --- |
| 1. DOM events | Browser | canvas listeners | wired by `WebDeviceInputSystem` |
| 2. Unified API | `DeviceSourceManager` | `getDeviceSource(DeviceType.X)` | `DeviceInput/InputDevices/deviceSourceManager.ts:13` |
| 3. Scene observables | `InputManager` | `scene.onPointerObservable.add(...)` | `Inputs/scene.inputManager.ts:64` |

The middle layer (`DeviceSourceManager`) does *not* compete with
`onPointerObservable`. The latter is **implemented in terms of** the former:
when you call `scene.attachControl()` the `InputManager` constructs its own
`DeviceSourceManager` (see `Inputs/scene.inputManager.ts:600`) and subscribes
to `onDeviceConnectedObservable`. Each mouse/touch/keyboard input is then
adapted into `onPointerObservable` and `onKeyboardObservable` events. There is
exactly **one** `InternalDeviceSourceManager` per engine (ref-counted via
`engine._deviceSourceManager`); multiple user `DeviceSourceManager` instances
share it.

## When to use which layer

| You want to ... | Use |
| --- | --- |
| React to clicks on a mesh, do picking | Layer 3: `scene.onPointerObservable` with `pickInfo` |
| Run code "when key K is held" each frame | Layer 2: poll `keyboard.getInput(KeyCodes.K)` in render loop |
| Drive a camera with the gamepad | Already done by `FreeCameraGamepadInput` (`Cameras/Inputs/freeCameraGamepadInput.ts:13`); see `attach-controls.md` |
| Handle a `Tab`/`F` shortcut globally | Layer 3: `scene.onKeyboardObservable` |
| Build an FPS with mouse-look | Layer 3 + pointerlock (see `gotchas.md`), driven by `FreeCameraMouseInput` |
| Implement pinch-to-zoom | Already done by `ArcRotateCameraPointersInput`; configurable via `pinchPrecision` (`Cameras/Inputs/arcRotateCameraPointersInput.ts:56`) |
| Read raw gamepad axes/buttons | Layer 2: `DeviceSource<DeviceType.Xbox>` or legacy `GamepadManager` |
| Write to native/Babylon Native | Layer 2 is portable: `NativeDeviceInputSystem` swaps in transparently |

## File map for this subsystem

| Doc | Topic |
| --- | --- |
| `device-input-system.md` | `DeviceSourceManager`, `DeviceSource<T>`, native vs web backends |
| `pointer-events.md` | `scene.onPointerObservable`, `PointerEventTypes`, `PickingInfo` |
| `keyboard-events.md` | `scene.onKeyboardObservable`, `KeyboardEventTypes`, key filtering |
| `gamepad-manager.md` | Legacy `GamepadManager`, `Xbox360Pad`/`DualShockPad`/`GenericPad`, dead-zones |
| `attach-controls.md` | `scene.attachControl()`, `camera.attachControl()`, `CameraInputsManager` |
| `multi-touch.md` | Touch pointers, pinch & rotate gestures, multi-touch state |
| `custom-inputs.md` | Implementing `ICameraInput<T>`, serialize/deserialize |
| `gotchas.md` | Pointer lock, canvas focus, `preventDefault`, scrolling, browser quirks |

## The single source of truth for "input is active"

Both layers 2 and 3 ultimately require an attached element. The most common
sequence is:

```ts
const engine = new Engine(canvas, true);
const scene  = new Scene(engine);
scene.attachControl();              // wires onPointerObservable etc.
camera.attachControl(canvas, true); // wires camera-specific inputs
```

`scene.attachControl()` (`scene.ts:2378`) just delegates to
`InputManager.attachControl()` (`Inputs/scene.inputManager.ts:585`). Calling
it twice without `detachControl()` is safe but wasteful: the previous
attachment is torn down first (`Inputs/scene.inputManager.ts:593-595`).

`scene.detachControl()` (`scene.ts:2383`) disposes the internal
`DeviceSourceManager`, removing all DOM listeners.

## Key types at a glance

```ts
// Layer-2 enums
enum DeviceType {            // deviceEnums.ts:5
  Generic = 0, Keyboard, Mouse, Touch,
  DualShock, Xbox, Switch, DualSense
}
enum PointerInput {          // deviceEnums.ts:28
  Horizontal, Vertical, LeftClick, MiddleClick, RightClick,
  BrowserBack, BrowserForward,
  MouseWheelX, MouseWheelY, MouseWheelZ, Move = 12
}

// Layer-2 unified entry point
class DeviceSourceManager {  // deviceSourceManager.ts:13
  onDeviceConnectedObservable:    Observable<DeviceSourceType>;
  onDeviceDisconnectedObservable: Observable<DeviceSourceType>;
  getDeviceSource<T>(type, slot?): Nullable<DeviceSource<T>>;
  getDeviceSources<T>(type):       ReadonlyArray<DeviceSource<T>>;
}

// Layer-3 event constants (bitmask-compatible)
class PointerEventTypes {    // pointerEvents.ts:12
  static POINTERDOWN     = 0x01;
  static POINTERUP       = 0x02;
  static POINTERMOVE     = 0x04;
  static POINTERWHEEL    = 0x08;
  static POINTERPICK     = 0x10;
  static POINTERTAP      = 0x20;
  static POINTERDOUBLETAP = 0x40;
}
class KeyboardEventTypes {   // keyboardEvents.ts:6
  static KEYDOWN = 0x01;
  static KEYUP   = 0x02;
}
```

Read the linked sub-docs for full coverage of each layer.
