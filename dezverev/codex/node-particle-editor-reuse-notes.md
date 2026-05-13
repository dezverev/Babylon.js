# Babylon.js Node Particle Editor Reuse Notes

Scope: `packages/tools/nodeParticleEditor` plus the runtime node particle system under `packages/dev/core/src/Particles/Node`.

## High-Level Finding

The Node Particle Editor is mostly a React UI over Babylon core particle-node classes. The reusable authoring model is not the editor UI itself; it is `NodeParticleSystemSet` plus `NodeParticleBlock` subclasses in `packages/dev/core/src/Particles/Node`.

For Codex-generated particles, the best path is to generate node particle graphs programmatically with the core block classes, validate them with `NodeParticleSystemSet.buildAsync(scene)`, then optionally serialize them to JSON so the visual editor can open and refine them.

## Key Code Paths

- Editor bootstrap: `packages/tools/nodeParticleEditor/src/nodeParticleEditor.ts`
  - Registers display managers, property managers, and type ledger.
  - Stores the supplied `NodeParticleSystemSet` in `GlobalState`.
  - Mounts `GraphEditor`.

- Graph editor: `packages/tools/nodeParticleEditor/src/graphEditor.tsx`
  - `appendBlock` adds `NodeParticleBlock` instances to the graph and `nodeParticleSet.attachedBlocks`.
  - `emitNewBlock` maps palette entries to real block instances through `BlockTools`.
  - `loadGraph` reconstructs the graph from `nodeParticleSet.systemBlocks` and `attachedBlocks`.
  - `buildParticleSystemSet` updates layout metadata and notifies preview/rebuild observers.

- Palette and block factory:
  - `packages/tools/nodeParticleEditor/src/components/nodeList/nodeListComponent.tsx`
  - `packages/tools/nodeParticleEditor/src/blockTools.ts`
  - These files are useful as the canonical list of authorable blocks and UI categories.

- Serialization:
  - `packages/tools/nodeParticleEditor/src/serializationTools.ts`
  - `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.ts`
  - Serialized data is `blocks[]` plus `editorData`. `editorData` is layout/UI metadata, not particle behavior.

- Runtime build:
  - `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.ts`
  - `NodeParticleSystemSet.buildAsync(scene)` walks root `SystemBlock`s, recursively builds connected blocks, and returns a `ParticleSystemSet`.

- Existing conversion cookbook:
  - `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.helper.ts`
  - `ConvertToNodeParticleSystemSetAsync` converts classic `ParticleSystem` data into node graphs. This is the strongest reference for how to construct meaningful graphs.

## Mental Model

A node particle graph is a typed dataflow graph whose root is one or more `SystemBlock`s.

The essential chain is:

1. `CreateParticleBlock` creates a Babylon `ParticleSystem` and defines creation-time properties such as lifetime, emit power, initial color, dead color, scale, size, and angle.
2. A shape block, such as `BoxShapeBlock`, `SphereShapeBlock`, `ConeShapeBlock`, or `MeshShapeBlock`, receives the particle system and installs position/direction creation logic.
3. Update blocks, such as `UpdatePositionBlock`, `UpdateColorBlock`, `UpdateDirectionBlock`, `UpdateSizeBlock`, `UpdateNoiseBlock`, and `UpdateAttractorBlock`, receive and return a particle-system flow. Chaining them controls update order.
4. `SystemBlock` consumes the final particle flow plus texture/emit-rate/system settings and produces the final runtime particle system.

Supporting value graphs feed this chain:

- `ParticleInputBlock` can be a literal, a contextual particle source, or a system source.
- Math/condition/interpolation blocks compute derived values.
- `ParticleRandomBlock` adds controlled randomness with lock modes: none, per particle, per system, or once per particle.
- `ParticleGradientBlock` and `ParticleGradientValueBlock` describe age/time-driven changes.
- `ParticleTriggerBlock` and `SystemBlock.onStart/onEnd` connect particle systems into sub-emitter behaviors.

## Why This Can Help Codex Generate Better Particles

The editor code gives Codex a finite, typed vocabulary for particle authoring. Instead of generating ad hoc imperative particle setup, Codex can generate a structured graph:

- Emitter selection: point, box, sphere, cone, cylinder, mesh, custom.
- Creation envelope: lifetime, emit power, size, scale, angle, color, dead color.
- Temporal behavior: age/lifetime gradients for color, size, velocity, drag, angular speed.
- Forces and motion: gravity, flow map, noise texture, attractors, direction/position updates.
- Visual/render setup: texture, sprite sheets, blend mode, billboard mode, local/global space, capacity, emit rate.
- Composition: triggers and sub-systems for bursts, impacts, trails, secondary effects.

The strongest authoring insight is that complex effects should be composed as reusable graph fragments:

- "Creation fragment": random lifetime + random emit power + random initial color/scale.
- "Motion fragment": contextual position + scaled direction + delta + gravity/drag/noise.
- "Lifetime fragment": age/lifetime ratio feeding gradients.
- "Visual fragment": gradient color/size and sprite cell updates.
- "Event fragment": condition feeding trigger block to spawn a secondary system.

## Practical Codex Reuse Strategy

Recommended generation pipeline:

1. Translate the prompt into a small particle-effect spec:
   - effect type, emitter geometry, spawn rate, lifetime, velocity field, colors, size curve, texture, blend mode, secondary systems.
2. Lower the spec into core block instances, not raw JSON.
   - Use block constructors from `core/Particles/Node/Blocks`.
   - Connect ports with `output.connectTo(input)` for type checking.
   - Add root `SystemBlock`s to `nodeParticleSet.systemBlocks`.
3. Build once against a Babylon `Scene`.
   - `await nodeParticleSet.buildAsync(scene)` catches missing required inputs and async texture issues.
   - It also initializes `attachedBlocks` recursively if starting from root systems.
4. Serialize only after validation:
   - `nodeParticleSet.serialize()` emits editor-loadable JSON.
   - Add optional `editorData.locations` to make the graph readable in the visual editor.
5. Optionally open in Node Particle Editor for manual refinement.

Minimal programmatic shape:

```ts
const set = new NodeParticleSystemSet("Generated effect");

const system = new SystemBlock("Main system");
const create = new CreateParticleBlock("Create particle");
const shape = new SphereShapeBlock("Sphere shape");
const update = new BasicPositionUpdateBlock("Move");
const texture = new ParticleTextureSourceBlock("Texture");

texture.url = "https://assets.babylonjs.com/core/textures/flare.png";
texture.textureOutput.connectTo(system.texture);

create.particle.connectTo(shape.particle);
shape.output.connectTo(update.particle);
update.output.connectTo(system.particle);

system.capacity = 2000;
system.emitRate.value = 200;
set.systemBlocks.push(system);

await set.buildAsync(scene);
const json = set.serialize();
```

## Things To Reuse Directly

- `BlockTools.GetBlockFromString`: good for palette-name-to-block mapping, though for generation direct constructors are clearer.
- `NodeListComponent` categories/tooltips: good as model context for available node vocabulary.
- `nodeParticleSystemSet.helper.ts`: best cookbook for multi-block patterns, especially gradients, drag, velocity, gravity, sprite sheets, flow maps, and noise.
- `SerializationTools.Serialize/Deserialize`: useful when integrating with the editor UI.
- `PreviewManager`: useful pattern for validation and preview because it builds in an isolated scene and reports build errors.

## Things Not To Reuse As Primary Generation Surface

- The React graph UI should not be the main generator target. It is for interaction, layout, properties, undo/redo, drag/drop, and preview.
- Raw JSON should not be the primary generation target unless a schema/validator is added. It is easy to get class names, ids, dynamic ports, and connection names wrong.
- UI `editorData` should be treated as optional layout metadata. The runtime graph lives in the blocks and their connections.

## Authoring Rules Codex Should Follow

- Always have at least one `SystemBlock`.
- Always connect a particle flow into `SystemBlock.particle`.
- Usually connect a texture into `SystemBlock.texture`; missing texture often produces an unhelpful visual even when the graph builds.
- Chain update blocks intentionally because order determines behavior.
- Use `ParticleInputBlock.contextualValue` for per-particle values such as age, lifetime, position, direction, color, scale, and size.
- Use `ParticleInputBlock.systemSource` for system time, delta, emitter position, and camera position.
- Use `ParticleRandomBlock.lockMode` deliberately:
  - `PerParticle` for stable variation during one particle operation.
  - `OncePerParticle` for values that must remain stable over a particle lifetime.
  - `PerSystem` for shared system-level variation.
  - `None` for constantly changing noise-like variation.
- Prefer age/lifetime ratio feeding gradients for polished effects.
- Use triggers/sub-emitters for complex multi-stage effects such as sparks from explosions, fire with smoke, magic impacts, or projectile trails.
- Keep graph fragments named clearly because node names serialize and become the user's visual-editor labels.

## Constraints And Risks

- This is still Babylon's CPU particle system behavior with node-authored creation/update queues; it is not a GPU shader graph.
- Some texture data is not serialized by default. The editor warns about snippet size and embedded textures.
- Mesh emitters and custom shapes need scene/resource handling.
- `buildAsync(scene)` requires a real Babylon scene.
- `NodeParticleSystemSet.serialize()` serializes `attachedBlocks`; if constructing only from root `systemBlocks`, build or otherwise initialize the graph before expecting a complete serialization.
- Dynamic blocks such as `ParticleGradientBlock` extend inputs as ports are connected; programmatic generation should connect in the intended order and then validate.

## Bottom Line

Yes, this code can be reused to let Codex generate better particles, but the reusable unit is the core node-particle graph API, not the visual editor. The editor is valuable as a source of block vocabulary, UI metadata, serialization behavior, and preview/validation patterns. A Codex particle generator should produce typed `NodeParticleSystemSet` graphs, validate with `buildAsync`, and serialize the result for handoff to the Node Particle Editor.
