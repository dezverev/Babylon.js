# Pointer events & scene-level interaction

`scene.onPointerObservable` is the canonical hook for pointer (mouse + touch) events. Auto-picking can be enabled, disabled, or overridden per-event.

## The observable

```ts
scene.onPointerObservable.add((pointerInfo, eventState) => {
    switch (pointerInfo.type) {
        case PointerEventTypes.POINTERDOWN:   /* ... */ break;
        case PointerEventTypes.POINTERUP:     /* ... */ break;
        case PointerEventTypes.POINTERMOVE:   /* ... */ break;
        case PointerEventTypes.POINTERWHEEL:  /* ... */ break;
        case PointerEventTypes.POINTERPICK:   /* ... */ break;
        case PointerEventTypes.POINTERTAP:    /* ... */ break;
        case PointerEventTypes.POINTERDOUBLETAP: /* ... */ break;
    }
});
```

`PointerInfo` contains:
- `type`: `PointerEventTypes` enum.
- `event`: the underlying browser `PointerEvent`/`WheelEvent`.
- `pickInfo`: `PickingInfo` if auto-picking ran (POINTERDOWN, POINTERUP, POINTERMOVE, POINTERPICK by default).

`PointerEventTypes` constants live in `packages/dev/core/src/Events/pointerEvents.ts`.

## When auto-picking fires

By default, the scene picks for these event types (so `pickInfo` is populated):
- `POINTERDOWN`
- `POINTERUP`
- `POINTERPICK` (down-up on the same mesh)
- `POINTERMOVE` (yes — every move event triggers a pick!)
- `POINTERTAP` and `POINTERDOUBLETAP` follow the down-up logic

POINTERWHEEL has no pick. The `POINTERMOVE` auto-pick is the silent perf killer in many scenes — every mouse pixel of motion runs a full scene pick.

## Disabling per-event auto-pick

```ts
scene.pointerDownPredicate  = (mesh) => mesh.isPickable;             // default
scene.pointerUpPredicate    = (mesh) => mesh.isPickable;
scene.pointerMovePredicate  = (mesh) => mesh.isPickable;
```

Override these to skip picking entirely for some events. Returning `false` for all meshes means no picking happens for that event type — `pickInfo` will be a no-hit `PickingInfo`.

Common pattern: disable POINTERMOVE pick when you don't need hover state:

```ts
scene.pointerMovePredicate = () => false;
```

Saves significant CPU on busy scenes. If you need *occasional* hover (e.g. throttled to 10 Hz), do it manually:

```ts
let lastHover = 0;
scene.onPointerObservable.add((info) => {
    if (info.type !== PointerEventTypes.POINTERMOVE) return;
    const now = performance.now();
    if (now - lastHover < 100) return;        // 10 Hz
    lastHover = now;
    const pick = scene.pick(scene.pointerX, scene.pointerY);
    if (pick.hit) onHover(pick.pickedMesh);
});
```

## Pre-pointer observable

Fires before the main `onPointerObservable`, before any default picking. Lets you cancel events or replace pick info:

```ts
scene.onPrePointerObservable.add((pointerInfo, eventState) => {
    if (someCondition) {
        eventState.skipNextObservers = true;   // stop processing
    }
});
```

Useful for:
- GUI elements that should "consume" events before scene meshes see them.
- Modal dialogs that block scene interaction.
- Custom hit-test logic that overrides scene picking.

## Convenience callbacks

In addition to the observable, scene exposes simple-callback shortcuts:

```ts
scene.onPointerDown = (evt, pickInfo, type) => { /* ... */ };
scene.onPointerUp   = (evt, pickInfo, type) => { /* ... */ };
scene.onPointerMove = (evt, pickInfo, type) => { /* ... */ };
```

Equivalent to subscribing to the observable but easier for one-off handlers. Only one handler each — assigning replaces.

## Pointer coordinates

```ts
scene.pointerX: number;
scene.pointerY: number;
scene.unTranslatedPointerX: number;     // before any custom translation
scene.unTranslatedPointerY: number;
```

These are updated on every move event before observable callbacks fire. Use them when you need the current pointer position outside of an event (e.g. in a render-loop callback to drive a hover overlay).

## ActionManager integration

Per-mesh action triggers consume the same pointer events:

```ts
mesh.actionManager = new ActionManager(scene);
mesh.actionManager.registerAction(new ExecuteCodeAction(ActionManager.OnPickTrigger, () => doStuff()));
```

When auto-picking fires, the scene checks if `pickInfo.pickedMesh.actionManager` has a registered trigger and executes accordingly. See `21-behaviors-gizmos-actions/actions-overview.md`.

## Picking GUI vs scene

`AdvancedDynamicTexture` (2D GUI) registers itself with scene pointer events and "wins" when a pointer is over a focused / hovered control. Order:

1. Scene captures pointer event.
2. `onPrePointerObservable` fires.
3. If pointer is over a GUI control, GUI handles it and may set `skipNextObservers = true`.
4. Otherwise, scene picks meshes and fires `onPointerObservable`.

Behavior is automatic for `AdvancedDynamicTexture.CreateFullscreenUI`. For mesh-attached UI (`CreateForMesh`), the GUI gets pointer events when the pick hits the underlying plane mesh.

## Touch / multi-touch

Browser PointerEvents unify mouse, touch, and pen. `pointerInfo.event.pointerType` is `"mouse"`, `"touch"`, or `"pen"`. `pointerInfo.event.pointerId` differentiates multiple simultaneous touches.

Multi-touch gestures (pinch, two-finger rotate) typically aren't handled by Babylon directly — they're a camera input concern (see `03-cameras/inputs-manager.md`). Camera inputs subscribe to pointer events through the canvas, not the scene observable.

## Right-click & context menu

The browser's right-click context menu fires by default. To suppress for an in-canvas right-click handler:

```ts
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
```

Then check `event.button` in the pointer-down handler:

```ts
scene.onPointerObservable.add((info) => {
    if (info.type === PointerEventTypes.POINTERDOWN && info.event.button === 2) {
        // right click
    }
});
```

`event.button` values: 0 = left, 1 = middle, 2 = right.

## Touch passive event listeners

Modern browsers default touch listeners to `passive: true` for scroll performance. This means you cannot `preventDefault()` a touch event from a Babylon handler — the touch will still scroll the page.

Babylon registers its touch listeners with `passive: false` automatically. If you're seeing scroll-while-interacting, ensure the canvas has `touch-action: none` in CSS:

```css
canvas { touch-action: none; }
```

## Pointer capture

```ts
canvas.setPointerCapture(event.pointerId);
```

Once captured, all subsequent pointer events route to your canvas until release — even outside the canvas bounds. Use for drag operations that need to track the pointer past the canvas edge.

Babylon's `PointerDragBehavior` uses pointer capture internally; you usually don't need to call it directly.

## Disposing observers

Always remove observers on scene tear-down:

```ts
const obs = scene.onPointerObservable.add(cb);
// later:
scene.onPointerObservable.remove(obs);
```

Or use `addOnce` for single-fire callbacks.
