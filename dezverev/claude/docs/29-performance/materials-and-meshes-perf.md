# Materials & meshes performance

The biggest CPU wins come from suppressing per-frame work that doesn't need to happen each frame.

## Freeze world matrices

If a mesh never moves after its initial placement (terrain, buildings, props):

```ts
mesh.freezeWorldMatrix();
```

The render path skips world-matrix recomputation for this mesh. Frees up `_computeWorldMatrix` for thousands of frozen meshes.

To resume:

```ts
mesh.unfreezeWorldMatrix();
```

You can still set transforms on frozen meshes (`mesh.position.x = 5`) — they just don't take effect until you unfreeze and update.

## Freeze the active mesh list

For static scenes (no meshes added/removed, camera doesn't reveal new ones):

```ts
scene.freezeActiveMeshes();    // skip frustum culling each frame
```

The current list of active meshes is locked. Frees `activeMeshesEvaluationTime` entirely. Resume:

```ts
scene.unfreezeActiveMeshes();
```

Use sparingly — anything that depends on visibility (a door opening, a wall toggling) breaks while frozen.

## Freeze materials

Materials are "dirty" by default. Every property setter (`mat.diffuseColor.r = 1.0`) marks the material dirty, which queues a re-evaluation of defines / textures / sampler bindings on the next frame.

If your material is settled:

```ts
material.freeze();
```

Skips the re-evaluation. Re-enable to change properties:

```ts
material.unfreeze();
```

For PBR materials especially, `freeze()` saves significant CPU. The Inspector's "Tools > Freeze world matrices" + per-material freeze checkbox automates this.

## blockMaterialDirtyMechanism

When you mutate many properties at once (e.g. during loading), suppress the dirty propagation:

```ts
scene.blockMaterialDirtyMechanism = true;
// ... many material edits, mesh additions, etc.
scene.blockMaterialDirtyMechanism = false;
```

Defined on `Scene` (search `scene.ts` for the property). With the flag set, no material is auto-recompiled on property changes. After unblocking, run one explicit recompile:

```ts
for (const mat of scene.materials) mat.markAsDirty(Constants.MATERIAL_AllDirtyFlag);
```

## Instancing

When you have N identical meshes:

```ts
const original = MeshBuilder.CreateBox("box", {}, scene);
for (let i = 0; i < 1000; i++) {
    const inst = original.createInstance(`box${i}`);
    inst.position.x = i;
}
```

Or for static / non-animated copies, **thin instances** (one draw call total):

```ts
const matrices = new Float32Array(1000 * 16);
for (let i = 0; i < 1000; i++) {
    Matrix.Translation(i, 0, 0).copyToArray(matrices, i * 16);
}
original.thinInstanceSetBuffer("matrix", matrices, 16);
```

Order-of-magnitude difference vs `createInstance` once you have thousands. See `05-meshes-and-geometry/instancing.md`.

## Merging static meshes

For props that won't move and share a material:

```ts
import { Mesh } from "@babylonjs/core";

const merged = Mesh.MergeMeshes([m1, m2, m3, m4], true /* disposeSource */, undefined, undefined, undefined, true /* allow32BitsIndices */);
```

`MergeMeshes(meshes, disposeSource, allow32, meshSubclass, subdivideWithSubMeshes, multiMultiMaterials)`. The merged mesh is one draw call. Use for level geometry, vegetation patches.

## doNotSyncBoundingInfo

When a mesh deforms via skinning or morphs but the bounding box doesn't matter for picking/culling:

```ts
mesh.doNotSyncBoundingInfo = true;
```

Skips bounding-info recomputation each frame. The bounding box freezes at its current state; frustum culling uses the stale box.

## alwaysSelectAsActiveMesh

Bypass frustum culling for a specific mesh — useful for large terrains, skyboxes, or particle emitters whose visibility you guarantee manually:

```ts
mesh.alwaysSelectAsActiveMesh = true;
```

## LOD

For meshes that have lower-detail variants:

```ts
mesh.addLODLevel(50, lowDetailMesh);
mesh.addLODLevel(100, lowerDetailMesh);
mesh.addLODLevel(200, null);   // beyond 200 units, cull entirely
```

Distances are camera-to-mesh distance. The render path picks the right LOD per frame. Combined with `useLODScreenCoverage = true` (size on screen instead of distance), works great for varied scenes.

## Texture mip levels

Texturing cost is dominated by sampling rate and texel cache misses. Mipmaps drastically reduce both:

```ts
texture.updateSamplingMode(Texture.TRILINEAR_SAMPLINGMODE);
// Most loaders generate mipmaps automatically; check texture.generateMipMaps
```

For dynamic textures that don't need them (UI overlays, video textures used at 1:1), disable to save memory:

```ts
new Texture(url, scene, true /* noMipmap */);
```

## Reducing lights per material

PBR / Standard materials precompile shader variants for the number of active lights. Default cap is 4 (`material.maxSimultaneousLights = 4`). Going to 8 doubles compiled shader cost on first use.

For scenes with many lights:

- Use shadow-casting on only a few key lights; the rest are no-shadow.
- Use `light.includedOnlyMeshes` / `light.excludedMeshes` to scope a light to a few meshes.
- Pre-bake lighting into lightmaps (`material.lightmapTexture` + `material.useLightmapAsShadowmap`) for static geometry.

## Avoid recompiling materials

Watch shader compilations with `engineInstrumentation.shaderCompilationTimeCounter`. Common causes of constant recompilation:

- Changing texture wrap or alpha mode each frame.
- Toggling `material.disableDepthWrite` for transparency sorting.
- Animating `useReflectionFresnelFromSpecular` and similar boolean flags.

Move the flag-flip to a one-shot initialization, then leave it alone.

## Don't allocate in the render loop

```ts
// BAD: allocates a new Vector3 every frame, GC stall every few seconds
scene.onBeforeRenderObservable.add(() => {
    const direction = new Vector3(0, 1, 0);
    mesh.position.addInPlace(direction.scale(deltaTime));
});

// GOOD: reuse a static
const TMP_DIR = new Vector3(0, 1, 0);
scene.onBeforeRenderObservable.add(() => {
    mesh.position.addInPlaceFromFloats(0, deltaTime, 0);
});
```

See `02-math/performance-tips.md` for the TmpVectors pool used by core code.

## Quick wins checklist

- [ ] `mesh.freezeWorldMatrix()` on static props
- [ ] `material.freeze()` on settled materials
- [ ] `scene.freezeActiveMeshes()` if scene composition is stable
- [ ] `thinInstanceSetBuffer` for grass, debris, crowds
- [ ] `MergeMeshes` for non-animated identical-material objects
- [ ] `LOD` levels on hero meshes
- [ ] No allocations in `onBeforeRenderObservable`
- [ ] `setHardwareScalingLevel` for fragment-bound mobile
