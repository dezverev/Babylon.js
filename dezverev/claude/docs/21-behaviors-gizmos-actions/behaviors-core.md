# Behaviors Core — `Behavior<T>` and the host contract

## The interface

```ts
// packages/dev/core/src/Behaviors/behavior.ts:7
export interface Behavior<T> {
    /** gets or sets behavior's name */
    name: string;
    /** Function called when the behavior needs to be initialized (before attaching it to a target) */
    init(): void;
    /** Called when the behavior is attached to a target */
    attach(target: T): void;
    /** Called when the behavior is detached from its target */
    detach(): void;
    /** Gets the current attached target */
    attachedNode: Nullable<T>;
}
```

The type parameter `T` is the kind of host the behavior expects: `ArcRotateCamera`, `AbstractMesh`, `Mesh`, or `TransformNode` in practice. A behavior is single-host: the same instance cannot be attached to two hosts at once — call `detach()` first.

## The host contract

Every host implements `IBehaviorAware<T>`:

```ts
// packages/dev/core/src/Behaviors/behavior.ts:33
export interface IBehaviorAware<T> {
    addBehavior(behavior: Behavior<T>): T;
    removeBehavior(behavior: Behavior<T>): T;
    getBehaviorByName(name: string): Nullable<Behavior<T>>;
}
```

The actual implementation is on `Node` (the common base of cameras, meshes and transform nodes):

- `addBehavior(behavior, attachImmediately?)` — calls `behavior.init()`, then either calls `behavior.attach(this)` synchronously or defers it until the scene is ready (when `_scene._isReady === false` and `attachImmediately` is not set).
- `removeBehavior(behavior)` — calls `behavior.detach()` and removes it from `Node.behaviors[]`.
- `getBehaviorByName(name)` — linear search by `behavior.name`.

### Lifecycle order

1. **Construction** — `new SomeBehavior(options)`. Constructors should only set defaults; they must not touch the scene.
2. **`init()`** — called once by `Node.addBehavior` before attach. Many built-in behaviors implement `init` as a no-op (`AutoRotationBehavior.init()` at `autoRotationBehavior.ts:114`); use it to allocate scene-independent state.
3. **`attach(target)`** — wire up observers (`scene.onPointerObservable`, `scene.onBeforeRenderObservable`, `camera.onAfterCheckInputsObservable`, …). Store the target reference, because that is what `attachedNode` returns.
4. **`detach()`** — `scene.onXxx.remove(this._observer)` for every observer added during attach; null out `attachedNode`. Forgetting to remove observers is the most common memory/leak bug when writing custom behaviors.
5. **Disposal** — when the host node is disposed, Babylon does **not** automatically call `detach()` on attached behaviors. If you rely on side effects in `detach()`, listen to `node.onDisposeObservable` yourself.

### Re-attachment

To move a behavior from camera A to camera B:

```ts
cameraA.removeBehavior(behavior);   // calls detach()
cameraB.addBehavior(behavior);      // re-runs init() then attach(cameraB)
```

Built-in behaviors are designed to survive this. Custom ones must make `init()` idempotent.

## Naming convention

`name` is a public string property used by `getBehaviorByName`. Babylon's built-ins return constants:

| Class | `name` |
|-------|--------|
| `AutoRotationBehavior` | `"AutoRotation"` |
| `BouncingBehavior` | `"Bouncing"` |
| `FramingBehavior` | `"Framing"` |
| `PointerDragBehavior` | `"PointerDrag"` |
| `SixDofDragBehavior` | `"SixDofDrag"` |
| `MultiPointerScaleBehavior` | `"MultiPointerScale"` |
| `AttachToBoxBehavior` | `"AttachToBoxBehavior"` |
| `SurfaceMagnetismBehavior` | `"SurfaceMagnetism"` |
| `FadeInOutBehavior` | `"FadeInOut"` |
| `FollowBehavior` | `"Follow"` |
| `HandConstraintBehavior` | `"HandConstraint"` |

Use them for late lookup: `mesh.getBehaviorByName("PointerDrag") as PointerDragBehavior`.

## Minimal custom behavior

```ts
import { Behavior } from "@babylonjs/core/Behaviors/behavior";
import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Observer } from "@babylonjs/core/Misc/observable";
import { Scene } from "@babylonjs/core/scene";
import { Nullable } from "@babylonjs/core/types";

export class PulsateBehavior implements Behavior<AbstractMesh> {
    public name = "Pulsate";
    private _node: Nullable<AbstractMesh> = null;
    private _obs: Nullable<Observer<Scene>> = null;
    private _t = 0;

    public init(): void {
        this._t = 0;
    }

    public attach(target: AbstractMesh): void {
        this._node = target;
        this._obs = target.getScene().onBeforeRenderObservable.add(() => {
            this._t += target.getScene().getEngine().getDeltaTime() / 1000;
            if (this._node) {
                this._node.scaling.setAll(1 + 0.1 * Math.sin(this._t * 4));
            }
        });
    }

    public detach(): void {
        if (this._node && this._obs) {
            this._node.getScene().onBeforeRenderObservable.remove(this._obs);
        }
        this._node = null;
        this._obs = null;
    }

    public get attachedNode() {
        return this._node;
    }
}
```

Usage:

```ts
const pulsate = new PulsateBehavior();
sphere.addBehavior(pulsate);
// ...later
sphere.removeBehavior(pulsate);
```

## Inspecting attached behaviors

`Node.behaviors` is the public array of attached `Behavior<Node>` instances. Iterating it is the cheapest way to debug what is wired up on a node.
