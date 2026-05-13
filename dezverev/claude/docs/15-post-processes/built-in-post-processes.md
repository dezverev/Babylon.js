# Built-in Post-Processes

This is the catalog of `PostProcess` subclasses shipped in `packages/dev/core/src/PostProcesses/`. The "Thin" siblings (`thinXxxPostProcess.ts`) are the underlying `EffectWrapper`s that hold uniform state and the shader URL; the public `XxxPostProcess` is the camera-attached wrapper. Use the thin variants when you want to compose effects inside a `PostProcessRenderEffect` without a camera (e.g. inside another pipeline).

## Catalog

| Class | File | Fragment shader | Purpose |
|---|---|---|---|
| `PassPostProcess` | `passPostProcess.ts` | `pass.fragment` | Identity (sample input → write). Used as chain-head separator. |
| `BlackAndWhitePostProcess` | `blackAndWhitePostProcess.ts` | `blackAndWhite.fragment` | Desaturate with degree control. |
| `BlurPostProcess` | `blurPostProcess.ts` | `kernelBlur.fragment` | Linear-sample Gaussian blur in a `direction` with `kernel` size. |
| `ChromaticAberrationPostProcess` | `chromaticAberrationPostProcess.ts` | `chromaticAberration.fragment` | RGB shift. |
| `ColorCorrectionPostProcess` | `colorCorrectionPostProcess.ts` | `colorCorrection.fragment` | 16-wide LUT color grading. |
| `ConvolutionPostProcess` | `convolutionPostProcess.ts` | `convolution.fragment` | Generic 3×3 kernel. |
| `DisplayPassPostProcess` | `displayPassPostProcess.ts` | `displayPass.fragment` | Inspector preview helper. |
| `ExtractHighlightsPostProcess` | `extractHighlightsPostProcess.ts` | `extractHighlights.fragment` | Step 1 of bloom: threshold-clamp. |
| `FilterPostProcess` | `filterPostProcess.ts` | `filter.fragment` | Apply an arbitrary matrix-based color filter. |
| `FxaaPostProcess` | `fxaaPostProcess.ts` | `fxaa.fragment` | NVIDIA FXAA 3.11. |
| `GrainPostProcess` | `grainPostProcess.ts` | `grain.fragment` | Noise overlay. |
| `HighlightsPostProcess` | `highlightsPostProcess.ts` | `highlights.fragment` | Boost bright areas (used by lens pipeline). |
| `ImageProcessingPostProcess` | `imageProcessingPostProcess.ts` | `imageProcessing.fragment` | Tone mapping, color curves/grading LUT, vignette, contrast, exposure, dithering. |
| `MotionBlurPostProcess` | `motionBlurPostProcess.ts` | `motionBlur.fragment` | Object- or camera-based blur using velocity buffer. |
| `RefractionPostProcess` | `refractionPostProcess.ts` | `refraction.fragment` | Sample a refraction texture with depth offset. |
| `SharpenPostProcess` | `sharpenPostProcess.ts` | `sharpen.fragment` | Edge-detect sharpen. |
| `StereoscopicInterlacePostProcess` | `stereoscopicInterlacePostProcess.ts` | `stereoscopicInterlace.fragment` | Interleave two stereo eyes. |
| `SubSurfaceScatteringPostProcess` | `subSurfaceScatteringPostProcess.ts` | `subSurfaceScattering.fragment` | Burley SSS (PrePass-driven). |
| `TonemapPostProcess` | `tonemapPostProcess.ts` | `tonemap.fragment` | Standalone tone map (Hable/Reinhard/HejiDawson/Photographic). |
| `VolumetricLightScatteringPostProcess` | `volumetricLightScatteringPostProcess.ts` | `volumetricLightScattering.fragment` | God rays. |
| `BloomMergePostProcess`, `CircleOfConfusionPostProcess`, `DepthOfFieldBlurPostProcess`, `DepthOfFieldMergePostProcess`, `ScreenSpaceCurvaturePostProcess`, `ScreenSpaceReflectionPostProcess` | various | various | Internal building blocks for composite effects. |
| `AnaglyphPostProcess`, `VRDistortionCorrectionPostProcess`, `VRMultiviewToSingleviewPostProcess` | various | various | XR / stereo helpers. |

## Detail per effect

### `BlurPostProcess`
File: `blurPostProcess.ts:20`.
```ts
new BlurPostProcess(name, direction: Vector2, kernel: number, options, camera, samplingMode?, engine?, reusable?, textureType?, defines?, blockCompilation?, textureFormat?);
```
Run it twice — once with `new Vector2(1,0)` and once `(0,1)` — for a separable Gaussian. The kernel is in *pixels* of the **output** RTT; internally it uses bilinear-sample halving to keep tap-count low. Set `packedFloat = true` to pack/unpack floats when input is an encoded float texture.

### `FxaaPostProcess`
File: `fxaaPostProcess.ts:18`. No tunables; defines `FXAA_QUALITY__PRESET=12` and similar. Place **after** tonemap when you want FXAA on LDR pixels (default behaviour in `DefaultRenderingPipeline`, which appends FXAA last).

### `SharpenPostProcess`
File: `sharpenPostProcess.ts:20`.
- `colorAmount` — proportion of the original color preserved. Setting to `0` shows raw edge detection. Default `1`.
- `edgeAmount` — sharpness. Default `0.3`.

### `GrainPostProcess`
File: `grainPostProcess.ts:17`.
- `intensity` — default `30`.
- `animated` — randomize seed per frame (vs frozen pattern).

### `ChromaticAberrationPostProcess`
File: `chromaticAberrationPostProcess.ts:18`.
- `aberrationAmount` — pixel shift. Default `30`.
- `radialIntensity` — multiplier per-pixel based on distance from `centerPosition` (so the effect concentrates at the edges). Default `0`.
- `direction: Vector2` — shift direction (normalized). Default `(0.707, 0.707)`. Set to `(0,0)` to use the radial direction from `centerPosition`.
- `centerPosition: Vector2` — default `(0.5, 0.5)`. Coords are 0-1 of the screen.
- `screenWidth`, `screenHeight` — required when used outside a pipeline.

### `ColorCorrectionPostProcess` — LUT-based grading
File: `colorCorrectionPostProcess.ts:28`. Pass a `colorTableUrl` to a 256×16 LUT (the famous Unreal RGB table). The LUT slices a 16³ cube into a strip; the shader decodes it. Authoring tools: photo apps that emit Unreal-style strips.
```ts
new ColorCorrectionPostProcess("cc", "assets/cinematic-lut.png", 1.0, camera);
```

### `ConvolutionPostProcess`
File: `convolutionPostProcess.ts:20`. Takes a flat 9-number kernel for a 3×3. Stock kernels available as statics:
- `ConvolutionPostProcess.EdgeDetect0Kernel` / `EdgeDetect1Kernel` / `EdgeDetect2Kernel`
- `SharpenKernel`, `EmbossKernel`, `GaussianKernel`

### `ImageProcessingPostProcess` — the all-in-one color stage
File: `imageProcessingPostProcess.ts:18`. Pulls all settings from a shared `ImageProcessingConfiguration` (by default `scene.imageProcessingConfiguration`). All knobs are proxies onto that config:

| Property | Type | Notes |
|---|---|---|
| `exposure` | number | Linear multiplier pre-tonemap. Default `1`. |
| `contrast` | number | Default `1`. |
| `toneMappingEnabled` | boolean | Default `false`. |
| `toneMappingType` | `0` Standard, `1` ACES, `2` KHR_PBR_Neutral | `ImageProcessingConfiguration.TONEMAPPING_STANDARD/_ACES/_KHR_PBR_NEUTRAL` at `imageProcessingConfiguration.ts:25-37`. |
| `colorCurvesEnabled` | boolean | Enables `colorCurves: ColorCurves` (lift/gamma/gain). |
| `colorGradingEnabled` | boolean | Enables `colorGradingTexture: BaseTexture` (a 3D LUT). |
| `vignetteEnabled` | boolean | Plus `vignetteColor: Color4`, `vignetteWeight`, `vignetteStretch`, `vignetteCenterX/Y`, `vignetteCameraFov`, `vignetteBlendMode` (multiply / opaque). |
| `ditheringEnabled` | boolean | Plus `ditheringIntensity`. |
| `fromLinearSpace` | boolean | When `true`, applies sRGB conversion before color ops. Default `false`. |

The default pipeline (`DefaultRenderingPipeline`) constructs this PP and feeds it `scene.imageProcessingConfiguration` (`defaultRenderingPipeline.ts:645`). Tweaking any property of that config rebuilds the pipeline if `isEnabled` toggles.

```ts
const ipp = pipeline.imageProcessing; // from DefaultRenderingPipeline
ipp.toneMappingEnabled = true;
ipp.toneMappingType = BABYLON.ImageProcessingConfiguration.TONEMAPPING_ACES;
ipp.exposure = 1.2;
ipp.contrast = 1.05;
ipp.vignetteEnabled = true;
ipp.vignetteColor = new BABYLON.Color4(0, 0, 0, 0);
ipp.vignetteWeight = 1.5;
```

### `MotionBlurPostProcess`
File: `motionBlurPostProcess.ts:34`.
- `motionStrength` — default `1`.
- `motionBlurSamples` — default `32` (rebuilds shader on change).
- `isObjectBased` — when `true` (default), uses velocity per pixel (object + camera). When `false`, uses pure camera-velocity from view-projection delta.
- `excludeSkinnedMesh(mesh)` — skip bone-velocity for that mesh (cost saver).
- Constructor takes `forceGeometryBuffer: boolean | GeometryBufferRenderer` — set `true` to use `GeometryBufferRenderer` instead of `PrePassRenderer` for the velocity texture.

Velocity is auto-enabled on `scene.geometryBufferRenderer.enableVelocity` or via `PrePassRenderer` (motion-blur `PrePassEffectConfiguration`).

### `TonemapPostProcess` — standalone tone mapper
File: `tonemapPostProcess.ts:19`. Operators: `TonemappingOperator.Hable | Reinhard | HejiDawson | Photographic` (`thinTonemapPostProcess.ts:6`).
```ts
new TonemapPostProcess("tm", BABYLON.TonemappingOperator.Hable, 1.0, camera);
```
For full color control prefer `ImageProcessingPostProcess` (which has Standard + ACES + KHR_PBR_Neutral and per-camera exposure curves).

### `RefractionPostProcess`
File: `refractionPostProcess.ts:20`. Heat-haze / underwater look using a tintable refraction normal-map texture.
- `color: Color3` — base tint.
- `depth: number` — distortion strength.
- `colorLevel: number` — 0..1 tint mix.
- Texture loaded from `refractionTextureUrl` on first activation.

### `ExtractHighlightsPostProcess` (and `BloomEffect`)
`extractHighlightsPostProcess.ts:15`. Step 1 of bloom: pixels below `threshold` (luminance) → black. `_exposure` is used by the bloom merge.

Bloom is provided as a `PostProcessRenderEffect` composite called `BloomEffect` (`bloomEffect.ts:15`), which chains:
1. `ExtractHighlightsPostProcess` (downscale + threshold)
2. `BlurPostProcess` (horizontal)
3. `BlurPostProcess` (vertical)
4. `BloomMergePostProcess` (add back to original)

```ts
new BloomEffect(scene, bloomScale=0.5, bloomWeight=0.15, bloomKernel=64, pipelineTextureType, blockCompilation);
```
Properties: `threshold`, `weight`, `kernel` (proxied to the thin effect). Don't instantiate it directly inside a chain — use `DefaultRenderingPipeline.bloomEnabled = true`.

### Depth Of Field — `DepthOfFieldEffect`
`depthOfFieldEffect.ts:36`. Composite of `CircleOfConfusionPostProcess` + several `DepthOfFieldBlurPostProcess` X/Y pairs + `DepthOfFieldMergePostProcess`. Quality controlled by `DepthOfFieldEffectBlurLevel` (`Low`, `Medium`, `High` — `depthOfFieldEffect.ts:18`).

Properties (proxied to thin effect):
- `focalLength` — millimeters. Default `50`.
- `fStop` — aperture. Default `1.4`. Smaller = blurrier.
- `focusDistance` — millimeters (= scene units × 1000). Default `2000`.
- `lensSize` — virtual sensor size, default `50`mm. Aperture = `lensSize / fStop`.

Set `depthOfField.depthTexture` to the depth render of the active camera (the pipeline does this automatically when `depthOfFieldEnabled = true`, see `defaultRenderingPipeline.ts:608`).

### `SubSurfaceScatteringPostProcess`
File: `subSurfaceScatteringPostProcess.ts:22`. Burley-style SSS that consumes irradiance, depth, and sqrt-albedo from `PrePassRenderer`. Requires `scene.subSurfaceConfiguration` to be active (used by `PBRMaterial.subSurface.isTranslucencyEnabled = true`). Wired by the renderer; you rarely construct it manually.

### `VolumetricLightScatteringPostProcess`
File: `volumetricLightScatteringPostProcess.ts:134`. God rays via radial blur from a mesh's screen position.
- `mesh: Mesh` — emitter mesh (auto-creates a billboard if you pass `undefined`).
- `attachedNode` — alternative to `mesh.position`.
- `customMeshPosition` + `useCustomMeshPosition = true` — manual position override.
- `excludedMeshes`, `includedMeshes` — pass filter.
- `exposure` (`0.3`), `decay` (`0.96815`), `weight` (`0.58767`), `density` (`0.926`) — classic Mitchell god-ray params.
- `samples` — passed via define `NUM_SAMPLES`, default `100`.
- `invert` — flip light/scatter direction. Default `true`.

```ts
const vls = new BABYLON.VolumetricLightScatteringPostProcess(
    "vls", 1.0, camera, sunMesh, 100, BABYLON.Texture.BILINEAR_SAMPLINGMODE,
    engine, false, scene);
```

## Sampling mode default

Effects mostly default to `Texture.BILINEAR_SAMPLINGMODE` in their constructors (FXAA, Sharpen, Bloom). `PostProcess`'s own default is `TEXTURE_NEAREST_SAMPLINGMODE` (which is rarely what you want for a continuous filter; that's why effects override).

## Per-camera attach pattern

Every constructor accepts a `camera` param; when present the PP is appended to that camera's chain. You can also attach later:
```ts
const fxaa = new BABYLON.FxaaPostProcess("fxaa", 1, null);
camera.attachPostProcess(fxaa);
camera2.attachPostProcess(fxaa);   // attach to multiple cameras
camera.detachPostProcess(fxaa);
```
Same `PostProcess` instance running on two cameras is supported; pass `reusable: true` if you need to use it more than once *within* the same camera (e.g. Blur ping-pong).
