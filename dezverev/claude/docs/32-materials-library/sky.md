# SkyMaterial

`packages/dev/materials/src/sky/skyMaterial.ts`

Physically-based atmospheric sky shader (Preetham model variant). Renders procedural sky without a texture — just sun position, atmospheric parameters, and you get sunrise/midday/sunset depending on inputs.

## Construction

```ts
import { SkyMaterial } from "@babylonjs/materials/sky";
import { Vector3 } from "@babylonjs/core";

const sky = new SkyMaterial("sky", scene);
sky.backFaceCulling = false;
sky.useSunPosition = false;            // use inclination/azimuth instead of explicit sun direction
sky.inclination = 0.0;                 // sun height (0 = horizon, 0.5 = zenith)
sky.azimuth = 0.25;                    // sun direction (0..1 around)

const skybox = MeshBuilder.CreateBox("skybox", { size: 1000 }, scene);
skybox.material = sky;
```

The skybox should be a large box (or sphere) centered roughly on the camera. The `backFaceCulling = false` ensures you see the sky from inside.

## Properties

| Property | Effect |
|---|---|
| `luminance` | Overall brightness (default 1) |
| `turbidity` | Atmospheric haze: 2 = clear, 10 = humid/hazy, 20 = dust storm |
| `rayleigh` | Rayleigh scattering coefficient (blue sky strength) |
| `mieCoefficient` | Mie scattering strength (sun halo) |
| `mieDirectionalG` | Mie directional anisotropy (default 0.8) |
| `inclination` | Sun height: 0 = horizon, 1.0 = directly overhead |
| `azimuth` | Sun direction around horizon (0..1) |
| `sunPosition` | Explicit sun position (Vector3); used when `useSunPosition = true` |
| `useSunPosition` | If true, `sunPosition` overrides `inclination` / `azimuth` |
| `cameraOffset` | World offset applied to camera position for sky calc |

## Setting time of day

By inclination/azimuth (animate for day/night cycle):

```ts
const TIME_OF_DAY = 0.25;   // 0 = sunrise, 0.5 = noon, 0.75 = sunset, 1.0 = next sunrise

sky.inclination = Math.sin(TIME_OF_DAY * Math.PI * 2) * 0.5;
sky.azimuth = TIME_OF_DAY;
```

By explicit sun position (sync with directional light):

```ts
const sun = new DirectionalLight("sun", new Vector3(-0.5, -1, 0.3), scene);
sky.useSunPosition = true;
sky.sunPosition = sun.direction.negate();   // sky wants direction FROM scene TO sun
```

## Pairing with a directional light

For coherent lighting and a matching sky:

```ts
function updateTimeOfDay(t: number) {
    const sunDir = new Vector3(Math.cos(t * Math.PI * 2), Math.sin(t * Math.PI * 2), 0).normalize();
    sun.direction = sunDir.scale(-1);              // light shines down from the sun
    sky.useSunPosition = true;
    sky.sunPosition = sunDir;
}
```

Animate `t` over a day cycle. Add a `HemisphericLight` to fill shadowed areas (mimicking sky ambient).

## Turbidity for weather

| Turbidity | Look |
|---|---|
| 2 | Clear, crisp blue |
| 5 | Standard daytime |
| 10 | Hazy / humid |
| 20 | Dust storm, very orange sun |

Animate turbidity to fake weather changes.

## Environment texture from the sky

`SkyMaterial` alone doesn't produce an environment cubemap for IBL. To use the sky as ambient lighting for PBR materials, you need to capture it into a `ReflectionProbe`:

```ts
const probe = new ReflectionProbe("skyProbe", 256, scene);
probe.renderList!.push(skybox);
probe.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;

scene.environmentTexture = probe.cubeTexture;
```

Or capture it once with `EnvironmentTextureTools.CreateEnvTextureAsync`.

## Performance

Single pass, no textures, all math in the fragment shader. Mid-range cost — comparable to a Standard material with a single diffuse texture. Very mobile-friendly.

## Limitations

- No clouds. Pair with a separate cloud system (volumetric clouds, billboard textures, or a separate cloud-shader pass).
- No stars. For night sky, drop opacity to near-zero (or swap to a star-field material) when `inclination < -0.05`.
- No moon. Add a billboard.
- Single-sun. For Earth-like aurora or twin-star scenarios, fork the shader.

## Common gotcha

When the sun goes below the horizon (`inclination < 0`), the sky stays "set" (orange) and doesn't transition to night. Workaround: swap the skybox material at twilight to a different material (`StandardMaterial` with a starfield texture, or a `BlackMaterial`-style flat color). Don't lerp between materials per frame — swap discretely.
