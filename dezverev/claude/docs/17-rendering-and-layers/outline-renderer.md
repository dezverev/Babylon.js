# OutlineRenderer

`OutlineRenderer` is the classic "inverted-hull" outline: redraw the mesh
slightly bigger using face normals as an extrusion direction, with the back
faces colored and a stencil mask preventing the outline from showing through
the original mesh's interior. The same renderer also produces the
`renderOverlay` effect (tinted overlay on the mesh itself).

Source: `packages/dev/core/src/Rendering/outlineRenderer.ts`

## API on mesh

```ts
// AbstractMesh
public renderOutline: boolean;   // outlineRenderer.ts:50 (Mesh.prototype getter outlineRenderer.ts:62)
public outlineColor: Color3;     // abstractMesh.ts:699 (default Red)
public outlineWidth: number;     // abstractMesh.ts:701 (default 0.02 - world units along normal)

public renderOverlay: boolean;   // outlineRenderer.ts:58
public overlayColor: Color3;     // abstractMesh.ts:704
public overlayAlpha: number;     // abstractMesh.ts:706 (default 0.5)
```

Setting `renderOutline = true` lazily calls `scene.getOutlineRenderer()`
(`outlineRenderer.ts:34`) which constructs the singleton and registers it as
a scene component.

## How it draws

The renderer hooks into the per-mesh render stages
(`outlineRenderer.ts:162-164`):
- `_beforeRenderingMesh` (`outlineRenderer.ts:437`): if outline is on,
  - For meshes that need alpha blending: write to **stencil only** (no color, no
    depth) at `_StencilReference = 0x04` (`outlineRenderer.ts:100`), so the
    later outline draw won't appear inside the silhouette.
  - Draw the extruded "fat" mesh (depth write off, slight `zOffset` =
    `-1 / -4 units`, `outlineRenderer.ts:261-262`) using the `outline` shader.
  - Reset stencil function back to NOTEQUAL so the outline is masked.
- `_afterRenderingMesh` (`outlineRenderer.ts:476`):
  - If `renderOverlay`: draws the mesh again with `ALPHA_COMBINE`, offset 0, the
    overlay color, and `overlayAlpha`.
  - Outline step 2: re-draws with depth write on but color write off, so the
    depth buffer reflects the outlined mesh (prevents subsequent meshes from
    poking through the outline).

Four `_passIdForDrawWrapper` slots (`outlineRenderer.ts:148`) keep cached
effect/state per outline sub-pass.

Outline shader (`outline.vertex`/`outline.fragment`, GLSL or WGSL): inflates
vertex along its normal by `offset` (= `outlineWidth`) in world space and
outputs `color` (overlay variant outputs `color * overlayAlpha`). Alpha test,
bones, morph targets, instances, clip planes, log depth, baked vertex
animation are all handled (`outlineRenderer.ts:280-435`).

## HighlightLayer vs OutlineRenderer

| | OutlineRenderer | HighlightLayer |
|---|---|---|
| Technique | Inverted hull (geometric) + stencil | RTT silhouette + Gaussian blur composited additively |
| Per-mesh cost | 1-3 extra draw calls of the same geometry | One RTT draw per mesh + 2-pass blur + compose |
| Look | Crisp constant-width line that follows normals | Soft glow around the silhouette |
| Width unit | World units (`outlineWidth`) | Screen pixels (`blurHorizontalSize`/`blurVerticalSize`) |
| Through walls | No (depth write step 2 occludes) | Yes by default (composes after main pass) |
| Per-mesh colors | Yes | Yes via `addMesh(mesh, color, ...)` |
| Requires stencil buffer | Only for transparent meshes | Yes (engine option `stencil: true`) |
| Works on transparent meshes | Yes (stencil masking) | Limited, glow may bleed into transparent |
| Pixelated edges on bad normals | Yes (split normals reveal extrusion seams) | No |

Rule of thumb: pick `OutlineRenderer` for cartoon/CAD-style hard outlines and
when you want a single mesh outlined cheaply; pick `HighlightLayer` for
selection highlights, hover feedback and stylized "you can pick this" cues.

## Examples

Selection outline:
```ts
scene.onPointerObservable.add((info) => {
  const hit = scene.pick(scene.pointerX, scene.pointerY);
  meshes.forEach(m => m.renderOutline = false);
  if (hit?.pickedMesh) {
    hit.pickedMesh.renderOutline = true;
    hit.pickedMesh.outlineWidth = 0.05;
    hit.pickedMesh.outlineColor = Color3.Yellow();
  }
});
```

Damage flash overlay:
```ts
mesh.renderOverlay = true;
mesh.overlayColor = Color3.Red();
mesh.overlayAlpha = 0.5;
setTimeout(() => (mesh.renderOverlay = false), 100);
```

## Caveats

- `outlineWidth` is in world space along the vertex normal. Smooth-shaded
  meshes with averaged normals get clean outlines; meshes with hard
  split-normal edges (e.g. cubes) produce gaps at corners. Either soften the
  normals or use a HighlightLayer.
- Z-fighting between the outline and the mesh is mitigated by `zOffset` and
  `zOffsetUnits` (`outlineRenderer.ts:114, 119`); tweak if you see artefacts.
- The outline is unaffected by lighting and uses a flat `outlineColor` -
  there's no gradient.
- Bones, morphs, BVA and instances all work through the same effect; large
  outline widths on skinned meshes can look weird because normals are
  transformed too.
