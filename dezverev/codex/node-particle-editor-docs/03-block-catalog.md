# Block Catalog

This catalog is based on block constructors in `packages/dev/core/src/Particles/Node/Blocks` and the editor palette in `packages/tools/nodeParticleEditor/src/components/nodeList/nodeListComponent.tsx`.

## Connection Types

`NodeParticleBlockConnectionPointTypes` includes:

- `Int`
- `Float`
- `Vector2`
- `Vector3`
- `Matrix`
- `Particle`
- `Texture`
- `Color4`
- `FloatGradient`
- `Vector2Gradient`
- `Vector3Gradient`
- `Color4Gradient`
- `System`
- `AutoDetect`
- `BasedOnInput`
- `Undefined`

`AutoDetect` means the port type is inferred from a value or connected source. `BasedOnInput` means an output type follows one of the block inputs.

## System

### SystemBlock

Inputs:

- `particle: Particle`
- `emitRate: Int`
- `texture: Texture`
- `translationPivot: Vector2`
- `textureMask: Color4`
- `targetStopDuration: Float`
- `onStart: System`
- `onEnd: System`

Output:

- `system: System`

Editable properties:

- Blend mode.
- Capacity.
- Manual emit count.
- Start delay.
- Update speed.
- Pre-warm cycles and step offset.
- Billboard enabled and billboard mode.
- Local/global space.
- Dispose on stop.
- Do not start.
- Rendering group id.
- Custom shader metadata, if assigned programmatically.

Use as the root of each runtime particle system.

## Inputs And Textures

### ParticleInputBlock

Output:

- `output: <configured type>`

Modes:

- Literal value.
- Contextual source.
- System source.

Use for constants, exposed controls, particle context, system time/delta, emitter position, and camera position.

### ParticleTextureSourceBlock

Output:

- `texture: Texture`

Sources:

- URL.
- Data URL.
- Direct `sourceTexture` object.

Serialization notes:

- `url`, `invertY`, and `serializedCachedData` are serialized.
- `textureDataUrl` is serialized only when `serializedCachedData` is true.
- Direct `sourceTexture` is not serialized.

Use for particle textures, noise textures, and flow-map textures.

## Creation And Shape Blocks

### CreateParticleBlock

Inputs:

- `emitPower: Float`
- `lifeTime: Float`
- `color: Color4`
- `colorDead: Color4`
- `scale: Vector2` or Float-compatible
- `angle: Float`
- `size: Float`

Output:

- `particle: Particle`

Use at the beginning of every particle flow.

### BoxShapeBlock

Inputs:

- `particle: Particle`
- `direction1: Vector3`
- `direction2: Vector3`
- `minEmitBox: Vector3`
- `maxEmitBox: Vector3`

Output:

- `output: Particle`

Good for volumes, rain/snow regions, fire beds, rectangular sprays, and environmental fields.

### PointShapeBlock

Inputs:

- `particle: Particle`
- `direction1: Vector3`
- `direction2: Vector3`

Output:

- `output: Particle`

Good for sparks, muzzle flashes, magic impact centers, and simple fountains.

### SphereShapeBlock

Inputs:

- `particle: Particle`
- `radius: Float`
- `radiusRange: Float`
- `directionRandomizer: Float`
- `direction1: Vector3`
- `direction2: Vector3`

Output:

- `output: Particle`

Editable property:

- `isHemispheric`

Good for explosions, aura shells, smoke puffs, portals, and omnidirectional bursts.

### ConeShapeBlock

Inputs:

- `particle: Particle`
- `radius: Float`
- `angle: Float`
- `radiusRange: Float`
- `heightRange: Float`
- `directionRandomizer: Float`
- `direction1: Vector3`
- `direction2: Vector3`

Output:

- `output: Particle`

Editable property:

- `emitFromSpawnPointOnly`

Good for jets, fire cones, exhaust, beam sprays, and fountains.

### CylinderShapeBlock

Inputs:

- `particle: Particle`
- `radius: Float`
- `height: Float`
- `radiusRange: Float`
- `directionRandomizer: Float`
- `direction1: Vector3`
- `direction2: Vector3`

Output:

- `output: Particle`

Good for columns, rings, tornado-like starts, and vertical volumes.

### MeshShapeBlock

Inputs:

- `particle: Particle`
- `direction1: Vector3`
- `direction2: Vector3`

Output:

- `output: Particle`

Editable properties:

- Serialize cached data.
- Use normals for direction.
- Use vertex color for color.
- World space.

Good for particles emitted from surfaces, silhouettes, destructible mesh flakes, and model-shaped effects.

### CustomShapeBlock

Input:

- `particle: Particle`

Output:

- `output: Particle`

Good when the caller can provide custom position/direction generator callbacks. Less useful for portable serialized generation.

### SetupSpriteSheetBlock

Input:

- `particle: Particle`

Output:

- `output: Particle`

Editable properties:

- Start cell.
- End cell.
- Sprite cell width and height.
- Sprite cell change speed.
- Loop.
- Random start cell.

Use for animated particle textures such as smoke flipbooks, flames, magic glyphs, debris sheets, and foam.

## Update Blocks

### BasicPositionUpdateBlock

Input:

- `particle: Particle`

Output:

- `output: Particle`

Applies the common position update from direction and direction scale.

### UpdatePositionBlock

Inputs:

- `particle: Particle`
- `position: Vector3`

Output:

- `output: Particle`

Sets particle position from a computed vector.

### UpdateDirectionBlock

Inputs:

- `particle: Particle`
- `direction: Vector3`

Output:

- `output: Particle`

Sets particle direction from a computed vector.

### UpdateColorBlock

Inputs:

- `particle: Particle`
- `color: Color4`

Output:

- `output: Particle`

Sets particle color from a computed color.

### BasicColorUpdateBlock

Input:

- `particle: Particle`

Output:

- `output: Particle`

Applies the built-in color step progression.

### UpdateScaleBlock

Inputs:

- `particle: Particle`
- `scale: Vector2`

Output:

- `output: Particle`

Sets particle scale.

### UpdateSizeBlock

Inputs:

- `particle: Particle`
- `size: Float`

Output:

- `output: Particle`

Sets particle size.

### UpdateAngleBlock

Inputs:

- `particle: Particle`
- `angle: Float`

Output:

- `output: Particle`

Sets particle angle.

### AlignAngleBlock

Input:

- `particle: Particle`

Output:

- `output: Particle`

Editable property:

- Alignment offset in radians.

Use to orient particles along their direction.

### UpdateAgeBlock

Inputs:

- `particle: Particle`
- `age: Float`

Output:

- `output: Particle`

Sets particle age. Use carefully because it can alter lifetime behavior.

### BasicSpriteUpdateBlock

Input:

- `particle: Particle`

Output:

- `output: Particle`

Applies basic sprite cell progression.

### UpdateSpriteCellIndexBlock

Inputs:

- `particle: Particle`
- `cellIndex: Int`

Output:

- `output: Particle`

Sets sprite cell index from a computed integer.

### UpdateNoiseBlock

Inputs:

- `particle: Particle`
- `noiseTexture: Texture`
- `strength: Vector3`

Output:

- `output: Particle`

Adds texture-sampled noise to direction. Requires texture content access and async build readiness.

### UpdateFlowMapBlock

Inputs:

- `particle: Particle`
- `flowMap: Texture`
- `strength: Float`

Output:

- `output: Particle`

Uses a flow map texture to push particle position.

### UpdateAttractorBlock

Inputs:

- `particle: Particle`
- `attractor: Vector3`
- `strength: Float`

Output:

- `output: Particle`

Pulls particles toward a point.

## Math, Logic, And Value Processing

### ParticleMathBlock

Inputs:

- `left: AutoDetect`
- `right: AutoDetect`

Output:

- `output: BasedOnInput`

Operations:

- Add.
- Subtract.
- Multiply.
- Divide.
- Max.
- Min.

Supports scalars, vectors, and colors with scalar adaptation where valid.

### ParticleNumberMathBlock

Inputs:

- `left: AutoDetect`
- `right: AutoDetect`

Output:

- `output: BasedOnInput`

Operations in the editor include Modulo and Pow.

### ParticleVectorMathBlock

Inputs:

- `left: Vector3`
- `right: Vector3`

Output:

- `output: Float`

Operations in the editor include Dot and Distance.

### ParticleTrigonometryBlock

Input:

- `input: AutoDetect`

Output:

- `output: BasedOnInput`

Operations in the editor include Abs, ArcCos, ArcSin, ArcTan, Cos, Exp, Exp2, Log, Sin, Sign, Tan, Sqrt, Negate, OneMinus, Reciprocal, Round, Floor, Fract, Ceiling, ToDegrees, and ToRadians.

### ParticleVectorLengthBlock

Input:

- `input: AutoDetect`

Output:

- `output: Float`

Use to derive speed/magnitude from vectors.

### ParticleConverterBlock

Inputs:

- `color: Color4`
- `xyz: Vector3`
- `xy: Vector2`
- `zw: Vector2`
- `x: Float`
- `y: Float`
- `z: Float`
- `w: Float`

Outputs:

- `color: Color4`
- `xyz: Vector3`
- `xy: Vector2`
- `zw: Vector2`
- `x: Float`
- `y: Float`
- `z: Float`
- `w: Float`

Use for channel-level manipulation.

### ParticleConditionBlock

Inputs:

- `left: Float`
- `right: Float`
- `ifTrue: AutoDetect`
- `ifFalse: AutoDetect`

Output:

- `output: BasedOnInput`

Tests:

- Equal.
- NotEqual.
- LessThan.
- GreaterThan.
- LessOrEqual.
- GreaterOrEqual.
- Xor.
- Or.
- And.

Use for threshold behaviors, conditional sub-emitter triggers, and curve gating.

## Interpolation And Gradients

### ParticleLerpBlock

Inputs:

- `left: AutoDetect`
- `right: AutoDetect`
- `gradient: Float`

Output:

- `output: BasedOnInput`

Interpolates between two typed values.

### ParticleNLerpBlock

Inputs:

- `left: AutoDetect`
- `right: AutoDetect`
- `gradient: Float`

Output:

- `output: BasedOnInput`

Normalized lerp behavior.

### ParticleSmoothStepBlock

Inputs:

- `value: AutoDetect`
- `edge0: Float`
- `edge1: Float`

Output:

- `output: BasedOnInput`

Use to soften thresholds.

### ParticleStepBlock

Inputs:

- `value: AutoDetect`
- `edge: Float`

Output:

- `output: BasedOnInput`

Use to create hard thresholds.

### ParticleGradientValueBlock

Input:

- `value: AutoDetect`

Output:

- `output: BasedOnInput`, translated to a gradient type.

Editable property:

- Reference, from 0 to 1.

Use as one stop in a gradient.

### ParticleGradientBlock

Inputs:

- `gradient: Float`
- `value0: AutoDetect`
- Additional `valueN` inputs are added dynamically as stops are connected.

Output:

- `output: BasedOnInput`, translated from gradient type back to value type.

Use for lifetime curves, system emit-rate curves, size over age, color over age, velocity over age, drag over age, and angular speed over age.

## Random, Local, And Utility

### ParticleRandomBlock

Inputs:

- `min: AutoDetect`
- `max: AutoDetect`

Output:

- `output: BasedOnInput`

Lock modes:

- None.
- Per particle.
- Per system.
- Once per particle.

Use to create variation. Choose lock mode deliberately.

### ParticleClampBlock

Inputs:

- `value: AutoDetect`
- `min: Float`
- `max: Float`

Output:

- `output: BasedOnInput`

Use to bound values.

### ParticleFloatToIntBlock

Input:

- `input: AutoDetect`

Output:

- `output: Int`

Use for sprite cell indices or integer emit rates.

### ParticleLocalVariableBlock

Input:

- `input: AutoDetect`

Output:

- `output: BasedOnInput`

Use for temporary scoped values in more complex graphs.

### ParticleDebugBlock

Input:

- `input: AutoDetect`

Output:

- `output: BasedOnInput`

Use for inspection/debugging in the editor.

### ParticleElbowBlock

Input:

- `input: AutoDetect`

Output:

- `output: BasedOnInput`

Pure organization passthrough.

### ParticleTeleportInBlock / ParticleTeleportOutBlock

`ParticleTeleportInBlock` input:

- `input: AutoDetect`

`ParticleTeleportOutBlock` output:

- `output: BasedOnInput`

Use for invisible graph routing and reusable long-distance connections in the editor.

## Trigger

### ParticleTriggerBlock

Inputs:

- `input: Particle`
- `condition: Float`
- `system: System`

Output:

- `output: Particle`

Editable properties:

- Max simultaneous.
- Delay between calls.

Use for sub-emitter events, such as sparks on impact, smoke after flame particles, or secondary burst systems.

