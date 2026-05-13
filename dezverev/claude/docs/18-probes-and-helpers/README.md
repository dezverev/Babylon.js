# Reflection Probes & Scene Helpers

This module documents two related families of tools in Babylon.js:

1. **Reflection Probes** (`packages/dev/core/src/Probes/`) — dynamic cube-map captures from arbitrary points in the scene, used to drive `reflectionTexture` on materials so surfaces see real, animated reflections of the surrounding world.
2. **Scene Helpers** (`packages/dev/core/src/Helpers/`) — one-call builders that drop a working background, skybox, ground, 360 photo, 360 video, or default camera/light into a scene. They exist to remove the dozen lines of boilerplate that every "viewer"-class app would otherwise write.

## Files in this module

| File | Topic |
| --- | --- |
| `reflection-probe.md` | `ReflectionProbe` — runtime RTT cube captures |
| `environment-helper.md` | `EnvironmentHelper` / `scene.createDefaultEnvironment` |
| `photo-dome.md` | `PhotoDome` — 360/180 image background |
| `video-dome.md` | `VideoDome` — 360/180 video background |
| `default-scene-helpers.md` | `createDefaultLight/Camera/Skybox/CameraOrLight/Environment` |
| `gotchas.md` | Performance & correctness pitfalls |

## Probes vs. IBL: when to use which

Babylon.js gives you three overlapping ways to put a reflection on a PBR-ish surface. The choice is a tradeoff between fidelity and cost.

### 1. Static cube / `.env` (image-based lighting)
Set `scene.environmentTexture = CubeTexture.CreateFromPrefilteredData(url, scene)` (the default path used by `EnvironmentHelper` and `createDefaultSkybox`). Cost: zero per frame after upload. Limitation: the cube is a fixed photograph of "the world far away" — moving objects, lights you animate, and the scene itself do **not** appear in the reflection. Use this for sky, distant buildings, mood lighting.

### 2. `ReflectionProbe`
A `RenderTargetTexture` rendered as a cube (6 faces) from a position you pick, every N frames. The result is a `BaseTexture` you can assign to any material's `reflectionTexture`. Cost: scales with `size`, with the count of meshes in `renderList`, and inversely with `refreshRate`. Use this when one or two objects (a mirror ball, a chrome car) need to see the actual scene around them.

### 3. `MirrorTexture`
Planar reflection only (already covered by `EnvironmentHelper` via `enableGroundMirror`). Cheaper than a probe (one camera pass instead of six) but constrained to a plane.

Rule of thumb: ship with `scene.environmentTexture` for ambient/specular, add a `ReflectionProbe` for hero objects only, and never run an unbounded `renderList` at `refreshRate = 1` if you can avoid it.

## Helpers overview

`EnvironmentHelper` and `PhotoDome`/`VideoDome` all use `BackgroundMaterial`, not `StandardMaterial` or `PBRMaterial`. `BackgroundMaterial` is the simplified, cheap shader specifically designed to render a sky/ground/dome that ignores most lighting work. That's why these helpers are "non-expensive".

`createDefaultSkybox` is the older, simpler counterpart — it builds a single inverted box with either a `StandardMaterial` (no PBR) or a `PBRMaterial` (with `microSurface = 1 - blur`). See `default-scene-helpers.md`.

`hardwareScalingLevel` lives on the engine, not in this module, but it is the cheap knob that pairs with these helpers when perf is tight: `engine.setHardwareScalingLevel(2)` halves the render resolution. See `gotchas.md` for guidance on combining it with dome/probe sizes.

## Where the source lives

- `packages/dev/core/src/Probes/reflectionProbe.ts` — the probe class
- `packages/dev/core/src/Helpers/environmentHelper.ts` — `EnvironmentHelper`, `IEnvironmentHelperOptions`
- `packages/dev/core/src/Helpers/textureDome.ts` — shared base for photo + video domes
- `packages/dev/core/src/Helpers/photoDome.ts` — image dome
- `packages/dev/core/src/Helpers/videoDome.ts` — video dome
- `packages/dev/core/src/Helpers/sceneHelpers.ts` — augments `Scene` with `createDefaultLight/Camera/Skybox/Environment`
