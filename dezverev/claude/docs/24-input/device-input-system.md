# DeviceInputSystem & DeviceSourceManager

`packages/dev/core/src/DeviceInput/`

The unified device input API. Wraps DOM events into a consistent device-source model that's identical for mouse, keyboard, touch, and gamepads.

## Files

- `inputInterfaces.ts` — `IDeviceInputSystem` interface
- `webDeviceInputSystem.ts` — browser implementation
- `nativeDeviceInputSystem.ts` — native (BabylonNative) implementation
- `internalDeviceSourceManager.ts` — engine-level singleton
- `InputDevices/deviceSourceManager.ts` — public API consumers use
- `InputDevices/deviceSource.ts` — per-device wrapper
- `eventFactory.ts` — constructs synthetic events from raw input

## Three classes

```
+------------------------+        +-----------------------------+
|  Engine                |  owns  | InternalDeviceSourceManager |
|                        +------->|  (refcounted, one per       |
+------------------------+        |   engine)                   |
                                  +--------------+--------------+
                                                 |
                                                 v
+------------------------+        +-----------------------------+
| WebDeviceInputSystem   |        |  IDeviceInputSystem         |
|   subscribes to DOM    +------->|  pollInput, raw events      |
+------------------------+        +-----------------------------+
                                                 ^
                                                 |
+------------------------+        +--------------+--------------+
| Application code       +------->|  DeviceSourceManager        |
|                        |   uses |  (one per consumer)         |
+------------------------+        +-----------------------------+
                                                 |
                                                 v
                                  +-----------------------------+
                                  |  DeviceSource<T>            |
                                  |  per-device polling         |
                                  +-----------------------------+
```

`InternalDeviceSourceManager` is engine-scoped and reference-counted. Each public `DeviceSourceManager` you construct holds a refcount; disposing the last one tears down the engine-level subscriptions. This matters for tests and embedded canvases — leak a manager and you leak DOM listeners.

## Basic usage

```ts
import { DeviceSourceManager, DeviceType, PointerInput, GenericPad } from "@babylonjs/core/DeviceInput";

const dsm = new DeviceSourceManager(engine);

dsm.onDeviceConnectedObservable.add((source) => {
    console.log(`connected: ${source.deviceType} slot ${source.deviceSlot}`);
});
dsm.onDeviceDisconnectedObservable.add((source) => {
    console.log(`disconnected: ${source.deviceType}`);
});

// Poll mouse position each frame:
scene.onBeforeRenderObservable.add(() => {
    const mouse = dsm.getDeviceSource(DeviceType.Mouse);
    if (mouse) {
        const x = mouse.getInput(PointerInput.Horizontal);
        const y = mouse.getInput(PointerInput.Vertical);
        const lmb = mouse.getInput(PointerInput.LeftClick);
        const rmb = mouse.getInput(PointerInput.RightClick);
        const wheel = mouse.getInput(PointerInput.MouseWheelY);
    }
});

// Cleanup:
dsm.dispose();
```

## DeviceType enum

```ts
enum DeviceType {
    Generic = 0,
    Keyboard = 1,
    Mouse = 2,
    Touch = 3,
    DualShock = 4,
    Xbox = 5,
    Switch = 6,
    DualSense = 7,
}
```

`getDeviceSource(DeviceType.Mouse)` returns the first mouse source (slot 0). For multi-mouse / multi-touch, `getDeviceSources(DeviceType.Touch)` returns all active sources.

## Input enums per device

| Device | Input enum | File |
|---|---|---|
| Mouse / Touch | `PointerInput` | `inputInterfaces.ts` |
| Keyboard | use `DeviceSource.getInput(keyCode)` directly | — |
| Xbox / DualShock / DualSense / Switch | per-pad enum | `inputInterfaces.ts` |

`PointerInput`:
```ts
enum PointerInput {
    Horizontal = 0,         // x position
    Vertical = 1,           // y position
    LeftClick = 2,          // 0 or 1
    MiddleClick = 3,
    RightClick = 4,
    BrowserBack = 5,
    BrowserForward = 6,
    MouseWheelX = 7,
    MouseWheelY = 8,
    MouseWheelZ = 9,
    DeltaHorizontal = 10,
    DeltaVertical = 11,
}
```

For keyboard, the "input" is the key code:

```ts
const kb = dsm.getDeviceSource(DeviceType.Keyboard);
const wDown = kb?.getInput(87) === 1;     // 87 = 'W'
const escDown = kb?.getInput(27) === 1;
```

Map readable names → codes with the standard browser `KeyboardEvent.code` or `.key` values.

## Per-source observable

```ts
const mouse = dsm.getDeviceSource(DeviceType.Mouse)!;
mouse.onInputChangedObservable.add((event) => {
    // event.inputIndex: which input changed (PointerInput.LeftClick etc.)
    // event.previousState: 0/1
    // event.currentState: 0/1
    console.log(`Mouse input ${event.inputIndex} changed: ${event.previousState} → ${event.currentState}`);
});
```

Use this for event-driven logic when polling each frame is wasteful (e.g. menu navigation, button presses).

## Gamepad enums

```ts
enum DualShockInput {
    Cross = 0, Circle = 1, Square = 2, Triangle = 3,
    L1 = 4, R1 = 5, L2 = 6, R2 = 7,
    Share = 8, Options = 9,
    L3 = 10, R3 = 11,
    DPadUp = 12, DPadDown = 13, DPadLeft = 14, DPadRight = 15,
    Home = 16, TouchPad = 17,
    LStickXAxis = 18, LStickYAxis = 19, RStickXAxis = 20, RStickYAxis = 21,
}
```

Similar layouts for `XboxInput`, `DualSenseInput`, `SwitchInput`, and `GenericPad` (for unrecognized controllers). Stick axes are floats in [-1, 1]; buttons are 0 or 1.

```ts
const xbox = dsm.getDeviceSource(DeviceType.Xbox);
if (xbox) {
    const aPressed = xbox.getInput(XboxInput.A) === 1;
    const lx = xbox.getInput(XboxInput.LStickXAxis);
    const ly = xbox.getInput(XboxInput.LStickYAxis);
    player.move(lx, ly);
}
```

## Web vs native systems

`WebDeviceInputSystem` (default for browser) subscribes to:
- canvas: pointerdown, pointermove, pointerup, wheel, contextmenu, blur
- window: keydown, keyup, blur, gamepadconnected, gamepaddisconnected
- navigator: getGamepads() polled each frame for analog/digital changes

`NativeDeviceInputSystem` (BabylonNative) plugs into the host's input API directly. Same `IDeviceInputSystem` interface; identical consumer code.

## Connect / disconnect events

```ts
dsm.onDeviceConnectedObservable.add((source) => { ... });
dsm.onDeviceDisconnectedObservable.add((source) => { ... });
```

Sources connect when first interacted with (mouse moves, key pressed, gamepad plugged in). They disconnect when the device is unplugged (gamepads) or the window loses focus (keyboard/mouse).

After window blur, expect `DeviceType.Mouse`, `DeviceType.Keyboard`, and `DeviceType.Touch` sources to disconnect — handle this if your gameplay depends on persistent keyboard state.

## Comparison vs scene observables

| API | Use case |
|---|---|
| `scene.onKeyboardObservable` | Event-driven keyboard, scene-attached only |
| `scene.onPointerObservable` | Pointer events with auto-picking |
| `DeviceSourceManager` | Multi-device polling, gamepads, low-level event firing |

`DeviceSourceManager` doesn't do scene picking. It exposes raw inputs. For "the mouse moved over a mesh", use scene pointer observables; for "the gamepad's left stick is at X = 0.7", use DeviceSourceManager.

Camera input plugins (`ICameraInput<T>`) typically use `DeviceSourceManager` internally — they need polled input regardless of scene-event timing.

## Multi-touch

Touch sources support multiple simultaneous fingers. Each finger gets a new `DeviceSource<DeviceType.Touch>` with its own `deviceSlot`:

```ts
const touches = dsm.getDeviceSources(DeviceType.Touch);
for (const touch of touches) {
    const x = touch.getInput(PointerInput.Horizontal);
    const y = touch.getInput(PointerInput.Vertical);
    // Track each finger independently
}
```

The first touch starts a Touch source; subsequent touches add to the source list. Releases dispose the source.

## Edge cases

- **Pointer Lock**: when `canvas.requestPointerLock()` is active, `PointerInput.Horizontal`/`Vertical` report **relative** deltas, not absolute coordinates. Use `DeltaHorizontal`/`DeltaVertical` for consistent relative motion in both modes.
- **Browser tab hidden**: gamepad polling pauses. Don't rely on gamepad input continuing when tab is hidden.
- **Keyboard repeat**: held keys fire repeated keydown events at the OS's repeat rate. `mouse.onInputChangedObservable` fires only on state changes, not repeats. Poll `getInput()` if you need "is held" semantics.
- **Mouse buttons during drag**: a held left button on pointerdown stays "1" until pointerup, regardless of the canvas focus. Use the `PointerInput.LeftClick` polled value, not the most recent event.

## Disposing

```ts
dsm.dispose();
```

Decrements the engine's `InternalDeviceSourceManager` refcount. When the count reaches zero, all DOM listeners are removed. Make sure you dispose every manager you create — leaked managers leak listeners.

For React/Vue components: dispose in `useEffect` cleanup / `onUnmounted`.
