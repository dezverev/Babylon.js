# Animation events

`AnimationEvent` (`packages/dev/core/src/Animations/animationEvent.ts:4`)
attaches a callback to a specific frame of an `Animation`. When the
runtime animation crosses that frame, the callback fires.

## Signature

```ts
class AnimationEvent {
    constructor(
        public frame: number,
        public action: (currentFrame: number) => void,
        public onlyOnce?: boolean
    );
    public isDone: boolean = false;
}
```

`onlyOnce`: when `true`, the event marks itself as `isDone = true` after
first fire and never replays - useful for one-shot SFX. When `false`
(default), the event re-fires every loop.

## Attaching

Events are attached to an `Animation`, not an `Animatable`:

```ts
animation.addEvent(event);     // animation.ts:686, keeps events sorted by frame
animation.removeEvents(frame); // animation.ts:695
animation.getEvents();         // animation.ts:708
```

## How events fire

Inside `RuntimeAnimation.animate()` the runtime walks the event list (now
sorted) and, for each event whose `frame` falls in `[previousFrame,
currentFrame]` and `isDone === false`, calls `event.action(currentFrame)`
and (if `onlyOnce`) marks it done.

`goToFrame()` (`runtimeAnimation.ts:501`) resets events: every event with
`onlyOnce !== true` has `isDone` recomputed based on whether its frame is
before or after the jump target, so scrubbing backwards re-arms them.

## Example: footstep sounds

```ts
import { AnimationEvent } from "@babylonjs/core";

const walk = scene.getAnimationGroupByName("Walk");
const hipAnim = walk!.targetedAnimations
    .find(t => t.target.name === "Hips" && t.animation.targetProperty === "position")!
    .animation;

const stepSound = new Sound("step", "step.wav", scene);

hipAnim.addEvent(new AnimationEvent(12, () => stepSound.play()));
hipAnim.addEvent(new AnimationEvent(36, () => stepSound.play()));
```

## Example: one-shot trigger

```ts
animation.addEvent(new AnimationEvent(
    30,
    (currentFrame) => {
        console.log(`triggered at frame ${currentFrame}`);
        unlockDoor();
    },
    true   // onlyOnce
));
```

## Cloning behavior

`AnimationEvent._clone()` (`animationEvent.ts:26`) is used when an
animation is cloned. Each clone gets its own `isDone` flag, so the same
underlying event can be safely shared between cloned animations.

## Cross-cutting alternatives

Animation events are local to one animation. For "fires when any of these
clips ends" semantics, prefer:

- `Animatable.onAnimationEndObservable` (`animatable.core.ts:50`)
- `AnimationGroup.onAnimationEndObservable`
  (`animationGroup.ts:110`) - fires per `TargetedAnimation`
- `AnimationGroup.onAnimationGroupEndObservable`
  (`animationGroup.ts:125`) - fires once when every child has ended

## Caveats

- Events only fire when the *runtime* animation crosses the frame; if the
  animation is paused exactly *on* the event frame, the event has already
  fired (or hasn't yet, depending on direction).
- When `speedRatio` is reversed (negative), an event still fires when the
  current frame crosses the event frame regardless of direction.
- At a loop boundary, an event at the very last frame may not fire on the
  final iteration; if you need a "clip end" hook prefer
  `onAnimationEndObservable`.
- Adding an event to an `Animation` that's currently running affects all
  active `RuntimeAnimation` instances of that `Animation`.
