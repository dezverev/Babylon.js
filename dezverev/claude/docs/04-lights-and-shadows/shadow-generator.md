# ShadowGenerator deep dive

`ShadowGenerator` (`packages/dev/core/src/Lights/Shadows/shadowGenerator.ts:159`) is the workhorse for real-time shadows. One instance per (light, camera) pair; it owns a `RenderTargetTexture` shadow map and the post processes needed for blurred / filtered modes.

## Constructor

```ts
constructor(
    mapSize: number,
    light: IShadowLight,
    usefullFloatFirst?: boolean,           // prefer full float32 over half-float (more precision)
    camera?: Nullable<Camera>,             // optional per-camera generator (default: scene.activeCamera at render time)
    useRedTextureType?: boolean,           // RED instead of RGBA channel format
    forceGLSL = false                      // GLSL shaders even on WebGPU
);
```

(source: `shadowGenerator.ts:968`)

The constructor registers the new generator into `light._shadowGenerators` keyed by camera (`shadowGenerator.ts:988`). Multiple cameras → multiple generators per light.

## Filtering modes (the FILTER_* constants)

Defined as static readonly numbers on the class (`shadowGenerator.ts:174-213`):

| Constant | Value | Description |
| --- | --- | --- |
| `FILTER_NONE` | 0 | Hard shadow. Single depth comparison. |
| `FILTER_EXPONENTIALSHADOWMAP` | 1 | ESM. Stores `exp(d * depthScale)`; soft via division. |
| `FILTER_POISSONSAMPLING` | 2 | Random Poisson taps around the receiver. |
| `FILTER_BLUREXPONENTIALSHADOWMAP` | 3 | ESM + blur post-process. |
| `FILTER_CLOSEEXPONENTIALSHADOWMAP` | 4 | Inverse-exp variant; less leaking at steep angles. |
| `FILTER_BLURCLOSEEXPONENTIALSHADOWMAP` | 5 | Close ESM + blur. |
| `FILTER_PCF` | 6 | Hardware Percentage Closer Filtering (WebGL2 / WebGPU shadow samplers). |
| `FILTER_PCSS` | 7 | Percentage Closer Soft Shadows (contact-hardening). |

Each mode has a boolean getter/setter sugar:

| Property | Maps to filter |
| --- | --- |
| `usePoissonSampling` | `FILTER_POISSONSAMPLING` (line 468) |
| `useExponentialShadowMap` | `FILTER_EXPONENTIALSHADOWMAP` (line 487) |
| `useBlurExponentialShadowMap` | `FILTER_BLUREXPONENTIALSHADOWMAP` (line 505) |
| `useCloseExponentialShadowMap` | `FILTER_CLOSEEXPONENTIALSHADOWMAP` (line 524) |
| `useBlurCloseExponentialShadowMap` | `FILTER_BLURCLOSEEXPONENTIALSHADOWMAP` (line 544) |
| `usePercentageCloserFiltering` | `FILTER_PCF` (line 563) |
| `useContactHardeningShadow` | `FILTER_PCSS` (line 605) |

Setting any boolean to `true` switches the filter; setting it to `false` is only effective if the generator is currently in that mode (otherwise it's a no-op).

### Automatic fallbacks

The setter for `filter` (line 428) silently falls back:

- **Cube shadow + blurred ESM / PCF / PCSS** → reverts to plain ESM or Poisson (lines 432-444). Blurring a cube map is "too expensive".
- **PCF / PCSS on WebGL1** (no `engine._features.supportShadowSamplers`) → reverts to Poisson sampling (lines 448-453).

### Quality (PCF/PCSS only)

```ts
filteringQuality: number;   // ShadowGenerator.QUALITY_HIGH | QUALITY_MEDIUM | QUALITY_LOW
```

(`shadowGenerator.ts:578`, constants at lines 223-241)

| Quality | PCF taps | PCSS blocker / PCF taps |
| --- | --- | --- |
| `QUALITY_HIGH` | 5×5 | 32 blocker / 64 PCF |
| `QUALITY_MEDIUM` | 3×3 | 16 / 32 |
| `QUALITY_LOW` | 1×1 (just the sampler) | 16 / 16 |

For PCSS specifically you also tune `contactHardeningLightSizeUVRatio` (default `0.1`, line 620), expressed as a fraction of the shadow map UV — larger means a softer penumbra and a wider blocker search.

## Bias controls

```ts
bias: number;                          // default 0.00005   (line 285)
normalBias: number;                    // default 0         (line 299)
depthScale: number;                    // default light.getDepthScale() = 50 (line 397)
frustumEdgeFalloff: number;            // default 0         (line 807)
```

- **`bias`** is added directly along the light direction in light-space depth. Combats shadow acne but, if too high, produces "peter panning" (shadow detaches from the contact point).
- **`normalBias`** is offset along the *surface normal*, proportional to `1 - dot(N, L)`. Effective on near-grazing surfaces. Requires the mesh to expose normals (`shadowGenerator.ts:1671`); when `normalBias > 0` and normals are present, the shadow-map vertex shader receives `#define SM_NORMALBIAS 1` and `NORMAL` attribute (line 1612).
- **`depthScale`** is the exponent denominator for ESM. The default `50` comes from `ShadowLight.getDepthScale()` (`packages/dev/core/src/Lights/shadowLight.ts:245`). Higher → harder shadow edges but more banding.
- **`frustumEdgeFalloff`** is a 0..1 value that fades shadows toward the edge of the light frustum — useful for hiding the discontinuity at the shadow map boundary.

The vertex shader for shadow generation receives `biasAndScaleSM = (bias, normalBias, depthScale)` (line 1408).

### How to tune bias vs normalBias

Start with `bias = 0` and `normalBias = 0`. Increase `normalBias` first (try `0.01`–`0.05`) — it's the safer knob because the offset only applies on slopes. If you still see acne on flat surfaces facing the light, add a tiny `bias` (`0.0001`–`0.001`). Going much higher pushes you into peter-panning territory.

See `gotchas.md` for visual diagnoses.

## Caster list management

```ts
addShadowCaster(mesh: AbstractMesh, includeDescendants = true): ShadowGenerator   // line 754
removeShadowCaster(mesh: AbstractMesh, includeDescendants = true): ShadowGenerator // line 784
```

`addShadowCaster` populates `getShadowMap().renderList` (the RTT's render list). When `includeDescendants` is true, it recurses with `mesh.getChildMeshes()` (line 768). Adding a mesh more than once is a no-op (the indexOf check at line 763 dedups).

`removeShadowCaster` recurses with `mesh.getChildren()` (line 796) — that's children *of any node*, not just meshes (mind the cast).

You can also manipulate the render list directly:

```ts
const sg = new BABYLON.ShadowGenerator(1024, sun);
sg.getShadowMap().renderList.push(...someMeshes);
sg.getShadowMap().renderList = customList;          // replace wholesale
```

But be aware: `RenderTargetTexture.renderList` is a hooked array, so direct mutation triggers the right side effects (see `recreateShadowMap` for the subtle reason you can't reassign mid-recreate, line 2080).

### Receivers

Receivers are not configured on the generator — they're set on the mesh:

```ts
ground.receiveShadows = true;
```

## Transparency and soft transparent shadows

```ts
transparencyShadow: boolean;                // default false (line 681)
enableSoftTransparentShadow: boolean;       // default false (line 710)
useOpacityTextureForTransparentShadow: boolean; // default false (line 715)
```

By default transparent submeshes are excluded from the shadow map (`_renderForShadowMap`, line 1336 sets `_isActiveIntermediate = false`). Setting `transparencyShadow = true` enables them.

`enableSoftTransparentShadow` requires `transparencyShadow = true` and modulates the shadow strength by `mesh.visibility * alphaTexture.a` (line 1419). The texture defaults to the diffuse/alpha-test texture; set `useOpacityTextureForTransparentShadow = true` to use `material.opacityTexture` instead (line 1684).

`ShadowGenerator.DEFAULT_ALPHA_CUTOFF = 0.5` (line 246) is the discard threshold for alpha-tested materials in the shadow pass when the material doesn't expose `alphaCutOff`.

## Other important toggles

```ts
forceBackFacesOnly: boolean;        // default false (line 833) — render back faces only; trades self-shadow for peter panning
darkness: number;                   // 0..1 (line 646); 1 = no shadow
mapSize: number;                    // setter recreates the shadow map (line 879)
useFloat32TextureType: boolean;     // (line 909) full-float precision
useRedTextureFormat: boolean;       // (line 943) single-channel
camera: Nullable<Camera>;           // (line 926) reattach the generator to a different camera
```

## Observables

```ts
onBeforeShadowMapRenderObservable: Observable<Effect>;
onAfterShadowMapRenderObservable: Observable<Effect>;
onBeforeShadowMapRenderMeshObservable: Observable<Mesh>;
onAfterShadowMapRenderMeshObservable: Observable<Mesh>;
```

(`shadowGenerator.ts:260-277`)

Useful for binding custom uniforms in a `customShaderOptions` setup.

## Custom shader hook

```ts
customShaderOptions: ICustomShaderOptions;       // see ICustomShaderOptions, line 44
customAllowRendering: (subMesh: SubMesh) => boolean;
```

`ICustomShaderOptions`: `{ shaderName, attributes?, uniforms?, samplers?, defines? }`. The custom shader must consume the standard `world`, `viewProjection`, `lightDataSM`, `depthValuesSM`, `biasAndScaleSM` uniforms (line 1797-1810).

`customAllowRendering` is a per-submesh gate evaluated in `_renderSubMeshForShadowMap` (line 1388) — return false to skip the submesh.

## Lifecycle

```ts
recreateShadowMap(): void;     // line 2063 — full RTT teardown + rebuild, preserving renderList
forceCompilation(onCompiled, options?): void;            // line 1523 — pre-warms effects
forceCompilationAsync(options?): Promise<void>;          // line 1589
dispose(clearObservables = true): void;                  // line 2141
```

`recreateShadowMap` is automatically called by setters that change RTT shape: `mapSize`, `useFloat32TextureType`, `camera`, `useRedTextureFormat`, and (on `PointLight`) `direction` (cube↔2D switch).

`dispose` removes the generator from `light._shadowGenerators`. If the light has no more generators left, the map is set to `null` (line 2155).

## End-to-end example

```ts
// One sun, soft contact-hardened shadows, half-float precision
const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-1, -2, -1), scene);
sun.position = new BABYLON.Vector3(40, 80, 40);

const sg = new BABYLON.ShadowGenerator(2048, sun);
sg.useContactHardeningShadow = true;          // PCSS
sg.filteringQuality = BABYLON.ShadowGenerator.QUALITY_MEDIUM;
sg.contactHardeningLightSizeUVRatio = 0.05;
sg.bias = 0.0005;
sg.normalBias = 0.02;
sg.frustumEdgeFalloff = 1.0;                  // hide the ortho-frustum boundary
sg.transparencyShadow = true;
sg.enableSoftTransparentShadow = true;

[hero, props, foliage].forEach((m) => sg.addShadowCaster(m, true));
ground.receiveShadows = true;

// Pre-warm to avoid first-frame compile hitches
await sg.forceCompilationAsync({ useInstances: false });
```

### Switching modes at runtime

```ts
function setShadowQuality(level: "low" | "med" | "high") {
    switch (level) {
        case "low":
            sg.usePoissonSampling = true;
            break;
        case "med":
            sg.usePercentageCloserFiltering = true;
            sg.filteringQuality = BABYLON.ShadowGenerator.QUALITY_MEDIUM;
            break;
        case "high":
            sg.useContactHardeningShadow = true;
            sg.filteringQuality = BABYLON.ShadowGenerator.QUALITY_HIGH;
            break;
    }
}
```

## Defines emitted for the receiving material

(`shadowGenerator.ts:1896` for `prepareDefines`)

For a light at index `n`:

- `SHADOW<n>` — shadows enabled for this light.
- `SHADOWPCF<n>` / `SHADOWPCSS<n>` / `SHADOWPOISSON<n>` / `SHADOWESM<n>` / `SHADOWCLOSEESM<n>` — filter type.
- `SHADOWLOWQUALITY<n>` / `SHADOWMEDIUMQUALITY<n>` — for PCF/PCSS.
- `SHADOWCUBE<n>` — when `light.needCube()` is true (omnidirectional point).
- `SM_LIGHTTYPE_*`, `SM_FLOAT`, `SM_DEPTHTEXTURE`, `SM_NORMALBIAS`, `SM_DIRECTIONINLIGHTDATA`, `SM_USEDISTANCE`, `SM_SOFTTRANSPARENTSHADOW` — caster-side defines used inside the shadow-map shader (line 1601-1620).
