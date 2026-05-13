# ComputeShader

`packages/dev/core/src/Compute/computeShader.ts:57`

**WebGPU only**. Wraps a WGSL compute shader plus its bindings into a dispatchable object.

```ts
export class ComputeShader {
    public readonly uniqueId: number;
    public name: string;
    public fastMode: boolean = false;             // computeShader.ts:98

    constructor(
        name: string,
        engine: AbstractEngine,
        shaderPath: IComputeShaderPath | string,
        options: IComputeShaderOptions,
    );

    public setTexture(name: string, texture: BaseTexture, bindSampler?: boolean): void;
    public setTextureSampler(name: string, sampler: TextureSampler): void;
    public setStorageTexture(name: string, texture: BaseTexture): void;
    public setVideoTexture(name: string, texture: VideoTexture): void;
    public setExternalTexture(name: string, texture: ExternalTexture): void;
    public setUniformBuffer(name: string, buffer: UniformBuffer): void;
    public setStorageBuffer(name: string, buffer: StorageBuffer): void;

    public isReady(): boolean;
    public dispatch(x: number, y?: number, z?: number): boolean;
    public dispatchWhenReady(x: number, y?: number, z?: number, onCompiled?: (s: ComputeShader) => void): Promise<boolean>;
    public dispatchIndirect(buffer: StorageBuffer, offset?: number): boolean;

    public getOutputTexture(): Nullable<InternalTexture>;
    public clone(): ComputeShader;
    public dispose(): void;
}
```

## Options

```ts
export interface IComputeShaderOptions {
    bindingsMapping: ComputeBindingMapping;
    defines?: string[];
    entryPoint?: string;          // default "main"
    processFinalCode?: Nullable<(code: string) => string>;
}
```

`bindingsMapping` is required: WGSL bindings are addressed by `@group(g) @binding(b)`, but JS code refers to them by name. The mapping connects the two.

```ts
const bindings: ComputeBindingMapping = {
    inputData:  { group: 0, binding: 0 },
    outputData: { group: 0, binding: 1 },
    params:     { group: 0, binding: 2 },
};
```

Babylon assigns bind groups sequentially in the order entries appear in the map.

## Minimal example: doubling a buffer

```ts
import { ComputeShader, StorageBuffer, ShaderStore } from "@babylonjs/core";

ShaderStore.ShadersStoreWGSL["doublerComputeShader"] = `
@group(0) @binding(0) var<storage, read_write> data: array<f32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
    data[id.x] = data[id.x] * 2.0;
}`;

const compute = new ComputeShader("doubler", engine, "doubler", {
    bindingsMapping: { data: { group: 0, binding: 0 } },
});

// 1024 floats:
const buffer = new StorageBuffer(engine, 1024 * 4);
// Optionally seed it:
buffer.update(new Float32Array([1, 2, 3, /* ... */]));

compute.setStorageBuffer("data", buffer);

await compute.dispatchWhenReady(1024 / 64);   // 16 workgroups × 64 threads

// Read back:
const result = await buffer.read();
console.log("doubled:", new Float32Array(result));
```

`dispatchWhenReady(x, y?, z?)` awaits pipeline compilation, then dispatches. For tight render-loop usage, prefer `dispatchWhenReady` once during setup, then `dispatch` per frame.

## Bindings recap

| WGSL syntax | Babylon API |
|---|---|
| `var<uniform> x: T` | `setUniformBuffer("x", uniformBuffer)` |
| `var<storage, read> x: array<T>` | `setStorageBuffer("x", storageBuffer)` |
| `var<storage, read_write> x: array<T>` | `setStorageBuffer("x", storageBuffer)` |
| `texture_2d<f32>` | `setTexture("x", baseTexture)` |
| `texture_storage_2d<...>` | `setStorageTexture("x", baseTexture)` |
| `sampler` | `setTextureSampler("x", textureSampler)` |
| `texture_external` | `setVideoTexture` / `setExternalTexture` |

Each binding's name in the JS API must match the key in `bindingsMapping`.

## Workgroup size

The `@workgroup_size(x, y, z)` decorator on the entry point fixes the threads per workgroup. Common patterns:

- 1D: `@workgroup_size(64)` — good for buffer ops; 64 is a sweet spot on most GPUs.
- 2D: `@workgroup_size(8, 8)` for image processing — 64 threads, tile-friendly.
- 3D: `@workgroup_size(4, 4, 4)` for volumetric.

Total threads per workgroup capped at 256 on most browsers. The `dispatch(x, y, z)` arguments are *workgroup counts*, not thread counts — multiply by workgroup_size to get total threads.

```
For N elements with workgroup_size 64:
   dispatch(Math.ceil(N / 64))
```

## Output texture

```ts
const output = compute.getOutputTexture();
// returns the first storage_texture in bindings, if any
```

Useful for image-processing compute. The output texture can be wrapped in a `RawTexture` or assigned to a material's `diffuseTexture`.

## Indirect dispatch

```ts
compute.dispatchIndirect(indirectBuffer, offset);
```

The dispatch dimensions come from GPU-side data (first 3 uint32s starting at `offset`). Useful when dispatch counts are computed by an earlier compute pass — avoids GPU→CPU roundtrip.

## `fastMode`

```ts
compute.fastMode = true;   // computeShader.ts:98
```

Skips the per-dispatch `isReady` + bind-state-dirty checks. Use when you know:
- The shader is ready (you successfully dispatched once)
- The bindings haven't changed since last dispatch

Mainly relevant for compute shaders dispatched every frame.

## Cloning

```ts
const copy = compute.clone();
// shares pipeline cache but has its own binding state
copy.setStorageBuffer("data", otherBuffer);
```

## Disposal

```ts
compute.dispose();
```

Releases bind groups, GPU pipelines (cached at the engine level, not strictly disposed), and internal references.

## Frame graph integration

For declarative compute scheduling, use `FrameGraphComputeShaderTask` (see `16-frame-graph/`). The task wraps `ComputeShader` with input/output dependency tracking so the graph can order it correctly relative to render passes.
