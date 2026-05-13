# Effect & ShaderStore

`packages/dev/core/src/Materials/effect.ts` — `Effect` is the compiled-program wrapper that every Babylon material and post-process eventually hands to the engine for a draw call.

## Two layers

```
ShaderStore.ShadersStore[name]            <- raw GLSL/WGSL source by name
ShaderStore.IncludesShadersStore[name]    <- chunk source for #include<name>
ShaderStore.ShadersStoreWGSL[name]        <- WGSL source (WebGPU backend)
ShaderStore.IncludesShadersStoreWGSL[name]

Effect(name + defines + attribs + samplers + uniforms)
  -> shader processor walks source, resolves includes
  -> compiles via engine
  -> cached: Engine reuses if same name + defines hash
```

## ShaderStore

A simple registry. Populated at module load by side-imports from the source `.fx` files (Babylon ships TypeScript wrappers that put `Effect.ShadersStore["foo"] = "..."` on import).

```ts
import { Effect } from "@babylonjs/core";

// Read what's registered:
console.log(Object.keys(Effect.ShadersStore));

// Add a custom shader:
Effect.ShadersStore["myShaderVertexShader"]   = `...vs source...`;
Effect.ShadersStore["myShaderFragmentShader"] = `...fs source...`;

// Add an include chunk:
Effect.IncludesShadersStore["myUtils"] = `
    float remap(float v, float a, float b, float c, float d) {
        return c + (v - a) * (d - c) / (b - a);
    }
`;
```

The naming convention is `<name>VertexShader` and `<name>FragmentShader`. Then you reference the shader by `<name>`.

WebGPU variants live in `Effect.ShadersStoreWGSL` (and `IncludesShadersStoreWGSL`). If you only register GLSL, WebGPU loads will fail at compile.

## Effect construction

```ts
public constructor(
    baseName: string | IShaderPath,
    attributesNamesOrOptions: string[] | IEffectCreationOptions,
    uniformsNamesOrEngine: string[] | AbstractEngine,
    samplers: Nullable<string[]>,
    engine?: AbstractEngine,
    defines?: Nullable<string>,
    fallbacks?: Nullable<EffectFallbacks>,
    onCompiled?: Nullable<(effect: Effect) => void>,
    onError?: Nullable<(effect: Effect, errors: string) => void>,
    indexParameters?: any,
    key?: string,
    shaderLanguage?: ShaderLanguage,
    extraInitializationsAsync?: () => Promise<void>,
);
```

`baseName` can be:
- A string (matches `Effect.ShadersStore["<baseName>VertexShader"]` and `<baseName>FragmentShader`)
- An `IShaderPath` object with explicit `vertex` and `fragment` entries (use for asymmetric or already-pre-processed source)

`defines` is a newline-separated string like `"#define USE_NORMAL\n#define MAX_LIGHTS 4"`. The processor inlines them at the top of vs/fs source.

`fallbacks` is an `EffectFallbacks` instance describing simpler variants to try if compile fails. PBR uses this extensively to recover from missing extensions.

## Effect lifecycle

```ts
const effect = engine.createEffect(...);

if (effect.isReady()) { /* bind & draw */ }
else { effect.onCompiled.add((e) => { /* defer */ }); }
```

Effect compilation is **synchronous** on WebGL by default but the engine may defer if `parallelShaderCompile` extension is available. On WebGPU, compilation is async.

Always check `isReady()` before binding — or use `material.forceCompilation(mesh, callback)` to pre-warm.

## Caching

The engine maintains an `_compiledEffects` map. Two effects with the same name + defines + attributes (key derived from these) share the same compiled program. Material variants ("does this mesh use bones? normal map? alpha test?") drive defines, which produces a unique compiled program per permutation.

Common cause of "1000 shader compiles": you toggle a boolean material option per mesh (e.g. `mesh.alphaTest = mesh.somethingPerMesh`), generating O(N) distinct define sets.

Mitigation: collapse onto a smaller set of permutations, or accept the one-time first-frame cost and pre-warm.

## Pre-warm

```ts
await material.forceCompilationAsync(mesh);
// All defines computed, shader compiled, ready for first draw
```

For NodeMaterial:

```ts
await nodeMat.forceCompilationAsync(mesh);
```

For a PostProcess:

```ts
postProcess.onApplyObservable.addOnce(() => console.log("post process ready"));
postProcess.activate(camera);   // forces compile
```

## `#include<name>` directive

The processor recognizes `#include<bonesDeclaration>` (and the conditional form `#include<lightFragment>[0..maxSimultaneousLights]`) and looks up `bonesDeclaration` in `IncludesShadersStore`.

Babylon ships hundreds of includes covering bone math, morph targets, light loops, fog, shadows, alpha test, depth pre-pass, etc. Reusing them in your custom shader keeps you compatible with the engine's standard features:

```glsl
#include<bonesDeclaration>
#include<morphTargetsVertexGlobalDeclaration>
#include<__decl__lightFragmentDeclaration>

// in main():
#include<morphTargetsVertex>[0..maxSimultaneousMorphTargets]
#include<bonesVertex>
```

The index parameter `[0..maxSimultaneousMorphTargets]` is supplied via the `indexParameters` argument to the Effect constructor.

## Conditional defines

```glsl
#ifdef ALPHATEST
    if (color.a < 0.4) discard;
#endif
```

Defines are strings on the `Effect` config; toggling them produces a fresh compile.

## `Effect.NamesByValuesMap` and resource binding

Once compiled, `Effect` exposes:

```ts
effect.setMatrix("viewProjection", matrix);
effect.setVector3("eyePosition", pos);
effect.setFloat("time", t);
effect.setColor3("color", c);
effect.setTexture("textureSampler", texture);
effect.setStorageBuffer("buf", buffer);   // WebGPU
```

These map to whichever uniform name in the source. WebGPU uses bind groups under the hood; the engine handles the abstraction.

## When to use raw `Effect`

Rarely. You almost always go through `ShaderMaterial` or `PostProcess`, which manage Effects internally.

Direct `Effect` use makes sense for:
- A custom pre-pass that needs bespoke binding
- A `FrameGraphPostProcessTask` with shared shaders
- Tooling that compiles many variants offline

For everything else, `ShaderMaterial` is the right wrapper.
