# PhotoDome

`PhotoDome` shows a 360 (or 180) equirectangular photo on the inside of a giant sphere centered on the dome's `TransformNode`. It is the "skybox for an immersive photo" helper.

Source: `packages/dev/core/src/Helpers/photoDome.ts:11` (extends `TextureDome<Texture>` at `packages/dev/core/src/Helpers/textureDome.ts:20`).

## Constructor (inherited from `TextureDome`)

```ts
new PhotoDome(
  name: string,
  textureUrlOrElement: string | string[] | HTMLVideoElement, // PhotoDome uses string
  options: {
    resolution?: number;     // sphere segments, default 32
    clickToPlay?: boolean;   // video-only, ignored here
    autoPlay?: boolean;      // video-only
    loop?: boolean;          // video-only
    size?: number;           // sphere diameter; default activeCamera.maxZ * 0.48 or 1000
    poster?: string;         // video-only
    faceForward?: boolean;   // default true; rotates sphere so default camera looks "forward"
    useDirectMapping?: boolean; // default true for PhotoDome
    halfDomeMode?: boolean;  // 180 degrees only
    crossEyeMode?: boolean;  // swap L/R for stereo
    generateMipMaps?: boolean;
    mesh?: Mesh;             // BYO sphere mesh
  },
  scene: Scene,
  onError?: (message?: string, exception?: any) => void
)
```
See `textureDome.ts:198-218`. Note the inheritance trick: `PhotoDome._initTexture` (`photoDome.ts:57-75`) builds a regular `Texture` from the URL.

## Projection / texture modes

The base class exposes three numeric constants (`textureDome.ts:23-32`):

| Constant | Value | Meaning |
| --- | --- | --- |
| `TextureDome.MODE_MONOSCOPIC` | `0` | Single 360 image. Default. |
| `TextureDome.MODE_TOPBOTTOM` | `1` | Top-bottom stereoscopic; left eye on top half, right on bottom (or vice-versa with `crossEye`). |
| `TextureDome.MODE_SIDEBYSIDE` | `2` | Side-by-side stereoscopic; left eye in left half. |

`PhotoDome` re-exports them as `PhotoDome.MODE_MONOSCOPIC / MODE_TOPBOTTOM / MODE_SIDEBYSIDE` (`photoDome.ts:14-23`). Switch at runtime via `dome.imageMode = PhotoDome.MODE_SIDEBYSIDE` (alias for the base `textureMode`).

Internally `_changeTextureMode` (`textureDome.ts:292-343`) toggles `uScale/vScale/uOffset/vOffset` and registers an `onBeforeCameraRenderObservable` listener to alternate between left/right halves per eye in stereo modes.

> Note: there are no `FIXEDEQUIRECTANGULAR_STEREO` / `FIXEDEQUIRECTANGULAR` enums on the dome itself — those names refer to the texture-side `Texture.FIXED_EQUIRECTANGULAR_MODE` and `FIXED_EQUIRECTANGULAR_MIRRORED_MODE` (in `Engines/constants.ts`: `TEXTURE_FIXED_EQUIRECTANGULAR_MODE = 8`, `TEXTURE_FIXED_EQUIRECTANGULAR_MIRRORED_MODE = 9`). The dome chooses one of these automatically depending on `useDirectMapping`. See "useDirectMapping" below.

## halfDome

`dome.halfDome = true` (`textureDome.ts:137-141`) limits the visible texture to the front 180 degrees and enables a back-mask sphere built at construction (`textureDome.ts:261-267`). This is the right setting for VR "180" content. Internally it doubles `uScale` (mono mode) so the front half of the texture stretches across the whole front hemisphere.

## useDirectMapping

`useDirectMapping` (default `true` for `PhotoDome`) controls *which* shader path inside `BackgroundMaterial` is used.

- `true`: texture is assigned as `material.diffuseTexture`, addressed in `CLAMP_ADDRESSMODE` on both axes (`textureDome.ts:59-62`). Fastest, no equirectangular shader math; the sphere mesh's UVs already match equirectangular. Recommended for almost all photo cases.
- `false`: texture is assigned as `material.reflectionTexture` with `coordinatesMode = FIXED_EQUIRECTANGULAR_MIRRORED_MODE` (`textureDome.ts:63-67`). The shader projects equirectangular reflection coords. This costs a bit more but supports a few edge cases (e.g. mirroring behavior, sharing a texture between dome and IBL).

## fovMultiplier

```ts
dome.fovMultiplier = 0.5; // "zoom in" by half (forwarded to BackgroundMaterial.fovMultiplier)
```
See `textureDome.ts:96-101`. Combined with `options.resolution`, this lets you trade poly count and apparent zoom against perf.

## Observables

| Observable | Source | Fires when |
| --- | --- | --- |
| `onLoadObservable: Observable<void>` | `textureDome.ts:176` | The underlying texture finished loading. |
| `onLoadErrorObservable: Observable<string>` | `textureDome.ts:172` | Texture failed to load. |

## Example

```ts
import { PhotoDome } from "@babylonjs/core/Helpers/photoDome";

const dome = new PhotoDome(
  "tour",
  "https://example.com/360.jpg",
  {
    resolution: 32,
    size: 1000,
    useDirectMapping: true,
    halfDomeMode: false,
    faceForward: true,
  },
  scene
);

dome.onLoadObservable.add(() => console.log("photo ready"));
dome.fovMultiplier = 1.0;
dome.imageMode = PhotoDome.MODE_MONOSCOPIC;

// stereo 360 example (top-bottom packed image)
const stereo = new PhotoDome(
  "tourStereo",
  "https://example.com/360_TB.jpg",
  { resolution: 48, size: 2000 },
  scene
);
stereo.imageMode = PhotoDome.MODE_TOPBOTTOM;
```

## Disposal

`TextureDome.dispose(doNotRecurse?, disposeMaterialAndTextures = false)` (`textureDome.ts:350-360`) disposes the texture, mesh, material, and clears the load observables. Override `disposeMaterialAndTextures = true` if you also want children's materials/textures recursively disposed.
