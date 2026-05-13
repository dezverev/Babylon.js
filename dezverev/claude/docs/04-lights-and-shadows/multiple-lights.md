# Multiple lights & exceeding the 4-light cap

Every Babylon material that uses the standard light-binding pipeline caps the per-draw light count at **4** by default. The cap is on the *material*, not the *scene* — `scene.lights` can hold any number of lights; the per-material binder picks the first N (after priority sorting) and skips the rest for that draw.

## Where the cap lives

| Material | Field | Default |
| --- | --- | --- |
| `StandardMaterial` | `_maxSimultaneousLights` | 4 (`packages/dev/core/src/Materials/standardMaterial.ts:527`) |
| `PBRBaseMaterial` (and subclasses `PBRMaterial`, `PBRMetallicRoughnessMaterial`, `PBRSpecularGlossinessMaterial`) | `_maxSimultaneousLights` | 4 (`packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts:702`) |
| `OpenPBRMaterial` | `_maxSimultaneousLights` | 4 (`packages/dev/core/src/Materials/PBR/openpbrMaterial.ts:1697`) |
| `BackgroundMaterial` | `maxSimultaneousLights` (public) | 4 (`packages/dev/core/src/Materials/Background/backgroundMaterial.ts:466`) |

`StandardMaterial.maxSimultaneousLights` is exposed as a setter that marks the material dirty (look for `@expandToProperty` in the source). For PBR materials, just assign the public name:

```ts
const mat = new BABYLON.PBRMaterial("hero", scene);
mat.maxSimultaneousLights = 8;     // recompile defines + uniforms
```

## What "4" actually means in the pipeline

The cap propagates through five helper calls in `materialHelper.functions.ts`:

```ts
// :499  pick the first N from mesh.lightSources
export function BindLights(scene, mesh, effect, defines, maxSimultaneousLights = 4): void {
    const len = Math.min(mesh.lightSources.length, maxSimultaneousLights);
    // ...
}

// :551  add fallback defines if compilation fails
export function HandleFallbacksForShadows(defines, fallbacks, maxSimultaneousLights = 4, rank = 0): number;

// :660  texture readiness gate (projection textures, IES, area-light LTC, ...)
export function AreLightsTexturesReady(scene, mesh, maxSimultaneousLights, disableLighting = false): boolean;

// :684  prepare per-light defines (LIGHT0..N, type flags, shadow flags)
export function PrepareDefinesForLights(scene, mesh, defines, specularSupported, maxSimultaneousLights = 4, disableLighting = false): boolean;

// :1499 add uniform / sampler names for each light slot
export function PrepareUniformsAndSamplersList(uniformsListOrOptions, samplersList?, defines?, maxSimultaneousLights = 4): void;
```

Inside `PrepareDefinesForLights` you'll see the actual loop (line 703 cuts off at `maxSimultaneousLights`):

```ts
if (lightIndex === maxSimultaneousLights) {
    break;
}
// ...
defines["MAXLIGHTCOUNT"] = maxSimultaneousLights;
```

The `MAXLIGHTCOUNT` define is consumed by the unrolled lighting loop in `lightFragment` / `lightUboDeclaration` etc.

## Light-to-mesh attachment (`mesh.lightSources`)

`mesh.lightSources` is populated by `_resyncLightSource(light)` whenever a light's inclusion / exclusion filters change. The list is filtered by `Light.canAffectMesh(mesh)` (`packages/dev/core/src/Lights/light.ts:563`). When `mesh.lightSources.length > maxSimultaneousLights`, only the first N (in scene-sorted priority order — see `LightConstants.CompareLightsPriority`, `packages/dev/core/src/Lights/lightConstants.ts:105`) are bound.

That means: with the default cap of 4 and 8 lights affecting a mesh, the other 4 are simply ignored *for that mesh*. They still light other meshes that fall under the cap.

## Strategies to handle many lights

### 1. Raise the per-material cap

```ts
mat.maxSimultaneousLights = 8;     // or 12, 16, ...
```

Cost:

- The fragment shader unrolls the lighting loop, so doubling the cap roughly doubles the per-fragment cost of the lighting block.
- Each light slot adds 4 vec4-ish uniforms to the UBO (per the per-type `_buildUniformLayout` methods) — usually fine, but with PCF/PCSS the per-light sampler slot also doubles.
- Shader compilation time grows because the define `MAXLIGHTCOUNT` baked into the shader changes, invalidating the cache.

This is the right knob when you have 5–8 lights of comparable importance.

### 2. Use `renderPriority` and `excludedMeshes` / `includedOnlyMeshes`

(See `README.md`.) The cheapest way to keep the cap at 4 while having more lights in the scene. The shadow-casting key light and the hero point light go to priority 1, less important fills go to 0 — the binder sorts so the important ones always win the slots.

```ts
sun.renderPriority = 1;
fill.renderPriority = 0;
// Forbid the player's torch from lighting the skybox
torch.excludedMeshes.push(skybox);
```

### 3. Layer-mask partitioning

```ts
// Camera renders mask 0x1 (gameplay) and 0x2 (FX) at different times
camera.layerMask = 0xFFFFFFFF;

interiorLight.includeOnlyWithLayerMask = 0x1;
fxLight.includeOnlyWithLayerMask = 0x2;
```

Lights with no overlap with the mesh layer mask are filtered out before they can occupy a slot (`Light.canAffectMesh`, line 576-582).

### 4. Clustered lighting (experimental in this branch)

The codebase contains a `ClusteredLightContainer` (`LIGHTTYPEID_CLUSTERED_CONTAINER = 5`, `packages/dev/core/src/Lights/lightConstants.ts:97`) which acts as a single "light slot" that internally evaluates many lights via a clustered structure. Child lights have `_clusteredContainer` set and are hidden from per-mesh light source lists (`packages/dev/core/src/Lights/light.ts:379`). For dozens of dynamic point lights this is the right tool — at the time of writing it ships as a feature but check the rest of the docs / playgrounds for current status.

### 5. Bake what you can

If many lights are static, bake them into a lightmap and use `lightmapMode = LIGHTMAP_SHADOWSONLY` for dynamic shadow lights only (see `light-baking-and-ibl.md`).

## Performance rule of thumb

| Lights bound | Cost relative to 1 light | Notes |
| --- | --- | --- |
| 1 | 1× | Baseline. |
| 4 (default cap) | ~3.5× | Unrolled loop; lighting block dominates for non-trivial materials. |
| 8 | ~7× | Recompile cost incurred once. |
| 16 | ~14× | Watch uniform-buffer size on lower-end GPUs. |
| 16+ with shadows | severely impacted | Each shadow-casting light is an additional pass at shadow-map size. |

(Numbers are heuristic — measure on target hardware.) The single biggest win when going from 4 → 8 lights is usually to **switch the new lights off `shadowEnabled`**: shadow rendering is per-light per-frame and dominates over per-fragment lighting math.

## Fallback handling

If shader compilation fails because the GPU exceeded its uniform/varying budget, `HandleFallbacksForShadows` (`materialHelper.functions.ts:551`) adds per-light fallback defines that progressively disable shadows from the back of the light list, in rank order. This is how high-light-count materials gracefully degrade on weaker GPUs.

Similarly, lights are sorted in `Scene.sortLightsByPriority` so that **shadow-casting lights are always at the front of the list** (`lightConstants.ts:108`). When the cap forces fallback, the shadow-casting lights survive longer.
