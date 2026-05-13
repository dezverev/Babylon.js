# `Animation`

The `Animation` class (`packages/dev/core/src/Animations/animation.ts:98`)
is the immutable-ish definition of *a single animated property* over time.
It does not hold runtime state - that lives in `RuntimeAnimation` and
`Animatable`.

## Signature

```ts
class Animation {
    constructor(
        public name: string,
        public targetProperty: string,   // dot path: "position.x", "material.alpha"
        public framePerSecond: number,
        public dataType: number,         // ANIMATIONTYPE_*
        public loopMode?: number,        // ANIMATIONLOOPMODE_*
        public enableBlending?: boolean
    );
}
```

Source: `animation.ts:636-654`. The constructor splits `targetProperty` on
`.` into `targetPropertyPath: string[]`, which `RuntimeAnimation` walks at
runtime to find the leaf property.

## Data types

The data type is set once and determines which lerp / hermite path is used
inside `Animation._interpolate()` (`animation.ts:979`). The constants are
re-exports of `Constants.ANIMATIONTYPE_*`:

| Constant | File:line | Value type |
| -------- | --------- | ---------- |
| `ANIMATIONTYPE_FLOAT` | `animation.ts:1382` | `number` |
| `ANIMATIONTYPE_VECTOR2` | `animation.ts:1406` | `Vector2` |
| `ANIMATIONTYPE_VECTOR3` | `animation.ts:1386` | `Vector3` |
| `ANIMATIONTYPE_QUATERNION` | `animation.ts:1390` | `Quaternion` (slerp) |
| `ANIMATIONTYPE_MATRIX` | `animation.ts:1394` | `Matrix` (see below) |
| `ANIMATIONTYPE_COLOR3` | `animation.ts:1398` | `Color3` |
| `ANIMATIONTYPE_COLOR4` | `animation.ts:1402` | `Color4` |
| `ANIMATIONTYPE_SIZE` | `animation.ts:1410` | `Size` |

Matrix interpolation is *disabled by default* and the runtime falls back to
"use the previous key". To turn it on, set
`Animation.AllowMatricesInterpolation = true` (`animation.ts:104`); to
trade quality for speed, also clear
`Animation.AllowMatrixDecomposeForInterpolation` (`animation.ts:109`,
default `true`) which switches `Matrix.DecomposeLerp` for the cheaper
component-wise `Matrix.Lerp`.

## Keyframes (`IAnimationKey`)

Each key (`animationKey.ts:6`):

```ts
interface IAnimationKey {
    frame: number;
    value: any;                          // type per Animation.dataType
    inTangent?: any;                     // optional Hermite tangent
    outTangent?: any;
    interpolation?: AnimationKeyInterpolation; // NONE (Hermite) | STEP
    lockedTangent?: boolean;             // editor metadata
    easingFunction?: IEasingFunction;    // per-key override
}
```

- If a key has both `outTangent` and the next key has `inTangent`, the
  segment uses cubic-Hermite (`Animation.floatInterpolateFunctionWithTangents`,
  `animation.ts:817`).
- `interpolation: STEP` (`animationKey.ts:48`) makes the segment hold the
  start value with no interpolation - useful for boolean-like animations
  or stepped UI ticks.
- Set keys with `animation.setKeys([...])` (`animation.ts:1237`); keys are
  stored sorted, and `Animation` will warn if you set fewer than 2.

## Loop modes

`Animation` exposes loop modes as static constants on the class
(`animation.ts:1411-1430`):

| Constant | Value | Behavior |
| -------- | ----- | -------- |
| `ANIMATIONLOOPMODE_RELATIVE` | 0 | Add the full clip offset per loop (clip is treated as a delta) |
| `ANIMATIONLOOPMODE_CYCLE` | 1 | Default. Snap back to start frame each loop |
| `ANIMATIONLOOPMODE_CONSTANT` | 2 | After the last frame, hold the final value (no loop) |
| `ANIMATIONLOOPMODE_YOYO` | 4 | Forward then reverse continuously (uses a `sin`-shaped curve in `RuntimeAnimation.animate`, `runtimeAnimation.ts:577`) |
| `ANIMATIONLOOPMODE_RELATIVE_FROM_CURRENT` | 5 | Like `RELATIVE` but each new loop starts from the *current* target value, not the original |

Note the values aren't contiguous (`YOYO` is `4`, not `3`).

Per-node override: if the target carries an `animationPropertiesOverride`,
its `loopMode` wins (`runtimeAnimation.ts:488-494`).

## Constructing animations

### Manual

```ts
import { Animation, Vector3 } from "@babylonjs/core";

const slide = new Animation(
    "boxSlide",
    "position",            // walks position.x/y/z via Vector3 lerp
    60,                    // 60 fps
    Animation.ANIMATIONTYPE_VECTOR3,
    Animation.ANIMATIONLOOPMODE_CYCLE
);

slide.setKeys([
    { frame: 0,   value: new Vector3(0, 0, 0) },
    { frame: 30,  value: new Vector3(2, 1, 0) },
    { frame: 60,  value: new Vector3(0, 0, 0) },
]);

box.animations = [slide];
scene.beginAnimation(box, 0, 60, true);
```

### One-shot helper

`Animation.CreateAndStartAnimation()` (`animation.ts:251`) builds + starts
a two-key animation in one call:

```ts
Animation.CreateAndStartAnimation(
    "fade", material, "alpha",
    30,                    // fps
    30,                    // total frames -> 1s
    1, 0,
    Animation.ANIMATIONLOOPMODE_CONSTANT,
    new QuadraticEase(),
    () => console.log("done")
);
```

### Transition helper

`Animation.TransitionTo()` (`animation.ts:562`) ramps the *current* value
of a property toward a target value with a caller-supplied `Animation`
template; useful for camera/UI tweens.

## Ranges (`AnimationRange`)

`animation.createRange(name, from, to)` (`animation.ts:718`) stores named
sub-ranges. Used heavily by `Skeleton` to expose clip names like
`walk`/`idle` baked into the same animation. `scene.beginAnimation(target,
from, to)` accepts the frame integers; `Skeleton.beginAnimation(name)`
looks the range up by name.

## Tangents and the Hermite path

When a key has tangents and the next key also does, the segment uses the
classic Hermite formula `H(t) = (2t^3 - 3t^2 + 1) p0 + (t^3 - 2t^2 + t) m0 +
(-2t^3 + 3t^2) p1 + (t^3 - t^2) m1` - implemented as
`Hermite()` in `math.scalar.functions.ts` and called per data type:

- Float: `floatInterpolateFunctionWithTangents` (`animation.ts:817`)
- Quaternion: `quaternionInterpolateFunctionWithTangents`
  (`animation.ts:841`) - uses Hermite on each component then re-normalizes
- Vector3 / Vector2 / Color3 / Color4: component-wise Hermite

## Make-additive

`Animation.MakeAnimationAdditive(source, options)` (`animation.ts:374`)
rewrites every key value as a delta relative to a reference frame, so the
animation can be added on top of a base pose (see
`blending-and-weight.md`). Typical use: take a "wave" clip on a character,
make it additive relative to frame 0, then play it on top of `Walk`.

## Serialization

`animation.serialize()` (`animation.ts:1289`) and the static
`Animation.Parse(parsedAnimation)` (`animation.ts:1457`) round-trip a
JSON-friendly representation. `ParseFromSnippetAsync(snippetId)`
(`animation.ts:1642`) loads from the Babylon snippet server.

## Caveats

- `targetProperty` must be a string path through *direct* (non-getter) data,
  unless every intermediate node exposes the requested field by name. The
  runtime sets it as `target[path[0]][path[1]]... = value`.
- `enableBlending` on the `Animation` is a per-property flag and only takes
  effect once the `RuntimeAnimation` starts (see `blending-and-weight.md`
  for the actual blend math).
- `AnimationLoopMode.CONSTANT` will stop the animatable after one play; if
  you want the value to hold but the animatable to remain alive, set
  `disposeOnEnd = false` on the `Animatable`.
