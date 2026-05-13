# Codex Generation Playbook

## Goal

Use the Node Particle Editor code to help Codex generate richer Babylon.js particles by producing typed node-particle graphs instead of ad hoc imperative particle setup.

The target output should be one of:

- TypeScript code that constructs a `NodeParticleSystemSet`.
- Serialized JSON that can be loaded by the Node Particle Editor.
- A reusable graph-fragment function that can be composed into larger effects.

The preferred output is TypeScript construction code, followed by validation and serialization.

## Prompt-To-Graph Pipeline

1. Parse the effect prompt into a particle spec.
2. Select one or more systems.
3. Choose emitter shape per system.
4. Choose creation envelope.
5. Choose motion/update chain.
6. Choose visual evolution.
7. Choose texture/sprite setup.
8. Add optional triggers/sub-emitters.
9. Build and validate.
10. Serialize for editor handoff.

## Particle Spec Template

Use this internal shape before generating blocks:

```ts
type ParticleEffectSpec = {
    name: string;
    systems: Array<{
        name: string;
        role: "primary" | "secondary" | "trail" | "burst" | "ambient";
        shape: "point" | "box" | "sphere" | "cone" | "cylinder" | "mesh";
        capacity: number;
        emitRate: number;
        lifetime: [number, number];
        emitPower: [number, number];
        size: [number, number];
        scale?: [[number, number], [number, number]];
        colors: {
            start: [number, number, number, number];
            mid?: [number, number, number, number];
            end: [number, number, number, number];
        };
        blendMode: "oneone" | "standard" | "add" | "multiply" | "multiplyAdd";
        motion: Array<"basicPosition" | "gravity" | "drag" | "noise" | "attractor" | "flowMap" | "alignAngle">;
        textureUrl: string;
        spriteSheet?: {
            start: number;
            end: number;
            width: number;
            height: number;
            speed: number;
            loop: boolean;
            randomStart: boolean;
        };
        trigger?: {
            condition: "ageNearDeath" | "distanceFromEmitter" | "randomChance";
            targetSystemName: string;
            limit: number;
            delayMs: number;
        };
    }>;
};
```

Codex does not need to persist this exact type. It is a thinking scaffold.

## Default Construction Skeleton

Use direct constructors and `connectTo`:

```ts
import { NodeParticleSystemSet } from "core/Particles/Node/nodeParticleSystemSet";
import { SystemBlock } from "core/Particles/Node/Blocks/systemBlock";
import { CreateParticleBlock } from "core/Particles/Node/Blocks/Emitters/createParticleBlock";
import { SphereShapeBlock } from "core/Particles/Node/Blocks/Emitters/sphereShapeBlock";
import { BasicPositionUpdateBlock } from "core/Particles/Node/Blocks/Update/basicPositionUpdateBlock";
import { ParticleTextureSourceBlock } from "core/Particles/Node/Blocks/particleSourceTextureBlock";

const set = new NodeParticleSystemSet("Generated effect");

const system = new SystemBlock("Main");
const create = new CreateParticleBlock("Create main particles");
const shape = new SphereShapeBlock("Sphere emission");
const move = new BasicPositionUpdateBlock("Move by direction");
const texture = new ParticleTextureSourceBlock("Particle texture");

texture.url = "https://assets.babylonjs.com/core/textures/flare.png";
texture.textureOutput.connectTo(system.texture);

create.particle.connectTo(shape.particle);
shape.output.connectTo(move.particle);
move.output.connectTo(system.particle);

system.capacity = 2000;
system.emitRate.value = 150;

set.systemBlocks.push(system);

await set.buildAsync(scene);
```

Add richer value graphs before connecting to creation/update inputs.

## Reusable Fragment Patterns

### Random Range

Use for lifetime, emit power, size, angle, velocity, and scale variation.

```text
Input min -> Random.min
Input max -> Random.max
Random.output -> target input
```

Recommended lock modes:

- Lifetime, initial size, initial color: `OncePerParticle` or `PerParticle`.
- Emit rate over a system duration: `PerSystem`.
- Flicker/noise-like value: `None`.

### Color Over Lifetime

```text
Age -> Divide.left
Lifetime -> Divide.right
Divide.output -> Gradient.gradient
GradientValue(0.0, startColor) -> Gradient.value0
GradientValue(0.5, midColor) -> Gradient.value1
GradientValue(1.0, endColor) -> Gradient.value2
Gradient.output -> UpdateColor.color
```

Use this for fire cooling into smoke, magic fading out, sparks dimming, water mist fading, and energy trails.

### Size Over Lifetime

```text
Age / Lifetime -> Gradient.gradient
GradientValue(0.0, small)
GradientValue(0.3, large)
GradientValue(1.0, zero)
Gradient.output -> UpdateSize.size
```

Use for smoke expansion, sparks shrinking, bubbles growing then popping, embers fading, and impact rings.

### Basic Motion

```text
Position contextual -> Add.left
ScaledDirection contextual -> Add.right
Add.output -> UpdatePosition.position
```

This is what the default graph does explicitly. `BasicPositionUpdateBlock` is a simpler equivalent when no customization is needed.

### Gravity

```text
Gravity Vector3 -> Multiply.left
Delta system source -> Multiply.right
Multiply.output -> Add Direction.right
Direction contextual -> Add Direction.left
Add Direction.output -> UpdateDirection.direction
```

Use for sparks falling, debris, rain, ash, and fountains.

### Drag

```text
Age / Lifetime -> Drag Gradient.gradient
1 - Drag -> Multiply.left
ScaledDirection -> Multiply.right
Multiply.output -> custom position update
```

Use to slow smoke, embers, magical particles, underwater particles, and dust.

### Noise

```text
Particle flow -> UpdateNoise.particle
TextureSource(noise) -> UpdateNoise.noiseTexture
Vector3 strength -> UpdateNoise.strength
UpdateNoise.output -> next update
```

Use for turbulent smoke, fire, clouds, magical wisps, snow, underwater drift, and portal distortion.

### Attractor

```text
Particle flow -> UpdateAttractor.particle
Vector3 attractor point -> UpdateAttractor.attractor
Float strength -> UpdateAttractor.strength
UpdateAttractor.output -> next update
```

Use for implosions, orbiting magic, suction, vortex centers, and particles drawn to objects.

### Sprite Sheet

```text
CreateParticle.output -> Shape.input -> SetupSpriteSheet.input -> BasicSpriteUpdate.input -> System.particle
```

Use for flipbook smoke, flame, water splashes, animated glyphs, impacts, and debris sheets.

### Sub-Emitter Trigger

```text
Primary particle flow -> Trigger.input
Condition output -> Trigger.condition
Secondary SystemBlock.system -> Trigger.system
Trigger.output -> next primary update or System.particle
```

Use for impact sparks, fire spawning smoke, projectile trail bursts, particle death bursts, and chain reactions.

## Effect Recipes

### Fire With Smoke

Systems:

- Flame system: cone or box shape, additive blend, orange/yellow color gradient, short lifetime, upward direction, noise, size taper.
- Smoke system: sphere or cone shape, standard blend, gray alpha gradient, longer lifetime, slow upward motion, drag/noise, size grows over age.

Key graph choices:

- Flame uses `UpdateNoiseBlock` to make tongues of fire irregular.
- Smoke uses `UpdateSizeBlock` with age gradient to expand.
- Flame can trigger smoke using `ParticleTriggerBlock`, or both systems can run in parallel from the same emitter.

### Magic Portal

Systems:

- Ring particles: cylinder or torus-like mesh emitter if available, additive blend, blue/purple color gradient, attractor toward center or tangential motion.
- Wisps: sphere shape, noise, slow motion, alpha fade.
- Sparks: point or sphere burst, short lifetime, high emit power.

Key graph choices:

- Use `AgeGradient` to drive color and size.
- Use `CameraPosition` or emitter position if orientation-dependent behavior is needed.
- Use `ParticleTriggerBlock` for sporadic sparks.

### Explosion

Systems:

- Flash: sphere burst, very short lifetime, high size, additive blend.
- Sparks: point/sphere, high emit power, gravity, drag, orange-to-dark gradient.
- Smoke: sphere, longer lifetime, noise, size growth, standard blend.

Key graph choices:

- Use `manualEmitCount` and `targetStopDuration` for burst-like behavior.
- Use `SystemBlock.onEnd` to trigger secondary smoke if staged behavior is desired.
- Use `UpdateDirectionBlock` gravity fragment for falling sparks.

### Rain Or Snow Volume

Systems:

- Box emitter above the scene.
- Direction mostly downward.
- Basic position update.
- Optional noise for drift.
- Standard or additive blend depending on texture.

Key graph choices:

- Box min/max defines coverage.
- Low lifetime and high emit rate for rain.
- Longer lifetime, lower emit power, and noise for snow.

### Energy Trail

Systems:

- Point or small sphere emitter attached to moving object.
- Additive blend.
- Color gradient from hot core to transparent.
- Size gradient shrinks over age.
- Optional align angle to direction.

Key graph choices:

- Use `isLocal` carefully depending on emitter attachment.
- Use `BasicPositionUpdateBlock` for cheap motion.
- Use sprite sheet if the trail texture is animated.

## Heuristics For Prompt Interpretation

Map prompt words to graph choices:

- "burst", "explosion", "impact": sphere or point shape, high emit power, short lifetime, manual emit or high short emit rate.
- "flame", "torch", "exhaust": cone or box shape, upward direction, noise, additive blend, orange/yellow/red gradients.
- "smoke", "mist", "fog": sphere/box shape, standard blend, noise, drag, size grows, alpha fades.
- "spark", "ember": point/sphere, gravity, drag, small size, orange-to-dark color, short to medium lifetime.
- "magic", "energy", "portal": additive blend, saturated colors, gradients, noise, attractor or orbit-like math, sub-bursts.
- "rain", "snow", "ash": box shape, directional fall, optional noise, many particles, simple update chain.
- "water", "splash", "foam": point/sphere or mesh, gravity, short lifetime, blue/white transparent gradients, sprite sheets if available.
- "swarm", "vortex", "implosion": attractor, noise, sphere/cylinder shape, multi-system composition.

## Quality Bar For Generated Graphs

A generated graph should be:

- Named clearly.
- Built from real block constructors.
- Type-checked by `connectTo`.
- Validated by `buildAsync`.
- Structured as visible fragments.
- Serialized only after validation.
- Equipped with a texture or explicit reason not to use one.
- Composed of multiple systems when the prompt describes multiple physical materials.

## Anti-Patterns

Avoid:

- Generating raw serialized JSON first.
- Putting all behavior into one huge math chain with unclear names.
- Using `ParticleRandomBlockLocks.None` for lifetime-critical values.
- Omitting texture on visual effects.
- Forgetting `SystemBlock` roots.
- Creating sub-emitter systems that are not connected to `onStart`, `onEnd`, or `ParticleTriggerBlock`.
- Using direct `sourceTexture` if the result must serialize.
- Treating `editorData` as behavior.

## Suggested Codex Tooling

A future helper module could expose:

- `createInput(name, value)` for typed literals.
- `createContext(name, source)` for contextual sources.
- `createSystemSource(name, source)` for time/delta/emitter/camera.
- `randomRange(name, min, max, lockMode)`.
- `ageRatio()`.
- `gradient(name, selector, stops)`.
- `chainParticleFlow(...blocks)`.
- `validateNodeParticleSet(set, scene)`.
- `serializeForEditor(set, layoutHints)`.

That helper should construct real blocks and call `connectTo`. It should not manually stitch JSON.

