# Hardware scaling & dynamic resolution

When the GPU is the bottleneck, the cheapest win is to render at a lower internal resolution and upscale. Babylon's `hardwareScalingLevel` is the knob.

## The API

```ts
engine.setHardwareScalingLevel(level: number): void;
engine.getHardwareScalingLevel(): number;
```

`level` is a divisor. `1` = render at native canvas pixel size. `2` = render at half size in each dimension (quarter pixel count). `0.5` = render at 2× supersampled. Values below 1 cost more; values above 1 cost less.

```ts
engine.setHardwareScalingLevel(2);   // half-res render, upscale to canvas size
```

The canvas DOM size stays the same; the WebGL/WebGPU framebuffer underneath is scaled. The browser handles upscaling via canvas CSS scaling (typically bilinear).

## Dynamic resolution scaling

Pair with `gpuFrameTimeCounter` to adapt over time:

```ts
const ei = new EngineInstrumentation(engine);
ei.captureGPUFrameTime = true;

const TARGET_MS = 14;   // 14 ms ≈ 70 fps target with headroom
let level = 1;

scene.onAfterRenderObservable.add(() => {
    const gpuMs = ei.gpuFrameTimeCounter.lastSecAverage / 1_000_000;
    if (gpuMs > TARGET_MS * 1.2 && level < 2) {
        level = Math.min(2, level + 0.1);
        engine.setHardwareScalingLevel(level);
    } else if (gpuMs < TARGET_MS * 0.7 && level > 1) {
        level = Math.max(1, level - 0.1);
        engine.setHardwareScalingLevel(level);
    }
});
```

Hysteresis matters: scale up/down slowly to avoid oscillation. The `1.2` and `0.7` thresholds give a stable window.

## When it helps

- **Fragment-bound scenes**: PBR materials, large screens, post-fx pipelines. Half-res renders are ~3-4× cheaper.
- **Mobile**: phones and Quest 2/3 benefit hugely.

## When it doesn't

- **Vertex-bound scenes**: hundreds of skinned characters at low poly count. Hardware scaling doesn't reduce vertex work.
- **Draw-call bound**: scaling pixels doesn't reduce the count of draw commands.

For these you need different fixes — see `materials-and-meshes-perf.md`.

## Integer scaling

Some games (pixel-art, retro aesthetic) want exact integer upscaling without filtering. Set the canvas style:

```css
canvas { image-rendering: pixelated; }
```

Then use `setHardwareScalingLevel(2)`. Browser scales 2× nearest-neighbour to the canvas display size — clean pixels.

## With XR

WebXR has its own resolution control via `WebXRSessionManager.framebufferScaleFactor`. `hardwareScalingLevel` does not apply during an active XR session. For Quest 2/3 dynamic resolution, use `XRWebGLLayer.fixedFoveation` and the session's `requestRenderState`.

## With post-processes

Some post-fx (FXAA, bloom) use intermediate textures sized relative to the render target. They inherit the scaled resolution automatically. Pipelines that explicitly create full-resolution textures (custom subsurface scattering, etc.) may need their `scaleMode` adjusted manually:

```ts
postProcess.alwaysForcePOT = true;
postProcess.scaleMode = Constants.SCALEMODE_FLOOR;   // or NEAREST or CEILING
```

## Caveats

- Calling `setHardwareScalingLevel` allocates new framebuffers — don't call it every frame.
- The minimum useful level is ~0.5 (2× supersampling); below that, GPU memory cost balloons.
- The maximum useful level depends on your fragment cost — typically `1.5` is the largest you'd go without visible blur.
