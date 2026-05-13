# Tick loop & fixed-step simulation

The Babylon render loop runs at display refresh rate (60/90/120/144 Hz depending on monitor and `requestAnimationFrame`). A multiplayer simulation almost always wants a **fixed tick rate** (commonly 20, 30, or 60 Hz) so that physics is deterministic-ish and bandwidth is predictable. The two loops are decoupled.

## Engine render loop

`engine.runRenderLoop(callback)` (see `Engines/abstractEngine.ts`) calls `callback` once per `requestAnimationFrame`. Inside, `scene.render()` triggers, in order:

1. `scene.onBeforeAnimationsObservable`
2. `scene._animate(deltaTime)` — runs animations
3. `scene.onAfterAnimationsObservable`
4. `scene.onBeforeRenderObservable`
5. `scene._renderForCamera(...)` — camera + render pipeline
6. `scene.onAfterRenderObservable`

For network code, the two relevant hooks are `onBeforeRenderObservable` (apply remote state before render) and `onAfterRenderObservable` (collect post-frame state to send).

## Fixed-tick accumulator pattern

Drive a fixed-rate simulation tick from `onBeforeRenderObservable`. `engine.getDeltaTime()` gives the last frame's elapsed ms.

```ts
const TICK_HZ = 30;
const TICK_MS = 1000 / TICK_HZ;
let accumulator = 0;
let networkTick = 0;

scene.onBeforeRenderObservable.add(() => {
    accumulator += engine.getDeltaTime();
    while (accumulator >= TICK_MS) {
        runSimulationTick(networkTick++);     // your gameplay step
        accumulator -= TICK_MS;
    }
});
```

`runSimulationTick` is where you:

- Read controller input collected since the last tick
- Apply input to the local-authoritative player (or send to server)
- Step deterministic gameplay (collision queries, scoring, ...)
- Build the outgoing snapshot to broadcast

The render path keeps using the actual frame `deltaTime` for smooth visual interpolation between ticks (next doc).

## Spiral of death

If the browser tab freezes for, say, 2 seconds, the accumulator catches up by running 60 ticks back-to-back. Sometimes you want that; usually you don't. Clamp:

```ts
const MAX_ACCUM = TICK_MS * 5;      // skip if we're more than 5 ticks behind
if (accumulator > MAX_ACCUM) {
    networkTick += Math.floor(accumulator / TICK_MS);    // skip ahead in time
    accumulator = 0;
    // also: ask server for a full resync since we lost continuity
}
```

## Decoupling physics from render

Physics V2 with Havok exposes its own internal sub-stepping. By default the plugin steps once per `scene.render()` call. To couple physics to your network tick rate, set the time-step explicitly:

```ts
const physicsEngine = scene.getPhysicsEngine();
physicsEngine.setTimeStep(1 / TICK_HZ);
physicsEngine.setSubTimeStep(1 / 240);     // optional finer sub-step for stability
```

See `packages/dev/core/src/Physics/v2/physicsEngine.ts`. Beware: with `setTimeStep(0)` (variable step), physics becomes frame-rate dependent and won't replicate identically across peers.

## Server tick (Node.js without a renderer)

For an authoritative server you run Babylon **without a canvas** using `NullEngine`:

```ts
import { NullEngine, Scene } from "@babylonjs/core";

const engine = new NullEngine({
    renderHeight: 256, renderWidth: 256, textureSize: 512, deterministicLockstep: true, lockstepMaxSteps: 4,
});
const scene = new Scene(engine);
// build server-side authoritative state (no materials/textures needed)

setInterval(() => {
    scene.render();          // animations + physics tick + observables; no GPU work
    broadcastSnapshot(snapshot(scene));
}, TICK_MS);
```

`NullEngine` is defined in `packages/dev/core/src/Engines/nullEngine.ts`. It implements the Engine API but no-ops GPU calls.

The `deterministicLockstep`/`lockstepMaxSteps` options on the engine constructor (`Engine` ctor in `Engines/engine.ts`) make `scene._animate` use a fixed step internally — useful for headless servers.

## Putting it together

Client:

```
RAF → scene.render() → onBeforeRender:
    apply remote interpolated state
    accumulator += dt
    while accumulator >= TICK_MS:
        sample input
        send input to server   (or apply locally if predicted)
        accumulator -= TICK_MS
→ scene.render draws frame
```

Server:

```
setInterval(TICK_MS):
    process queued client inputs
    scene.render()             // animations + physics
    broadcast snapshot
```
