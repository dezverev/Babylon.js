# GLSL → WGSL: practical differences

Babylon supports both backends. WebGL uses GLSL ES; WebGPU uses WGSL. This page covers the syntactic and semantic differences you'll actually hit when porting shaders, plus how Babylon abstracts them.

## Type names

| GLSL | WGSL |
|---|---|
| `float` | `f32` |
| `int` | `i32` |
| `uint` | `u32` |
| `bool` | `bool` |
| `vec2/3/4` | `vec2f` / `vec2<f32>` / `vec3f` / `vec4f` |
| `ivec2/3/4` | `vec2i` / `vec2<i32>` etc. |
| `mat3` | `mat3x3f` / `mat3x3<f32>` |
| `mat4` | `mat4x4f` |
| `sampler2D` | (split into separate `texture_2d<f32>` + `sampler`) |
| `samplerCube` | `texture_cube<f32>` + `sampler` |

WGSL splits textures and samplers — important to remember.

## Function declarations

GLSL:
```glsl
vec3 myFunc(vec3 a, float b) { return a * b; }
```

WGSL:
```wgsl
fn myFunc(a: vec3f, b: f32) -> vec3f { return a * b; }
```

WGSL: `fn`, `: Type` postfix, `-> ReturnType`.

## Variable declarations

GLSL: `vec3 x = vec3(0.0);`
WGSL: `var x = vec3f(0.0);` or `let x = vec3f(0.0);` (let is const-by-default)

`let` for constants (won't reassign); `var` for mutable.

## Builtins

| GLSL | WGSL |
|---|---|
| `gl_Position` | `@builtin(position) out: vec4f` (return value of vertex entry) |
| `gl_FragCoord` | `@builtin(position) in: vec4f` (fragment input) |
| `gl_VertexID` | `@builtin(vertex_index) in: u32` |
| `gl_InstanceID` | `@builtin(instance_index) in: u32` |
| `gl_FragColor` | (return value of `@fragment` entry) |
| `gl_NumWorkGroups` | `@builtin(num_workgroups) in: vec3u` |
| `gl_GlobalInvocationID` | `@builtin(global_invocation_id) in: vec3u` |
| `gl_LocalInvocationID` | `@builtin(local_invocation_id) in: vec3u` |

WGSL builtins are explicit annotations on entry-point parameters / return values.

## Entry-point decorators

GLSL: vertex / fragment shaders are separate files; entry is `main()`.

WGSL: one file can have multiple entry points, distinguished by `@vertex`, `@fragment`, `@compute`:

```wgsl
@vertex
fn vsMain(@builtin(vertex_index) v: u32) -> @builtin(position) vec4f {
    return vec4f(/* ... */);
}

@fragment
fn fsMain() -> @location(0) vec4f {
    return vec4f(1.0, 0.0, 0.0, 1.0);
}

@compute @workgroup_size(64)
fn csMain(@builtin(global_invocation_id) id: vec3u) {
    // ...
}
```

## Attributes & varyings (vertex ↔ fragment)

GLSL:
```glsl
// vertex
attribute vec3 position;
varying vec3 vColor;
// fragment
varying vec3 vColor;
```

WGSL: explicit `@location(n)` for inter-stage interpolation:
```wgsl
// vertex
struct VOut { @builtin(position) pos: vec4f; @location(0) color: vec3f; }
@vertex fn vsMain(@location(0) position: vec3f) -> VOut { /* ... */ }

// fragment
@fragment fn fsMain(@location(0) color: vec3f) -> @location(0) vec4f { ... }
```

Locations are explicit numeric slots, like GLSL `layout(location=0) in vec3 position` in GLSL 4.5+.

## Uniform & storage buffers

GLSL uniform:
```glsl
uniform vec3 cameraPos;
uniform mat4 worldViewProjection;
```

WGSL uniform (must be inside a struct):
```wgsl
struct Uniforms {
    cameraPos: vec3f,
    worldViewProjection: mat4x4f,
}
@group(0) @binding(0) var<uniform> u: Uniforms;

// access:
let pos = u.cameraPos;
```

Bind groups (`@group(N) @binding(M)`) are mandatory in WGSL. Babylon supplies them via the `bindingsMapping` option on `ComputeShader` or via the engine's automatic mapping for materials.

## Texture sampling

GLSL:
```glsl
uniform sampler2D myTex;
vec4 c = texture(myTex, uv);
```

WGSL:
```wgsl
@group(0) @binding(0) var myTex: texture_2d<f32>;
@group(0) @binding(1) var mySampler: sampler;
let c = textureSample(myTex, mySampler, uv);
```

Sampling requires explicit sampler argument. There's no implicit `texture()` overload that picks a sampler.

## Common functions

| GLSL | WGSL |
|---|---|
| `mix(a, b, t)` | `mix(a, b, t)` |
| `clamp(x, a, b)` | `clamp(x, a, b)` |
| `length(v)` | `length(v)` |
| `normalize(v)` | `normalize(v)` |
| `dot(a, b)` | `dot(a, b)` |
| `cross(a, b)` | `cross(a, b)` |
| `pow(a, b)` | `pow(a, b)` |
| `mod(a, b)` | `(a) % (b)` (operator, not function) |
| `fract(x)` | `fract(x)` |
| `inversesqrt(x)` | `inverseSqrt(x)` |
| `dFdx` / `dFdy` | `dpdx` / `dpdy` |

Most math functions are the same name. Watch out for `mod` — `%` is the operator form.

## Babylon's processor

Babylon ships `IShaderProcessor` implementations (`Engines/WebGPU/webgpuShaderProcessor*.ts`) that can transpile GLSL ES 3.00 to WGSL automatically for some standard patterns. The output isn't always pretty (you'll see `${"function"}` style mangling) but it works for most material code.

When you author a custom `ShaderMaterial`, you have two options:

1. **Single-language**: write GLSL. WebGPU backend tries to transpile.
2. **Dual-language**: write GLSL in `Effect.ShadersStore` AND WGSL in `Effect.ShadersStoreWGSL`. Babylon picks the right one per backend. Reliable but duplicative.

For `ComputeShader`, the second approach is the only option — there's no GLSL → WGSL compute path.

## Includes

Both backends support `#include<name>`. The processor looks up the chunk in:

- GLSL: `Effect.IncludesShadersStore[name]`
- WGSL: `Effect.IncludesShadersStoreWGSL[name]`

You must provide both if your custom shader uses includes across backends.

## Backend probing

```ts
if (engine.isWebGPU) {
    // use WGSL path
} else {
    // use GLSL path
}

// Or check feature:
if (engine.getCaps().supportComputeShaders) {
    // compute available
}
```

## When you don't have to care

If you only use built-in materials (Standard, PBR, NodeMaterial), Babylon handles everything. The shader system only matters when you:
- Write a `ShaderMaterial`
- Write a custom post-process
- Write a `ComputeShader`
- Extend a material via `MaterialPlugin`
- Author NodeMaterial blocks with embedded shader code

For these, dual-language authoring (write both GLSL and WGSL) is the safe path.
