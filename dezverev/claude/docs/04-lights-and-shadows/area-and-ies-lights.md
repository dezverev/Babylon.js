# Area lights and IES profiles

Two physically-grounded lighting tools, both targeted at PBR materials:

- **Rectangular area lights** — analytic shading of rectangular emitters via Linearly Transformed Cosines (LTC).
- **IES profiles** — measured photometric data from real fixtures, applied as a modulation of `SpotLight` intensity.

Neither casts dynamic shadows.

---

## `RectAreaLight`

`packages/dev/core/src/Lights/rectAreaLight.ts:22`

A rectangle in world space emitting Lambertian light in its `-Z` direction. Width and height are in scene units. Used to fake real-world emitters: monitor screens, soft boxes, neon panels, windows.

```ts
class RectAreaLight extends AreaLight {
    width: number;                              // emitter rectangle width
    height: number;                             // emitter rectangle height
    position: Vector3;
    emissionTexture: Nullable<BaseTexture>;     // pre-processed via AreaLightTextureTools

    constructor(name: string, position: Vector3, width: number, height: number, scene?: Scene, dontAddToScene?: boolean);
    getTypeID(): 4;
}
```

`AreaLight` (abstract, `packages/dev/core/src/Lights/areaLight.ts:69`) ensures the per-scene `LTC1`/`LTC2` 64×64 half-float RGBA tables are allocated on first instantiation (`areaLight.ts:21`). The tables are decoded asynchronously by `DecodeLTCTextureDataAsync` (see `packages/dev/core/src/Lights/LTC/ltcTextureTool.ts`) and bound to every effect as `areaLightsLTC1Sampler` / `areaLightsLTC2Sampler` (`areaLight.ts:93-95`).

### Orientation

The light emits along its local `-Z`. To re-orient, parent it to a `TransformNode` and rotate the parent, or build the rectangle pre-rotated. The width vector starts at `(width, 0, 0)` and the height vector at `(0, height, 0)`; if you reach in via the protected members `_width` / `_height` you can build oblique rectangles, but parenting is the supported path.

`_computeTransformedInformation` (`rectAreaLight.ts:134`) transforms `position`, `width`, and `height` by the parent's world matrix, so this Just Works when the rectangle is hierarchically transformed.

### Example

```ts
const window = new BABYLON.RectAreaLight(
    "window",
    new BABYLON.Vector3(0, 2.5, -3),  // center of the window
    2.0,                              // 2 m wide
    1.5,                              // 1.5 m tall
    scene
);
window.intensity = 100;
window.diffuse = new BABYLON.Color3(0.8, 0.9, 1.0);

// Rotate so the rectangle faces +Z (i.e. emits toward the room)
const pivot = new BABYLON.TransformNode("windowPivot", scene);
window.parent = pivot;
pivot.rotation.y = Math.PI;          // flip 180°

// Wait for LTC tables to decode before rendering
await new Promise((res) => {
    scene.onReadyObservable.addOnce(res);
});
```

`scene.isReady(true)` returns false until `RectAreaLight._isReady` (`areaLight.ts:110`) reports the LTC textures ready.

### Emission texture

Setting `emissionTexture` (`rectAreaLight.ts:33`) applies a 2D texture across the rectangle's surface for textured area lights (e.g. a TV showing video). The texture **needs pre-processing** — Babylon exposes `AreaLightTextureTools` for this (filtering + integration to keep shading stable). The texture is clamped (`Constants.TEXTURE_CLAMP_ADDRESSMODE`) automatically.

### Defines

(`areaLight.ts:105`, plus `rectAreaLight.ts:215`)

- `AREALIGHT<n>` — this slot is an area light.
- `AREALIGHTUSED` — at least one area light is active (drives LTC sampler binding).
- `RECTAREALIGHTEMISSIONTEXTURE<n>` — emission texture present and ready.

### Limitations

- No shadow casting (does not extend `ShadowLight`).
- LTC tables only support diffuse + specular Fresnel for *rectangular* emitters; disc/spheres are not implemented here.
- Cost is higher than a point/spot light because every shading point evaluates the LTC integral.

---

## IES profiles on `SpotLight`

There is **no `IESLight` class**. IES support is implemented as a texture-based modulation of a `SpotLight`.

### Loading

`packages/dev/core/src/Lights/IES/iesLoader.ts:110`

```ts
function LoadIESData(uint8Array: Uint8Array): IIESTextureData;

interface IIESTextureData {
    width: number;       // width in texels
    height: number;      // 1 (only the first row is currently meaningful)
    data: Float32Array;  // normalized candela values in [0,1]
}
```

The loader:

1. Parses the IES file header (number of lights, lumens per lamp, candela multiplier, vertical/horizontal angle counts, photometric type, etc., lines 132-149).
2. Reads vertical and horizontal angle arrays plus the candela matrix.
3. Multiplies candela by `candelaMultiplier * ballastFactor * fileGenerationType` (line 172) and normalizes to `[0, 1]` (line 178).
4. Bilinearly interpolates onto a `180 * 2 × 180` cylindrical Float32 buffer (`InterpolateCandelaValues`, line 43).
5. Returns the **first half of the first row** (`width / 2 × 1`, line 211) — the rest is dropped because the current `SpotLight` shader only consumes a 1D rotational profile.

### Wiring it to a spotlight

```ts
import { LoadIESData } from "core/Lights/IES/iesLoader";

const response = await fetch("downlight.ies");
const buffer   = new Uint8Array(await response.arrayBuffer());
const profile  = LoadIESData(buffer);

const tex = BABYLON.RawTexture.CreateRTexture(
    profile.data,
    profile.width,
    profile.height,
    scene,
    false,                                            // no mipmaps
    false,
    BABYLON.Texture.BILINEAR_SAMPLINGMODE,
    BABYLON.Constants.TEXTURETYPE_FLOAT
);

const ceilingLight = new BABYLON.SpotLight(
    "down",
    new BABYLON.Vector3(0, 3, 0),
    new BABYLON.Vector3(0, -1, 0),
    Math.PI / 3,
    2,
    scene
);
ceilingLight.iesProfileTexture = tex;
ceilingLight.intensity = 800;
ceilingLight.intensityMode = BABYLON.Light.INTENSITYMODE_LUMINOUSPOWER;
```

`SpotLight.iesProfileTexture` (`spotLight.ts:58`) accepts any `BaseTexture`. When set:

- The setter marks meshes dirty once the texture loads (`spotLight.ts:69-73`).
- `transferTexturesToEffect` binds it as `iesLightTexture<n>` (`spotLight.ts:420`).
- `prepareLightSpecificDefines` emits `IESLIGHTTEXTURE<n> = true` when ready (`spotLight.ts:533`).
- `areLightTexturesReady` (`spotLight.ts:519`) gates scene readiness on the texture being decoded.

### Visual effect

The shader samples the IES texture by the angle between the surface-to-light direction and the spotlight axis. The result is a candela multiplier in `[0, 1]` applied to the spotlight's intensity, producing the characteristic non-uniform falloff of real fixtures (rings, spikes, double-peaked patterns).

### Combining with cookies

You can stack an IES profile (`iesProfileTexture`) and a projection cookie (`projectionTexture`) on the same spot light — they're independent and modulate different terms. IES is angular only; the cookie projects a 2D texture.

```ts
ceilingLight.iesProfileTexture = iesTex;
ceilingLight.projectionTexture = new BABYLON.Texture("logo.png", scene);
```

### Authoring sources

The Babylon docs reference `https://ieslibrary.com/browse` (`iesLoader.ts:107`). Manufacturers (Philips, Erco, Cree, etc.) publish IES files for their luminaires.

### Caveats

- Only the first horizontal slice is used — fully asymmetric (e.g. wall washers with strong azimuthal variation) profiles will be approximated.
- Cylindrical (Type C / Type B) profiles are handled; Type A (cylindrical) is documented as ignored ("We ignore cylindrical type for now", `iesLoader.ts:140`).
- The TILT=INCLUDE branch is a stub ("Not supported yet", `iesLoader.ts:128`).

---

## Quick reference

| Feature | Class | Casts shadows? | Define(s) |
| --- | --- | --- | --- |
| Rectangular area | `RectAreaLight` | no | `AREALIGHT<n>`, `AREALIGHTUSED`, `RECTAREALIGHTEMISSIONTEXTURE<n>` |
| IES profile | `SpotLight.iesProfileTexture` | yes (spot shadow) | `IESLIGHTTEXTURE<n>` |
| Cookie projector | `SpotLight.projectionTexture` | yes | `PROJECTEDLIGHTTEXTURE<n>` |
