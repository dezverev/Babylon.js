# GamepadManager (legacy)

`packages/dev/core/src/Gamepads/gamepadManager.ts`

Older gamepad API based on the browser's `navigator.getGamepads()`. Coexists with the newer `DeviceSourceManager` (which supports gamepads too). Both work; new code should generally prefer `DeviceSourceManager` for unified device handling, but `GamepadManager` is the canonical path when you want subclassed pad types (`XboxGamepad`, `DualShockGamepad`) with named button/axis getters.

## Classes

| Class | File | Role |
|---|---|---|
| `GamepadManager` | `gamepadManager.ts` | Tracks connected gamepads, dispatches connect/disconnect, polls each frame |
| `Gamepad` | `gamepad.ts` | Base class with `id`, `index`, `leftStick`, `rightStick` |
| `Xbox360Pad` | `xboxGamepad.ts` | Subclass for Xbox 360 / One / Series controllers |
| `DualShockPad` | `dualShockGamepad.ts` | Subclass for PS3 / PS4 / PS5 controllers |
| `GenericPad` | `gamepad.ts` (same file as base) | Fallback for unrecognized controllers |

`GamepadManager` is enabled via the scene component:

```ts
import { GamepadManager } from "@babylonjs/core/Gamepads/gamepadManager";

const gpm = new GamepadManager(scene);
```

Or accessed via the scene helper if installed:

```ts
const gpm = scene.gamepadManager;       // requires gamepadSceneComponent side-effect import
```

## Connect / disconnect

```ts
gpm.onGamepadConnectedObservable.add((gp) => {
    console.log(`connected: ${gp.id}`);
    if (gp instanceof Xbox360Pad) bindXboxControls(gp);
    else if (gp instanceof DualShockPad) bindPlayStationControls(gp);
    else bindGenericControls(gp as GenericPad);
});

gpm.onGamepadDisconnectedObservable.add((gp) => {
    console.log(`disconnected: ${gp.id}`);
});
```

The browser tells Babylon when a gamepad connects via the `gamepadconnected` event. `GamepadManager` then picks the right subclass based on `gamepad.id` substring matches (e.g., "xinput" → Xbox360Pad, "054c" → DualShockPad).

## Reading inputs

### Xbox360Pad

```ts
const xbox = gpm.gamepads.find(g => g instanceof Xbox360Pad) as Xbox360Pad;
if (xbox) {
    // Sticks (auto dead-zoned via gamepad.deadzoneDelta):
    xbox.leftStick.x;                  // -1..1
    xbox.leftStick.y;                  // -1..1
    xbox.rightStick.x;
    xbox.rightStick.y;

    // Triggers:
    xbox.leftTrigger;                  // 0..1
    xbox.rightTrigger;

    // Buttons:
    xbox.buttonA;                      // 0 or 1
    xbox.buttonB;
    xbox.buttonX;
    xbox.buttonY;
    xbox.buttonLB;                     // bumpers
    xbox.buttonRB;
    xbox.buttonStart;
    xbox.buttonBack;                   // "select" / "view"
    xbox.buttonLeftStick;              // L3
    xbox.buttonRightStick;             // R3

    // D-pad:
    xbox.dPadUp;                       // 0 or 1
    xbox.dPadDown;
    xbox.dPadLeft;
    xbox.dPadRight;
}
```

### DualShockPad

```ts
const ds = gpm.gamepads.find(g => g instanceof DualShockPad) as DualShockPad;
if (ds) {
    ds.leftStick;
    ds.rightStick;
    ds.buttonCross;                    // X
    ds.buttonCircle;                   // O
    ds.buttonSquare;
    ds.buttonTriangle;
    ds.buttonL1;
    ds.buttonR1;
    ds.leftTrigger;                    // L2
    ds.rightTrigger;                   // R2
    ds.buttonShare;
    ds.buttonOptions;
    ds.buttonLeftStick;                // L3
    ds.buttonRightStick;               // R3
    ds.dPadUp; ds.dPadDown; ds.dPadLeft; ds.dPadRight;
}
```

### Per-button observables

```ts
xbox.onButtonDownObservable.add((buttonIndex) => {
    console.log(`button down: ${buttonIndex}`);
});
xbox.onButtonUpObservable.add((buttonIndex) => { /* ... */ });
xbox.onPadDownObservable.add((dPadIndex) => { /* ... */ });
xbox.onPadUpObservable.add((dPadIndex) => { /* ... */ });

xbox.onleftstickchanged((stick) => {
    // stick: StickValues with x, y
});
```

## Dead zones

```ts
xbox.deadzoneDelta = 0.1;       // default; ignores stick values below 0.1 magnitude
```

When the stick is in the dead zone, the `leftStick.x`/`y` getters report 0 instead of jittery near-zero values.

For finer control (radial vs per-axis dead zone), read raw values and apply your own logic:

```ts
function radialDeadzone(x: number, y: number, dead: number): [number, number] {
    const mag = Math.sqrt(x * x + y * y);
    if (mag < dead) return [0, 0];
    const k = (mag - dead) / (1 - dead);
    return [(x / mag) * k, (y / mag) * k];
}
```

Provides a continuous response that snaps to zero at center but ramps smoothly through dead-zone boundary.

## GenericPad

For controllers Babylon doesn't recognize (third-party, retro-style, or new releases not yet mapped):

```ts
const gp = gpm.gamepads.find(g => g instanceof GenericPad) as GenericPad;
if (gp) {
    // Raw access:
    gp.buttons[0];                    // 0 or 1
    gp.buttons[1];
    gp.axes[0];                       // -1..1
    gp.axes[1];
    // ... etc, depending on the controller
}
```

The exact button/axis layout depends on the controller. Test on the target hardware.

## Update / poll

`GamepadManager` polls `navigator.getGamepads()` every frame from a scene `onBeforeRenderObservable` hook. Updates are pushed onto the per-pad observables.

If you're using the manager outside a scene (Web Worker, headless), call `gpm.update()` explicitly.

## Coexistence with DeviceSourceManager

You can use both. They poll the same underlying `navigator.getGamepads()`, so there's no state conflict — just two different APIs over the same data.

| API | Pros | Cons |
|---|---|---|
| `GamepadManager` | Named buttons (`buttonA`, `leftTrigger`), per-pad classes | Older, less generic, gamepads only |
| `DeviceSourceManager` | Unified with keyboard/mouse, generic `getInput(index)` | No named getters, must know input indices |

For "I just want xbox.buttonA", use `GamepadManager`. For "I want polling state alongside keyboard / mouse", use `DeviceSourceManager`.

## VR / pose controllers

Older `WebVRGamepad`, `OculusTouchController`, `WindowsMotionController`, `GearVRController`, `ViveController`, `DaydreamController` extend `PoseEnabledController` (in `Gamepads/Controllers/`). These were used by the legacy WebVR camera. For modern XR, use `WebXRInputSource` (see `12-xr/input-and-controllers.md`) — the legacy path is preserved but not the recommended one.

## Pitfalls

- **Browser quirks**: Firefox returns `null` slots in `navigator.getGamepads()` for empty slots; Chrome returns sparse arrays. `GamepadManager` handles both, but if you poll directly, expect inconsistency.
- **Wireless lag spikes**: Bluetooth gamepads can drop packets. Don't trust a single-frame "button up" — confirm with a few frames of state or use the observable (which won't fire on transient drops).
- **Tab inactive**: gamepad polling stops when the tab is hidden. Held buttons may report stuck-down when the tab reactivates; clear state on `visibilitychange`.
- **id strings vary**: same physical controller can report different `id`s across OSes (Steam Input, DirectInput, XInput). If you need exact controller detection (logos, glyphs), check `id` substrings carefully.
