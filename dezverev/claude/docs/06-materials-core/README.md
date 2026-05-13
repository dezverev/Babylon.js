# Materials Core

The materials subsystem decides **what every fragment shader does**: which
samplers to bind, which defines to compile, which uniforms to push for each
rendered submesh. Everything that controls color, lighting response, and
transparency on a mesh lives here.

This directory documents the **core** material system shipped with
`packages/dev/core/src/Materials/`. The optional "materials library"
package (`packages/dev/materials/`) — sky, water, fire, grid, gradient, cell,
custom, etc. — is a separate document.

## Files in this section

| File | Topic |
| --- | --- |
| [`material-base.md`](./material-base.md) | `Material` base class: flags, transparency, freeze, dirty mechanism |
| [`standard-material.md`](./standard-material.md) | `StandardMaterial` (Blinn-Phong) full property map |
| [`pbr-material.md`](./pbr-material.md) | `PBRMaterial` deep dive — workflows, IBL, sub-shaders |
| [`pbr-sub-blocks.md`](./pbr-sub-blocks.md) | ClearCoat / Sheen / Anisotropy / SubSurface / Iridescence / BRDF |
| [`node-material.md`](./node-material.md) | `NodeMaterial` shader graph |
| [`shader-material.md`](./shader-material.md) | `ShaderMaterial` — custom GLSL / WGSL |
| [`material-plugins.md`](./material-plugins.md) | `MaterialPluginBase` — extending built-in materials |
| [`multi-material.md`](./multi-material.md) | `MultiMaterial` and per-submesh materials |
| [`freezing-and-perf.md`](./freezing-and-perf.md) | `freeze()`, `markAsDirty`, dirty-flag mechanics |

## Class hierarchy

```
Material                        ← packages/dev/core/src/Materials/material.ts:85
 ├─ MultiMaterial               ← multiMaterial.ts:15            (holds array of sub-materials)
 ├─ PushMaterial                ← pushMaterial.ts:13             (internal base for shader-on-submesh materials)
 │   ├─ StandardMaterial        ← standardMaterial.ts:219
 │   ├─ ShaderMaterial          ← shaderMaterial.ts:119
 │   ├─ NodeMaterial            ← Node/nodeMaterial.ts:243
 │   ├─ BackgroundMaterial      ← Background/backgroundMaterial.ts
 │   ├─ PBRBaseMaterial         ← PBR/pbrBaseMaterial.ts
 │   │   ├─ PBRMaterial         ← PBR/pbrMaterial.ts:19
 │   │   ├─ PBRBaseSimpleMaterial
 │   │   │   ├─ PBRMetallicRoughnessMaterial
 │   │   │   └─ PBRSpecularGlossinessMaterial
 │   │   └─ OpenPBRMaterial     ← PBR/openpbrMaterial.ts
 │   └─ (materials library)     ← packages/dev/materials/
 └─ (legacy materials)
```

`Material` itself does not own an effect or compile a shader. It tracks
state (alpha, cull, stencil, transparencyMode, dirty flags), runs the plugin
event pipeline, and exposes `markAsDirty()` / `bindForSubMesh()` hooks.
**Everything that actually renders something extends `PushMaterial`**, which
adds per-submesh effect storage (`_storeEffectOnSubMeshes = true`) and the
`_activeEffect` pointer used during `bind`.

## When to use which material

| Use | Pick | Why |
| --- | --- | --- |
| Cartoon, UI, simple opaque/transparent meshes, fast prototyping | `StandardMaterial` | Blinn-Phong lighting, cheap, no IBL required |
| Realistic surfaces, glTF assets, environment lighting | `PBRMaterial` | metallic-roughness or spec-gloss, full IBL, clearcoat/sheen/SSS |
| Tighter glTF defaults (no fresnel debug flags, fewer toggles) | `PBRMetallicRoughnessMaterial` / `PBRSpecularGlossinessMaterial` | thin wrappers over `PBRBaseSimpleMaterial`, fewer footguns |
| You want to author the shader visually | `NodeMaterial` | block graph compiled to GLSL/WGSL, loadable from NME snippets |
| You want to write raw GLSL or WGSL | `ShaderMaterial` | uniforms/samplers set via `setX(name, value)` |
| Different material per face group on one mesh | `MultiMaterial` | one material per `subMesh.materialIndex` |
| Skybox / large gradient backdrop | `BackgroundMaterial` | dedicated cheap skybox path |
| Add features (decals, detail map, anisotropic stretch) to an existing material | `MaterialPluginBase` | extend without subclassing |

Backstop rule: if you are about to fork `StandardMaterial` or `PBRMaterial`,
first check if a plugin (`MaterialPluginBase`) or a `NodeMaterial` can
express what you need — they survive engine upgrades far better.

## The render path in one breath

For each visible submesh, every frame, the renderer calls:

1. `material.isReadyForSubMesh(mesh, subMesh, useInstances)`
   — returns `false` until textures load and the effect compiles
   (`material.ts:1171`).
2. `material.bindForSubMesh(world, mesh, subMesh)` once it returns `true`
   — pushes uniforms into the bound `Effect` / `UniformBuffer`
   (`material.ts:1420`).
3. The engine issues the draw call against the effect cached in
   `subMesh._drawWrapper`.

Plugins (`MaterialPluginBase`) hook into both steps via the
`MaterialPluginEvent` dispatch table (`materialPluginEvent.ts:97`).

## Effects and the compilation lifecycle (brief)

An `Effect` is Babylon's compiled WebGL/WebGPU program. `Material.getEffect()`
returns the effect currently associated with the material, but for
`PushMaterial` subclasses the **per-submesh** effect lives at
`subMesh._drawWrapper.effect` and is exposed via `PushMaterial.getEffect()`
(`pushMaterial.ts:23`).

Compilation is triggered lazily from `isReadyForSubMesh`. The pipeline is:

1. `MaterialDefines` — a struct of `#define`-style booleans/ints. Each
   material owns a `*MaterialDefines` subclass (`StandardMaterialDefines` at
   `standardMaterial.ts:75`, `PBRMaterialDefines` at `pbrBaseMaterial.ts:85`).
2. `PrepareDefinesForX(...)` helpers from
   `materialHelper.functions.ts` populate the struct from the current scene
   state (lights, attributes, fog, instances).
3. Plugins extend the defines via the `GetDefineNames` / `PrepareDefines`
   events.
4. If `defines.isDirty` is set, `engine.createEffect(...)` is called with the
   full uniform / sampler / attribute lists, generating a new shader.
5. `material.forceCompilation(mesh, onCompiled, options, onError)` /
   `forceCompilationAsync` (`material.ts:1632`, `:1712`) can be used to
   pre-warm the cache without rendering.

Deep dive on the effect system lives in the shader documentation; this set
focuses on what materials configure and bind.

## Quick recipes

```ts
// 1. The cheapest plausible mesh
const mat = new BABYLON.StandardMaterial("m", scene);
mat.diffuseColor = new BABYLON.Color3(0.9, 0.3, 0.2);
mesh.material = mat;

// 2. glTF-style PBR with IBL from scene.environmentTexture
scene.environmentTexture = BABYLON.CubeTexture.CreateFromPrefilteredData(
    "https://assets.babylonjs.com/environments/studio.env", scene);
const pbr = new BABYLON.PBRMaterial("pbr", scene);
pbr.metallic = 0.0;
pbr.roughness = 0.5;
pbr.albedoColor = BABYLON.Color3.FromHexString("#c0392b");
mesh.material = pbr;

// 3. Six faces, six materials
const multi = new BABYLON.MultiMaterial("cube", scene);
for (let i = 0; i < 6; i++) {
    const m = new BABYLON.StandardMaterial("f" + i, scene);
    m.diffuseColor = BABYLON.Color3.Random();
    multi.subMaterials.push(m);
}
box.material = multi;
box.subMeshes = [];
const verticesCount = box.getTotalVertices();
const facesPerSide = box.getTotalIndices() / 6;
for (let i = 0; i < 6; i++) {
    new BABYLON.SubMesh(i, 0, verticesCount, i * facesPerSide, facesPerSide, box);
}
```

See each topic doc for details, signatures, and gotchas.
