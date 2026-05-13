# Animations Subsystem

The Animations subsystem of Babylon.js drives property changes over time. It
covers keyframe animation, scrubbing, blending, easing, retargeting, and
runtime bone constraints (IK and look). Vertex-baked animation has its own
page in the meshes docs.

## Mental model

```
                 (definition)                    (instance / runtime)
 Animation  ----addTargetedAnimation----> AnimationGroup
     |                                      |
     |  beginAnimation / beginDirectAnimation
     v                                      v
 RuntimeAnimation  <----- Animatable -----> Scene._activeAnimatables
        ^                                          |
        |                       scene._animate()  (per frame)
        +------- writes -------> target[property]  (or late binding when weighted)
```

A single `Animation` is a static, reusable definition: a property path, a
data type, and a list of keyframes. To play it, the scene wraps it in an
`Animatable` containing one `RuntimeAnimation` per `Animation`; the runtime
animation does interpolation, looping, and value commit. An
`AnimationGroup` is a higher-level coordinator: it owns N
`TargetedAnimation` (animation + target) pairs and starts/stops them as a
unit.

Every frame `Scene._animate()` advances every active `Animatable`. Each
`RuntimeAnimation` either writes its computed value directly to the target
property, or - when weights or additive blending are involved - registers
into `target._lateAnimationHolders`. After all animatables have run, the
scene calls a late-binding pass that combines weighted contributions per
property and commits the result (see `blending-and-weight.md`).

## Key classes

| Class | File:line | Role |
| ----- | --------- | ---- |
| `Animation` | `packages/dev/core/src/Animations/animation.ts:98` | Definition: keys + target property |
| `IAnimationKey` | `packages/dev/core/src/Animations/animationKey.ts:6` | Frame + value + optional tangents |
| `AnimationEvent` | `packages/dev/core/src/Animations/animationEvent.ts:4` | Callback at a specific frame |
| `AnimationRange` | `packages/dev/core/src/Animations/animationRange.ts:4` | Named [from,to] sub-range |
| `Animatable` | `packages/dev/core/src/Animations/animatable.core.ts:14` | Running instance of a set of animations |
| `RuntimeAnimation` | `packages/dev/core/src/Animations/runtimeAnimation.ts:21` | Per-animation runtime, holds blending state |
| `AnimationGroup` | `packages/dev/core/src/Animations/animationGroup.ts:80` | Coordinated group, used for glTF clips |
| `TargetedAnimation` | `packages/dev/core/src/Animations/animationGroup.ts:19` | `{animation, target}` pair |
| `AnimationGroupMask` | `packages/dev/core/src/Animations/animationGroupMask.ts:20` | Include/exclude list of target names |
| `AnimationPropertiesOverride` | `packages/dev/core/src/Animations/animationPropertiesOverride.ts:6` | Per-node defaults for blending/loop |
| `EasingFunction` (base) | `packages/dev/core/src/Animations/easing.ts:24` | Easing-mode dispatch + concrete easings |
| `BoneIKController` | `packages/dev/core/src/Bones/boneIKController.ts:12` | Two-bone IK with pole target |
| `BoneLookController` | `packages/dev/core/src/Bones/boneLookController.ts:12` | Aim a bone at a point with yaw/pitch limits |
| `AnimatorAvatar` | `packages/dev/core/src/Animations/animatorAvatar.ts:115` | Retargeting source-animation-group -> avatar |

## Animatable vs AnimationGroup

Two distinct entry points exist; pick based on use case:

- **`Animatable` (low-level)**: created by `scene.beginAnimation()`,
  `scene.beginDirectAnimation()`, or by an `AnimationGroup`. One target
  object, N animations on it (one per animated property). Manage manually
  when you build animations procedurally (e.g. for a camera flyby or a
  property tween from code).
- **`AnimationGroup` (clip-level)**: created by loaders (glTF, .babylon) or
  manually with `addTargetedAnimation(animation, target)`. Each child has
  its own target, but they all start/stop/pause/loop together. This is the
  natural unit for character clips (`Idle`, `Walk`, `Run`).

An `AnimationGroup.start()` internally calls `scene.beginDirectAnimation()`
on each `TargetedAnimation` (see `animationGroup.ts:681`); the group keeps
a reference to each resulting `Animatable` for control.

## Easing model

Every `Animation` may carry an optional `IEasingFunction`. Interpolation
math (linear lerp, slerp, Hermite tangents) is computed first into a
normalized gradient `t in [0,1]`; that gradient is then re-mapped by
`easingFunction.ease(t)` before being used for the actual value lerp. The
base `EasingFunction` class supports three modes
(`EASINGMODE_EASEIN`/`EASEOUT`/`EASEINOUT`) and delegates the curve to
`easeInCore(t)` in subclasses (`Bounce`, `Elastic`, `Bezier`, etc.). See
`easing.md` for the full catalog.

## Where to start

- New to animation: `animation-class.md` -> `animatable.md` -> `easing.md`
- Working with glTF clips: `animation-group.md` -> `blending-and-weight.md`
- Cross-fades / locomotion blends: `blending-and-weight.md`
- Reusing one clip on different skeletons: `retargeting-and-animator-avatar.md`
- Adding constraints (foot IK, head look): `bones-ik-and-look.md`
- Triggering callbacks: `events.md`
- Configuring node-level defaults: `animation-properties-override.md`
- Tuning: `performance-tips.md`
