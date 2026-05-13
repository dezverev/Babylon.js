# `PostProcess` — Base Class

Defined in `packages/dev/core/src/PostProcesses/postProcess.ts` (1291 lines). Wraps an `EffectWrapper` and renders a full-screen quad with a configurable fragment shader. Almost every other class in `PostProcesses/` extends it.

## Constructor signatures

The class has two overloads followed by a single implementation. Use either form.

```ts
// Compact (recommended)
constructor(name: string, fragmentUrl: string, options?: PostProcessOptions);

// Legacy positional
constructor(
    name: string,
    fragmentUrl: string,
    parameters: Nullable<string[]>,
    samplers: Nullable<string[]>,
    options: number | PostProcessOptions,
    camera: Nullable<Camera>,
    samplingMode?: number,
    engine?: AbstractEngine,
    reusable?: boolean,
    defines?: Nullable<string>,
    textureType?: number,
    vertexUrl?: string,
    indexParameters?: any,
    blockCompilation?: boolean,
    textureFormat?: number,
    shaderLanguage?: ShaderLanguage,
    extraInitializations?: (useWebGPU: boolean, list: Promise<any>[]) => void
);
```

Source: `postProcess.ts:562` and `postProcess.ts:584`.

### `PostProcessOptions`

`postProcess.ts:109`. Extends `EffectWrapperCreationOptions` with post-process-specific fields:

| Field | Default | Notes |
|---|---|---|
| `width`, `height` | — | Absolute size in pixels (used only via the positional `options` param, see below). |
| `size` | `1` | Either a downscale ratio (e.g. `0.5` = half-res) or `{ width, height }`. |
| `camera` | `null` | If set, automatically `camera.attachPostProcess(this)` and `scene.addPostProcess(this)` (`postProcess.ts:678`). |
| `samplingMode` | `Constants.TEXTURE_NEAREST_SAMPLINGMODE` | RTT sampling mode. Most effects override to `BILINEAR_SAMPLINGMODE`. |
| `engine` | scene engine | Required when `camera` is null. |
| `reusable` | `false` | If `true`, two output textures are used so the same `PostProcess` can be referenced twice in one frame (BlurX → BlurY of the same blur kernel). |
| `textureType` | `TEXTURETYPE_UNSIGNED_BYTE` | RTT precision: 0=UByte, 1=Float (RGBA32F), 2=HalfFloat (RGBA16F). Bloom/DOF/HDR pipelines use HalfFloat. |
| `textureFormat` | `TEXTUREFORMAT_RGBA` | RGBA, RG, R… |
| `defines` | `null` | A literal string (`"#define FOO\n#define BAR"`) prepended to both vertex and fragment. |
| `vertexUrl` | `"postprocess"` | Shader-store name of the vertex shader (default emits a quad with `vUV`). |
| `indexParameters` | `undefined` | Map for `#include<…>[start..end]` template expansion (kernel blur uses this). |
| `blockCompilation` | `false` | Defer compile; call `updateEffect()` later. |
| `shaderLanguage` | `GLSL` | `ShaderLanguage.GLSL` or `ShaderLanguage.WGSL`. |
| `effectWrapper` | — | Pre-built `EffectWrapper` (the `Thin…` variant). Used internally by all built-ins now. |
| `uniformBuffers` | `null` | UBO names. |
| `samplers` | `["textureSampler"]` | Sampler names. `textureSampler` is auto-added in the constructor (`postProcess.ts:699`). |
| `uniforms` | `[]` | Uniform names. `scale` is auto-added (`postProcess.ts:707`). |

The fragment shader is referenced by a shader-store name; the loader resolves `"foo"` to `Shaders/foo.fragment.fx` (or `ShadersWGSL/foo.fragment.fx` on WebGPU when `_webGPUReady`).

## Public state

| Property | Type | Default | Source |
|---|---|---|---|
| `name` | `string` | constructor arg | `postProcess.ts:197` |
| `width`, `height` | `number` | `-1` | `postProcess.ts:210` |
| `renderTargetSamplingMode` | `number` | `samplingMode` | `postProcess.ts:231` |
| `clearColor` | `Color4` | unset (uses scene clear color) | `postProcess.ts:236` |
| `autoClear` | `boolean` | `true` | `postProcess.ts:242` |
| `forceAutoClearInAlphaMode` | `boolean` | `false` | `postProcess.ts:249` |
| `alphaMode` | `number` | `ALPHA_DISABLE` | `postProcess.ts:255` (proxy to `_effectWrapper.alphaMode`) |
| `alphaConstants` | `Color4` | unset | `postProcess.ts:267` |
| `enablePixelPerfectMode` | `boolean` | `false` | `postProcess.ts:278` — skip POT-padding logic. |
| `forceFullscreenViewport` | `boolean` | `true` | `postProcess.ts:285` |
| `scaleMode` | `number` | `SCALEMODE_FLOOR` | `postProcess.ts:303` — used when `size` is a ratio. |
| `alwaysForcePOT` | `boolean` | `false` | `postProcess.ts:308` — bloom blur passes set this. |
| `samples` | `number` | `1` | `postProcess.ts:317` — MSAA on the RTT, clamped to `caps.maxMSAASamples`. |
| `adaptScaleToCurrentViewport` | `boolean` | `false` | `postProcess.ts:333` — resize to viewport size rather than canvas. |
| `externalTextureSamplerBinding` | `boolean` | `false` | `postProcess.ts:366` — set `true` if your `onApply` binds `textureSampler` itself. |
| `animations` | `Animation[]` | `[]` | for animating PP params. |
| `inputTexture` | `RenderTargetWrapper` | — | get/set; see `_forcedOutputTexture`. |

`scale` is a special uniform: it scales the quad UVs and is set automatically every frame, including any sub-region rendering. Always include `scale` in custom shaders by using `#include<helperFunctions>` or by letting the engine inject it.

## Observables (events)

All on `postProcess.ts`:

- `onActivateObservable: Observable<Camera>` (line 422). Fired when the post-process is selected for a camera.
- `onSizeChangedObservable: Observable<PostProcess>` (line 440).
- `onApplyObservable: Observable<Effect>` (line 456). Most common: set uniforms / textures here.
- `onBeforeRenderObservable: Observable<Effect>` (line 472). Before the draw call.
- `onAfterRenderObservable: Observable<Effect>` (line 488).
- `onDisposeObservable: Observable<void>` (line 504).
- `onEffectCreatedObservable` (line 415) — proxy of `EffectWrapper`'s.

Sugar setters: `set onActivate`, `set onApply`, `set onBeforeRender`, `set onAfterRender`, `set onSizeChanged` — each clears the previously assigned observer before subscribing the new one (`postProcess.ts:425-499`). Use them only when you want a single observer that you may overwrite later; the `…Observable.add()` form is preferred for additive subscriptions.

## Lifecycle

- `activate(camera, sourceTexture?, createDepthStencilTexture?, faceIndex?, lodLevel?)` — creates / resizes the RTT (`resize()` at `postProcess.ts:870`), then binds it as the framebuffer. Called by `PostProcessManager` for the *next* PP in the chain so the current one renders into it.
- `apply()` — compiles the effect if needed, binds `textureSampler` to the previous PP output, sets the `scale` uniform, fires `onApplyObservable`, returns the bound `Effect`.
- `markTextureDirty()` — forces RTT to be recreated next activation (`postProcess.ts:818`).
- `shareOutputWith(other: PostProcess)` — re-uses `other`'s RTT to save VRAM. Common in `DefaultRenderingPipeline._setAutoClearAndTextureSharing()` to ping-pong (`defaultRenderingPipeline.ts:562`).
- `useOwnOutput()` — undo `shareOutputWith`.
- `updateEffect(defines, uniforms, samplers, indexParameters, onCompiled, onError, vertexUrl, fragmentUrl)` — recompile with new defines/uniforms (`postProcess.ts:795`).
- `getEffect()`, `getCamera()`, `getEngine()`, `getEffectName()`, `getClassName()`.
- `dispose(camera?)` — release RTTs, detach from camera, fire `onDisposeObservable`.

## Texture caching

Each `PostProcess` keeps a private `_textureCache` (`postProcess.ts:822`): per (width, height, channel, depthBuffer, samples) combination, it holds the latest RTT alive for 100 frames after last use. This avoids reallocating when you toggle the pipeline on and off rapidly, but also means tweaking `size` repeatedly leaks short-term until GC.

## Defines

`defines` is a single string. Multiple defines are joined by `\n`, e.g.
```ts
new PostProcess("custom", "myshader", {
    camera,
    defines: "#define USE_COLOR\n#define KERNEL_SIZE 9",
});
```
Most built-ins generate their defines from properties; e.g. `MotionBlurPostProcess.isObjectBased` toggles `OBJECT_BASED` and rebuilds the effect.

## Sharing — `shareOutputWithPostProcess`

When two passes need their own RTT only briefly (e.g. the *second* pass reads from the first then is itself consumed), the second can share the framebuffer of an earlier pass. `DefaultRenderingPipeline` uses a ping-pong pattern between `_prevPostProcess` and `_prevPrevPostProcess` to keep the working-set down to two RTTs even with many enabled effects (`defaultRenderingPipeline.ts:562`).

## WebGPU compatibility

The base class is fully WebGPU-aware. `_gatherImports()` (`postProcess.ts:726`) lazy-imports either the GLSL or WGSL vertex shader. Effects that want WGSL should set `shaderLanguage: ShaderLanguage.WGSL` *and* ship a `.fragment.fx` under `ShadersWGSL/`. `PostProcess.ForceGLSL = true` forces GLSL across all post-processes (back-compat hatch).

## Minimal example

```ts
const pp = new BABYLON.PostProcess("invert", "invert", {
    camera,
    samplingMode: BABYLON.Texture.BILINEAR_SAMPLINGMODE,
    size: 1.0,
});
pp.onApply = (effect) => effect.setFloat("strength", 1.0);
// later:
camera.detachPostProcess(pp);
pp.dispose();
```

`Shaders/invert.fragment.fx` would look like:
```glsl
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform float strength;
void main() {
    vec3 c = texture2D(textureSampler, vUV).rgb;
    gl_FragColor = vec4(mix(c, 1.0 - c, strength), 1.0);
}
```
