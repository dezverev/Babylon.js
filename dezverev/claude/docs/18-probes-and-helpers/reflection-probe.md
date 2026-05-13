# ReflectionProbe

`ReflectionProbe` is a thin wrapper around a `RenderTargetTexture` configured as a cube map. Every refresh it renders the scene six times — once per cube face — from the probe's `position`, then exposes the resulting cube as `probe.cubeTexture`, which you assign to any material's `reflectionTexture` slot.

Source: `packages/dev/core/src/Probes/reflectionProbe.ts:61`.

## Constructor

```ts
new ReflectionProbe(
  name: string,
  size: number,           // resolution per face (e.g. 128, 256, 512)
  scene: Scene,
  generateMipMaps = true,
  useFloat = false,       // HDR (half float / float) data
  linearSpace = false
)
```
See `reflectionProbe.ts:96-104`. The internal `RenderTargetTexture` is created at `reflectionProbe.ts:129` with `isCube = true`.

If `useFloat` is set, the constructor probes the engine caps and picks `TEXTURETYPE_HALF_FLOAT` over `TEXTURETYPE_FLOAT` over `TEXTURETYPE_UNSIGNED_BYTE` (`reflectionProbe.ts:120-128`). If `linearSpace` is true, image processing is temporarily switched to `applyByPostProcess` while the probe renders so the cube data stays linear (`reflectionProbe.ts:200-202`).

## Public surface

| Member | Source | Purpose |
| --- | --- | --- |
| `position: Vector3` | `reflectionProbe.ts:77` | Center of the cube map. Overridden each frame by `attachedMesh` if attached. |
| `cubeTexture: RenderTargetTexture` (get) | `reflectionProbe.ts:246` | The cube texture to assign to materials. |
| `renderList: AbstractMesh[]` (get/set) | `reflectionProbe.ts:251-257` | Meshes that will be rendered into the probe. |
| `refreshRate: number` (get/set) | `reflectionProbe.ts:228-235` | RTT refresh strategy (see below). |
| `samples: number` (get/set) | `reflectionProbe.ts:220-226` | MSAA samples; requires WebGL2. |
| `attachToMesh(mesh: AbstractMesh \| null)` | `reflectionProbe.ts:263-265` | Re-positions the probe to the mesh's world position every face render. |
| `setRenderingAutoClearDepthStencil(groupId, autoClear)` | `reflectionProbe.ts:272-274` | Per rendering-group clear control. |
| `dispose()` | `reflectionProbe.ts:279-306` | Removes from scene + asset container, disposes RTT and per-face UBOs. |

There is no public `near`/`far` field — the probe reuses the active camera's `minZ`/`maxZ` when it builds its 90-degree perspective matrix each face (`reflectionProbe.ts:172-180`). To "clip" the probe differently you would temporarily change the active camera's `minZ`/`maxZ` before the refresh, or skip including unwanted geometry via `renderList`.

`useCustomRenderTarget`: the probe's internal RTT is automatically picked up by the scene's RTT machinery because it is constructed with the `isRenderTarget` flag and `true` for being added to the scene render targets (last arg of the `RenderTargetTexture` constructor at `reflectionProbe.ts:129`). You generally do **not** need to push anything into `scene.customRenderTargets` yourself — if you want to disable normal scheduling, push the cube into `scene.customRenderTargets` and manage `render()` calls manually.

## Scene augmentation

`reflectionProbe.ts:12-34` attaches three members to `Scene`:

- `scene.reflectionProbes: ReflectionProbe[]`
- `scene.addReflectionProbe(probe)`
- `scene.removeReflectionProbe(probe)`

The constructor auto-registers (`reflectionProbe.ts:108-111`), so manual `addReflectionProbe` is rarely needed.

## Refresh strategy: dynamic vs static

`refreshRate` is forwarded directly to the underlying `RenderTargetTexture` (`reflectionProbe.ts:228-235`). The values come from `RenderTargetTexture`:

| Value | Meaning |
| --- | --- |
| `RenderTargetTexture.REFRESHRATE_RENDER_ONCE` (`0`) | Render the probe a single time and never again. Best for "baked at startup" reflections. Cheap; lets the probe replace a static cube map. |
| `RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME` (`1`) | Render every frame. Default. Most expensive option. |
| `RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYTWOFRAMES` (`2`) | Render on every other frame. |
| Any other positive integer N | Render every N frames. You can also call `probe.cubeTexture.resetRefreshCounter()` to force a refresh on the next frame. |

For mostly-static environments, a common pattern is: build with `REFRESHRATE_RENDER_ONCE`, then call `probe.cubeTexture.resetRefreshCounter()` whenever the scene changes (lights move, doors open, etc.).

## Concrete example — real-time chrome sphere

```ts
import { ReflectionProbe } from "@babylonjs/core/Probes/reflectionProbe";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";

const chrome = MeshBuilder.CreateSphere("chrome", { diameter: 1 }, scene);

const chromeMat = new PBRMaterial("chromeMat", scene);
chromeMat.metallic = 1;
chromeMat.roughness = 0.05;
chrome.material = chromeMat;

// Probe captures the world from the sphere's position
const probe = new ReflectionProbe("chromeProbe", 256, scene);
probe.attachToMesh(chrome);                        // follows the mesh
probe.renderList!.push(...scene.meshes.filter(m => m !== chrome));
probe.refreshRate = 1;                             // dynamic

// CRITICAL: tell the cube how to be sampled as a reflection
probe.cubeTexture.coordinatesMode = Texture.CUBIC_MODE;
chromeMat.reflectionTexture = probe.cubeTexture;
```

Two correctness rules:

1. **Exclude the reflector mesh from its own `renderList`.** A mesh that reflects itself produces a recursive black hole. The probe will not auto-exclude `attachedMesh`.
2. **Set `coordinatesMode = Texture.CUBIC_MODE`** on the cube texture before binding to the material — otherwise reflection sampling math will be wrong. PBR materials default to cubic when you assign a cube texture, but it's cheap insurance to set it explicitly.

## Static probe (build-once) example

```ts
const probe = new ReflectionProbe("static", 256, scene);
probe.renderList!.push(ground, walls, ceiling);
probe.refreshRate = 0; // REFRESHRATE_RENDER_ONCE

// later, when something changes in the room
probe.cubeTexture.resetRefreshCounter();
```

## Performance considerations

A probe at `size = 256`, `refreshRate = 1`, with `N` meshes in `renderList` adds **6×** the cost of rendering those `N` meshes per frame to a 256×256 target. Knobs from cheapest to most expensive:

1. **Smaller `size`.** 128 is plenty for a rough surface (`roughness ≥ 0.3`). 64 works for very rough/glossy-only-as-ambient cases.
2. **Smaller `renderList`.** Only include meshes that visibly contribute to the reflection. Skip particles, tiny props, transparent UI sprites.
3. **Lower `refreshRate`.** Stagger probes (probe A every 3 frames, probe B every 5 frames) so you never refresh more than one per frame.
4. **`REFRESHRATE_RENDER_ONCE` + explicit `resetRefreshCounter()`** on game events (light toggled, door opened) rather than continuously.
5. **`useFloat = false`** unless you need HDR specular highlights.
6. **`generateMipMaps = true`** is required for blurry/rough reflections (PBR samples mip levels by roughness). Don't disable it for PBR materials.

Probes also allocate **six** scene uniform buffers when WebGL2/UBOs are available — one per face — so they have a constant memory overhead on creation (`reflectionProbe.ts:113-118`). Always `dispose()` probes you no longer use.

## Serialization

`probe.serialize()` and `ReflectionProbe.Parse(json, scene, rootUrl)` round-trip the probe through scene `.babylon` files. The serializer captures `position`, `attachedMesh` (by reference), and the inner RTT's render list (`reflectionProbe.ts:339-383`).
