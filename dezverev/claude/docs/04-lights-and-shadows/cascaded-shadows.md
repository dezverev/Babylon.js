# Cascaded shadow maps (CSM)

`CascadedShadowGenerator` (`packages/dev/core/src/Lights/Shadows/cascadedShadowGenerator.ts:43`) is a subclass of `ShadowGenerator` that splits the camera view frustum into N slices ("cascades") and renders one shadow map per slice into a 2D array texture. The result: high-resolution shadows near the camera, falling back to coarser resolution at distance. Designed for **directional lights only**.

## Constructor

```ts
constructor(
    mapSize: number,
    light: DirectionalLight,
    usefulFloatFirst?: boolean,
    camera?: Nullable<Camera>,
    useRedTextureType = true                  // CSM defaults to RED (single channel)
);
```

(`cascadedShadowGenerator.ts:771`)

CSM is only available on engines that report `engine._features.supportCSM` — i.e. WebGL2 / WebGPU with texture arrays. Guard with `CascadedShadowGenerator.IsSupported` (line 745).

```ts
if (BABYLON.CascadedShadowGenerator.IsSupported) {
    const csm = new BABYLON.CascadedShadowGenerator(1024, sun);
    // ...
}
```

The constructor calls `super(...)` then forces `usePercentageCloserFiltering = true` (line 779). PCF and PCSS are the only filters CSM supports — `_validateFilter` (line 73) returns `FILTER_NONE` for any other request and logs an error.

## How cascades work

The technique:

1. **Frustum split.** The camera frustum from `camera.minZ` to `min(camera.maxZ, shadowMaxZ)` is divided into `numCascades` slices (`_splitFrustum`, line 494).
2. **Per-cascade light camera.** For each slice, the 8 NDC corners are transformed to world space; their AABB in *light space* defines an orthographic projection (`_computeMatrices`, line 529).
3. **Texel snapping.** Each per-cascade projection is rounded to texel boundaries (line 619-625) to keep shadow edges from "swimming" as the camera moves — when `stabilizeCascades = true`, the AABB is replaced by a bounding *sphere* (line 703-714), giving rotation invariance at the cost of resolution.
4. **Rendering.** The shadow map is a 2D array RTT (`_createTargetRenderTexture`, line 807). The custom `onBeforeRenderObservable` (line 885) swaps the scene's view/projection to each cascade's matrices per layer.

## API

```ts
class CascadedShadowGenerator extends ShadowGenerator {
    static readonly DEFAULT_CASCADES_COUNT = 4;
    static MIN_CASCADES_COUNT = 2;
    static MAX_CASCADES_COUNT = 4;

    numCascades: number;                // default 4; clamped to [MIN, MAX]
    lambda: number;                     // default 0.5; 0 = uniform splits, 1 = logarithmic
    stabilizeCascades: boolean;         // default false
    depthClamp: boolean;                // default true; incompatible with PCSS
    cascadeBlendPercentage: number;     // default 0.1; smooths transitions between cascades
    penumbraDarkness: number;           // default 1.0; PCSS softness
    debug: boolean;                     // colorizes cascades on-screen

    shadowMaxZ: number;                 // clamp shadow distance; default camera.maxZ
    minDistance: number;                // [0..1] start of cascade range
    maxDistance: number;                // [0..1] end of cascade range
    freezeShadowCastersBoundingInfo: boolean;
    shadowCastersBoundingInfo: BoundingInfo;

    autoCalcDepthBounds: boolean;       // default false; uses DepthReducer
    autoCalcDepthBoundsRefreshRate: number;

    splitFrustum(): void;               // mark breaks dirty (call after changing camera near/far)
    setMinMaxDistance(min: number, max: number): void;
    setDepthRenderer(dr: Nullable<DepthRenderer>): void;

    getCascadeViewMatrix(i: number): Nullable<Matrix>;
    getCascadeProjectionMatrix(i: number): Nullable<Matrix>;
    getCascadeTransformMatrix(i: number): Nullable<Matrix>;
    getCascadeMinExtents(i: number): Nullable<Vector3>;
    getCascadeMaxExtents(i: number): Nullable<Vector3>;
}
```

### `lambda` — the split tuning knob

`lambda ∈ [0, 1]` (clamped at line 364) interpolates between two split strategies (line 494-527):

- `λ = 0` — uniform: each cascade covers `(far - near) / N`. Wastes resolution far away.
- `λ = 1` — logarithmic: cascade boundaries follow `near * (far/near)^(i/N)`. Maximizes near-camera detail; coarse and uneven distribution in the distance.
- Typical: `0.3 – 0.7`. Bump it to 1.0 when `autoCalcDepthBounds` is on (`cascadedShadowGenerator.ts:427`).

### `autoCalcDepthBounds`

(`cascadedShadowGenerator.ts:429`) When enabled, a `DepthReducer` (`packages/dev/core/src/Misc/depthReducer.ts`) runs a scene depth pass and reduces the min/max linear depth on the GPU. The result is fed to `setMinMaxDistance`, dramatically tightening the cascade range to the actual visible geometry — huge quality win for open scenes with high sky / horizon ratio.

```ts
csm.lambda = 1;
csm.autoCalcDepthBounds = true;
csm.autoCalcDepthBoundsRefreshRate = 1;   // every frame; 2/3 to amortize
```

If you already have a `DepthRenderer` in your scene (e.g. for SSAO), share it: `csm.setDepthRenderer(myDepthRenderer)`. Make sure the renderer stores linear depth.

### `stabilizeCascades`

(`cascadedShadowGenerator.ts:112`) Trades a chunk of texel resolution for rotation-stable shadow edges. With it off, edges "swim" when the camera rotates because the per-cascade ortho frustum re-fits the rotated AABB each frame.

### `depthClamp`

(`cascadedShadowGenerator.ts:328`) On by default. Allows shadow casters to extend beyond the near plane of the cascade frustum without being clipped — the GPU clamps Z to the [0, 1] range instead of dropping the pixel. **Disabled automatically when PCSS is in use** because PCSS needs accurate occluder distances.

### `cascadeBlendPercentage`

(`cascadedShadowGenerator.ts:336`) Fraction of each cascade smoothly cross-faded into the next. `0` disables blending (emits `SHADOWCSMNOBLEND<n>`). Higher values mask the seam at the cost of an extra cascade fetch.

### `shadowMaxZ`

(`cascadedShadowGenerator.ts:280`) An explicit cap on the shadowed distance, independent of the camera far plane. Clamps to `[camera.minZ, camera.maxZ]` (line 295). Use this to keep cascades tight even when the camera can see to infinity.

## The shadow-caster bounding info (lit vs shadow-caster set)

There are two distinct sets:

1. **Lit set** — meshes that *receive* shadows. Configured via `mesh.receiveShadows = true` and the material defines pipeline.
2. **Shadow-caster set** — `getShadowMap().renderList` (managed with `addShadowCaster` / `removeShadowCaster`, inherited from `ShadowGenerator`).

CSM additionally maintains `shadowCastersBoundingInfo` (`cascadedShadowGenerator.ts:170-183`) — the AABB of *all* casters. Per cascade, that AABB is intersected with the cascade frustum to tighten the near/far plane (line 562-598), which is the second big quality lever after `autoCalcDepthBounds`.

By default this is recomputed every frame (line 132). For static scenes, set `freezeShadowCastersBoundingInfo = true` (line 122) to compute once and keep — or supply your own `shadowCastersBoundingInfo` for full control.

```ts
csm.shadowCastersBoundingInfo = new BABYLON.BoundingInfo(
    new BABYLON.Vector3(-100, 0, -100),
    new BABYLON.Vector3(100, 50, 100)
);
csm.freezeShadowCastersBoundingInfo = true;
```

## Defines emitted

(`cascadedShadowGenerator.ts:928`) On top of `ShadowGenerator.prepareDefines`:

- `SHADOWCSM<n>` — CSM is active.
- `SHADOWCSMDEBUG<n>` — `debug = true`; cascades shown as colored bands.
- `SHADOWCSMNUM_CASCADES<n>` — cascade count baked into the shader.
- `SHADOWCSM_RIGHTHANDED<n>` — handedness flag.
- `SHADOWCSMUSESHADOWMAXZ<n>` — only when `shadowMaxZ < camera.maxZ`.
- `SHADOWCSMNOBLEND<n>` — when blending is disabled.

## End-to-end example

```ts
const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-1, -2, -1), scene);
sun.intensity = 3;

const csm = new BABYLON.CascadedShadowGenerator(1024, sun);
csm.numCascades = 4;
csm.lambda = 0.9;
csm.cascadeBlendPercentage = 0.05;
csm.stabilizeCascades = true;
csm.depthClamp = true;                          // off automatically for PCSS
csm.shadowMaxZ = 200;                           // cap shadow distance
csm.autoCalcDepthBounds = true;
csm.autoCalcDepthBoundsRefreshRate = 1;

csm.bias = 0.0001;
csm.normalBias = 0.02;
csm.frustumEdgeFalloff = 1.0;
csm.filteringQuality = BABYLON.ShadowGenerator.QUALITY_MEDIUM;

scene.meshes.filter((m) => m.castsShadow).forEach((m) => csm.addShadowCaster(m, true));

// Inspect / debug
csm.debug = true;
console.log("cascade 0 view matrix", csm.getCascadeViewMatrix(0));
```

## Things to watch

- Calling `numCascades = N` triggers `recreateShadowMap()` *and* `_recreateSceneUBOs()` (line 103-105) — UBOs are allocated per cascade.
- The depth-stencil texture is shared across the array (line 825), so cascades share a depth attachment.
- If you change the camera's `minZ` / `maxZ` directly, call `csm.splitFrustum()` to flag breaks dirty (line 490).
- `shadowMaxZ` smaller than `camera.maxZ` triggers the `SHADOWCSMUSESHADOWMAXZ<n>` define (line 945), which makes the receiver shader fade shadows past that distance.
