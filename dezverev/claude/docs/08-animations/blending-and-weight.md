# Blending, weights, and additive animation

Babylon's animation system supports three independent layers of blending,
which together cover most character-animation needs:

1. **Per-animation blending** (`Animation.enableBlending`) - eases the
   *start* of a clip into whatever value the property currently holds.
2. **Weighted blending across multiple animatables** - normalized linear
   combination of N override animations on the same property.
3. **Additive layering** (`Animatable.isAdditive`) - relative deltas
   layered on top of the weighted result.

All three combine in a single per-frame *late binding* pass.

## Layer 1: per-animation blending (start ramp-in)

When `Animation.enableBlending = true` (or
`Animatable.enableBlending(speed)` is called), the first time
`RuntimeAnimation._setValue()` runs it snapshots the *current* property
value as `_originalBlendValue` and ramps from there toward the animation's
own keyframed value over `1 / blendingSpeed` updates.

The core math (`runtimeAnimation.ts:419-447`):

```ts
if (this._enableBlending && this._blendingFactor <= 1.0) {
    if (!this._originalBlendValue) this._originalBlendValue = current snapshot;

    // Matrix path (uses decompose+lerp when AllowMatrixDecomposeForInterpolation)
    // Quaternion / Vector / Float path: Animation._UniversalLerp(from, to, t)
    this._currentValue = lerp(this._originalBlendValue, currentValue, this._blendingFactor);

    this._blendingFactor += blendingSpeed;
}
```

`_UniversalLerp` (`animation.ts:1435`) dispatches by type:
- `constructor.Lerp(left, right, t)` (Vector/Color/Matrix)
- `constructor.Slerp(left, right, t)` (Quaternion)
- plain `(1-t)*a + t*b` for numbers
- otherwise: returns `right` unchanged (no support)

Use case: smoothly start an idle clip from whatever pose a character is
currently in. `blendingSpeed` defaults to `0.01` (`animation.ts:160`)
giving ~100 frames to converge.

Per-node override: if `target.animationPropertiesOverride` is set, its
`blendingSpeed` wins (`runtimeAnimation.ts:449`); same with `enableBlending`.

## Layer 2: weighted blending across animatables

When multiple `Animatable`s with `weight in [0,1]` target the same
property, every `RuntimeAnimation` registers its contribution into
`target._lateAnimationHolders` via `RegisterTargetForLateAnimationBinding`
(`animatable.core.ts:788`). After all animatables have run, the scene
calls `ProcessLateAnimationBindings` (`animatable.core.ts:682`) which
combines them.

### Float / Vector / Color combination

`animatable.core.ts:706-762`. For each property:

```
total       = sum(weights of override animations)
totalAdd    = sum(weights of additive animations)

if total < 1:
    final = originalValue * (1 - total)        # mix in the un-animated original
else:
    normalizer = total
    final = anims[0].value * (anims[0].weight / normalizer)

for each remaining override anim:
    final += anim.value * (anim.weight / normalizer)

for each additive anim:
    final += anim.value * anim.weight          # additive uses raw weight
```

So when `total >= 1` the result is the *normalized* weighted average; when
`total < 1` the leftover weight goes to the original property value.

### Quaternion combination

`ProcessLateAnimationBindingsForQuaternions` (`animatable.core.ts:665-679`):

```ts
let cumulative = finalValue;
for (const anim of holder.animations) {
    if (anim.weight === 0) continue;
    Quaternion.SlerpToRef(cumulative, anim.currentValue, anim.weight, cumulative);
}
return cumulative;
```

This is iterative slerp - mathematically not the same as a true weighted
average, but stable and order-independent enough in practice when weights
sum to roughly 1.

### Matrix combination

`ProcessLateAnimationBindingsForMatrices` (above): each animation's
contribution is decomposed (when
`Animation.AllowMatrixDecomposeForInterpolation` is on); position and
scale combine linearly with weights; rotation uses the slerp formula
above; result is recomposed.

## Layer 3: additive

An animatable with `isAdditive = true` (constructor param or set later)
has its `RuntimeAnimation` register into a *separate*
`additiveAnimations` list inside the late binding holder
(`animatable.core.ts:806`). The additive contributions are *added* on top
of the weighted override result rather than averaged with it.

Authoring flow:

1. Take a source animation.
2. Convert to additive via
   `Animation.MakeAnimationAdditive(source, { referenceFrame: 0 })`
   (`animation.ts:374`). For each key, the function subtracts the value at
   the reference frame so the clip now describes a *delta*. Quaternions
   become `referenceQuaternion.conjugate() * keyQuaternion`. Matrices are
   decomposed, then position/scale subtracted and rotation conjugated, then
   recomposed.
3. Play the additive clip with `isAdditive = true` (or set
   `group.isAdditive = true`).

Result: layering an `Aim` additive clip on top of `Walk` adds aim-pose
deltas to the walking skeleton without replacing it.

## Putting it together

```ts
// Base: walking, normal weight
const walk = scene.getAnimationGroupByName("Walk")!;
walk.weight = 1;
walk.start(true);

// Crossfade in a turn-left blend
const turnLeft = scene.getAnimationGroupByName("TurnLeft")!;
turnLeft.weight = 0;
turnLeft.start(true);

let t = 0;
scene.onBeforeAnimationsObservable.add(() => {
    t = Math.min(1, t + scene.deltaTime / 300);
    walk.weight     = 1 - t;
    turnLeft.weight = t;
});

// Additive aim overlay (independent of crossfade)
const aim = scene.getAnimationGroupByName("AimUp")!;
aim.isAdditive = true;
aim.weight     = 1;
aim.start(true);
```

## Per-bone blending via masks

There's no per-bone *weight*, but you can simulate it with two
`AnimationGroup`s sharing the same skeleton, each with an
`AnimationGroupMask` filtering to disjoint bone-name sets - one for the
upper body, one for the lower body. See the masking example in
`animation-group.md`.

## `enableBlending` ergonomics

- Set it on the source `Animation` if you build animations by hand.
- For a glTF clip, set it on the parent `AnimationGroup.enableBlending`
  (`animationGroup.ts:402`) - this propagates to every child animation in
  the group.
- For per-node defaults, set the node's
  `animationPropertiesOverride.enableBlending = true` (covered in
  `animation-properties-override.md`).

## Math summary

```
For a property p targeted by N override animations with weights w_i (sum = W)
and M additive animations with weights a_j:

base = (W >= 1) ? (sum_i (v_i * w_i / W))     // normalized weighted average
                : (p_original * (1 - W)) + sum_i (v_i * w_i)   // mix with original

result = base + sum_j (delta_j * a_j)

Then per-animation start-blend re-maps v_i = lerp(p_at_start, v_i_keyframe, blendingFactor)
during the ramp-in window.
```

## Caveats

- Setting `weight = -1` *removes* the animatable from the weighted pool;
  the property is written directly (see the `weight !== -1.0` branch in
  `runtimeAnimation.ts:465`).
- The original value snapshot for the weighted formula is captured at the
  *time the runtime animation first runs* per property; if you swap clips
  mid-flight that snapshot can be stale. The cleanest pattern is to
  cross-fade with weights summing to 1, then stop the outgoing group.
- Additive only works correctly if the additive clip was prepared via
  `MakeAnimationAdditive`. Marking an arbitrary clip `isAdditive = true`
  just adds its raw keyframe values, which is almost never what you want.
- For matrices, the decompose-lerp path is slower but visibly better
  during large rotations; turn off only if profiling demands it.
