# `GPUParticleSystem` Deep Dive

```ts
// packages/dev/core/src/Particles/gpuParticleSystem.ts:48
export class GPUParticleSystem extends BaseParticleSystem
  implements IDisposable, IParticleSystem, IAnimatable { ... }
```

Note that `GPUParticleSystem` extends `BaseParticleSystem` **directly**,
not `ThinParticleSystem`. The CPU update queue does not exist here -
state lives in GPU buffers and is mutated by either WebGL2 transform
feedback or a WebGPU compute shader.

## Requirements

```ts
// gpuParticleSystem.ts:138-145
public static get IsSupported(): boolean {
    if (!EngineStore.LastCreatedEngine) return false;
    const caps = EngineStore.LastCreatedEngine.getCaps();
    return caps.supportTransformFeedbacks || caps.supportComputeShaders;
}
```

- **WebGL2**: requires transform feedback. The
  `webgl2ParticleSystem.ts:361` platform implementation pings two VBO
  buffers and uses an update vertex shader (no fragment output).
- **WebGPU**: uses the compute shader path
  (`computeShaderParticleSystem.ts:249`), gated by
  `caps.supportComputeShaders`.
- **WebGL1**: not supported; check `GPUParticleSystem.IsSupported`
  before construction (or use `ParticleHelper` which checks for you).

The constructor selects the platform via `GetClass()`:

```ts
// gpuParticleSystem.ts:982-992
if (this._engine.getCaps().supportComputeShaders) {
    this._platform = new (GetClass("BABYLON.ComputeShaderParticleSystem"))(this, this._engine);
} else {
    this._platform = new (GetClass("BABYLON.WebGL2ParticleSystem"))(this, this._engine);
}
```

You must import either `core/Particles/computeShaderParticleSystem` or
`core/Particles/webgl2ParticleSystem` somewhere in your build for the
correct class to register itself. The side-effect modules
`core/Particles/index.ts` import them.

## Constructor

```ts
// gpuParticleSystem.ts:957
constructor(
    name: string,
    options: Partial<{
        capacity: number;          // default 50000
        randomTextureSize: number; // default = maxTextureSize
        emitRateControl: boolean;  // default false
        maxAttractors: number;     // default 8
    }>,
    sceneOrEngine: Scene | AbstractEngine,
    customEffect: Nullable<Effect> = null,
    isAnimationSheetEnabled: boolean = false,
)
```

Backward compat: passing a plain number as `options` is interpreted as
`capacity`:

```ts
// gpuParticleSystem.ts:1019-1022
const optionsAsNumber = <number>options;
if (isFinite(optionsAsNumber)) {
    fullOptions.capacity = optionsAsNumber;
}
```

```ts
const gpu = new BABYLON.GPUParticleSystem(
    "rain",
    { capacity: 250000, randomTextureSize: 4096, emitRateControl: true },
    scene,
);
gpu.particleTexture = new BABYLON.Texture("raindrop.png", scene);
gpu.minLifeTime = 1;  gpu.maxLifeTime = 3;
gpu.minSize     = 0.1; gpu.maxSize    = 0.2;
gpu.emitRate    = 50000;
gpu.gravity     = new BABYLON.Vector3(0, -9.81, 0);
gpu.direction1  = new BABYLON.Vector3(-0.2, -1, -0.2);
gpu.direction2  = new BABYLON.Vector3( 0.2, -1,  0.2);
gpu.minEmitBox  = new BABYLON.Vector3(-20, 20, -20);
gpu.maxEmitBox  = new BABYLON.Vector3( 20, 20,  20);
gpu.billboardMode = BABYLON.ParticleSystem.BILLBOARDMODE_STRETCHED;
gpu.start();
```

## Capacity vs. active count

```ts
// gpuParticleSystem.ts:54-57
private _capacity: number;
private _maxActiveParticleCount: number;
private _currentActiveCount: number;
private _accumulatedCount = 0;
```

- **`capacity`** - VBO size, cannot change without dispose+recreate.
- **`maxActiveParticleCount`** (a.k.a deprecated `activeParticleCount`) -
  upper bound on how many slots may be alive (`gpuParticleSystem.ts:195`):
  ```ts
  public set maxActiveParticleCount(value: number) {
      this._maxActiveParticleCount = Math.min(value, this._capacity);
  }
  ```
- **`_currentActiveCount`** - actual particles currently in the buffer,
  ramps up from 0 as the system emits. Returned by `getActiveCount()`
  (`gpuParticleSystem.ts:359`).

`emitRateControl`: when **off** (default, legacy behaviour) all slots
are recycled immediately when their life expires. When **on**, the
system targets a steady-state count of approximately
`emitRate * maxLifeTime` and uses a circular buffer
(`_emitIndex`/`_writePointer`) to overwrite the oldest particles - this
matches CPU-system behaviour and is more correct for variable
`emitRate`. See `gpuParticleSystem.ts:174-183`, `:2230-2270`.

## `randomTextureSize`

```ts
// gpuParticleSystem.ts:1034
const maxTextureSize = Math.min(this._engine.getCaps().maxTextureSize, fullOptions.randomTextureSize);
```

The GPU systems need random numbers; they're baked into two `RawTexture`s
(`_randomTexture`, `_randomTexture2`) sized `randomTextureSize x 1` with
4 random floats per texel. Default = `maxTextureSize` (16384+ on modern
GPUs). Smaller values reduce VRAM but may cause visible repetition for
very large particle counts.

## Lifecycle

```ts
// gpuParticleSystem.ts:367
public start(delay = this.startDelay): void;
// gpuParticleSystem.ts:415
public stop(): void;
// gpuParticleSystem.ts:428
public reset(): void;
// gpuParticleSystem.ts:2359
public dispose(disposeTexture = true): void;
```

Important differences from CPU `ParticleSystem`:

| Behaviour | CPU `ParticleSystem` | `GPUParticleSystem` |
|---|---|---|
| `stop()` argument | `stopSubEmitters = true` | none (no sub-emitters) |
| `isStopping()` | `_stopped && isAlive()` (`thinParticleSystem.ts:434`) | **always `false`** (`gpuParticleSystem.ts:351-353`) - stop is immediate, no fade-out for in-flight particles |
| `dispose()` params | 3 (subEmitter flags) | 1 (`disposeTexture`) |
| Pre-warm | `preWarmCycles` simulated CPU ticks | done via `_preWarmDone` flag on first render |

Practically: a CPU system will let existing particles finish their life
after `stop()`; a GPU system will keep rendering until you `reset()` or
the buffer drains (depending on platform - the update shader still runs
but new emits stop). If you want particles to fade out naturally, set
`emitRate = 0` instead of calling `stop()`.

## Feature matrix CPU vs GPU

| Feature | CPU `ParticleSystem` | `GPUParticleSystem` |
|---|---|---|
| Max practical particles | ~5k-10k | 100k-1M+ |
| `updateFunction` / `startPositionFunction` / `startDirectionFunction` | yes | no |
| Sub-emitters | **yes** | **no** |
| Ramp gradients | **yes** (`addRampGradient`) | **no** |
| Color remap / alpha remap gradients | **yes** | **no** |
| Color gradient | yes | yes (no `color2` lerp until you opt-in - see `_hasColorGradientColor2`) |
| Size / life / angular / velocity / limit-velocity / drag / start-size / emit-rate gradients | yes | yes |
| `noiseTexture` | yes (CPU sample) | yes (sampled in update shader) |
| Attractors | unlimited | **`maxAttractors` cap, default 8** (`gpuParticleSystem.ts:231`) |
| `FlowMap` | yes | partial (`gpuParticleSystem.ts` has WebGL2/WebGPU implementations - see playground refs in `flowMap.ts:28-30`) |
| `BILLBOARDMODE_ALL` / `_Y` / `_STRETCHED` / `_STRETCHED_LOCAL` | yes | yes |
| `isBillboardBased = false` (oriented to velocity) | yes | yes |
| `isLocal` (emitter-local space) | yes | yes (`gpuParticleSystem.ts:220`) |
| `BLENDMODE_MULTIPLYADD` (two-pass) | **yes** | no |
| `MeshParticleEmitter` | yes | yes (uses positions/normals via vertex buffers) |
| `CustomParticleEmitter` | yes | yes |
| `useLogarithmicDepth` | yes | yes |
| `applyFog` | yes | yes |
| `forceDepthWrite` | yes | yes |

## Performance characteristics

- **Particle update is free CPU-side**. The cost is purely shader work
  proportional to `_currentActiveCount` plus a fixed VBO swap.
- **`_currentActiveCount` ramps up gradually** for new systems; you may
  see fewer particles in the first second than `emitRate * maxLifeTime`
  would suggest. With `emitRateControl: false`, it climbs as emits
  outpace deaths until it saturates at the steady-state count.
- **Setting `maxActiveParticleCount` mid-flight does not free VBO**, but
  the update shader will only process the first `_maxActiveParticleCount`
  slots, so it's an instant performance dial.
- **`isReady()`** (`gpuParticleSystem.ts:298`) compiles two effects per
  blend mode (update + render) lazily. Expect a stall on the first
  render after any of: `noiseTexture`, `billboardMode`, gradient,
  emitter-type, or blend-mode change.
- **Default capacity is `50000`** (`gpuParticleSystem.ts:1014`). Reduce
  this if your effects are small; the VBO is `attributesStrideSize *
  capacity * 2` floats (ping-pong).

## What is NOT inherited from `ThinParticleSystem`

Because `GPUParticleSystem` extends `BaseParticleSystem` directly, the
following CPU-only members do not exist on it:

- `particles: Particle[]` - GPU has no JS-side particle list.
- `updateFunction`, `startPositionFunction`, `startDirectionFunction`.
- `addRampGradient` / `addColorRemapGradient` / `addAlphaRemapGradient`.
- `setCustomEffect` exists but the effect signature differs (render
  effect, not update - the update is internal).
- `subEmitters`, `activeSubSystems`.
- `flowMap` setter wiring (FlowMap has separate GPU paths).

## `clone()` and `serialize()`

```ts
// gpuParticleSystem.ts:2455
public clone(name: string, newEmitter: any, cloneTexture = false): GPUParticleSystem
// gpuParticleSystem.ts:2515
public static MigrateFromCPUParticleSystem(...) // helper to upgrade a CPU system
// gpuParticleSystem.ts:2766
public serialize(serializeTexture = false): any
// gpuParticleSystem.ts:2814
public static Parse(...): GPUParticleSystem
```

The serializer adds `randomTextureSize` to the JSON; on parse it's
forwarded back into the options object.
