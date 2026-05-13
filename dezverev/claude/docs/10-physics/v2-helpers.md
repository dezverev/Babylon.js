# PhysicsHelper (V2 and V1)

`packages/dev/core/src/Physics/physicsHelper.ts:73` provides high-level "physics special effects" that apply to all bodies/impostors in a scene. It works against both V1 and V2 engines transparently.

```ts
class PhysicsHelper {
    constructor(scene: Scene);              // line 82

    applyRadialExplosionImpulse(origin, radiusOrOpts, strength?, falloff?): Nullable<PhysicsRadialExplosionEvent>; // 100
    applyRadialExplosionForce  (origin, radiusOrOpts, strength?, falloff?): Nullable<PhysicsRadialExplosionEvent>; // 171
    gravitationalField         (origin, radiusOrOpts, strength?, falloff?): Nullable<PhysicsGravitationalFieldEvent>; // 270
    updraft                    (origin, radiusOrOpts, strength?, height?, mode?): Nullable<PhysicsUpdraftEvent>;     // 313
    vortex                     (origin, radiusOrOpts, strength?, height?):       Nullable<PhysicsVortexEvent>;       // 358
}
```

## Effects in detail

### Radial explosion

```ts
import { PhysicsHelper, PhysicsRadialImpulseFalloff } from "@babylonjs/core/Physics/physicsHelper";

const helper = new PhysicsHelper(scene);
helper.applyRadialExplosionImpulse(
    new Vector3(0, 0, 0),   // origin
    10,                      // radius
    100,                     // strength
    PhysicsRadialImpulseFalloff.Linear,
);
```

- **`applyRadialExplosionImpulse`** — one-shot impulse, fire-and-forget.
- **`applyRadialExplosionForce`** — same direction, but applies a force (use repeatedly each frame for sustained pressure).

`falloff`:
- `Constant` — full strength regardless of distance (up to radius).
- `Linear` — strength scales `1 - dist/radius`.

Internally each affected body is found by ray-checking from the origin to the body's center (`HelperTools.GetContactPointToRef`, line 22) — V2 skips the raycast and uses the body center directly for perf.

Static bodies (mass=0 or `STATIC` motion) are skipped (`HasAppliedForces` check, line 45).

### Gravitational field

```ts
const event = helper.gravitationalField(new Vector3(0, 0, 0), 20, 50, PhysicsRadialImpulseFalloff.Linear);
event!.enable();
// ...
event!.disable();
event!.dispose();
```

Behaves like an inverted explosion force — pulls bodies toward `origin`. Internally `strength * -1` then applies `applyRadialExplosionForce` every frame (line 632).

### Updraft

```ts
import { PhysicsUpdraftMode } from "@babylonjs/core/Physics/physicsHelper";

const updraft = helper.updraft(
    new Vector3(0, 0, 0),
    8,           // radius
    20,          // strength
    15,          // height
    PhysicsUpdraftMode.Center,        // or PhysicsUpdraftMode.Perpendicular
);
updraft!.enable();
```

Pushes bodies upward inside a cylindrical zone. `Center` mode pushes straight up; `Perpendicular` pushes outward from the cylinder's centerline (good for a campfire smoke effect).

### Vortex

Spins bodies around a vertical axis within a cylindrical zone. Often combined with `updraft` for tornado effects.

```ts
const vortex = helper.vortex(new Vector3(0, 0, 0), 8, 10, 15);
vortex!.enable();
```

## Event lifecycle

All four return event objects with `.enable()`, `.disable()`, `.dispose()`, and `.getData()`. The non-radial-explosion events tick every frame (registered with `scene.registerBeforeRender`).

`getData()` returns a debug mesh (`sphere` or `cylinder`) you can make visible:

```ts
const ev = helper.gravitationalField(origin, 10, 25);
ev!.getData().sphere.isVisible = true;
ev!.enable();
```

## V1 vs V2 differences inside the helper

`PhysicsHelper` branches on `engine.getPluginVersion()`:

- V1 path uses `engine.getImpostors()` and calls `impostor.applyImpulse(force, point)`.
- V2 path uses `engine.getBodies()` and calls `body.applyImpulse(force, point, instanceIndex)` — supporting thin-instance bodies (line 153).

A v2-specific helper signature exists for getting body hit data: `getBodyHitData(body, origin, data, instanceIndex?)` (line 459) — useful if you want to roll your own force application.
