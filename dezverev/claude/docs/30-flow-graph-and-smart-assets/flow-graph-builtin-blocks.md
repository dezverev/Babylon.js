# Built-in Flow Graph blocks

Catalog of every block currently in `packages/dev/core/src/FlowGraph/Blocks/`. Block names use the `FlowGraphBlockNames` enum (`Blocks/flowGraphBlockNames.ts`).

## Event blocks (`Blocks/Event/`)

| Block | File | Fires on |
|---|---|---|
| `FlowGraphSceneReadyEventBlock` | `flowGraphSceneReadyEventBlock.ts` | `scene.onReadyObservable` |
| `FlowGraphSceneTickEventBlock` | `flowGraphSceneTickEventBlock.ts` | every `scene.onBeforeRenderObservable` |
| `FlowGraphMeshPickEventBlock` | `flowGraphMeshPickEventBlock.ts` | pointer pick on a configured mesh |
| `FlowGraphPointerDownEventBlock` | `flowGraphPointerDownEventBlock.ts` | any pointer-down |
| `FlowGraphPointerUpEventBlock` | `flowGraphPointerUpEventBlock.ts` | any pointer-up |
| `FlowGraphPointerMoveEventBlock` | `flowGraphPointerMoveEventBlock.ts` | pointer move |
| `FlowGraphPointerOverEventBlock` | `flowGraphPointerOverEventBlock.ts` | pointer enters configured mesh |
| `FlowGraphPointerOutEventBlock` | `flowGraphPointerOutEventBlock.ts` | pointer leaves configured mesh |
| `FlowGraphKeyDownEventBlock` | `flowGraphKeyDownEventBlock.ts` | keyboard key pressed (commit `e9dbd23d31`) |
| `FlowGraphKeyUpEventBlock` | `flowGraphKeyUpEventBlock.ts` | keyboard key released (commit `e9dbd23d31`) |
| `FlowGraphKeyboardEventBlock` | `flowGraphKeyboardEventBlock.ts` | generic keyboard event (legacy combined) |
| `FlowGraphPhysicsCollisionEventBlock` | `flowGraphPhysicsCollisionEventBlock.ts` | physics V2 collision event for configured body |
| `FlowGraphSoundEndedEventBlock` | `flowGraphSoundEndedEventBlock.ts` | a configured sound finishes |
| `FlowGraphReceiveCustomEventBlock` | `flowGraphReceiveCustomEventBlock.ts` | another graph's `FlowGraphSendCustomEvent` |
| `FlowGraphSendCustomEventBlock` | `flowGraphSendCustomEventBlock.ts` | sender side of the cross-graph event channel |

`KeyDown`/`KeyUp` event blocks (added in `e9dbd23d31 feat(flowGraph): Add keyboard event blocks`) read configured key codes from `config.keys` and fire when matched. The companion data block `FlowGraphIsKeyPressedBlock` (in `Blocks/Data/`) exposes the current key state as a data output for query-style usage.

## Execution blocks (`Blocks/Execution/`)

### Control flow (`Blocks/Execution/ControlFlow/`)

| Block | Purpose |
|---|---|
| `FlowGraphBranchBlock` | If/else: based on `condition: boolean` data input, fire `onTrue` or `onFalse` signal |
| `FlowGraphSequenceBlock` | Fire `out_0`, `out_1`, `out_2`, ... in order |
| `FlowGraphForLoopBlock` | Classic `for (i = start; i < end; i += step)` with `loopBody` and `completed` signals |
| `FlowGraphWhileLoopBlock` | `while (condition)` loop |
| `FlowGraphDoNBlock` | Fire `out` only the first N times you signal `in` |
| `FlowGraphFlipFlopBlock` | Alternate between `outA` and `outB` on each signal |
| `FlowGraphSwitchBlock` | Multi-way branch on a data value |
| `FlowGraphMultiGateBlock` | Open one of N gates depending on internal counter |
| `FlowGraphTimerBlock` | Fire `out` after `duration` seconds |
| `FlowGraphThrottleBlock` | Pass through signals at most once per `duration` |
| `FlowGraphWaitAllBlock` | Wait for all configured signals before firing `out` |
| `FlowGraphDebounceBlock` | Pass through only if `duration` seconds have passed since last signal |

### Animation (`Blocks/Execution/Animation/`)

| Block | Purpose |
|---|---|
| `FlowGraphPlayAnimationBlock` | Start an `AnimationGroup` or `Animatable` |
| `FlowGraphStopAnimationBlock` | Stop a running animation |
| `FlowGraphPauseAnimationBlock` | Pause without rewinding |
| `FlowGraphAnimateToBlock` | Animate a property to a target value with optional easing |
| `FlowGraphInterpolationBlock` | Lerp a value over time (general-purpose) |

### Audio (`Blocks/Execution/Audio/`)

| Block | Purpose |
|---|---|
| `FlowGraphPlayAudioBlock` | Play a sound (V2) |
| `FlowGraphPauseAudioBlock` | Pause |
| `FlowGraphStopAudioBlock` | Stop |

### Physics (`Blocks/Execution/Physics/`)

| Block | Purpose |
|---|---|
| `FlowGraphApplyForceBlock` | Apply force/impulse to a `PhysicsBody` |
| `FlowGraphSetMotionTypeBlock` | Switch a body between static / dynamic / animated |

### Property / variable

| Block | Purpose |
|---|---|
| `FlowGraphSetPropertyBlock` | Set any property via path (`/meshes/X/position/y`) |
| `FlowGraphSetVariableBlock` | Set a named variable in the context |
| `FlowGraphConsoleLogBlock` | `console.log` for debug |

## Data blocks (`Blocks/Data/`)

### Math (`Blocks/Data/Math/`) — extensive

`FlowGraphBinaryOperationBlock`, `FlowGraphUnaryOperationBlock`, `FlowGraphTernaryOperationBlock`, `FlowGraphConstantOperationBlock`, `FlowGraphCachedOperationBlock` provide the runtime engine; named subclasses cover every common op:

- Arithmetic: Add, Subtract, Multiply, Divide, Modulo, Negate, Absolute, Sign
- Trig: Sin, Cos, Tan, Asin, Acos, Atan, Atan2, Sinh, Cosh, Tanh
- Exponential: Pow, Exp, Sqrt, Log, Log2, Log10
- Comparison: Equals, NotEquals, GreaterThan, LessThan, GreaterOrEqual, LessOrEqual
- Logic: And, Or, Not, Xor
- Bitwise: BitAnd, BitOr, BitNot, BitXor, BitShiftLeft, BitShiftRight
- Vector: Dot, Cross, Normalize, Length, Distance, Lerp, Slerp
- Matrix: Multiply, Inverse, Determinant, Transpose
- Quaternion: Multiply, Inverse, FromEulerAngles, ToEulerAngles
- Misc: Min, Max, Clamp, Round, Floor, Ceil, Fract, Step, Smoothstep

### Other Data blocks

| Block | Purpose |
|---|---|
| `FlowGraphConstantBlock` | Output a constant value of any rich type |
| `FlowGraphConditionalDataBlock` | Choose between two data inputs based on a condition |
| `FlowGraphDataSwitchBlock` | Multi-way data choice |
| `FlowGraphGetVariableBlock` | Read a named variable from context |
| `FlowGraphGetPropertyBlock` | Read a property by path |
| `FlowGraphGetAssetBlock` | Resolve an asset reference (mesh/material/texture/animation) |
| `FlowGraphDebugBlock` | Inline debugger; emits a value to a debug observable |
| `FlowGraphIsKeyPressedBlock` | Boolean output: is configured key currently down |
| `FlowGraphTransformCoordinatesSystemBlock` | LH↔RH coordinate conversion |

### Data/Physics

| Block | Purpose |
|---|---|
| `FlowGraphRaycastBlock` | Cast a ray; outputs hit point / normal / body |

### Data/Audio

Audio query blocks for state (is-playing, current-time, etc.).

### Data/Transformers

Conversion blocks: vector ↔ scalar component, matrix → euler, etc.

### Data/Utils

Random number, time stamps, scene lookups.

## How to use the factory

```ts
import { FlowGraphBlockFactory, FlowGraphBlockNames } from "@babylonjs/core/FlowGraph/Blocks";

const addBlock = FlowGraphBlockFactory.CreateBlock(FlowGraphBlockNames.AddNumbers, { name: "addHP" });
```

The factory is what the serializer uses; using it directly future-proofs your code against block renames.

## Custom blocks: register them

If you serialize a graph that uses a custom block, the parser needs to know how to recreate it:

```ts
import { RegisterFlowGraphBlock } from "@babylonjs/core/FlowGraph/Blocks/flowGraphBlockFactory";

RegisterFlowGraphBlock("MyCustomBlock", MyCustomBlock);
```

Without registration the parser logs a warning and the block is omitted on load.
