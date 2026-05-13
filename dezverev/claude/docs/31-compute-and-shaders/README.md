# Compute Shaders & the Shader system

Two related stories: how Babylon's shader pipeline works in general (registers, processes, compiles), and how compute shaders (WebGPU only) plug into that pipeline.

## Layout

| Component | File | Purpose |
|---|---|---|
| `Effect` | `Materials/effect.ts` | Compiled vertex+fragment program; cached by hash |
| `ShaderStore` / `IncludesShadersStore` | `Engines/shaderStore.ts` | Registry of named shader sources and `#include<>` chunks |
| Shader processor | `Engines/Processors/shaderProcessor.ts` | Runs `#define`, `#include`, vertex/fragment processing; can transpile GLSL → WGSL |
| `ComputeShader` | `Compute/computeShader.ts:57` | High-level WebGPU compute shader wrapper |
| `ComputeEffect` | `Compute/computeEffect.ts:68` | Compute analogue of `Effect` (compiled pipeline) |
| `StorageBuffer` | `Buffers/storageBuffer.ts` | GPU storage buffer for read/write data |
| Shader sources GLSL | `Shaders/`, `Shaders/ShadersInclude/` | `.fx` files for WebGL |
| Shader sources WGSL | `ShadersWGSL/`, `ShadersWGSL/ShadersInclude/` | `.fx` files for WebGPU (WGSL syntax) |

## Reading order

1. **[effect-and-shader-store.md](effect-and-shader-store.md)** — Effect lifecycle, ShaderStore, `#include` resolution
2. **[shader-processors.md](shader-processors.md)** — preprocessing, define handling, GLSL ES vs WGSL transform
3. **[glsl-to-wgsl.md](glsl-to-wgsl.md)** — practical syntax differences and Babylon's abstractions
4. **[custom-shader-material.md](custom-shader-material.md)** — `ShaderMaterial` recipes for custom programs
5. **[compute-shader.md](compute-shader.md)** — `ComputeShader` API, bindings, dispatch
6. **[storage-buffers.md](storage-buffers.md)** — `StorageBuffer` for read/write GPU data
7. **[compute-examples.md](compute-examples.md)** — particle integration, image filter, prefix-scan
8. **[shader-snapshots.md](shader-snapshots.md)** — WebGPU snapshot rendering pre-warm
9. **[gotchas.md](gotchas.md)** — feature gates, sampler unit collisions, varying name mangling

## Mental model: the shader pipeline

```
+----- Source ----+      +----- Processor ----+     +----- Effect ------+
| GLSL or WGSL    |  ->  | resolve #include   | ->  | compiled pipeline |
| "myShader.fx"   |      | apply #define      |     | cached in Engine  |
+-----------------+      | vert/frag/compute  |     +-------------------+
                         | WebGL ↔ WebGPU     |             |
                         +--------------------+             v
                                                   bound at draw / dispatch
```

Sources live in `Effect.ShadersStore` keyed by name; `#include<chunkName>` is resolved against `Effect.IncludesShadersStore`. The processor inlines includes, evaluates `#define` conditions, and outputs the final shader string for the target backend.

## Quick examples

### Custom ShaderMaterial (raw GLSL)

```ts
import { ShaderMaterial, Effect } from "@babylonjs/core";

Effect.ShadersStore["myVertexShader"] = `
    precision highp float;
    attribute vec3 position;
    uniform mat4 worldViewProjection;
    void main() { gl_Position = worldViewProjection * vec4(position, 1.0); }
`;
Effect.ShadersStore["myFragmentShader"] = `
    precision highp float;
    void main() { gl_FragColor = vec4(1.0, 0.5, 0.0, 1.0); }
`;

const mat = new ShaderMaterial("my", scene,
    { vertex: "my", fragment: "my" },
    { attributes: ["position"], uniforms: ["worldViewProjection"] },
);
mesh.material = mat;
```

### Custom ComputeShader (WGSL, WebGPU only)

```ts
import { ComputeShader, StorageBuffer } from "@babylonjs/core";

const wgsl = `
@group(0) @binding(0) var<storage, read_write> data: array<f32>;
@compute @workgroup_size(64)
fn main(@builtin(global_invocation_id) id: vec3<u32>) {
    data[id.x] = data[id.x] * 2.0;
}`;

ShaderStore.ShadersStoreWGSL["doubler"] = wgsl;

const compute = new ComputeShader("doubler", engine, "doubler", {
    bindingsMapping: { data: { group: 0, binding: 0 } },
});

const buffer = new StorageBuffer(engine, 1024 * 4);
compute.setStorageBuffer("data", buffer);
compute.dispatchWhenReady(16);   // 16 workgroups × 64 threads = 1024 elements
```

## Backend caveat

Compute shaders **only work on WebGPU**. `engine.getCaps().supportComputeShaders` is `false` on WebGL2. If a feature must run cross-backend, use either:

- A vertex/fragment "compute as pixel shader" (write to a render target, then read back)
- A `GPUParticleSystem` (built-in CPU↔GPU integration via transform feedback)
- Run on CPU

The frame graph (`16-frame-graph/`) has `FrameGraphComputeShaderTask` for declarative compute integration on WebGPU.
