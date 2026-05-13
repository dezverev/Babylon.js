# Sprite cell animation

Cell animation on a `Sprite` is driven by the base class `ThinSprite` and
ticked by `SpriteRenderer`. It is independent of the general `Animation`
system in `core/Animations`.

## API

```ts
sprite.playAnimation(
    from: number,
    to: number,
    loop: boolean,
    delay: number,                // ms between frames; 0 is coerced to 1
    onAnimationEnd?: () => void   // called once when a non-looping anim finishes
): void;

sprite.stopAnimation(): void;
```

Defined in:

- `Sprite.playAnimation` — `packages/dev/core/src/Sprites/sprite.ts:134`
- `ThinSprite.playAnimation` — `packages/dev/core/src/Sprites/thinSprite.ts:92`
- `ThinSprite.stopAnimation` — `thinSprite.ts:113`

`Sprite.playAnimation` wraps the callback so that
`disposeWhenFinishedAnimating` and the user-supplied `onAnimationEnd` both
fire on completion (`sprite.ts:140`).

Animation state (all on `ThinSprite`):

| Field | File:line | Notes |
| --- | --- | --- |
| `animationStarted` (get) | `thinSprite.ts:34` | Set `true` by `playAnimation`, cleared by `stopAnimation` or natural end of a non-looping anim. |
| `fromIndex` | `thinSprite.ts:39` (get) / `sprite.ts:95` (set) | Setting restarts the animation. |
| `toIndex` | `thinSprite.ts:44` / `sprite.ts:103` | Same. |
| `loopAnimation` | `thinSprite.ts:49` / `sprite.ts:111` | Same. |
| `delay` | `thinSprite.ts:54` / `sprite.ts:119` | Same; reads clamp to `>= 1`. |

## Tick logic

`ThinSprite._animate(deltaTime)` (`thinSprite.ts:120`) is called by
`SpriteRenderer.render` (`spriteRenderer.ts:355`) every frame:

```ts
this._time += deltaTime;
if (this._time > this._delay) {
    this._time = this._time % this._delay;
    this.cellIndex += this._direction;
    if (this._direction > 0 && this.cellIndex > this._toIndex ||
        this._direction < 0 && this.cellIndex < this._fromIndex) {
        if (this._loopAnimation) {
            this.cellIndex = this._direction > 0 ? this._fromIndex : this._toIndex;
        } else {
            this.cellIndex = this._toIndex;
            this._animationStarted = false;
            this._onBaseAnimationEnd?.();
        }
    }
}
```

So `delay` is a per-frame dwell time in milliseconds, **not** a total
duration. The frame advances by `+1` or `-1` depending on the direction.

## Direction

`playAnimation(from, to, …)` allows `from > to`. In that case (`thinSprite.ts:100`):

```ts
this._direction = -1;
this._toIndex = from;
this._fromIndex = to;
```

The internal `_fromIndex / _toIndex` are always sorted ascending; `_direction`
captures the playback sense. `cellIndex` is set to `from` (the user's
intended starting frame).

## Common patterns

### One-shot, then dispose

```ts
const explosion = new BABYLON.Sprite("boom", manager);
explosion.disposeWhenFinishedAnimating = true;
explosion.playAnimation(0, 11, false, 50);
```

`disposeWhenFinishedAnimating` is read in `Sprite._endAnimation`
(`sprite.ts:140`) — if set, the sprite calls `dispose()` after the final
frame.

### Loop forever

```ts
sprite.playAnimation(0, 7, true, 80);
```

### Reverse playback

```ts
// from > to flips _direction to -1.
sprite.playAnimation(7, 0, true, 80);
```

### Ping-pong (manual)

The renderer does not have a built-in ping-pong mode. Use the end callback to
flip direction:

```ts
function pingPong(s: BABYLON.Sprite, a: number, b: number, delay: number) {
    s.playAnimation(a, b, false, delay, () => pingPong(s, b, a, delay));
}
pingPong(sprite, 0, 5, 100);
```

Note: the `onAnimationEnd` callback only fires on **non-looping** animations.
Looping animations never raise it.

### Restart from a property

Setting any of `fromIndex / toIndex / loopAnimation / delay` on a `Sprite`
forwards to `playAnimation` with the same `onAnimationEnd` (`sprite.ts:99`),
which restarts playback. To pause without losing state, use
`stopAnimation()` (note: there is no public `resume()` — calling
`playAnimation` again will re-seed `_time = 0` and `cellIndex = from`).

### Re-use the same animation across many sprites

There is no shared "AnimationClip" object — each `Sprite` carries its own
counter. To start a flock in sync, call `playAnimation` on all of them in the
same frame.

## Packed atlas + animation

For `SpritePackedManager`, animation walks `cellIndex` through the parsed
frame array (`spriteManager.ts:668`). The order in your JSON determines the
animation sequence. To animate a named sub-range:

```ts
// frame names in JSON order: ["walk-0", "walk-1", "walk-2", "walk-3", "idle"]
sprite.playAnimation(0, 3, true, 100); // walks 0..3 looping
```

## Stopping vs. pausing

- `stopAnimation()` clears `_animationStarted`. The `cellIndex` is wherever
  the tick left it.
- There is no built-in pause/resume. To pause, call `stopAnimation()` and
  remember `cellIndex`; to resume, call `playAnimation(savedIndex, _toIndex, …)`.
