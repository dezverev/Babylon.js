# 09 - Particle Systems

Babylon.js has **four distinct runtime "particle" subsystems** plus a **node-graph authoring layer** that compiles to them. They share the word "particle" but solve different problems and have no shared base class beyond `BaseParticleSystem` (which is only the parent of the two sprite-based systems).

```
BaseParticleSystem (sprite-based, common config)
 |
 +-- ThinParticleSystem ............ minimal CPU sprite system (low overhead)
 |    |
 |    +-- ParticleSystem ........... full CPU sprite system (sub-emitters, flow map, ramp)
 |
 +-- GPUParticleSystem ............. WebGL2/WebGPU compute-driven sprite system

SolidParticleSystem (SPS) .......... one updatable mesh, "particles" = mesh sub-parts
PointsCloudSystem (PCS) ............ one updatable points-mesh, "particles" = vertices

NodeParticleSystemSet ............... graph-authored, builds into a ParticleSystemSet of
                                      one or more classic ParticleSystem at runtime
```

## File map

| Class | File | Lines |
|---|---|---|
| `BaseParticleSystem` | `packages/dev/core/src/Particles/baseParticleSystem.ts` | 1070 |
| `ThinParticleSystem` | `packages/dev/core/src/Particles/thinParticleSystem.ts` | 2425 |
| `ParticleSystem` | `packages/dev/core/src/Particles/particleSystem.ts` | 1128 |
| `GPUParticleSystem` | `packages/dev/core/src/Particles/gpuParticleSystem.ts` | 2880 |
| `SolidParticleSystem` | `packages/dev/core/src/Particles/solidParticleSystem.ts` | 2183 |
| `PointsCloudSystem` | `packages/dev/core/src/Particles/pointsCloudSystem.ts` | 1102 |
| `IParticleSystem` | `packages/dev/core/src/Particles/IParticleSystem.ts` | 777 |
| `IParticleEmitterType` | `packages/dev/core/src/Particles/EmitterTypes/IParticleEmitterType.ts` | 75 |
| Box/Sphere/Cone/Cyl/Hemi/Point/Mesh emitters | `packages/dev/core/src/Particles/EmitterTypes/*.ts` | 75-340 each |
| `SubEmitter` | `packages/dev/core/src/Particles/subEmitter.ts` | 134 |
| `FlowMap` | `packages/dev/core/src/Particles/flowMap.ts` | 132 |
| `ParticleHelper` | `packages/dev/core/src/Particles/particleHelper.ts` | 230 |
| `ParticleSystemSet` | `packages/dev/core/src/Particles/particleSystemSet.ts` | 189 |
| `NodeParticleSystemSet` (graph) | `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.ts` | — |
| `NodeParticleBlock` (graph block base) | `packages/dev/core/src/Particles/Node/nodeParticleBlock.ts` | — |
| `SystemBlock` (graph root) | `packages/dev/core/src/Particles/Node/Blocks/systemBlock.ts` | — |
| Node Particle blocks | `packages/dev/core/src/Particles/Node/Blocks/**` | — |

## What each one is

### `ParticleSystem` (CPU sprite particles)

Defined at `packages/dev/core/src/Particles/particleSystem.ts:36`. Extends
`ThinParticleSystem` and adds **sub-emitters**, **flow maps**, and
**attractors**. Each particle is a textured billboard quad, simulated on
the CPU each frame and uploaded to a vertex buffer.

Use it for:

- Up to a few thousand particles.
- Effects that need **sub-emitters** (sparks that spawn smoke, fireworks).
- Effects that need fine-grained per-particle CPU logic (`updateFunction`,
  `startPositionFunction`, `startDirectionFunction`).
- Ramp gradients (`useRampGradients`) - CPU-only feature.
- Mesh-surface emission with normal-aligned velocity (also supported on
  GPU, but with shader-side restrictions).

### `GPUParticleSystem` (compute-driven sprite particles)

Defined at `packages/dev/core/src/Particles/gpuParticleSystem.ts:48`. Does
**not** extend `ThinParticleSystem` - it extends `BaseParticleSystem`
directly. Particle state lives in two ping-pong VBO buffers; updates run
via WebGL2 transform feedback (`webgl2ParticleSystem.ts`) or a WebGPU
compute shader (`computeShaderParticleSystem.ts`).

Use it for:

- Tens of thousands to millions of particles (default capacity is
  `50000` - `gpuParticleSystem.ts:1014`).
- Effects where CPU cost matters more than per-particle logic.
- Requires `caps.supportTransformFeedbacks || caps.supportComputeShaders`
  (`gpuParticleSystem.ts:138-145`).

Restrictions vs CPU:

- **No sub-emitters.**
- **No ramp gradients.**
- **No `updateFunction`, `startPositionFunction`, `startDirectionFunction`**.
- **No CPU attractors** beyond `maxAttractors` (default `8`, set at
  construction - `gpuParticleSystem.ts:231`).
- Limited subset of blend modes (no `BLENDMODE_MULTIPLYADD` two-pass
  trick - that's a CPU-system feature, see `thinParticleSystem.ts:2328-2332`).
- Color gradients without `color2` are sampled from a texture; ramp,
  color remap, alpha remap are unavailable.

### `SolidParticleSystem` (mesh-as-particles)

Defined at `packages/dev/core/src/Particles/solidParticleSystem.ts:32`.
"Particles" here are sub-meshes of a single big updatable `Mesh`. Each
particle has `position`, `rotation`, `scaling`, color, UVs, etc. - it is
not a billboard. Updates happen on the CPU in `setParticles()` which
writes positions/normals/colors/uvs into shared `Float32Array`s.

Use it for:

- 3D objects that move/rotate independently but share material/draw call
  (debris, swarms, asteroid fields, voxel chunks).
- Pickability per particle (`isPickable` option).
- Multi-material across particles (`enableMultiMaterial`).
- Behavior-agnostic - **no emitter, no lifetime, no physics, no
  automatic recycling**. You write `updateParticle()`.

### `PointsCloudSystem` (point-cloud rendering)

Defined at `packages/dev/core/src/Particles/pointsCloudSystem.ts:39`.
Similar architecture to SPS but the underlying mesh uses point topology;
each particle is a single vertex rendered as `gl.POINTS`. Like SPS, **it
has no emitter** - you populate it once with `addPoints`,
`addSurfacePoints`, `addVolumePoints`.

Use it for:

- Visualising point clouds (LIDAR, photogrammetry preview).
- Decorative dust/snow where billboards are overkill.
- Note: `pointSize` (`new PointsCloudSystem(name, pointSize, scene)`)
  has **no effect on WebGPU** - see `pointsCloudSystem.ts:117`.

## When to use which

| Need | Use |
|---|---|
| Fire, smoke, magic FX, < ~2k particles, want sub-emitters | `ParticleSystem` |
| Rain, snow, dust, 10k-1M+ particles | `GPUParticleSystem` |
| 3D debris / asteroid swarms with rotation and lighting | `SolidParticleSystem` |
| Visualise scanned point cloud / cheap point dust | `PointsCloudSystem` |
| Curl-noise wind / vector field steering | `ParticleSystem` + `FlowMap` |
| Ramp gradients (heat-style remap) | `ParticleSystem` only |
| Chain reaction (rocket -> burst -> sparks) | `ParticleSystem` + `SubEmitter` |
| Author once and load by name from CDN | `ParticleHelper.CreateAsync(...)` |
| Designer-authored, data-driven, visually edited | `NodeParticleSystemSet` (graph → builds to `ParticleSystem`) |
| Asset pipeline: ship FX as JSON, snippet-server share, hot-swap | `NodeParticleSystemSet` |

## Common `IParticleSystem` surface

All four CPU sprite + GPU classes implement `IParticleSystem`
(`packages/dev/core/src/Particles/IParticleSystem.ts:33`). SPS and PCS
do **not** implement it - they are `IDisposable` only.

Key shared methods (from `BaseParticleSystem` / `IParticleSystem`):

```ts
start(delay?: number): void
stop(stopSubEmitters?: boolean): void
reset(): void
animate(preWarmOnly?: boolean): void  // CPU only
render(): number                      // returns particle count drawn
isStarted(): boolean
isStopping(): boolean
isAlive(): boolean
getCapacity(): number
getActiveCount(): number
dispose(disposeTexture?, disposeAttachedSubEmitters?, disposeEndSubEmitters?): void
clone(name: string, newEmitter: any): IParticleSystem
serialize(serializeTexture?: boolean): any
```

Lifecycle observables (`thinParticleSystem.ts:152-161`,
`gpuParticleSystem.ts:148-159`):

- `onStartedObservable`
- `onStoppedObservable`
- `onDisposeObservable`

## Per-system deep dives

- **CPU `ParticleSystem`** -> [`particle-system-cpu.md`](./particle-system-cpu.md)
- **`GPUParticleSystem`** -> [`gpu-particle-system.md`](./gpu-particle-system.md)
- **`SolidParticleSystem`** -> [`solid-particle-system.md`](./solid-particle-system.md)
- **`PointsCloudSystem`** -> [`points-cloud-system.md`](./points-cloud-system.md)
- **Emitter shapes** -> [`emitter-shapes.md`](./emitter-shapes.md)
- **Sub-emitters** -> [`sub-emitters.md`](./sub-emitters.md)
- **Flow maps** -> [`flow-map.md`](./flow-map.md)
- **Gradients (size/color/life/velocity/...)** -> [`gradients.md`](./gradients.md)
- **`ParticleHelper`** + `ParticleSystemSet` -> [`particle-helper.md`](./particle-helper.md)
- **`NodeParticleSystemSet`** (graph-authored particles, NPE editor, full block catalog) -> [`node-particle-system.md`](./node-particle-system.md)
- **Gotchas & perf** (blend modes, billboard modes, sorting) ->
  [`gotchas-and-perf.md`](./gotchas-and-perf.md)
