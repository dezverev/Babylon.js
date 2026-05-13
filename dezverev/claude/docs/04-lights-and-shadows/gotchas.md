# Lights & shadows — gotchas

Hard-won lessons. Most "my shadows look broken" issues are one of these.

---

## 1. Caster culled by the camera ≠ caster excluded from the shadow map

A shadow caster's bounding box is tested against the **shadow camera** (the light's view, not the player camera). However, Babylon's standard culling pipeline tests against the active camera first. If a mesh is *outside the player camera's frustum* but *inside the light's view*, you want it to still appear in the shadow map.

Fix: ensure `mesh.alwaysSelectAsActiveMesh = true` (or use the shadow generator's `renderList` which bypasses the active-mesh selection logic and renders everything in the list every frame).

```ts
ground.alwaysSelectAsActiveMesh = true;
```

The shadow generator's `RenderTargetTexture.renderList` is iterated directly during `_renderForShadowMap` (`packages/dev/core/src/Lights/Shadows/shadowGenerator.ts:1310`), so adding meshes via `addShadowCaster` already short-circuits the per-camera culling for the shadow pass — but you still need every potential caster on that list.

---

## 2. Directional light frustum too tight / too loose

`DirectionalLight.autoUpdateExtends` is `true` by default (`packages/dev/core/src/Lights/directionalLight.ts:66`). On every frame, the projection matrix is fit to the AABB of the caster list (`_setDefaultAutoExtendShadowProjectionMatrix`, line 202). This sounds great, but:

- If a caster is *enormous* (skybox, terrain root), the frustum swells and effective resolution per texel collapses → blurry shadows.
- If a caster moves quickly along the light axis, the near plane (`shadowMinZ`) shifts each frame → temporal jitter and self-shadow flicker.

Fixes:

- Pin the frustum with `shadowFrustumSize = N` (`directionalLight.ts:30`) to use a fixed-size ortho. This stabilizes resolution.
- Explicitly set `shadowMinZ` and `shadowMaxZ`. Combined with `autoCalcShadowZBounds = false` (the default), Babylon won't re-derive the near/far planes each frame.
- Use `CascadedShadowGenerator` for large outdoor scenes — see `cascaded-shadows.md`.

---

## 3. Shadow acne

Symptoms: stippled, moiré-like dark bands on surfaces that should be lit.

Cause: precision loss in the shadow map depth comparison. The receiver self-shadows because its own rasterized depth and its sampled shadow-map depth differ by a tiny amount.

Fixes (in order of preference):

1. **Increase `normalBias`** (`shadowGenerator.ts:299`). Try `0.01–0.05`. Only kicks in on surfaces with grazing-light angles.
2. **Tiny `bias`** (default `0.00005`, line 285). Bump to `0.001` only if `normalBias` alone is insufficient.
3. **Higher map resolution.** Going from `1024` to `2048` halves the depth quantum.
4. **Higher precision texture.** Set `useFloat32TextureType = true` (line 909).
5. **`forceBackFacesOnly = true`** (line 833). Renders only back faces into the shadow map, so the receiver's front face never compares against its own depth. Trades acne for peter panning on thin objects.

---

## 4. Peter panning

Symptoms: the shadow is detached from the contact point — looks like the object is floating.

Cause: `bias` (or `normalBias`) too high, pushing the shadow inwards along the light direction.

Fix: reduce `bias` first. If you've cranked it because of acne, address the root cause (resolution, precision, `normalBias`) instead.

`forceBackFacesOnly` (line 833) is a common culprit on thin or single-sided geometry: the back-face depth is "behind" the front face by the full thickness of the object, so the shadow boundary appears offset.

---

## 5. `normalBias` ignored

`normalBias` only activates when:

- It's non-zero (`shadowGenerator.ts:1612`), AND
- The mesh has a `NormalKind` vertex buffer (line 1671).

If your mesh is a `LinesMesh` or a procedurally generated mesh without normals, `normalBias` is silently a no-op. Either give it normals (`mesh.createNormals()`) or rely on `bias` alone.

---

## 6. PCF / PCSS silently downgraded on WebGL1

`shadowGenerator.ts:448-453`:

```ts
if (value === ShadowGenerator.FILTER_PCF || value === ShadowGenerator.FILTER_PCSS) {
    if (!this._scene.getEngine()._features.supportShadowSamplers) {
        this.usePoissonSampling = true;
        return;
    }
}
```

WebGL1 lacks hardware shadow samplers. Babylon's filter setter quietly substitutes Poisson sampling. If your "PCSS" shadows look like noisy hard edges on a particular device, you're on WebGL1.

Check capability before assuming PCSS:

```ts
if (engine._features.supportShadowSamplers) {
    sg.useContactHardeningShadow = true;
} else {
    sg.usePoissonSampling = true;
}
```

---

## 7. PCF / blurred filters fall back on cube shadow maps

Same setter:

```ts
// shadowGenerator.ts:432-444
if (this._light.needCube()) {
    if (value === FILTER_BLUREXPONENTIALSHADOWMAP) this.useExponentialShadowMap = true;
    else if (value === FILTER_BLURCLOSEEXPONENTIALSHADOWMAP) this.useCloseExponentialShadowMap = true;
    else if (value === FILTER_PCF || value === FILTER_PCSS) this.usePoissonSampling = true;
    return;
}
```

When `PointLight` is in cube mode (no `direction` set), the chosen blur or PCF filter is downgraded. If you must have PCF on a point light, set `pointLight.direction = ...` to force the 2D fallback projection (note this restricts the shadow to a single perspective cone — see `light-types.md`).

---

## 8. PCSS performance cost vs PCF

PCSS does *two* passes per fragment:

1. **Blocker search** — 16, 32 or 64 taps depending on `filteringQuality` (`shadowGenerator.ts:223-241`).
2. **PCF filtering** — another 16/32/64 taps.

So PCSS is roughly **2× to 4× the cost of PCF** at the same quality level. The constant-hardening kernel size also scales the kernel by depth, which can cause large, expensive penumbras on distant objects.

Heuristic budgets (per shadow-casting light, on a mid-range GPU):

| Filter | Cost factor | Notes |
| --- | --- | --- |
| `FILTER_NONE` | 1× | Single texture fetch. |
| `FILTER_PCF` `QUALITY_LOW` | ~1.2× | Hardware comparison sampler. |
| `FILTER_PCF` `QUALITY_MEDIUM` | ~3× | 3×3 kernel. |
| `FILTER_PCF` `QUALITY_HIGH` | ~7× | 5×5 kernel. |
| `FILTER_PCSS` `QUALITY_MEDIUM` | ~10× | 16 blocker + 32 PCF. |
| `FILTER_PCSS` `QUALITY_HIGH` | ~25× | 32 blocker + 64 PCF. |

PCSS also disables `depthClamp` on `CascadedShadowGenerator` (`cascadedShadowGenerator.ts:577`), which reduces the effective shadow precision.

Recommendation: use **PCF medium** for most projects. Reserve PCSS for hero shots / cinematics where contact softening is the point. Avoid PCSS HIGH unless you have GPU budget to spare.

---

## 9. Half-float texture precision

The default shadow-map texture type is `TEXTURETYPE_HALF_FLOAT` (`shadowGenerator.ts:1003`). Half-float has ~11 bits of mantissa, which is fine for orthographic directional lights but tight for perspective spot/point lights with large `shadowMaxZ`. If you see banding or self-shadow flicker on long-range spotlights, switch to full float:

```ts
const sg = new BABYLON.ShadowGenerator(1024, light, /* usefullFloatFirst */ true);
// or, post-construction
sg.useFloat32TextureType = true;
```

Note this recreates the shadow map.

---

## 10. Two cameras → two shadow generators

If you render the scene with two cameras (split-screen, mirror, XR), and you only created one `ShadowGenerator`, both cameras share the same shadow map. That's *correct* for an infinitely-far directional sun, but wrong for any shadow-casting light whose ideal frustum depends on which camera is rendering.

The constructor's optional `camera` argument (`shadowGenerator.ts:973`) keys the generator into `light._shadowGenerators` (`packages/dev/core/src/Lights/light.ts:346`) by camera. Construct one generator per camera if you need per-camera shadow fitting:

```ts
const sgLeft  = new BABYLON.ShadowGenerator(1024, sun, false, leftCamera);
const sgRight = new BABYLON.ShadowGenerator(1024, sun, false, rightCamera);
```

`Light._bindLight` (`packages/dev/core/src/Lights/light.ts:462`) selects the generator matching `scene.activeCamera` and falls back to the null-keyed (default) generator if none matches.

---

## 11. `HemisphericLight` doesn't cast shadows

`HemisphericLight.getShadowGenerator()` (`hemisphericLight.ts:82`) hard-returns `null`. Don't try to attach a generator to it. If you need ambient *with* shadows, use a `DirectionalLight` with low intensity, or — for PBR — switch to an IBL environment texture and remove the hemispheric light entirely. See `light-baking-and-ibl.md`.

---

## 12. Lightmap mode confusion

`LIGHTMAP_SHADOWSONLY` means the lightmap supplies *all* lighting; the light only contributes *shadow*. If your scene goes black when you set this mode, you likely forgot to assign `material.lightmapTexture` — without the bake, "shadowmap only" gives you no lighting.

See `light-baking-and-ibl.md`.

---

## 13. Per-cascade jitter in CSM

If shadow edges shimmer when the camera rotates with `CascadedShadowGenerator`:

1. Turn on `stabilizeCascades = true` (`cascadedShadowGenerator.ts:112`). This uses a bounding *sphere* per cascade, making the per-frame projection rotation-invariant. Costs some texel resolution.
2. Make sure `cascadeBlendPercentage` is large enough (`0.05–0.15`) to hide the cascade boundary fade.
3. Disable `autoCalcDepthBounds` temporarily and see if the jitter goes away — its refresh rate (`autoCalcDepthBoundsRefreshRate`) can cause the cascade range to bounce.

---

## 14. `shadowMaxZ < camera.maxZ` for CSM

Always set `csm.shadowMaxZ` to a reasonable cap, even if your camera has infinite far. Beyond `shadowMaxZ` the receiver shader fades shadows out (`SHADOWCSMUSESHADOWMAXZ<n>` define, `cascadedShadowGenerator.ts:946`). Without this cap, the cascades stretch all the way to the camera far plane and resolution craters.

---

## 15. Shadow generator memory

A 2048×2048 RGBA half-float shadow map is **32 MB**. Each cascade in a CSM array adds another `2048²` slice. Two cameras × 4-cascade × 2048 RGBA half = **256 MB**. Use `useRedTextureFormat = true` (`shadowGenerator.ts:943`) when you only need depth — drops the cost by 4×. The CSM constructor enables it by default (`cascadedShadowGenerator.ts:771`).
