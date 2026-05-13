# `AnimationGroup`

`AnimationGroup`
(`packages/dev/core/src/Animations/animationGroup.ts:80`) is the
clip-level abstraction. It owns a collection of
`TargetedAnimation = { animation, target }` pairs
(`animationGroup.ts:19`) and starts/stops/pauses them as one unit.

This is what glTF loaders produce per clip. A loaded character commonly
exposes `scene.animationGroups = [Idle, Walk, Run, Wave, ...]`.

## Constructor and lifecycle

```ts
new AnimationGroup(name: string, scene?: Scene, weight = -1, playOrder = 0)
```

Source: `animationGroup.ts:525`. The group registers itself on the scene
(`scene.addAnimationGroup(this)`).

Add children with:

```ts
public addTargetedAnimation(animation: Animation, target: any): TargetedAnimation
```

`animationGroup.ts:546`. Side effects:

- Updates `this._from` / `this._to` so the group spans every child.
- If `enableBlending` / `blendingSpeed` are set on the group, pushes them
  down to the new child animation.
- Schedules a `_shouldStart = true` so a stale `play()` re-creates
  animatables.

Remove with `removeTargetedAnimation(animation)` (`animationGroup.ts:578`).
Tear down the whole group with `dispose()` (`animationGroup.ts:901`) -
this stops playback and unregisters from the scene.

## Playback

| Method | File:line | Notes |
| ------ | --------- | ----- |
| `start(loop?, speedRatio?, from?, to?, isAdditive?)` | `animationGroup.ts:668` | Starts each child via `scene.beginDirectAnimation()` |
| `play(loop?)` | `animationGroup.ts:744` | Restarts paused, otherwise calls `start()` |
| `pause()` | `animationGroup.ts:721` | Calls `Animatable.pause()` on every child |
| `restart()` | `animationGroup.ts:783` | Resumes from paused |
| `reset()` | `animationGroup.ts:763` | Reset frames to start without stopping |
| `stop(skipOnAnimationEnd?)` | `animationGroup.ts:807` | Stops every child, fires `onAnimationGroupEndObservable` |
| `goToFrame(frame, useWeight?)` | `animationGroup.ts:877` | Scrub all children to `frame` |
| `getCurrentFrame()` | `animationGroup.ts:894` | First child's `masterFrame` |

Speed is shared: `speedRatio` (`animationGroup.ts:278`) propagates to all
animatables on assignment. Same for `loopAnimation`
(`animationGroup.ts:301`) and `isAdditive` (`animationGroup.ts:321`).

## Observables

`AnimationGroup` raises 6 `Observable`s (`animationGroup.ts:110-135`):

```ts
onAnimationEndObservable:        Observable<TargetedAnimation>
onAnimationLoopObservable:       Observable<TargetedAnimation>
onAnimationGroupLoopObservable:  Observable<AnimationGroup>
onAnimationGroupEndObservable:   Observable<AnimationGroup>
onAnimationGroupPauseObservable: Observable<AnimationGroup>
onAnimationGroupPlayObservable:  Observable<AnimationGroup>
```

The per-`TargetedAnimation` ones fire whenever any child ends/loops; the
`Group` variants fire once every child has done so (counted via
`_animationLoopCount` / `_numActiveAnimatables` in
`animationGroup.ts:640-657, 927-942`).

## Blending and weights

Three group-level controls:

- `weight` (`animationGroup.ts:341`, default `-1` = "no weight"). Setting
  this calls `setWeightForAllAnimatables()`, which pushes the value onto
  every `Animatable.weight`. Weights in `[0,1]` participate in the late
  binding pass (see `blending-and-weight.md`).
- `enableBlending` (`animationGroup.ts:402`) - nullable boolean. When set
  to non-null, propagates to every child `Animation.enableBlending`. `null`
  means "let each animation use its own setting".
- `blendingSpeed` (`animationGroup.ts:424`) - same propagation pattern.
- `isAdditive` (`animationGroup.ts:321`) toggles whether the group's
  animatables are treated as additive (added on top) versus override.

### Cross-fade pattern (simple version)

```ts
// Fade from idle to walk over 0.3s
idle.weight = 1; idle.start(true);
walk.weight = 0; walk.start(true);

let t = 0; const dur = 0.3;
scene.onBeforeAnimationsObservable.add(() => {
    t = Math.min(1, t + scene.deltaTime / 1000 / dur);
    walk.weight = t;
    idle.weight = 1 - t;
    if (t === 1) idle.stop();
});
```

Note: when weights are summed across animations targeting the same
property, the late binding pass normalizes by total weight; the cleanest
approach is to keep `idleWeight + walkWeight = 1`.

## Masking (`AnimationGroupMask`)

Filters which targets *inside* a group actually play.

```ts
class AnimationGroupMask {
    constructor(
        names?: string[],
        public mode: AnimationGroupMaskMode = AnimationGroupMaskMode.Include
    );
    public addTargetName(name: string | string[]): void;
    public removeTargetName(name: string | string[]): void;
    public hasTarget(name: string): boolean;
    public retainsTarget(name: string): boolean;
    public disabled: boolean;
}
```

Source: `animationGroupMask.ts:20`. Modes:

- `Include`: only listed target names play.
- `Exclude`: listed names are skipped; everything else plays.

Apply with `group.mask = new AnimationGroupMask(["Spine", "Head"])`. The
setter (`animationGroup.ts:151`) immediately calls `syncWithMask()`
(`animationGroup.ts:166`) to pause/restart already-running animatables
according to the new mask. If you no longer need the masked-out animations
at all, call `removeUnmaskedAnimations()` (`animationGroup.ts:194`) to
drop them entirely and reclaim memory.

### Upper-body-only override pattern

```ts
// Play walk on the legs and a wave on the upper body simultaneously.
const upperBoneNames = ["Spine", "Spine1", "Spine2", "LeftArm",
    "LeftForeArm", "LeftHand", "RightArm", "RightForeArm", "RightHand", "Head"];

walk.mask = new AnimationGroupMask(upperBoneNames, AnimationGroupMaskMode.Exclude);
wave.mask = new AnimationGroupMask(upperBoneNames, AnimationGroupMaskMode.Include);

walk.start(true);
wave.start(true);
```

## Synchronization

`group.syncAllAnimationsWith(rootAnimatable)` (`animationGroup.ts:862`)
makes every child `Animatable.syncWith(root)`. Useful when blending two
clips of *different* lengths: pick one as the master so their normalized
playback positions stay aligned. Pass `null` to break the link.

## Normalize / merge / clone

- `normalize(beginFrame?, endFrame?)` (`animationGroup.ts:594`) pads every
  child animation with constant edge keys so they all share the same
  `[from, to]`. Needed before merging or for clean cross-fades.
- `AnimationGroup.MergeAnimationGroups(groups[], disposeSource?, normalize?, weight?)`
  (`animationGroup.ts:467`) concatenates the children of N groups into one
  new group. With `normalize=true` it auto-normalizes them first.
- `clone(newName, targetConverter?, cloneAnimations?, cloneAnimationKeys?)`
  (`animationGroup.ts:952`) duplicates a group, optionally remapping
  targets - this is what `AnimatorAvatar.retargetAnimationGroup()` uses to
  produce a target-specific copy.

## Additive groups

`AnimationGroup.MakeAnimationAdditive(group, options)` (not on the snippet
above - see `animationGroup.ts` and `IMakeAnimationGroupAdditiveOptions`,
`animationGroup.ts:66`) calls `Animation.MakeAnimationAdditive` on every
child. The resulting clip should be layered on top of an override clip via
`group.isAdditive = true`.

## Loader integration

GLTF loader populates `scene.animationGroups`. To play a clip by name:

```ts
const walk = scene.getAnimationGroupByName("Walk");
walk?.start(true);
```

## Caveats

- A group must have at least one `TargetedAnimation` before `start()` -
  otherwise `start()` early-returns (`animationGroup.ts:669`).
- `_from` / `_to` are computed lazily as children are added; if you set
  `from` / `to` manually on the group, the setters propagate to every
  active animatable's `fromFrame` / `toFrame`.
- `setWeightForAllAnimatables(w)` only affects *currently running*
  animatables. To set a "starting" weight before start, set
  `group.weight = w` (the setter, `animationGroup.ts:345`).
- Stopping a group does not dispose its animations; you can `start()` it
  again with the same data.
