# EdgesRenderer

`EdgesRenderer` builds a CPU-side line geometry from a mesh's adjacency
information and renders it with a wide-line shader. Unlike outline-style
inverted hulls, edge lines are screen-space-thickness primitives drawn on top
of the source mesh.

Source: `packages/dev/core/src/Rendering/edgesRenderer.ts`

## Enabling on a mesh

`AbstractMesh.prototype.enableEdgesRendering`
(`edgesRenderer.ts:45`):
```ts
AbstractMesh.prototype.enableEdgesRendering = function(
  epsilon = 0.95,
  checkVerticesInsteadOfIndices = false,
  options?: IEdgesRendererOptions
): AbstractMesh
```
- `epsilon` (`edgesRenderer.ts:301`) - dot-product threshold between adjacent
  face normals. An edge is kept when `dot(n1, n2) < epsilon`. `0.95` ~ ~18deg;
  raise toward `1.0` to keep more edges, lower toward `-1` to keep only very
  sharp ones. For a perfect cube `0.999` gives clean lines.
- `checkVerticesInsteadOfIndices` - when two vertices are duplicated for UV/normal
  splits, indices alone wouldn't see them as adjacent. Set to `true` to compare
  vertex positions instead. Slower; only used when `useAlternateEdgeFinder`
  is false.
- `options.useAlternateEdgeFinder` - default `true`. Robust algorithm that
  handles non-manifold meshes, optionally with `useFastVertexMerger`,
  `epsilonVertexMerge`, `applyTessellation`, `epsilonVertexAligned`,
  `removeDegeneratedTriangles` (`edgesRenderer.ts:140-181`).

`mesh.disableEdgesRendering()` (`edgesRenderer.ts:37`) tears it down. The
renderer auto-disposes when the source mesh is disposed
(`edgesRenderer.ts:331`).

`LinesMesh` and `InstancedLinesMesh` get their own override that uses
`LineEdgesRenderer` since their topology is already lines
(`edgesRenderer.ts:73-97`).

## Width and color

Properties live on `AbstractMesh`:
```ts
public edgesWidth: number = 1;     // abstractMesh.ts:897 - "screen pixels"
public edgesColor: Color4 = Color4(1,0,0,1); // abstractMesh.ts:902 - RGBA, alpha respected
```
The renderer scales width with camera type via
`edgesWidthScalerForOrthographic = 1000.0` and
`edgesWidthScalerForPerspective = 50.0` (`edgesRenderer.ts:190-195`). If
lines look too thin/thick at a given mesh, tweak these multipliers or
`edgesWidth`.

## Shader

A single shared `ShaderMaterial("lineShader", "line", ...)` is cached on
`scene._edgeRenderLineShader` (`edgesRenderer.ts:249-285`):
- `attributes`: `position`, `normal` (the normal is reused as the line offset
  direction in screen space - that is how Babylon draws "wide" lines without
  GL line width support).
- Disables depth write, disables backface culling.
- Auto-disposed with the scene.
- WGSL variant loaded on WebGPU.

You can swap it via `edgesRenderer.lineShader = customShader`
(`edgesRenderer.ts:240`).

## Rendering integration

Each mesh's edges renderer registers itself into the **active** rendering
group's `_edgesRenderers` array on dispatch, and `RenderingGroup.render()`
walks them after transparent rendering and disables alpha mode afterwards
(`renderingGroup.ts:204-211`). So edges:
- Draw **on top of** the mesh's own opaque/alpha-test/transparent pass.
- Are clipped by depth from those passes (lines have `disableDepthWrite=true`
  so they don't pollute the depth buffer).
- Render once per group; if the mesh moved between groups, the renderer goes
  with it.

## Example

```ts
const box = MeshBuilder.CreateBox("box", { size: 1 }, scene);
box.enableEdgesRendering();   // epsilon = 0.95 - all box edges are kept
box.edgesWidth = 4;
box.edgesColor = new Color4(0, 1, 0, 1);
```

For a smoothly-shaded sphere, raise epsilon to skip the lat/long lines:
```ts
sphere.enableEdgesRendering(0.999);  // only true seams remain
```

## Cost

- One-time CPU cost at enable: builds face adjacencies and emits a line list.
  Scales with triangle count; `useAlternateEdgeFinder` is slower but safer
  for messy meshes.
- Per-frame: one extra draw call per mesh with edges enabled, in its rendering
  group. Vertex count is `2 * (# edges)`. Memory: two `VertexBuffer`s
  (position, normal) plus an index buffer.
- The line shader writes to color but not depth, so wide lines never cause
  Z-fighting with their host mesh.
- For instanced meshes, `customInstances` (`edgesRenderer.ts:247`) holds the
  per-instance matrices; the edges renderer reuses hardware instancing.
