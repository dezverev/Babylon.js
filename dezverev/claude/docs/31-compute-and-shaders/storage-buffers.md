# StorageBuffer

`packages/dev/core/src/Buffers/storageBuffer.ts`

A GPU-side buffer that can be both read and written by compute shaders, and read by render shaders. WebGPU only. The plumbing for CPU↔GPU data exchange in compute pipelines.

```ts
export class StorageBuffer {
    constructor(engine: AbstractEngine, size: number, creationFlags?: number, label?: string);

    public getBuffer(): DataBuffer;
    public update(data: ArrayBufferView | DataBuffer): void;
    public read(offset?: number, size?: number, buffer?: ArrayBufferView): Promise<ArrayBufferView>;
    public dispose(): void;
}
```

`size` is in **bytes**.

## Creation flags

```ts
import { Constants } from "@babylonjs/core/Engines/constants";

// Read-write (default for compute shader output):
new StorageBuffer(engine, 4096,
    Constants.BUFFER_CREATIONFLAG_STORAGE | Constants.BUFFER_CREATIONFLAG_READWRITE);

// Indirect dispatch buffer:
new StorageBuffer(engine, 16,
    Constants.BUFFER_CREATIONFLAG_STORAGE | Constants.BUFFER_CREATIONFLAG_INDIRECT);

// Vertex/index buffer + storage (compute writes, render reads):
new StorageBuffer(engine, 64 * 1024,
    Constants.BUFFER_CREATIONFLAG_STORAGE | Constants.BUFFER_CREATIONFLAG_VERTEX);
```

Flags combine to express usage. Use the minimum necessary — `READWRITE` adds GPU-side state tracking overhead.

## Upload from CPU

```ts
const buf = new StorageBuffer(engine, 1024 * 4);
const data = new Float32Array(1024);
for (let i = 0; i < 1024; i++) data[i] = Math.random();
buf.update(data);
```

`update()` is synchronous on the JS side (returns immediately) but the GPU upload is queued. Subsequent compute dispatches see the new data.

## Read back to CPU

```ts
const result = await buf.read();
// result: ArrayBufferView (same total size as the buffer)
const floats = new Float32Array(result.buffer, result.byteOffset, result.byteLength / 4);
```

`read()` returns a Promise because GPU→CPU readback requires a fence. It stalls until the GPU completes any in-flight work that writes to this buffer.

Partial read:

```ts
const sub = await buf.read(64, 32);   // bytes 64..96
```

## Partial update

`update()` overwrites the whole buffer from byte 0. For sub-range updates, allocate a separate small buffer and copy GPU-side via compute. Babylon doesn't expose a `updateSubData(offset, data)` directly.

## Usage in ComputeShader

```ts
ShaderStore.ShadersStoreWGSL["sum"] = `
@group(0) @binding(0) var<storage, read> input: array<f32>;
@group(0) @binding(1) var<storage, read_write> output: atomic<u32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3u) {
    atomicAdd(&output, u32(input[id.x] * 1000.0));
}`;

const inBuf  = new StorageBuffer(engine, 1024 * 4);
const outBuf = new StorageBuffer(engine, 4,
    Constants.BUFFER_CREATIONFLAG_STORAGE | Constants.BUFFER_CREATIONFLAG_READWRITE);
inBuf.update(new Float32Array(1024).fill(0.5));
outBuf.update(new Uint32Array([0]));

const sum = new ComputeShader("sum", engine, "sum", {
    bindingsMapping: {
        input:  { group: 0, binding: 0 },
        output: { group: 0, binding: 1 },
    },
});
sum.setStorageBuffer("input", inBuf);
sum.setStorageBuffer("output", outBuf);

await sum.dispatchWhenReady(16);
const result = new Uint32Array(await outBuf.read());
console.log("sum * 1000 =", result[0]);
```

## Atomics

WGSL supports `atomic<u32>` and `atomic<i32>` for race-free updates from many invocations. Use `atomicAdd`, `atomicMin`, `atomicMax`, `atomicAnd`, `atomicOr`, `atomicXor`, `atomicExchange`, `atomicCompareExchangeWeak`.

Atomics work on storage buffer entries — useful for parallel reductions, histograms, free-list allocators.

## Sharing with vertex buffers

A storage buffer can also serve as a vertex buffer (with the right flag). Use case: GPU particle systems where a compute shader updates particle positions and the vertex shader reads them directly. No CPU roundtrip.

```ts
const positions = new StorageBuffer(engine, particleCount * 3 * 4,
    Constants.BUFFER_CREATIONFLAG_STORAGE | Constants.BUFFER_CREATIONFLAG_VERTEX);
// compute writes; mesh.setVerticesBuffer reads
```

## Indirect-dispatch buffers

```ts
const indirect = new StorageBuffer(engine, 16,
    Constants.BUFFER_CREATIONFLAG_STORAGE | Constants.BUFFER_CREATIONFLAG_INDIRECT);

// fill from a previous compute that determines dispatch count
const counts = new Uint32Array([1024, 1, 1]);
indirect.update(counts);

dependentCompute.dispatchIndirect(indirect, 0);
```

The buffer's first 12 bytes (3 × u32) are the workgroup counts. Useful for chained compute where the count is GPU-determined.

## Read-only optimization

A buffer used only as read-only input (no `@binding` with `read_write`) can use `read` storage qualifier in WGSL:

```wgsl
var<storage, read> data: array<f32>;
```

WebGPU may map it to faster memory. The Babylon API doesn't expose explicit hint — the WGSL declaration is what matters.

## Memory budget

WebGPU implementations typically allow ~256 MB of storage buffer memory total. Per-buffer max is implementation-defined; 128 MB per buffer is common on modern GPUs.

Mobile GPUs (Quest, mobile Safari) have much lower limits (~128 MB total). Don't allocate per-frame.

## Dispose

```ts
buf.dispose();
```

Releases the GPU resource. After dispose, the buffer is unusable; any compute shader still bound to it will error on next dispatch.

## Common patterns

**Ping-pong**: two buffers swap roles between frames. Frame N reads A, writes B; frame N+1 reads B, writes A. Avoids data races without atomics.

**Free list**: compute shaders write completion indices to a head-tracked stack. Atomics ensure unique slots.

**Histograms**: many threads `atomicAdd` into bucket entries. Race-free, cheap on modern GPUs.

**Sparse update**: a count + active-index buffer drives a sparse update kernel that only touches the cells listed. Avoids paying for inactive cells.
