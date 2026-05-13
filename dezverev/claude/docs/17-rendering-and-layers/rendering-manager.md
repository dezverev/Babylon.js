# RenderingManager

`RenderingManager` is the per-`Scene` dispatcher that decides which submesh,
sprite manager and particle system goes into which **rendering group**, how
they are sorted, and whether the depth/stencil buffer is cleared between
groups. There is exactly one per scene (`scene._renderingManager`).

Source: `packages/dev/core/src/Rendering/renderingManager.ts`

## Rendering groups

```ts
class RenderingManager {
  public static MAX_RENDERINGGROUPS = 4;  // exclusive upper bound (default 0..3)
  public static MIN_RENDERINGGROUPS = 0;
  public static AUTOCLEAR = true;          // global kill switch
}
```
- `MAX_RENDERINGGROUPS` (`renderingManager.ts:66`) - the maximum **count** of
  groups. With the default 4, valid `renderingGroupId` is 0..3. You can bump
  it before scene creation to get more layers; the `_autoClearDepthStencil`
  table is initialized in the constructor (`renderingManager.ts:160`).
- `MIN_RENDERINGGROUPS = 0` (`renderingManager.ts:71`) - inclusive lower
  bound; lower groups render first.
- Groups are walked in ascending order in `render()`
  (`renderingManager.ts:230-273`).

### Per-mesh / particle / sprite assignment

```ts
// AbstractMesh
public renderingGroupId: number;          // packages/dev/core/src/Meshes/abstractMesh.ts:607
// ParticleSystem (IParticleSystem)
public renderingGroupId: number;
// SpriteManager
public renderingGroupId: number;
```
Default is 0. Higher groups draw **after** lower ones. They share a single
camera and viewport, only the depth/stencil clearing differs.

Typical usage: put gizmo-like meshes on group 1 with depth cleared in between
so they always appear on top of the main scene:
```ts
gizmo.renderingGroupId = 1;
scene.setRenderingAutoClearDepthStencil(1, true, true, true);
```

## Sorting

Each group has three sort functions (opaque, alpha-test, transparent). Defaults
come from `RenderingGroup`:
- `RenderingGroup.PainterSortCompare` (`renderingGroup.ts:370`) - groups by
  `material.uniqueId` then `mesh.uniqueId`. Default for opaque + alpha-test;
  minimizes shader/state changes.
- `RenderingGroup.defaultTransparentSortCompare` (`renderingGroup.ts:307`) -
  sorts first by `mesh.alphaIndex` ascending, then back-to-front by
  `_distanceToCamera`. Default for transparent.
- `RenderingGroup.backToFrontSortCompare` (`renderingGroup.ts:329`) and
  `frontToBackSortCompare` (`renderingGroup.ts:350`) are exposed as ready-made
  helpers.

Override per group via `Scene.setRenderingOrder`
(`packages/dev/core/src/scene.ts:6329`) which calls
`RenderingManager.setRenderingOrder` (`renderingManager.ts:395`):
```ts
scene.setRenderingOrder(
  0,
  RenderingGroup.frontToBackSortCompare, // opaque: reduce overdraw
  null,                                   // alpha test: default
  null                                    // transparent: default (back-to-front)
);
```
Passing `null` means "use the default" (`renderingGroup.ts:54-87`). Custom
fns receive two `SubMesh` and must return -1/0/1.

`mesh.alphaIndex` is a manual override for transparent ordering: lower indices
draw first regardless of camera distance, which is the only way to break ties
deterministically for coplanar transparent meshes.

## Auto-clear between groups

```ts
public setRenderingAutoClearDepthStencil(
  renderingGroupId: number,
  autoClearDepthStencil: boolean,
  depth = true,
  stencil = true
): void                                    // renderingManager.ts:421
```
Configuration is stored per group in `_autoClearDepthStencil`
(`renderingManager.ts:102`). At render time, before each non-empty group, if
`RenderingManager.AUTOCLEAR` and the per-group `autoClear` are both true, the
depth and/or stencil buffer is cleared via `engine.clear(null, false, depth, stencil)`
(`renderingManager.ts:184`). Group 0 is **never** cleared via this path because
`_depthStencilBufferAlreadyCleaned` starts true on it (the main scene clear
already happened) (`renderingManager.ts:231`).

The flag `_useSceneAutoClearSetup` (`renderingManager.ts:81`) makes the manager
read from `scene.getAutoClearDepthStencilSetup(i)` instead so that nested
`RenderTargetTexture` renders share the scene's policy.

`scene.autoClear` and `scene.autoClearDepthAndStencil` (`scene.ts:259`) control
the **initial** clear at the start of each camera; the rendering manager only
handles between-group clears.

## Other knobs

- `maintainStateBetweenFrames` (`renderingManager.ts:115`) - skip re-dispatch
  per frame. Big speed-up for static scenes, but invisible meshes stay drawn
  until you flip it back.
- `disableDepthPrePass` (`renderingManager.ts:87`) - propagates to every group;
  disables the depth-only prepass for materials requesting `needDepthPrePass`.
- `freeRenderingGroups()` / `dispose()` - tear-down used by scene dispose.
- `dispatch`, `dispatchSprites`, `dispatchParticles`
  (`renderingManager.ts:349-384`) are called internally by `Scene._renderForCamera`
  during the active-meshes loop; users normally don't call them.

## Performance notes

- More groups = more potential depth clears = more bandwidth on tile-based
  GPUs. Only enable clearing on a group when you actually need it (e.g.
  always-on-top overlays).
- Painter sort beats no sort because materials don't thrash, but for heavy
  opaque scenes `frontToBackSortCompare` can outperform it by killing overdraw
  through early-Z (only when depth-test passes). Profile both.
- Transparent sort calls `Vector3.Distance` per submesh per frame
  (`renderingGroup.ts:264`); keep transparent counts modest.
