# Keyboard events

`packages/dev/core/src/Events/keyboardEvents.ts` defines `KeyboardEventTypes`.

Two paths for keyboard input:

1. **Scene observable** — event-driven, scene-attached, fires on focus.
2. **DeviceSourceManager** — polled, multi-device-aware, ignores focus.

Use the observable for menu navigation, hotkeys, chat. Use DSM for continuous movement (WASD), input combos, edge-detection across multiple devices.

## scene.onKeyboardObservable

```ts
scene.onKeyboardObservable.add((kbInfo, eventState) => {
    switch (kbInfo.type) {
        case KeyboardEventTypes.KEYDOWN:
            // First press OR auto-repeat
            if (kbInfo.event.key === "Escape") openMenu();
            break;
        case KeyboardEventTypes.KEYUP:
            if (kbInfo.event.key === " ") releaseJump();
            break;
    }
});
```

`KeyboardInfo`:
```ts
interface KeyboardInfo {
    type: number;                  // KEYDOWN | KEYUP
    event: IKeyboardEvent;         // browser KeyboardEvent
    skipOnPointerObservable?: boolean;
}
```

`event` exposes the full browser event:
- `event.key` — "a", "A" (case sensitive, respects shift), "Enter", "ArrowUp", " " (space)
- `event.code` — "KeyA", "Enter", "ArrowUp", "Space" (physical-layout independent of locale)
- `event.keyCode` — deprecated numeric code (still works in most browsers)
- `event.shiftKey`, `event.ctrlKey`, `event.altKey`, `event.metaKey`
- `event.repeat` — true if this is from auto-repeat (key held)

## Filtering by key

```ts
scene.onKeyboardObservable.add((kbInfo) => {
    if (kbInfo.type !== KeyboardEventTypes.KEYDOWN) return;
    if (kbInfo.event.repeat) return;          // ignore auto-repeats
    if (kbInfo.event.code === "KeyW")  player.startMoving("forward");
    if (kbInfo.event.code === "KeyS")  player.startMoving("backward");
});
```

`event.code` is layout-independent ("KeyW" on QWERTY === "KeyW" on AZERTY in the same physical position). Use `code` for game controls; use `key` for text input or language-sensitive shortcuts.

## Pre-keyboard observable

Cancel events before they reach the main observable:

```ts
scene.onPreKeyboardObservable.add((kbInfo, eventState) => {
    if (inMenu && kbInfo.event.key === "Escape") {
        closeMenu();
        eventState.skipNextObservers = true;     // prevent gameplay handlers
    }
});
```

Useful for modal UI that should consume keyboard input before the gameplay layer.

## Continuous-state pattern

Avoid building your own "key held" tracker on top of keydown/keyup — DeviceSourceManager already provides it:

```ts
const dsm = new DeviceSourceManager(engine);

scene.onBeforeRenderObservable.add(() => {
    const kb = dsm.getDeviceSource(DeviceType.Keyboard);
    if (!kb) return;
    const W = kb.getInput(87) === 1;   // 87 = 'W' keyCode
    const S = kb.getInput(83) === 1;
    const A = kb.getInput(65) === 1;
    const D = kb.getInput(68) === 1;
    movePlayer(W, S, A, D, scene.deltaTime / 1000);
});
```

`getInput(keyCode)` returns 0 (not pressed) or 1 (pressed). Polled state survives focus loss / regain (the underlying tracking handles blur correctly), and works the same whether key was pressed by hardware keyboard, on-screen keyboard, or accessibility tool.

For `event.code` style, you need a mapping:

```ts
import { DeviceType } from "@babylonjs/core/DeviceInput";

const KEY = { W: 87, A: 65, S: 83, D: 68, Space: 32, Shift: 16, Ctrl: 17 };
const isDown = (k: keyof typeof KEY) => dsm.getDeviceSource(DeviceType.Keyboard)?.getInput(KEY[k]) === 1;

if (isDown("W")) /* move forward */;
```

## Multiple simultaneous keys

The scene observable fires once per physical event. Two keys held → two KEYDOWN events (one each), then idle, then two KEYUP events. The observable doesn't tell you "W and shift are both currently held"; you'd need to track that yourself or poll DSM.

For combos like "Ctrl+S":

```ts
scene.onKeyboardObservable.add((info) => {
    if (info.type === KeyboardEventTypes.KEYDOWN &&
        info.event.code === "KeyS" &&
        info.event.ctrlKey) {
        info.event.preventDefault();            // suppress browser save dialog
        saveScene();
    }
});
```

`preventDefault()` is critical for combos that browsers natively handle (Ctrl+S, Ctrl+P, Tab, F11).

## Focus behavior

Scene keyboard events require **window** or **canvas** focus, depending on browser:

- Some browsers attach keyboard listeners to `window` → keyboard events fire regardless of which element has focus.
- Other browsers route only to focused elements → users must click the canvas first.

To force keyboard events to flow even on first load:

```ts
canvas.tabIndex = 1;
canvas.focus();
```

`tabIndex` makes the canvas focusable; `focus()` gives it initial focus.

When the user clicks an `<input>` or `<textarea>` outside the canvas, Babylon will not see those keystrokes (the browser routes them to the text element). That's usually correct behavior — don't fight it.

## Action manager integration

Per-mesh keyboard triggers via `ActionManager`:

```ts
mesh.actionManager.registerAction(
    new ExecuteCodeAction({ trigger: ActionManager.OnKeyDownTrigger, parameter: "e" }, () => interactWith(mesh))
);
mesh.actionManager.registerAction(
    new ExecuteCodeAction({ trigger: ActionManager.OnKeyUpTrigger, parameter: "e" }, () => /* ... */)
);
```

`parameter` is the `event.key` to match (case-insensitive). Useful for proximity-triggered interactions (you press E while near a door).

## FlowGraph integration

Keyboard event blocks recently added (commit `e9dbd23d31`):

- `FlowGraphKeyDownEventBlock`
- `FlowGraphKeyUpEventBlock`
- `FlowGraphIsKeyPressedBlock` (data-block; outputs current state)

See `30-flow-graph-and-smart-assets/flow-graph-builtin-blocks.md`.

## Pitfalls

- **Auto-repeat fires KEYDOWN repeatedly**. Filter with `event.repeat` if you only want first-press.
- **Caps Lock and Shift produce different `key` strings**. `"a"` vs `"A"` vs `"shift"`. Use `code` for layout-stable game controls.
- **AltGr (right Alt on European keyboards)** is reported as `ctrlKey + altKey` in some browsers. Detect with care.
- **Browser shortcuts you can't override**: Ctrl+W (close tab), Ctrl+T (new tab), F11 (fullscreen toggle on some). `preventDefault` doesn't help — these are protected.
- **Game-mode keyboards** may inject extra modifier or scroll-lock keys. Test on the hardware you care about.

## Cleanup

```ts
const obs = scene.onKeyboardObservable.add(handler);
// later:
scene.onKeyboardObservable.remove(obs);
```

Don't forget to remove observers — they survive scene composition changes but not scene disposal.
