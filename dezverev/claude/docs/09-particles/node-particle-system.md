# Node Particle System

`packages/dev/core/src/Particles/Node/`

A graph-based authoring layer for particle systems. You build a `NodeParticleSystemSet` by wiring `NodeParticleBlock` instances together; at build time, the set converts into a regular `ParticleSystemSet` containing one runtime `ParticleSystem` per `SystemBlock`. You can edit graphs visually in the Node Particle Editor (NPE) hosted at https://npe.babylonjs.com.

Think of it as the **NodeMaterial** equivalent for particles: a node graph compiles to a runtime particle setup.

## When to use

| Goal | Pick |
|---|---|
| Hand-coded CPU particles with full control | `ParticleSystem` (see [particle-system-cpu.md](particle-system-cpu.md)) |
| Massive particle counts on GPU | `GPUParticleSystem` |
| Mesh-as-particle | `SolidParticleSystem` |
| Designer-authored / data-driven / visually edited particle effects | **Node Particle System** |
| Asset pipeline: ship particle FX as JSON, hot-swap, snippet-server share | **Node Particle System** |

The graph compiles to a regular `ParticleSystem` per system block, so at runtime the cost is the same as a hand-coded CPU particle system.

## Key files

| File | Class / purpose |
|---|---|
| `nodeParticleSystemSet.ts` | `NodeParticleSystemSet` — the graph container |
| `nodeParticleBlock.ts` | `NodeParticleBlock` — block base class |
| `nodeParticleBlockConnectionPoint.ts` | Typed input/output port |
| `nodeParticleBuildState.ts` | Scene/system/particle context during build |
| `nodeParticleSystemSet.helper.ts` | Conversion from classic `ParticleSystem` to a graph |
| `Enums/nodeParticleBlockConnectionPointTypes.ts` | Port type enum |
| `Enums/nodeParticleContextualSources.ts` | Per-particle contextual values |
| `Enums/nodeParticleSystemSources.ts` | Per-system runtime values |
| `Blocks/systemBlock.ts` | `SystemBlock` — root of each runtime system |
| `Blocks/Emitters/` | `CreateParticleBlock`, shape blocks, sprite-sheet setup |
| `Blocks/Update/` | All particle update blocks |
| `Blocks/Conditions/` | `ParticleConditionBlock` |
| `Blocks/Triggers/` | `ParticleTriggerBlock` |
| `Blocks/Teleport/` | In/out routing nodes for clean graph layout |
| `Blocks/particleInputBlock.ts` | Constants, contextual sources, exposed controls |
| `Blocks/particleSourceTextureBlock.ts` | Texture source (URL, data URL, direct) |
| `Blocks/particleRandomBlock.ts` | Random value generator |
| `Blocks/particleMathBlock.ts` | Add/Sub/Mul/Div/Max/Min |
| `Blocks/particleNumberMathBlock.ts` | Modulo, Pow |
| `Blocks/particleVectorMathBlock.ts` | Dot, Distance |
| `Blocks/particleTrigonometryBlock.ts` | Sin/Cos/Sqrt/Sign/Abs/Floor/… |
| `Blocks/particleVectorLengthBlock.ts` | Vector magnitude → scalar |
| `Blocks/particleConverterBlock.ts` | Compose/decompose color/vector |
| `Blocks/particleLerpBlock.ts` / `particleNLerpBlock.ts` | Linear / normalized lerp |
| `Blocks/particleSmoothStepBlock.ts` / `particleStepBlock.ts` | Threshold helpers |
| `Blocks/particleGradientBlock.ts` / `particleGradientValueBlock.ts` | Gradient sampling |
| `Blocks/particleClampBlock.ts` | Clamp value |
| `Blocks/particleFloatToIntBlock.ts` | Float → Int cast |
| `Blocks/particleLocalVariableBlock.ts` | Scoped temporary value |
| `Blocks/particleDebugBlock.ts` | Inspection passthrough |
| `Blocks/particleElbowBlock.ts` | Pure routing passthrough |

Editor (separate package): `packages/tools/nodeParticleEditor/`. The runtime doesn't depend on it; load it on demand via `set.editAsync()`.

## Quick start

### Build a graph programmatically

```ts
import { NodeParticleSystemSet } from "@babylonjs/core/Particles/Node/nodeParticleSystemSet";

const set = new NodeParticleSystemSet();
set.name = "spark burst";
set.setToDefault();      // installs a starter graph

const runtimeSet = await set.buildAsync(scene);
runtimeSet.start();      // each SystemBlock is now a live ParticleSystem
```

`buildAsync` returns a `ParticleSystemSet`. From there it behaves exactly like classic particle systems.

### Open the visual editor

```ts
await set.editAsync({
    editorURL: undefined,      // defaults to https://cdn.babylonjs.com/v<ver>/nodeParticleEditor/babylon.nodeParticleEditor.js
    nodeEditorConfig: { backgroundColor: new Color3(0.1, 0.1, 0.1) },
});
```

The editor loads on demand if not already cached. After editing, the user clicks Save and the JSON serialization is updated. Reload with `set.parseSerializedObject(json)`.

### Load from JSON / snippet

```ts
const set = NodeParticleSystemSet.Parse(json, scene);
const runtime = await set.buildAsync(scene);
runtime.start();

// Or from the snippet server:
const set = await NodeParticleSystemSet.ParseFromSnippetAsync("ABC123", scene);
```

## NodeParticleSystemSet API

```ts
export class NodeParticleSystemSet {
    public static EditorURL: string;                              // CDN URL
    public static SnippetUrl: string;

    public name: string;
    public comment: string;
    public snippetId: string;

    public attachedBlocks: NodeParticleBlock[];                   // all blocks, including disconnected
    public editorData: any;                                       // editor-only state (node positions, frames)
    public onBuildObservable: Observable<NodeParticleSystemSet>;

    public get systemBlocks(): SystemBlock[];                     // root blocks; each => one runtime system
    public get inputBlocks(): ParticleInputBlock[];               // all ParticleInputBlocks in the graph

    public getBlockByName(name: string): NodeParticleBlock | null;
    public addOutputNode(block: NodeParticleBlock): void;
    public removeOutputNode(block: NodeParticleBlock): void;
    public clear(): void;
    public setToDefault(): void;

    public async buildAsync(scene: Scene, verbose?: boolean): Promise<ParticleSystemSet>;
    public async editAsync(config?: INodeParticleEditorOptions): Promise<void>;
    public serialize(selectedBlocks?: NodeParticleBlock[]): any;
    public parseSerializedObject(source: any, merge?: boolean): void;

    public static Parse(source: any, scene?: Scene): NodeParticleSystemSet;
    public static ParseFromSnippetAsync(snippetId: string, scene?: Scene): Promise<NodeParticleSystemSet>;
    public static CreateDefault(name: string, scene: Scene): NodeParticleSystemSet;
}
```

`buildAsync` (`nodeParticleSystemSet.ts:265`) walks every `SystemBlock`, creates a `NodeParticleBuildState`, asks the block to build, and waits on any async dependencies (textures). The returned `ParticleSystemSet` has one entry per `SystemBlock`.

`editAsync` (`nodeParticleSystemSet.ts:239`) injects the editor's UMD bundle into the DOM if it isn't already loaded, then opens the editor pointed at this set.

## The particle flow chain

Every graph reduces to a chain of `Particle`-typed nodes from creation to a system root:

```
ParticleInputBlock  ─┐
                     ├─> CreateParticleBlock.particle
ParticleInputBlock  ─┘                                  
                     ─> BoxShapeBlock.output  
                     ─> UpdatePositionBlock.output
                     ─> UpdateColorBlock.output
                     ─> SystemBlock.particle
                     => runtime ParticleSystem
```

- **`CreateParticleBlock`** initialises a new particle (lifetime, emitPower, color, colorDead, scale, angle, size).
- **Shape blocks** (`BoxShapeBlock`, `SphereShapeBlock`, `ConeShapeBlock`, `CylinderShapeBlock`, `PointShapeBlock`, `MeshShapeBlock`, `CustomShapeBlock`) install initial position + direction.
- **Update blocks** (one per frame, per particle) modify state: `UpdatePositionBlock`, `UpdateDirectionBlock`, `UpdateColorBlock`, `UpdateSizeBlock`, `UpdateAngleBlock`, `UpdateScaleBlock`, `UpdateAgeBlock`, `UpdateAttractorBlock`, `UpdateNoiseBlock`, `UpdateFlowMapBlock`, plus the "basic" variants that apply default Babylon behavior (`BasicPositionUpdateBlock`, `BasicColorUpdateBlock`, `BasicSpriteUpdateBlock`).
- **`SystemBlock`** is the terminator; it produces one runtime `ParticleSystem`.

**Update order matters.** Updates fire in the order they appear in the chain. Chaining `UpdateColorBlock` before `UpdateSizeBlock` means color is computed first per frame.

## SystemBlock properties

`Blocks/systemBlock.ts:25`. Direct properties (not graph inputs) are editable in the Inspector / property pane:

| Property | Default | Effect |
|---|---|---|
| `blendMode` | `BLENDMODE_ONEONE` | Add / Standard / Multiply / MultiplyAdd / OneOne |
| `capacity` | 1000 | Max simultaneous particles |
| `manualEmitCount` | -1 | One-shot emission count (-1 disables) |
| `startDelay` | 0 | Delay before emission starts (ms) |
| `updateSpeed` | 0.0167 | Simulation rate (1/60 by default) |
| `preWarmCycles` | 0 | Number of pre-warm cycles |
| `preWarmStepOffset` | 0 | Time-step multiplier per pre-warm cycle |
| `isBillboardBased` | true | Render as billboards |
| `billBoardMode` | `BILLBOARDMODE_ALL` | All / Y / Stretched / StretchedLocal |
| `isLocal` | false | Local-space simulation (follows emitter) |
| `disposeOnStop` | false | Dispose underlying system when stopped |
| `doNoStart` | false | Do not auto-start after build |
| `renderingGroupId` | 0 | Render-order bucket |

Inputs of the `SystemBlock` (graph-driven):

- `particle: Particle` — the chain terminator
- `emitRate: Int` — emission rate (particles/second)
- `texture: Texture` — particle texture
- `translationPivot: Vector2`
- `textureMask: Color4`
- `targetStopDuration: Float`
- `onStart: System` — chain another system to fire when this starts
- `onEnd: System` — chain a system to fire when this stops

Output:
- `system: System`

## Connection types

`Enums/nodeParticleBlockConnectionPointTypes.ts`. Bitmask values let a connection accept multiple types:

```ts
enum NodeParticleBlockConnectionPointTypes {
    Int = 0x0001,
    Float = 0x0002,
    Vector2 = 0x0004,
    Vector3 = 0x0008,
    Matrix = 0x0010,
    Particle = 0x0020,
    Texture = 0x0040,
    Color4 = 0x0080,
    FloatGradient = 0x0100,
    Vector2Gradient = 0x0200,
    Vector3Gradient = 0x0400,
    Color4Gradient = 0x0800,
    System = 0x1000,
    AutoDetect = 0x2000,
    BasedOnInput = 0x4000,
    Undefined = 0x8000,
    All = 0xffff,
}
```

`AutoDetect` ports infer their concrete type from the first compatible connection. `BasedOnInput` outputs adopt one of the block's input types — useful for `ParticleMathBlock` (Add of two Vector3 returns Vector3, Add of two Color4 returns Color4).

## Contextual & system value sources

The two source enums let `ParticleInputBlock` pull values from the build/update state instead of literals:

### Contextual (per-particle)

`Enums/nodeParticleContextualSources.ts`. Read inside the per-particle update loop:

| Type | Sources |
|---|---|
| Float | `Age`, `Lifetime`, `AgeGradient`, `Angle`, `Size`, `DirectionScale` |
| Int | `SpriteCellIndex`, `SpriteCellStart`, `SpriteCellEnd` |
| Vector2 | `Scale` |
| Vector3 | `Position`, `Direction`, `ScaledDirection`, `InitialDirection`, `LocalPositionUpdated` |
| Color4 | `Color`, `InitialColor`, `ColorDead`, `ColorStep`, `ScaledColorStep` |

The canonical age-gradient pattern:

```
ParticleInputBlock (contextual Age)   ─┐
ParticleInputBlock (contextual Lifetime) ─> ParticleMathBlock(Divide)
                                          ─> [0..1 normalized age]
                                          ─> ParticleGradientBlock.gradient
        ParticleGradientValueBlock(ref=0.0, value=…) ─> value0
        ParticleGradientValueBlock(ref=0.5, value=…) ─> value1
        ParticleGradientValueBlock(ref=1.0, value=…) ─> value2
                                          .output ─> UpdateColorBlock.color
```

### System (per-system per-frame)

`Enums/nodeParticleSystemSources.ts`:

| Type | Sources |
|---|---|
| Float | `Time`, `Delta` |
| Vector3 | `Emitter`, `CameraPosition` |

`Time` lets you express "emit rate over duration": `Time / TargetStopDuration → ParticleGradientBlock` produces a system-scale ramp.

## ParticleInputBlock — the value source

`Blocks/particleInputBlock.ts`. The most-used utility block. Three modes:

1. **Literal**: a constant of any supported type (Float / Int / Vector2 / Vector3 / Color4 / Matrix). The editor surfaces a min/max + slider for scalars.
2. **Contextual**: pulls one of the per-particle values listed above.
3. **System**: pulls one of the per-system values listed above.

Editor metadata controls:
- Whether the input is exposed as a slider/control on the right pane.
- Whether the input is exposed on a "Frame" (groups of inputs grouped visually in NPE).
- Min/max for scalar literals.

## ParticleRandomBlock — the variation source

`Blocks/particleRandomBlock.ts`. Generates a random value between `min` and `max`. Lock mode controls evaluation cadence:

| Lock mode | Re-rolls when |
|---|---|
| `None` | Every read (chaotic) |
| `PerParticle` | Once per particle per frame |
| `PerSystem` | Once per system per frame |
| `OncePerParticle` | Once when the particle is created — stable across its lifetime |

`OncePerParticle` is the right choice for "this particle's size", "this particle's hue offset" — values that should stay constant per particle but vary across the swarm. Gradient lookups inside an age curve should use `OncePerParticle` for the random component so each particle's curve is stable.

## Block categories — quick reference

### System & shape

| Block | Purpose |
|---|---|
| `SystemBlock` | Root; one runtime ParticleSystem per block |
| `CreateParticleBlock` | Initialise particle at birth (lifetime, color, size, ...) |
| `PointShapeBlock` | Emit from a point |
| `BoxShapeBlock` | Emit from a box volume |
| `SphereShapeBlock` | Emit from a sphere (full or hemisphere) |
| `ConeShapeBlock` | Emit from a cone |
| `CylinderShapeBlock` | Emit from a cylinder |
| `MeshShapeBlock` | Emit from arbitrary mesh geometry |
| `CustomShapeBlock` | Custom user generators |
| `SetupSpriteSheetBlock` | Configure sprite-sheet cell range and animation speed |

### Update

| Block | What it sets |
|---|---|
| `BasicPositionUpdateBlock` | `position += direction * directionScale` |
| `UpdatePositionBlock` | Position from a computed Vector3 |
| `UpdateDirectionBlock` | Direction from a computed Vector3 |
| `UpdateColorBlock` | Color from a computed Color4 |
| `BasicColorUpdateBlock` | Default color step |
| `UpdateSizeBlock` | Size from a Float |
| `UpdateScaleBlock` | Scale from a Vector2 |
| `UpdateAngleBlock` | Angle from a Float |
| `AlignAngleBlock` | Align angle to direction (with offset) |
| `UpdateAgeBlock` | Override age |
| `BasicSpriteUpdateBlock` | Default sprite cell progression |
| `UpdateSpriteCellIndexBlock` | Sprite cell index from Int |
| `UpdateNoiseBlock` | Direction += noiseTexture sample × strength |
| `UpdateFlowMapBlock` | Position += flowMap sample × strength |
| `UpdateAttractorBlock` | Pull toward attractor point |

### Math / logic / value

| Block | Operations / output |
|---|---|
| `ParticleMathBlock` | Add, Subtract, Multiply, Divide, Max, Min (scalar / vector / color) |
| `ParticleNumberMathBlock` | Modulo, Pow (scalar-only) |
| `ParticleVectorMathBlock` | Dot, Distance (Vector3 → Float) |
| `ParticleTrigonometryBlock` | Sin/Cos/Tan, Asin/Acos/Atan, Sqrt, Log, Exp, Abs, Sign, Floor/Round/Ceil/Fract, ToDegrees/ToRadians, Negate, OneMinus, Reciprocal |
| `ParticleVectorLengthBlock` | `|v|` |
| `ParticleConverterBlock` | Compose/decompose Color4 ↔ xyzw |
| `ParticleConditionBlock` | Branch between `ifTrue`/`ifFalse` on Eq/Neq/Lt/Gt/Le/Ge/And/Or/Xor |
| `ParticleLerpBlock` | Linear interp |
| `ParticleNLerpBlock` | Normalized lerp |
| `ParticleSmoothStepBlock` | Smooth threshold |
| `ParticleStepBlock` | Hard threshold |
| `ParticleClampBlock` | Bound a value |
| `ParticleFloatToIntBlock` | Cast Float → Int (sprite indices, emit rates) |

### Gradients

| Block | Purpose |
|---|---|
| `ParticleGradientBlock` | Sample gradient at `gradient` (0..1) |
| `ParticleGradientValueBlock` | One gradient stop (`reference` + `value`) |

### Variation, organization

| Block | Purpose |
|---|---|
| `ParticleRandomBlock` | Randomized value with lock modes |
| `ParticleLocalVariableBlock` | Named temporary scoped to a sub-graph |
| `ParticleElbowBlock` | Pure passthrough for cleaner routing |
| `ParticleTeleportInBlock` / `ParticleTeleportOutBlock` | Paired "wireless" connections — keep editor view tidy across long graphs |
| `ParticleDebugBlock` | Inspection passthrough for the editor |

### Triggers

| Block | Purpose |
|---|---|
| `ParticleTriggerBlock` | Fire another system at the particle position when `condition` is true; supports `Max simultaneous` and `Delay between calls` |
| `SystemBlock.onStart` / `onEnd` | Chain whole systems on lifecycle events |

### Textures

| Block | Purpose |
|---|---|
| `ParticleTextureSourceBlock` | Texture source from URL, data URL, or direct `sourceTexture` |

## Multi-system composition

`NodeParticleSystemSet` can have multiple `SystemBlock` roots. Each becomes its own `ParticleSystem`. Use this for compound effects:

- **Fire + smoke**: one system per material with different blend modes and lifetimes.
- **Projectile**: trail system + impact-burst system, chained via `onEnd` from the trail to the burst.
- **Per-particle sparks**: `ParticleTriggerBlock` checks a condition (e.g. "age > 0.8") and triggers a child sparks system at the particle's world position.

```
[Main SystemBlock] ─ onEnd ─> [Burst SystemBlock]
[Main SystemBlock] ─ particle chain ─ ParticleTriggerBlock(condition, system=Sparks) ─ output ─> [SystemBlock]
```

Composition is preferred over single-system trickery: each system has its own texture, blend mode, capacity, billboard mode, target-stop duration.

## Minimal valid graph

`setToDefault()` (`nodeParticleSystemSet.ts:311`) installs:

```
SystemBlock
  ├── particle from chain:
  │   CreateParticleBlock
  │     ├── (defaults for lifetime, color, size, …)
  │   → BoxShapeBlock
  │     └── (defaults for direction, minEmitBox, maxEmitBox)
  │   → UpdatePositionBlock
  │     └── position = ParticleMathBlock(Add) of:
  │           contextual Position
  │         + contextual ScaledDirection
  ├── emitRate: ParticleInputBlock literal Int
  └── texture:   ParticleTextureSourceBlock
```

This is the safest starting template — copy it, replace the shape, add update blocks.

## Helper: convert classic ParticleSystem to a graph

`nodeParticleSystemSet.helper.ts`:

```ts
import { NodeParticleSystemSetHelper } from "@babylonjs/core/Particles/Node/nodeParticleSystemSet.helper";

const graph = NodeParticleSystemSetHelper.CreateFromParticleSystem(classicParticleSystem);
```

The helper walks the input classic system's properties + gradients and emits an equivalent graph. Useful for migrating hand-authored systems to a designer-editable format.

## Serialization

```ts
const json = set.serialize();           // full graph + editorData
const json = set.serialize([block]);    // subset

set.parseSerializedObject(json);                    // replace
set.parseSerializedObject(json, true /* merge */);  // additive
NodeParticleSystemSet.Parse(json, scene);           // factory
NodeParticleSystemSet.ParseFromSnippetAsync(id, scene);  // pull from babylonjs.com snippet server
```

Texture sources serialize their URL by default. To embed pixel data (offline assets, no host required), set `ParticleTextureSourceBlock.serializedCachedData = true` and the `textureDataUrl` (base64) is included in the JSON.

`editorData` round-trips through serialization so editor reopen preserves node positions, frames, comments, and collapsed state. If you generate graphs programmatically without the editor, leave `editorData = null`.

## Build state & validation

`nodeParticleBuildState.ts` is the per-build context handed to each block's `_build(state)`. It tracks:
- `scene`, the host scene.
- `buildId`, monotonic build counter for diffing.
- `verbose`, optional logging flag.
- Error collector (`emitErrors()` raises any missing-input or invalid-connection errors).
- Async build promise list (`waitForBuildPromisesAsync()`).

Pattern for safe programmatic builds:

```ts
try {
    const runtime = await set.buildAsync(scene, /* verbose */ true);
    runtime.start();
} catch (e) {
    console.error("particle build failed", e);
    // The set is unchanged; you can fix and retry.
}
```

Missing inputs surface as build errors with the offending block's name. Use this for an editor's "Validate" button.

## Editor in detail

`packages/tools/nodeParticleEditor/` — separate React/Vite app, lazy-loaded by `editAsync`. Key parts:

- `nodeParticleEditor.ts` — public `NodeParticleEditor.Show(...)` entry point.
- `graphEditor.tsx` — canvas, node creation, undo/redo, rebuild events.
- `globalState.ts` — shared editor state with observables.
- `blockTools.ts` — palette-name → block factory.
- `serializationTools.ts` — save/load helpers wrapping `NodeParticleSystemSet`.
- `components/preview/previewManager.ts` — isolated `Engine` + `Scene` that builds and runs the graph in a sandbox.
- `graphSystem/*` — UI adapters from `NodeParticleBlock` to the shared node-graph UI infrastructure (also used by NodeMaterial editor and Smart Filter editor).

The editor uses the shared `nodeGraphSystem` package — same graph UI engine as NodeMaterial. The adapters wrap `NodeParticleBlock` for display, and the property panel introspects block decorators (`@editableInPropertyPage`) to render correct controls.

The preview manager pattern is worth borrowing for any custom particle-validation flow:
1. Spin up an isolated `Engine` + offscreen canvas + headless `Scene`.
2. Call `set.buildAsync(previewScene)`.
3. Start the result. Capture errors. Dispose superseded builds cleanly.

## Performance

Per-frame cost equals a hand-authored CPU `ParticleSystem`. The graph compiles **once** at `buildAsync`. After that the runtime is the same `ParticleSystem` you'd get from code.

What matters:
- Number of update blocks → length of the per-particle work queue.
- Texture sampling in `UpdateNoiseBlock` / `UpdateFlowMapBlock` → real CPU cost per particle.
- Particle capacity → linear cost (same as classic).
- Gradient blocks add a small per-particle lookup.

`captureParticlesRenderTime` (see `29-performance/scene-instrumentation.md`) measures the live cost regardless of authoring path.

## Gotchas

- **Build is async.** Texture loads + flow-map / noise texture initialization are async. Always `await buildAsync`.
- **Update order is significant.** Updates fire in chain order. Re-order blocks if one depends on another.
- **`OncePerParticle` random lock** for any random component inside a gradient — otherwise the curve flickers per frame.
- **Two `SystemBlock`s = two ParticleSystems** in the same `ParticleSystemSet`. Each can have its own texture, blend mode, capacity, and start/stop independently via `runtime.systems[i]`.
- **Editor data is editor-only.** Don't reference `editorData` from runtime code — fields are stable only inside the editor.
- **Mesh shape blocks** can serialize cached mesh data (`Serialize cached data` property) for portable graphs that don't need to load the source mesh at runtime. Costs JSON size.
- **The runtime doesn't depend on the editor.** You can `npm install @babylonjs/core` alone and use Node Particle Systems; the editor (`@babylonjs/node-particle-editor`-ish, served as a UMD) is loaded lazily when the user calls `editAsync`.

## Cross-references

- [particle-system-cpu.md](particle-system-cpu.md) — what NodeParticleSystem compiles to.
- [gpu-particle-system.md](gpu-particle-system.md) — when you need GPU instead.
- `30-flow-graph-and-smart-assets/` — the broader graph-authoring trend in Babylon.
- `06-materials-core/node-material.md` — the same node-graph approach for materials.
