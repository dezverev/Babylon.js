# `AnimationPropertiesOverride`

A tiny config object
(`packages/dev/core/src/Animations/animationPropertiesOverride.ts:6`)
that lets a *node* override animation behavior for every animation that
targets it - without having to mutate each `Animation` instance.

## Definition

```ts
class AnimationPropertiesOverride {
    public enableBlending = false;
    public blendingSpeed = 0.01;
    public loopMode = Animation.ANIMATIONLOOPMODE_CYCLE;
}
```

That's the whole class. Three fields, no methods.

## How it's read

The runtime asks the *target node*, not the animation, for these
settings. Inside `RuntimeAnimation`:

- `_setValue()` reads `target.animationPropertiesOverride.blendingSpeed`
  if present (`runtimeAnimation.ts:449`), falling back to
  `Animation.blendingSpeed`.
- `_getCorrectLoopMode()` returns
  `target.animationPropertiesOverride.loopMode` when set
  (`runtimeAnimation.ts:488-494`), falling back to
  `Animation.loopMode`.
- `enableBlending` flips per-runtime-animation blending the same way.

This means override fields are *read every frame* - changes to a node's
override take effect on the next animation step.

## Scope and lookup

Every `Node` exposes `animationPropertiesOverride` as a getter with a
fallback (`packages/dev/core/src/node.ts:320-334`):

```ts
private _animationPropertiesOverride: Nullable<AnimationPropertiesOverride> = null;

public get animationPropertiesOverride(): Nullable<AnimationPropertiesOverride> {
    if (!this._animationPropertiesOverride) {
        return this._scene.animationPropertiesOverride;  // scene-level fallback
    }
    return this._animationPropertiesOverride;
}
```

So the resolution order for any node is:

1. Node-level `_animationPropertiesOverride` (if non-null).
2. Scene-level `scene.animationPropertiesOverride` (if non-null).
3. The animation's own per-instance settings.

`Skeleton` and `Bone` have their own `animationPropertiesOverride`
properties as well, so you can configure character animation defaults at
the skeleton level.

## Use cases

### Project-wide blending defaults

```ts
import { AnimationPropertiesOverride } from "@babylonjs/core";

const opts = new AnimationPropertiesOverride();
opts.enableBlending = true;
opts.blendingSpeed = 0.05;     // ~20 frames to reach the target
opts.loopMode = Animation.ANIMATIONLOOPMODE_CYCLE;

scene.animationPropertiesOverride = opts;
```

Every animation in the scene now starts with a smooth blend ramp. New
clips loaded after this point inherit the behavior with no per-animation
tweaks.

### Per-character cross-fade speed

```ts
heroMesh.animationPropertiesOverride = new AnimationPropertiesOverride();
heroMesh.animationPropertiesOverride.enableBlending = true;
heroMesh.animationPropertiesOverride.blendingSpeed = 0.1;
```

### Skeleton-level override

```ts
mesh.skeleton.animationPropertiesOverride = new AnimationPropertiesOverride();
mesh.skeleton.animationPropertiesOverride.enableBlending = true;
mesh.skeleton.animationPropertiesOverride.blendingSpeed = 0.08;
```

This affects every animation that targets the skeleton's bones - typically
the most useful place to set it for character clips.

## Interaction with `AnimationGroup`

If the override sets `enableBlending = true`, you get *start ramp-in*
blending on every play. The override does **not** itself control
*weighted* blending across multiple animatables - for that you set
`Animatable.weight` / `AnimationGroup.weight`. See `blending-and-weight.md`.

`AnimationGroup.enableBlending` / `blendingSpeed`
(`animationGroup.ts:402,424`) push values into each child `Animation`. If
the *node* also has an override, the override's `blendingSpeed` wins at
runtime because `RuntimeAnimation._setValue()` reads the override first.

## Caveats

- Setting `animationPropertiesOverride = null` falls back to the scene's
  setting, not "no override". Use a fresh instance with default fields if
  you want to *opt out* explicitly.
- `loopMode` here only takes effect on already-running animations via the
  per-frame loop check inside `RuntimeAnimation`; for a brand-new
  animation start, `scene.beginAnimation(..., loop)` and the animation's
  own `loopMode` still drive the initial setup.
- Changes are read live - it's fine to flip `enableBlending` on/off
  between clips at runtime.
