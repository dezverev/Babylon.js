# Gotchas: Probes, Domes, and Default Helpers

## Reflection Probe RTT capture cost

A `ReflectionProbe` is **six** scene renders to a cube target every refresh. Concrete budget for a frame:

```
cost ≈ 6 × (number of meshes in renderList)
        × (per-mesh draw cost at probe.size resolution)
        + cube-mipmap-generation cost (if generateMipMaps)
```

Common mistakes:

- **`renderList` left at default (`null` / "everything").** Always populate `renderList` explicitly. The probe's RTT will only render meshes you push into the list (`reflectionProbe.ts:251-257`).
- **Forgetting to exclude the reflector mesh itself.** If a chrome sphere is in its own probe's `renderList`, you get either a self-occluding result or a runaway recursion-of-blackness depending on the material. Exclude the host mesh.
- **`refreshRate = 1` everywhere.** For static rooms, set `refreshRate = REFRESHRATE_RENDER_ONCE` (0) and call `probe.cubeTexture.resetRefreshCounter()` only on game events. Even at 60 FPS, an "every 3 frames" cadence is invisible for rough surfaces (roughness ≥ 0.4) and saves ~67% of the probe cost.
- **MSAA on probes.** `probe.samples = 4` quadruples bandwidth. Almost never worth it — reflections are usually blurred by roughness anyway.
- **`useFloat = true` by default.** HDR cubes cost 2-4× the memory and bandwidth. Only enable when you need HDR specular highlights to survive into the reflection.

## Probe-as-IBL trick

Because `probe.cubeTexture` is just a `RenderTargetTexture` that happens to be a cube, you can do:

```ts
scene.environmentTexture = probe.cubeTexture; // dynamic IBL
```

Two warnings:
1. The cube has **no spherical-harmonic polynomials**. PBR diffuse IBL will be a cube-sample, not a polynomial evaluation — measurably more expensive per pixel than a prefiltered `.env`.
2. Without `generateMipMaps`, PBR roughness lookups have nothing to sample. Always pair this with `generateMipMaps = true` and ideally `useFloat = true` for proper HDR-driven materials.

## Dome resolution vs. perf

`PhotoDome`/`VideoDome` `options.resolution` is the sphere **segment count** (`textureDome.ts:225`), default 32. This affects vertex count, **not** texture sampling. Visual hits from low resolution: pinching at the poles. Bumping it to 64 doubles triangles but barely costs anything because the sphere is fragment-bound, not vertex-bound. Do not chase huge values — 64 is plenty for most VR work.

The real perf knob is `options.size`. Internally the sphere is drawn at near-`maxZ` (and for `VideoDome` reuploaded per frame). What you can do:

- Pair `options.size` with the camera's `maxZ` to make sure the dome is inside the far plane. The default `options.size = activeCamera.maxZ * 0.48` (`textureDome.ts:229`) does this for you — don't fight it unless you have to.
- For VR/XR, ensure `faceForward = true` (the default) so the dome's seam doesn't end up centered in the user's view at load.

## Video dome: autoplay/mute interplay

Three things have to align for the video to actually play at construction time:

1. `options.autoPlay = true` (default).
2. The underlying `<video>` element is muted, OR the page has prior user interaction.
3. The video is reachable (CORS-enabled if cross-origin) and has at least one playable source.

Failure to mute is the #1 reason `VideoDome` shows a black sphere with no error. Set `dome.videoTexture.video.muted = true` before `play()`. For iOS, also set `playsInline = true`.

## Env texture sampling polynomials

When you assign `scene.environmentTexture` you are providing data for **two** independent sampling paths in PBR shaders:

- **Specular IBL**: cube samples at a mip selected by per-pixel roughness. Needs mip chain.
- **Diffuse IBL**: traditionally a second cube sample, but Babylon uses a faster path — *spherical-harmonic polynomials* embedded in the prefiltered `.env` header. Sampled by a polynomial evaluation in the shader, no cube fetch at all.

`CubeTexture.CreateFromPrefilteredData(url, scene)` (used by `EnvironmentHelper` and `createDefaultSkybox`) is the **only** path that reads those polynomials out of the file. If you instead load the same data as a raw `.dds`/`.hdr` and assign it, PBR materials still work but they fall back to direct cube sampling for diffuse — slower and slightly less accurate at low roughness.

Practical rules:
- Always bake to `.env` for `scene.environmentTexture` (use the Inspector or `EnvironmentTextureTools`).
- The visible **skybox** does not need polynomials — `.dds`/`.ktx2`/`.hdr` are all fine for the skybox texture (just don't reuse them as `scene.environmentTexture`).
- `EnvironmentHelper` defaults intentionally use two different files for this reason: `backgroundSkybox.dds` for the visible cube + `environmentSpecular.env` for IBL (`environmentHelper.ts:202-207`).

## Hardware scaling level

`engine.setHardwareScalingLevel(level)` (`abstractEngine.ts:1998`) is the cheapest perf knob you have. It scales the render target's resolution; `level = 2` means "render at half the canvas resolution, then upscale". On low-end GPUs this is often a bigger win than reducing probe `size` or dome `resolution`.

Interactions to know:

- `setHardwareScalingLevel` triggers `engine.resize()` — listen for it if you keep custom RTT sizes in sync with the canvas.
- Reflection probes are **not** affected by `hardwareScalingLevel`. The probe renders at its own configured `size`. If you halve the screen resolution but leave the probe at 512, you have a probe matching/exceeding screen resolution — usually fine, but you can probably drop probe size in lockstep.
- `MirrorTexture` size **is** controlled by `groundMirrorSizeRatio` × engine render size, so it does scale with `hardwareScalingLevel`.
- For mobile, a useful pattern: `engine.setHardwareScalingLevel(1 / window.devicePixelRatio)` clamps to native pixels (Retina becomes the "native" instead of the over-sampled default).

## Disposing helpers

- `EnvironmentHelper.dispose()` does **not** dispose `scene.environmentTexture`. You set it, you own it. If you used the helper's default `.env` URL, you have to dispose `scene.environmentTexture` yourself when shutting the scene down.
- `ReflectionProbe.dispose()` correctly disposes the RTT and the six per-face UBOs (`reflectionProbe.ts:279-306`). If you assigned `probe.cubeTexture` to a material's `reflectionTexture`, *also* null that reference or you keep a dangling pointer to a disposed RTT.
- `TextureDome.dispose(doNotRecurse?, disposeMaterialAndTextures = false)` defaults `disposeMaterialAndTextures` to **false**. The texture/material/mesh of the dome itself are always disposed (hardcoded in `textureDome.ts:351-353`), but any *children* you parented to the dome's `TransformNode` keep their materials/textures unless you pass `true`.

## Static vs. dynamic probe checklist

| Scenario | `refreshRate` | `useFloat` | `size` | `generateMipMaps` |
| --- | --- | --- | --- | --- |
| Static room IBL replacement | `0` (`RENDER_ONCE`) | `true` for HDR scenes, else `false` | 256 | `true` |
| Mirror ball, animated scene | `1` | `false` | 256 or 128 | `true` |
| Background prop in motion | `3` or `5` | `false` | 64-128 | `true` |
| Debug / preview | `1` | `false` | 128 | `true` |
| Lots of probes (4+) | stagger `2/3/5/7` per probe | `false` | 64-128 | `true` |
