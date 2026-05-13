# CPU `ParticleSystem` Deep Dive

```ts
// packages/dev/core/src/Particles/particleSystem.ts:36
export class ParticleSystem extends ThinParticleSystem { ... }

// packages/dev/core/src/Particles/thinParticleSystem.ts:81
export class ThinParticleSystem extends BaseParticleSystem
  implements IDisposable, IAnimatable, IParticleSystem { ... }
```

`ParticleSystem` is the workhorse CPU implementation. It inherits the
internal queue-based update pipeline from `ThinParticleSystem` and adds
sub-emitters, flow maps, and node-graph integration.

## Constructor

```ts
// thinParticleSystem.ts:545
constructor(
    name: string,
    capacity: number,
    sceneOrEngine: Scene | AbstractEngine,
    customEffect: Nullable<Effect> = null,
    isAnimationSheetEnabled: boolean = false,
    epsilon: number = 0.01,
    noUpdateQueue: boolean = false,
)
```

- `capacity` is the **hard maximum** number of simultaneously alive
  particles. It sets the size of the vertex buffer and is **immutable
  after construction** - to grow the system, dispose and recreate.
- `customEffect` lets you override the standard shader; per blend mode
  via `setCustomEffect(effect, blendMode)` (`thinParticleSystem.ts:456`).
- `isAnimationSheetEnabled` enables sprite-sheet animation
  (`spriteCellWidth`, `spriteCellHeight`, `startSpriteCellID`,
  `endSpriteCellID`, `spriteCellChangeSpeed`).
- `epsilon` is a UV offset that prevents bleeding at sprite edges.

```ts
const system = new BABYLON.ParticleSystem("fire", 2000, scene);
system.particleTexture = new BABYLON.Texture("flare.png", scene);
system.emitter = torchMesh;
system.createConeEmitter(0.5, Math.PI / 6);
system.minLifeTime = 0.3;
system.maxLifeTime = 1.5;
system.minSize = 0.1;
system.maxSize = 0.5;
system.color1 = new BABYLON.Color4(1, 0.5, 0, 1);
system.color2 = new BABYLON.Color4(1, 0, 0, 1);
system.colorDead = new BABYLON.Color4(0, 0, 0, 0);
system.gravity = new BABYLON.Vector3(0, 2, 0);
system.start();
```

## Emission and capacity

| Property | Defined at | Default | Notes |
|---|---|---|---|
| `capacity` | constructor | required | hard cap, sets VBO size |
| `emitRate` | `baseParticleSystem.ts:113` | `10` | particles per second |
| `manualEmitCount` | `baseParticleSystem.ts:118` | `-1` | -1 = use `emitRate`; positive = burst |
| `updateSpeed` | `baseParticleSystem.ts:123` | `0.01` | timescale per render |
| `targetStopDuration` | `baseParticleSystem.ts:126-140` | `0` (off) | seconds until auto-stop |
| `disposeOnStop` | `baseParticleSystem.ts:145` | `false` | dispose when stopped |
| `preventAutoStart` | `baseParticleSystem.ts:230` | `false` | only relevant for parsed/cloned systems started by their loader |
| `preWarmCycles` | `baseParticleSystem.ts:318` | `0` | how many ticks to simulate before first render |
| `preWarmStepOffset` | `baseParticleSystem.ts:321` | `1` | dt multiplier in pre-warm |
| `startDelay` | `baseParticleSystem.ts:531` | `0` | ms |

`manualEmitCount` behaviour: setting it to a positive value emits exactly
that many particles **on the next animate** and then resets to `-1`.
Useful for one-shot bursts (explosions). Setting it to `0` halts emission
without stopping the system. See its use throughout
`thinParticleSystem.ts:_update` / emission code.

`targetStopDuration` causes the system to auto-stop after the time has
elapsed. **Some gradients require it**:

```ts
// thinParticleSystem.ts:1527
if (!this.targetStopDuration && this._hasTargetStopDurationDependantGradient()) {
    throw "Particle system started with a targetStopDuration dependant gradient ...";
}
```

The dependency check is `baseParticleSystem.ts:492-498`: `startSize`,
`emitRate`, and `lifeTime` gradients all require `targetStopDuration`
because their gradient axis runs from 0 to `targetStopDuration`.

## Particle physical properties (per-system ranges)

All defined on `BaseParticleSystem`:

```ts
// baseParticleSystem.ts:150-208
minEmitPower = 1;    maxEmitPower = 1;
minLifeTime  = 1;    maxLifeTime  = 1;
minSize      = 1;    maxSize      = 1;
minScaleX    = 1;    maxScaleX    = 1;
minScaleY    = 1;    maxScaleY    = 1;
minInitialRotation = 0; maxInitialRotation = 0;
minAngularSpeed    = 0; maxAngularSpeed    = 0;

// baseParticleSystem.ts:467
gravity = Vector3.Zero();

// baseParticleSystem.ts:736-744
color1    = new Color4(1, 1, 1, 1);
color2    = new Color4(1, 1, 1, 1);
colorDead = new Color4(0, 0, 0, 1);

// baseParticleSystem.ts:749
textureMask = new Color4(1, 1, 1, 1);
```

For each new particle, scalar fields are picked uniformly between `min*`
and `max*`; `color1`/`color2` are also lerp'd. `colorDead` is the color
at end-of-life; the particle interpolates from initial color to
`colorDead` over its lifetime (unless overridden by a color gradient).

`textureMask` is a multiplicative tint applied to the sampled texture
color. Setting alpha to `0` for some channels lets you suppress them.

## Direction (Box-emitter shortcuts)

When the emitter type is `BoxParticleEmitter`, these properties on the
particle system forward to the emitter:

```ts
// baseParticleSystem.ts:665-731
direction1: Vector3   // forwards to (emitter as BoxParticleEmitter).direction1
direction2: Vector3
minEmitBox: Vector3
maxEmitBox: Vector3
```

For other emitter shapes use `system.particleEmitterType` directly.

## Emitter mesh / position

```ts
// baseParticleSystem.ts:108
emitter: Nullable<AbstractMesh | Vector3> = Vector3.Zero();

// thinParticleSystem.ts:338-365
isLocal: boolean = false;
```

- If `emitter` is a `Vector3`, particles spawn around that world point.
- If `emitter` is an `AbstractMesh`, particles spawn around the mesh
  using its world matrix (so they follow translation and rotation).
- `isLocal = true` makes particles **stick to the emitter** - they live
  in emitter-local space (a rocket exhaust attached to a moving rocket
  will move with it). Toggling this rewires the internal update queue
  (`_isLocalCreation` queue item is connected/removed).

## Blend modes

```ts
// baseParticleSystem.ts:52-73
static BLENDMODE_ONEONE      = 0;  // additive, ignore particle alpha
static BLENDMODE_STANDARD    = 1;  // alpha-blended (glass/smoke/UI)
static BLENDMODE_ADD         = 2;  // additive, respect alpha
static BLENDMODE_MULTIPLY    = 3;  // darkening
static BLENDMODE_MULTIPLYADD = 4;  // multiply + add (two-pass, CPU only)
static BLENDMODE_SUBTRACT    = -1; // dst - src
```

Mapped to `Constants.ALPHA_*` in `_setEngineBasedOnBlendMode`
(`baseParticleSystem.ts:500-526`). `MULTIPLYADD` is special: it triggers
**two render passes** (multiply then add) in `render()` -
`thinParticleSystem.ts:2328-2332`.

## Texture and animation sheet

```ts
particleTexture: BaseTexture           // baseParticleSystem.ts:213
textureMask: Color4                    // baseParticleSystem.ts:749
isAnimationSheetEnabled: boolean       // baseParticleSystem.ts:429
spriteCellWidth/Height: number
startSpriteCellID/endSpriteCellID: number
spriteCellChangeSpeed: number          // 1 = full loop in lifetime
spriteCellLoop: boolean = true
spriteRandomStartCell: boolean
```

If you turn `isAnimationSheetEnabled` on after construction it triggers
a `_reset()` and rebuilds the vertex layout.

## Billboard mode

```ts
// baseParticleSystem.ts:761
public _billboardMode = Constants.PARTICLES_BILLBOARDMODE_ALL;
public _isBillboardBased = true;
```

Constants (`Engines/constants.ts:667-679`):

- `PARTICLES_BILLBOARDMODE_Y = 2` - rotate around world Y only.
- `PARTICLES_BILLBOARDMODE_ALL = 7` - face camera (default).
- `PARTICLES_BILLBOARDMODE_STRETCHED = 8` - face camera but stretch
  along world direction (rain, sparks).
- `PARTICLES_BILLBOARDMODE_STRETCHED_LOCAL = 9` - stretch along the
  particle's **initial** direction (frozen at emission time).

When `isBillboardBased = false` the particle quad orients itself along
its velocity vector. See `thinParticleSystem.ts:1657-1689` for how the
vertex buffer packs direction data depending on these flags.

## Noise texture

```ts
// baseParticleSystem.ts:253-267
get noiseTexture(): ProceduralTexture | null
noiseStrength = new Vector3(10, 10, 10);
```

The override in `thinParticleSystem.ts:502-532` wires `_CreateNoiseData`
and `_ProcessNoise` into the update queue when a noise texture is
assigned. The texture is **sampled in CPU** per particle (the RGB
channels are interpreted as a displacement vector) and added to the
particle's position each tick.

Typical usage:

```ts
const noise = new BABYLON.NoiseProceduralTexture("perlin", 256, scene);
noise.animationSpeedFactor = 5;
noise.persistence = 2;
noise.brightness = 0.5;
noise.octaves = 2;

system.noiseTexture = noise;
system.noiseStrength = new BABYLON.Vector3(100, 100, 100);
```

## Gradients

All gradient adders return the system (or `IParticleSystem`):

```ts
// thinParticleSystem.ts
addColorGradient(gradient: number, color1: Color4, color2?: Color4): IParticleSystem  // :1289
addSizeGradient(gradient, factor, factor2?): IParticleSystem                            // :870
addLifeTimeGradient(gradient, factor, factor2?): IParticleSystem                        // :838 (needs targetStopDuration)
addAngularSpeedGradient(gradient, factor, factor2?): IParticleSystem                    // :970
addVelocityGradient(gradient, factor, factor2?): IParticleSystem                        // :1015
addLimitVelocityGradient(gradient, factor, factor2?): IParticleSystem                   // :1064
addDragGradient(gradient, factor, factor2?): IParticleSystem                            // :1113
addStartSizeGradient(gradient, factor, factor2?): IParticleSystem                       // :1162 (needs targetStopDuration)

// baseParticleSystem.ts:642
addEmitRateGradient(gradient, factor, factor2?): this                                   // needs targetStopDuration

// thinParticleSystem.ts (CPU-only)
addColorRemapGradient(gradient, min, max): IParticleSystem  // :914
addAlphaRemapGradient(gradient, min, max): IParticleSystem  // :942
addRampGradient(gradient, color: Color3): ThinParticleSystem // :1253 (CPU only)
```

`gradient` is `0..1` along the particle lifetime (or along
`targetStopDuration` for the three time-axis gradients listed above).
See [`gradients.md`](./gradients.md) for examples.

`limitVelocityDamping` (`baseParticleSystem.ts:543`, default `0.4`)
controls how aggressively the velocity is pulled back toward the limit
when `limitVelocityGradient` is used.

## Custom per-particle hooks

```ts
// thinParticleSystem.ts:93
updateFunction: (particles: Particle[]) => void;

// thinParticleSystem.ts:106
startDirectionFunction: (worldMatrix, directionToUpdate, particle, isLocal) => void

// thinParticleSystem.ts:129
startPositionFunction: (worldMatrix, positionToUpdate, particle, isLocal) => void
```

Setting `startDirectionFunction` / `startPositionFunction` swaps
`_directionCreation.process` / `_positionCreation.process` to
`_CreateCustomDirectionData` / `_CreateCustomPositionData` in the queue.

`updateFunction` replaces the **default per-frame update** (age,
position, color, etc.) - if you set it, you're responsible for everything.

## Sub-emitters

`ParticleSystem.subEmitters` (`particleSystem.ts:61`) holds an array of
`SubEmitter | ParticleSystem | SubEmitter[]`. See
[`sub-emitters.md`](./sub-emitters.md). Sub-emitters are a **CPU-only**
feature.

## Lifecycle

```ts
// thinParticleSystem.ts:1526
public start(delay = this.startDelay): void;
// ParticleSystem also calls canStart() guard:
// particleSystem.ts:190 - public override start(delay = this.startDelay)

// thinParticleSystem.ts:1607
public stop(stopSubEmitters = true): void;

// thinParticleSystem.ts:1629
public reset(): void; // empties active and stock particle pools

// thinParticleSystem.ts:2351
public dispose(disposeTexture = true,
                disposeAttachedSubEmitters = false,
                disposeEndSubEmitters = false): void;
```

`stop()` flips `_stopped = true`. Existing alive particles continue
animating until they expire naturally; `isStopping()` returns `true` in
that window (`thinParticleSystem.ts:434-436`):

```ts
public isStopping() {
    return this._stopped && this.isAlive();
}
```

`isStarted()` stays `true` after `stop()` until disposal -
`thinParticleSystem.ts:1513`.

```ts
system.onStartedObservable.add(s => console.log("started"));
system.onStoppedObservable.add(s => console.log("stop signaled"));
system.onDisposeObservable.add(s => console.log("disposed"));
system.onAnimationEnd = () => console.log("targetStopDuration reached");
```

## Internal architecture: the update queue

`ThinParticleSystem` builds a linked list of update steps at construction
time (`_lifeTimeCreation`, `_positionCreation`, `_directionCreation`,
`_emitPowerCreation`, `_sizeCreation`, `_angleCreation`, `_velocityCreation`,
`_colorCreation`, `_colorDeadCreation`, `_sheetCreation`...). Setters like
`isLocal`, `noiseTexture`, `useRampGradients`, gradient adders splice
**queue items** in/out via `_ConnectAfter` / `_ConnectBefore` /
`_RemoveFromQueue` (`Queue/executionQueue.ts`). This keeps the per-frame
cost proportional to the features you actually use.

## `clone()` and `serialize()`

```ts
// thinParticleSystem.ts:781
public clone(name: string, newEmitter: any, _cloneTexture = false): ThinParticleSystem

// particleSystem.ts:333 / :640
public static _Parse(...)
public static Parse(parsedParticleSystem, sceneOrEngine, rootUrl, doNotStart = false, capacity?): ParticleSystem
```

`Parse` reconstructs a system from JSON; this is what `ParticleHelper`
and `ParticleSystemSet` use internally. See
[`particle-helper.md`](./particle-helper.md).
