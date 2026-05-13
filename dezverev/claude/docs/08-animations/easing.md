# Easing functions

Easings re-map the *normalized progress* of an animation segment - they do
not change the start/end values, just the curve between them.

## Contract

```ts
interface IEasingFunction {
    ease(gradient: number): number;   // gradient in [0,1], returns curved value
}
```

`packages/dev/core/src/Animations/easing.ts:8`.

The abstract base class `EasingFunction` (`easing.ts:24`) handles the
three-mode dispatch and delegates the actual curve to `easeInCore(t)`:

```ts
class EasingFunction implements IEasingFunction {
    public static readonly EASINGMODE_EASEIN    = 0; // raw f(t)
    public static readonly EASINGMODE_EASEOUT   = 1; // 1 - f(1 - t)
    public static readonly EASINGMODE_EASEINOUT = 2; // mirrored across t=0.5

    setEasingMode(mode: number): void;   // clamps to [0,2]
    getEasingMode(): number;

    easeInCore(gradient: number): number;  // override in subclass
    ease(gradient: number): number;        // applies mode then easeInCore
}
```

The mode formula (`easing.ts:72-85`):

| Mode | Output |
| ---- | ------ |
| `EASEIN` | `easeInCore(t)` |
| `EASEOUT` | `1 - easeInCore(1 - t)` |
| `EASEINOUT` | `t < 0.5 ? 0.5 * easeInCore(2t) : 1 - 0.5 * easeInCore(2 - 2t)` |

So a `BounceEase` set to `EASINGMODE_EASEOUT` gives "bounce at the end";
set to `EASINGMODE_EASEINOUT` gives "bounce on both sides".

## Built-in easings

All in `easing.ts`. Each subclasses `EasingFunction` and supplies an
`easeInCore`:

| Class | File:line | Constructor args | Curve |
| ----- | --------- | ---------------- | ----- |
| `CircleEase` | `easing.ts:93` | - | `1 - sqrt(1 - t^2)` |
| `BackEase` | `easing.ts:108` | `amplitude=1` | `t^3 - t * a * sin(pi*t)` (overshoot) |
| `BounceEase` | `easing.ts:135` | `bounces=3`, `bounciness=2` | Decaying bounces |
| `CubicEase` | `easing.ts:181` | - | `t^3` |
| `ElasticEase` | `easing.ts:195` | `oscillations=3`, `springiness=3` | Damped sine |
| `ExponentialEase` | `easing.ts:233` | `exponent=2` | `(e^(et) - 1) / (e^e - 1)` |
| `PowerEase` | `easing.ts:263` | `power=2` | `t^power` |
| `QuadraticEase` | `easing.ts:290` | - | `t^2` |
| `QuarticEase` | `easing.ts:304` | - | `t^4` |
| `QuinticEase` | `easing.ts:318` | - | `t^5` |
| `SineEase` | `easing.ts:332` | - | `1 - sin(pi/2 * (1 - t))` |
| `BezierCurveEase` | `easing.ts:346` | `x1=0, y1=0, x2=1, y2=1` | Cubic Bezier with two control points |

For visual references see https://easings.net.

`BezierCurveEase` (`easing.ts:346`) wraps `BezierCurve.Interpolate(t, x1,
y1, x2, y2)` from `Maths/math.path.ts`; the four control points are the
classic CSS-style `cubic-bezier(x1, y1, x2, y2)`. Use it when you want
exactly the same curve as a CSS animation or After-Effects export.

## Attaching to an animation

```ts
import { Animation, QuadraticEase, EasingFunction } from "@babylonjs/core";

const slide = new Animation("slide", "position.x", 60,
    Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT);

const easing = new QuadraticEase();
easing.setEasingMode(EasingFunction.EASINGMODE_EASEINOUT);
slide.setEasingFunction(easing);

slide.setKeys([{ frame: 0, value: 0 }, { frame: 60, value: 10 }]);
```

Per-key override: each `IAnimationKey` may carry its own `easingFunction`
(`animationKey.ts:34`); if present, it wins over the animation's easing
for that segment. This is what authoring tools generate for non-uniform
curves on the timeline.

## Writing a custom easing

Subclass `EasingFunction` and override `easeInCore(t)`:

```ts
import { EasingFunction } from "@babylonjs/core";

class StepEase4 extends EasingFunction {
    public override easeInCore(t: number): number {
        return Math.floor(t * 4) / 4;   // 4 discrete steps
    }
}
```

If you only need a one-shot curve and don't need mode flipping, you can
implement `IEasingFunction` directly without extending `EasingFunction`:

```ts
const stepEase: IEasingFunction = {
    ease: (t) => Math.floor(t * 4) / 4
};
animation.setEasingFunction(stepEase);
```

## Caveats

- An easing is applied *after* interpolation between keys is computed, on
  the segment's normalized `t`. It cannot turn a 2-key linear animation
  into a multi-key one - use multiple keys or tangents for that.
- `Quaternion` data is interpolated by `Quaternion.Slerp`, so easings
  re-map the slerp parameter. The result remains unit-length.
- `EasingMode` is clamped to `[0, 2]` by `setEasingMode()`; passing
  anything else silently maps to the nearest valid mode (`easing.ts:47`).
