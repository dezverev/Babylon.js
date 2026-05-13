# EnvironmentHelper / scene.createDefaultEnvironment

`EnvironmentHelper` is a one-call setup for "viewer"-style scenes. It creates an inverted skybox cube, a flat ground plane, sets `scene.environmentTexture` (specular IBL), and tweaks `scene.imageProcessingConfiguration` (exposure, contrast, tone mapping). All meshes share a single `BackgroundMaterial` — cheap, no real lighting math.

Source: `packages/dev/core/src/Helpers/environmentHelper.ts:193`. Scene-level shortcut: `scene.createDefaultEnvironment(options)` at `packages/dev/core/src/Helpers/sceneHelpers.ts:199-204`.

## Construction

```ts
new EnvironmentHelper(options: Partial<IEnvironmentHelperOptions>, scene: Scene)
// or, identically:
scene.createDefaultEnvironment(options);
```

The constructor calls `_setupBackground()` and `_setupImageProcessing()` (`environmentHelper.ts:351-352`). Both run again from `updateOptions()` if you reconfigure later.

## IEnvironmentHelperOptions

Full interface is at `environmentHelper.ts:27-180`. Defaults are produced by `_GetDefaultOptions(scene)` at `environmentHelper.ts:214-249`. Highlights:

### Ground
| Option | Default | Notes |
| --- | --- | --- |
| `createGround` | `true` | If false, no ground plane is created. |
| `groundSize` | `15` | Width/height in world units. Overridden when `sizeAuto = true`. |
| `groundTexture` | CDN `backgroundGround.png` | A URL or a `BaseTexture` instance. |
| `groundColor` | `Color3(0.2,0.2,0.3).toLinearSpace().scale(3)` | Multiplied with the texture by `BackgroundMaterial`. |
| `groundOpacity` | `0.9` | |
| `enableGroundShadow` | `true` | Calls `ground.receiveShadows = true`. |
| `groundShadowLevel` | `0.5` | How dark the shadow on the ground can get. |
| `enableGroundMirror` | `false` | Creates a `MirrorTexture` on the ground (see below). |
| `groundMirrorSizeRatio` | `0.3` | Mirror RTT resolution ratio. |
| `groundMirrorBlurKernel` | `64` | Adaptive blur kernel. |
| `groundMirrorAmount` | `1` | Reflection intensity. |
| `groundMirrorFresnelWeight` | `1` | Fresnel mix. |
| `groundMirrorFallOffDistance` | `0` | Distance-based attenuation. |
| `groundMirrorTextureType` | `TEXTURETYPE_UNSIGNED_BYTE` | LDR by default. |
| `groundYBias` | `0.00001` | Tiny offset to dodge z-fighting. |

### Skybox
| Option | Default | Notes |
| --- | --- | --- |
| `createSkybox` | `true` | |
| `skyboxSize` | `20` | Cube size. Overridden when `sizeAuto`. |
| `skyboxTexture` | CDN `backgroundSkybox.dds` | URL or `BaseTexture`. |
| `skyboxColor` | same blue tint as ground | |

### Background + image processing
| Option | Default | Notes |
| --- | --- | --- |
| `backgroundYRotation` | `0` | Rotates the root mesh (skybox + ground) around Y. Use this to align IBL highlights with key lights. |
| `sizeAuto` | `true` | Auto-fit ground & skybox to scene world extents (see `_getSceneSize` at `environmentHelper.ts:503-537`). |
| `rootPosition` | `Vector3.Zero()` | Where to place the helper when `sizeAuto = false`. |
| `setupImageProcessing` | `true` | Also sets `scene.environmentTexture` if not set. |
| `environmentTexture` | CDN `environmentSpecular.env` | The prefiltered specular cube used for IBL. |
| `cameraExposure` | `0.8` | `scene.imageProcessingConfiguration.exposure` |
| `cameraContrast` | `1.2` | `scene.imageProcessingConfiguration.contrast` |
| `toneMappingEnabled` | `true` | ACES tone mapping. |

## Reading the helper after creation

Getters expose every object that was built:

```ts
helper.rootMesh           // parent Mesh that owns ground + skybox
helper.skybox             // Nullable<Mesh>
helper.skyboxMaterial     // Nullable<BackgroundMaterial>
helper.skyboxTexture      // Nullable<BaseTexture>
helper.ground             // Nullable<Mesh>
helper.groundMaterial     // Nullable<BackgroundMaterial>
helper.groundTexture      // Nullable<BaseTexture>
helper.groundMirror       // Nullable<MirrorTexture>
helper.groundMirrorRenderList // Nullable<AbstractMesh[]>
```
See `environmentHelper.ts:255-324`. `groundMirrorRenderList` is the place to push meshes you want reflected on the floor.

## Sky polynomials vs. cube

A "prefiltered" `.env` cube (the default) already encodes both the **specular cube** (radiance per roughness level in different mip levels) and **spherical-harmonic polynomials** for diffuse irradiance. When you set `scene.environmentTexture` to a `.env` file via `CubeTexture.CreateFromPrefilteredData` (called at `environmentHelper.ts:463`), PBR materials get correct diffuse + specular IBL **without** any per-pixel cube sampling for the diffuse term — the polynomials are evaluated cheaply in the shader.

Practical impact:

- A `.env` (prefiltered) cube is the right format for `scene.environmentTexture`. Use the **Inspector → Tools → IBL pre-process** or the offline `EnvironmentTextureTools` to bake `.hdr → .env`.
- A plain `.dds` skybox is fine for the **visual** skybox (and is what `_SkyboxTextureCDNUrl` uses) but should not be re-used as `scene.environmentTexture` for PBR — you lose polynomials and pay full mip cost.
- The default `EnvironmentHelper` setup uses two **different** textures by design: a `.dds` for the visible skybox, an `.env` for IBL on materials.

## Fog

`EnvironmentHelper` does **not** configure fog. Fog is a scene-level concern (`scene.fogMode`, `scene.fogColor`, `scene.fogDensity`). Set it before or after creating the helper; nothing in `EnvironmentHelper` will fight you.

## updateOptions / setMainColor

`updateOptions(partial)` (`environmentHelper.ts:359-418`) diffs and disposes elements that no longer apply (e.g. setting `createGround: false` removes the ground), then re-runs `_setupBackground` and `_setupImageProcessing`.

`setMainColor(color)` (`environmentHelper.ts:424-436`) is a one-liner to retint ground + skybox + mirror clear color.

## Example

```ts
import "@babylonjs/core/Helpers/sceneHelpers"; // side-effect: registers createDefaultEnvironment

const env = scene.createDefaultEnvironment({
  createGround: true,
  groundSize: 50,
  groundColor: new Color3(0.1, 0.1, 0.12),
  enableGroundMirror: true,
  groundMirrorBlurKernel: 32,
  skyboxSize: 100,
  setupImageProcessing: true,
  environmentTexture: "https://assets.babylonjs.com/core/environments/environmentSpecular.env",
  cameraExposure: 1.0,
  toneMappingEnabled: true,
});

// reflect dynamic content on the ground
env!.groundMirrorRenderList!.push(...myDynamicMeshes);
```

## Disposal

`helper.dispose()` (`environmentHelper.ts:715-723`) disposes ground material (and textures), skybox material (and textures), and the root mesh (which children-disposes the skybox and ground meshes). It does **not** dispose `scene.environmentTexture` — you set that, you own it.
