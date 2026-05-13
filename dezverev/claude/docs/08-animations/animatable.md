# `Animatable` runtime

An `Animatable`
(`packages/dev/core/src/Animations/animatable.core.ts:14`) is the
*running* instance of one-or-more animations against a single target. Each
`Animation` you pass becomes a `RuntimeAnimation` owned by the animatable
(`animatable.core.ts:201`).

## Creation paths

There are three entry points; all return an `Animatable` (or array of
animatables for hierarchy variants):

### `scene.beginAnimation(target, from, to, loop?, ...)`

Looks at `target.animations: Animation[]` and starts every animation it
finds. Use when you've stored animations directly on a node (or when the
target is a `Skeleton` whose animations are baked-in clips).

```ts
mesh.animations = [slide, fade];
const a = scene.beginAnimation(mesh, 0, 60, true);
```

Signature: `animatable.ts:65`.

### `scene.beginDirectAnimation(target, animations, from, to, loop?, ...)`

Uses an explicit `Animation[]` and ignores `target.animations`. This is
what `AnimationGroup.start()` calls under the hood (`animationGroup.ts:681`).

Signature: `animatable.ts:125`.

### `scene.beginWeightedAnimation(target, from, to, weight, ...)`

Convenience for `beginAnimation` + setting `animatable.weight = weight`.

Signature: `animatable.ts:34`.

### Hierarchy variants

`beginHierarchyAnimation` (`animatable.ts:95`) and
`beginDirectHierarchyAnimation` (`animatable.ts:151`) recurse over a
node's descendants and start animatables on each child with `animations`
set. The `directDescendantsOnly` flag toggles immediate vs deep recursion.

## Constructor (manual)

```ts
new Animatable(
    scene: Scene,
    target: any,
    fromFrame = 0,
    toFrame = 100,
    loopAnimation = false,
    speedRatio = 1.0,
    onAnimationEnd?: Nullable<() => void>,
    animations?: Animation[],
    onAnimationLoop?: Nullable<() => void>,
    isAdditive = false,
    playOrder = 0
)
```

Source: `animatable.core.ts:136`. The constructor pushes `this` onto
`scene._activeAnimatables`. You rarely need to call this directly - the
`scene.begin*` helpers do.

## Key properties

| Property | File:line | Notes |
| -------- | --------- | ----- |
| `target` | `animatable.core.ts:139` | The object being animated |
| `fromFrame` / `toFrame` | `animatable.core.ts:141,143` | Mutable; setters propagate |
| `loopAnimation` | `animatable.core.ts:145` | |
| `speedRatio` (get/set) | `animatable.core.ts:97-113` | Setter re-syncs frame to avoid jump |
| `weight` (get/set) | `animatable.core.ts:79-92` | `-1` means "no weight"; otherwise clamped to `[0,1]` |
| `isAdditive` | `animatable.core.ts:153` | Late-binding then *adds* this contribution |
| `playOrder` | `animatable.core.ts:155` | Sort key; lower runs first (see `scene.sortActiveAnimatables()`) |
| `disposeOnEnd` | `animatable.core.ts:40` | If true, removed from `_activeAnimatables` on end |
| `masterFrame` (get) | `animatable.core.ts:68` | Current frame of first runtime animation |
| `elapsedTime` (get) | `animatable.core.ts:118` | Milliseconds since `_localDelayOffset` |
| `syncRoot` (get) | `animatable.core.ts:60` | Set via `syncWith()` |

Observables: `onAnimationEndObservable` (`animatable.core.ts:50`),
`onAnimationLoopObservable` (`animatable.core.ts:55`).

## Methods

```ts
syncWith(root: Nullable<Animatable>): this        // animatable.core.ts:173
getAnimations(): RuntimeAnimation[]               // animatable.core.ts:192
appendAnimations(target: any, animations: Animation[]): void  // animatable.core.ts:201
getAnimationByTargetProperty(property: string): Nullable<Animation>            // animatable.core.ts:222
getRuntimeAnimationByTargetProperty(property: string): Nullable<RuntimeAnimation>  // animatable.core.ts:239
reset(): void                                     // animatable.core.ts:254
enableBlending(blendingSpeed: number): void       // animatable.core.ts:270
disableBlending(): void                           // animatable.core.ts:283
goToFrame(frame: number, useWeight = false): void // animatable.core.ts:296
pause(): void                                     // animatable.core.ts:323
restart(): void                                   // animatable.core.ts:333
stop(animationName?, targetMask?, useGlobalSplice?, skipOnAnimationEnd?): void // animatable.core.ts:352
waitAsync(): Promise<Animatable>                  // animatable.core.ts:407
```

### `pause()` / `restart()` semantics

`pause()` (`animatable.core.ts:323`) sets `_paused = true`; the next
`_animate()` records `_pausedDelay` so when `restart()`
(`animatable.core.ts:333`) is called, the delta resumes seamlessly
without rewinding.

### `stop()` selectivity

`stop()` (`animatable.core.ts:352`) can target either:

- a single animation by `animationName` (its `Animation.name`), or
- a predicate over targets (`targetMask`).

Passing neither stops everything on the animatable and removes it from
`scene._activeAnimatables`. The `skipOnAnimationEnd` flag suppresses
`onAnimationEnd` callbacks - useful when `AnimationGroup.stop()` is
tearing down children synchronously.

### `syncWith()`

`a.syncWith(b)` (`animatable.core.ts:173`) makes `a` consume the same
normalized time progression as `b`. Use this for blending pairs of clips
of different lengths: pick one as the master, sync the rest. The function
also re-positions `a` to be processed *after* `b` in
`scene._activeAnimatables`. Pass `null` to unlink.

## `weightedSpeed` / weighted playback

There's no `weightedSpeed` field - what people often call "weighted speed"
is the combination of two animatables targeting the same property with
weights that sum to 1, both running at independent `speedRatio`. The late
binding pass (see `blending-and-weight.md`) blends them per frame using
those weights.

## Examples

### Fade out and dispose

```ts
const fade = new Animation("fade", "visibility", 30,
    Animation.ANIMATIONTYPE_FLOAT, Animation.ANIMATIONLOOPMODE_CONSTANT);
fade.setKeys([{ frame: 0, value: 1 }, { frame: 30, value: 0 }]);

const a = scene.beginDirectAnimation(mesh, [fade], 0, 30, false, 1, () => {
    mesh.dispose();
});
```

### Promise-based wait

```ts
const a = scene.beginAnimation(camera, 0, 60, false);
await a.waitAsync();
console.log("done");
```

### Scrubbing (timeline scrubber UI)

```ts
const a = scene.beginAnimation(mesh, 0, 60, false);
a.pause();

slider.onValueChanged((frame) => a.goToFrame(frame));
```

### Stop only one animation on a target

```ts
// Two animations on the same mesh; stop only "fade"
const a = scene.beginAnimation(mesh, 0, 60, false);
a.stop("fade");
```

## Lookup helpers

```ts
scene.getAnimatableByTarget(target): Nullable<Animatable>      // animatable.ts:169
scene.getAllAnimatablesByTarget(target): Animatable[]          // animatable.ts:176
scene.stopAllAnimations(): void                                // animatable.ts:181
```

## Caveats

- `Animatable.target` is `any` because animation targets can be meshes,
  bones, materials, transform nodes, morph targets, plain objects, etc. Be
  cautious typing it.
- `weight` only takes effect once you start running *more than one*
  animatable against the same property; a single-source `weight=0.5`
  blends against the *current* property value, which can be surprising.
- `stop(animationName)` matches `Animation.name`, not the
  `Animatable`'s name (the class has no public name).
- `playOrder` only triggers a re-sort when set via the `AnimationGroup`
  property or `scene.sortActiveAnimatables()` is explicitly called.
