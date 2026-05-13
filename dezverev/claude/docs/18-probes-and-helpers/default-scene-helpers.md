# Default Scene Helpers

`packages/dev/core/src/Helpers/sceneHelpers.ts` augments `Scene` with five fast-path builders that turn an empty scene into something renderable in one line. They are import-side-effect APIs — importing the module is what registers them onto `Scene.prototype`:

```ts
import "@babylonjs/core/Helpers/sceneHelpers";
```

(or import any module that transitively pulls it in — `@babylonjs/core` does.)

## API summary

| Method | Source | What it builds |
| --- | --- | --- |
| `scene.createDefaultLight(replace?)` | `sceneHelpers.ts:94-108` | A single `HemisphericLight("default light", Vector3.Up(), scene)` if `scene.lights` is empty. |
| `scene.createDefaultCamera(createArcRotateCamera?, replace?, attachCameraControls?)` | `sceneHelpers.ts:110-151` | A `FreeCamera` or `ArcRotateCamera` aimed at the scene's world center. |
| `scene.createDefaultCameraOrLight(arc?, replace?, attachControls?)` | `sceneHelpers.ts:153-156` | Calls both of the above. |
| `scene.createDefaultSkybox(envTex?, pbr?, scale?, blur?, setGlobalEnvTexture?)` | `sceneHelpers.ts:158-197` | A single inverted box with `Standard`- or `PBRMaterial`. |
| `scene.createDefaultEnvironment(options?)` | `sceneHelpers.ts:199-204` | New `EnvironmentHelper(options, this)` — see `environment-helper.md`. |
| `scene.createDefaultXRExperienceAsync(options?)` | `sceneHelpers.ts:210-212` | New `WebXRDefaultExperience.CreateAsync(scene, options)`. |
| `scene.createDefaultVRExperience(options?)` | `sceneHelpers.ts:206-208` | Deprecated; prefer the XR variant. |

## createDefaultLight

```ts
scene.createDefaultLight(replace = false): void
```
- If `replace = true`, every existing light in `scene.lights` is disposed first.
- Then, if `scene.lights.length === 0`, a `HemisphericLight` is created at world-up.
- No-op if `replace = false` and a light already exists.

Pick this when you "just want to see the geometry". Hemispheric is the only safe single-light default — it always reaches every face of every mesh, never produces hard shadow holes, and matches the look the PBR materials assume from IBL.

## createDefaultCamera

```ts
scene.createDefaultCamera(
  createArcRotateCamera = false,
  replace = false,
  attachCameraControls = false,
): void
```

Sizes the camera around the scene's visible world extents (`sceneHelpers.ts:121-131`):

1. Computes `worldExtends` from visible+enabled meshes.
2. `radius = worldSize.length() * 1.5`; falls back to `1` for an empty scene.
3. `createArcRotateCamera = true`: builds `ArcRotateCamera("default camera", -π/2, π/2, radius, worldCenter, scene)`, sets `lowerRadiusLimit = radius * 0.01` and `wheelPrecision = 100 / radius` — so wheel zoom is tuned to scene scale.
4. Otherwise builds `FreeCamera` at `(centerX, centerY, -radius)` with `setTarget(worldCenter)`.
5. Both variants get `minZ = radius * 0.01`, `maxZ = radius * 1000`, `speed = radius * 0.2`. These are the right defaults for nearly any "look at one model" scene — the depth range is wide enough to keep distant skyboxes and reflection probes from being clipped while preserving precision near the model.
6. `attachCameraControls = true` calls `camera.attachControl()` (no canvas arg — newer signature; uses the engine's bound element).

## createDefaultCameraOrLight

Pure convenience: `createDefaultLight(replace)` + `createDefaultCamera(arc, replace, attachControls)`.

## createDefaultSkybox

```ts
scene.createDefaultSkybox(
  environmentTexture?: BaseTexture,
  pbr = false,
  scale = 1000,
  blur = 0,                  // pbr-only; 0 = sharp, 1 = blurriest mip
  setGlobalEnvTexture = true,
): Nullable<Mesh>
```
Returns `null` (with a warning) if `environmentTexture` is missing.

Behavior (`sceneHelpers.ts:158-197`):

- If `setGlobalEnvTexture` (default), assigns `scene.environmentTexture = environmentTexture` so PBR materials get IBL from the same cube.
- Creates an inverted `CreateBox("hdrSkyBox", { size: scale }, this)`.
- `pbr = false`: assigns `StandardMaterial` with `disableLighting = true`, `backFaceCulling = false`, and a **cloned** environment texture as `reflectionTexture` with `coordinatesMode = SKYBOX_MODE`.
- `pbr = true`: same idea with `PBRMaterial`, plus `microSurface = 1 - blur` (the canonical "blur the skybox" knob) and `twoSidedLighting = true`.
- `hdrSkybox.isPickable = false; infiniteDistance = true; ignoreCameraMaxZ = true;` — i.e. the skybox follows the camera and is never frustum-clipped at the far plane.

When to pick `createDefaultSkybox` vs `createDefaultEnvironment`:

| Want | Use |
| --- | --- |
| Just a skybox, no ground, no image-processing tweaks | `createDefaultSkybox` |
| Skybox + ground + IBL + tone mapping baked in | `createDefaultEnvironment` |
| Custom ground mirror, primary color shifts, auto-fit to scene | `createDefaultEnvironment` (or instantiate `EnvironmentHelper` directly) |

`createDefaultSkybox` clones the texture every call — make sure to call it at most once per environment, not once per frame.

## createDefaultEnvironment

```ts
scene.createDefaultEnvironment(options?: Partial<IEnvironmentHelperOptions>): Nullable<EnvironmentHelper>
```
Thin wrapper: `return EnvironmentHelper ? new EnvironmentHelper(options, this) : null` (`sceneHelpers.ts:199-204`). See `environment-helper.md` for the full option list.

The `EnvironmentHelper` global is guarded so tree-shaken builds that strip the helper module also strip this call — hence the runtime `if (EnvironmentHelper)` check.

## createDefaultXRExperienceAsync

```ts
scene.createDefaultXRExperienceAsync(options?: WebXRDefaultExperienceOptions): Promise<WebXRDefaultExperience>
```
Forwards to `WebXRDefaultExperience.CreateAsync(this, options)` (`sceneHelpers.ts:210-212`). The full XR helper has its own docs in `12-xr/`; from this module's perspective it is just one more "one-liner default" that `Helpers/sceneHelpers.ts` installs onto `Scene`.

## hardwareScalingLevel

While not declared in this module, the closely-related knob for "make defaults render faster on weak GPUs" is on the engine, not on `Scene`. The setter/getter live in `packages/dev/core/src/Engines/abstractEngine.ts`:

- `engine.setHardwareScalingLevel(level: number)` — `abstractEngine.ts:1998`. `level = 1` renders at native canvas size; `level = 2` renders at half resolution per axis (quarter pixels). Calls `resize()` immediately.
- `engine.getHardwareScalingLevel()` — `abstractEngine.ts:2009`. Returns the current level.

A common production pattern for "default scenes":

```ts
engine.setHardwareScalingLevel(window.devicePixelRatio > 1 ? 1 : 1.5);
scene.createDefaultCameraOrLight(true, true, true);
scene.createDefaultEnvironment({ enableGroundMirror: false });
```

See `gotchas.md` for the interaction between hardware scaling and dome/probe resolutions.

## Minimal "fast world" example

```ts
import "@babylonjs/core/Helpers/sceneHelpers";

// 1. Engine + scene already created
scene.createDefaultCameraOrLight(/*arc*/ true, /*replace*/ true, /*attach*/ true);
scene.createDefaultEnvironment({
  createGround: true,
  enableGroundShadow: true,
  cameraExposure: 1.0,
});
// At this point you have: ArcRotate camera, hemispheric light, skybox, ground,
// environmentTexture (IBL), tone-mapped + exposure-corrected image processing.
```
