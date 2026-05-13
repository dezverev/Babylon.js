# Flow Graph blocks

Every node in a graph extends `FlowGraphBlock`. Two specializations matter for daily use:

- `FlowGraphExecutionBlock` — has a signal flow (executes when triggered).
- `FlowGraphEventBlock` — fires from a scene event (the entry points into the graph).

A third specialization, `FlowGraphAsyncExecutionBlock`, supports asynchronous work (animation finished, delay, network).

Pure data blocks (math, get-property) extend the base `FlowGraphBlock` directly — they don't have signal pins, only data pins.

## Class hierarchy

```
FlowGraphBlock                      base; has data inputs/outputs only
├── (most math, constants, get-property)
│
├── FlowGraphExecutionBlock         adds signal input(s) and signal output(s)
│   ├── FlowGraphExecutionBlockWithOutSignal   — single signal output
│   ├── (set-property, console-log, branch)
│   └── FlowGraphAsyncExecutionBlock           — async (delay, play-anim-and-wait)
│
└── FlowGraphEventBlock             entry point; no signal input, only signal outputs
    ├── FlowGraphSceneReadyEventBlock
    ├── FlowGraphSceneTickEventBlock
    ├── FlowGraphMeshPickEventBlock
    └── ... (one per event type)
```

## Connections: signal vs data

`FlowGraphSignalConnection` — represents control flow. When upstream `signalOutputs.out` fires, downstream `signalInputs.in` runs.

`FlowGraphDataConnection<T>` — represents typed data. Pulled lazily when an execution block reads it.

```ts
// Connect a signal output to a signal input:
eventBlock.signalOutputs.out.connectTo(executionBlock.signalInputs.in);

// Connect a data output to a data input:
constantBlock.dataOutputs.value.connectTo(setPropertyBlock.dataInputs.value);
```

Connection direction: outputs feed inputs. A single output can connect to many inputs; a single input takes one output (typed-graph correctness).

## Block anatomy

```ts
abstract class FlowGraphBlock {
    public name: string;
    public config: { [key: string]: any };                 // static / authored values
    public dataInputs: { [name: string]: FlowGraphDataConnection<unknown> };
    public dataOutputs: { [name: string]: FlowGraphDataConnection<unknown> };
    public metadata?: object;
    public uniqueId: string;

    protected _build(): void;                              // declare inputs/outputs in here
    public configure(): void;
}

abstract class FlowGraphExecutionBlock extends FlowGraphBlock {
    public signalInputs: { [name: string]: FlowGraphSignalConnection };
    public signalOutputs: { [name: string]: FlowGraphSignalConnection };
    public abstract _execute(context: FlowGraphContext, callingSignal: FlowGraphSignalConnection): void;
}

abstract class FlowGraphEventBlock extends FlowGraphExecutionBlock {
    public abstract _getEventType(): FlowGraphEventType;
    public abstract _init(context: FlowGraphContext): void;
}
```

`_execute(context, signal)`: the heart of an execution block. Reads from `dataInputs`, writes to `dataOutputs`, then `signalOutputs.out._activateSignal(context)` to continue downstream.

`_init(context)`: event-block hook to subscribe to scene observables. Called when the graph starts.

## Writing a custom execution block

```ts
import { FlowGraphExecutionBlock } from "@babylonjs/core/FlowGraph/flowGraphExecutionBlock";
import { RichTypeNumber, RichTypeFlowGraphInteger } from "@babylonjs/core/FlowGraph/flowGraphRichTypes";

class FlowGraphMultiplyAndLogBlock extends FlowGraphExecutionBlock {
    public a: FlowGraphDataConnection<number>;
    public b: FlowGraphDataConnection<number>;
    public result: FlowGraphDataConnection<number>;

    constructor(config?: any) {
        super(config);
        this.a = this.registerDataInput("a", RichTypeNumber);
        this.b = this.registerDataInput("b", RichTypeNumber);
        this.result = this.registerDataOutput("result", RichTypeNumber);
    }

    public override _execute(context: FlowGraphContext): void {
        const a = this.a.getValue(context);
        const b = this.b.getValue(context);
        const r = a * b;
        this.result.setValue(r, context);
        console.log(`${a} * ${b} = ${r}`);
        this.out._activateSignal(context);
    }

    public override getClassName(): string {
        return "FlowGraphMultiplyAndLogBlock";
    }
}
```

Register with the block factory so the serializer can rebuild it:

```ts
import { RegisterFlowGraphBlock } from "@babylonjs/core/FlowGraph/Blocks/flowGraphBlockFactory";

RegisterFlowGraphBlock("FlowGraphMultiplyAndLogBlock", FlowGraphMultiplyAndLogBlock);
```

## Rich types

Data connections are typed at the runtime level via `FlowGraphRichType` (`flowGraphRichTypes.ts`):

```ts
RichTypeNumber          // number
RichTypeString          // string
RichTypeBoolean         // boolean
RichTypeVector2         // Vector2
RichTypeVector3         // Vector3
RichTypeVector4         // Vector4
RichTypeColor3 / 4      // Color3 / Color4
RichTypeMatrix          // Matrix
RichTypeQuaternion      // Quaternion
RichTypeFlowGraphInteger // wrapped int (i32 semantics)
RichTypeAny             // unsafe, no type check
```

Use the wrapped integer type (`RichTypeFlowGraphInteger`) when implementing integer math semantics — the glTF interactivity spec demands 32-bit integers, distinct from JS `number`.

## Async blocks

`FlowGraphAsyncExecutionBlock` allows blocks that don't fire `out` immediately:

```ts
class FlowGraphDelayBlock extends FlowGraphAsyncExecutionBlock {
    public duration: FlowGraphDataConnection<number>;

    public override _execute(context: FlowGraphContext): void {
        const d = this.duration.getValue(context);
        this._startPendingTask(context);
        setTimeout(() => {
            this._completePendingTask(context);
            this.out._activateSignal(context);
        }, d * 1000);
    }

    public override _cancelPendingTasks(context: FlowGraphContext): void {
        // clear timers etc. when the graph stops
    }
}
```

Pending tasks are tracked per context so multiple instances of the same graph don't interfere.

## Variables: get & set

`FlowGraphGetVariableBlock` / `FlowGraphSetVariableBlock` read/write named variables in the `FlowGraphContext`. Used for scope-local state (hit points, counters, flags):

```ts
const set = new FlowGraphSetVariableBlock(); set.config.variableName = "hp"; set.value.setValue(100, ctx);
const get = new FlowGraphGetVariableBlock(); get.config.variableName = "hp";
```

## Properties: get & set

`FlowGraphGetPropertyBlock` / `FlowGraphSetPropertyBlock` access object properties via a path string:

```ts
setProp.config.path = "/meshes/Cube_1/position/x";
setProp.value.connectTo(...);
```

The path resolver is `FlowGraphPathConverter` — it walks the scene by JSON Pointer-like paths. Useful for designer-authored graphs that need to address scene objects by name.

## Constants

`FlowGraphConstantBlock` provides a constant data output of any rich type. Drop into the graph as the source of literal values.

## Built-in catalog

See [flow-graph-builtin-blocks.md](flow-graph-builtin-blocks.md) for the exhaustive list.
