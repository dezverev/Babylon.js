# Inspector and Debug subsystems

The Inspector is Babylon.js' interactive scene browser/property editor; the
`Debug/*` viewers are headless visualizers that render geometry into the scene
for diagnostic purposes. The two are complementary: the Inspector toggles many
of the `Debug/*` viewers, but the viewers can be driven directly from code at
any time.

## Two Inspector implementations

There are two co-existing Inspector packages in the repo:

| Package | Path | Status |
|---|---|---|
| Inspector v2 (modular, Fluent UI) | `packages/dev/inspector-v2/src/` | Current, default |
| Inspector v1 (legacy) | `packages/dev/inspector/src/` | Legacy, kept for parity |

### Inspector v2

- Entry: `packages/dev/inspector-v2/src/inspector.tsx:133` -
  `ShowInspector(scene, options): InspectorToken`.
- Built on the `shared-ui-components/modularTool` framework: a `ServiceContainer`
  collects `ServiceDefinition` objects that contribute side panes, toolbar items,
  property sections, gizmos, etc.
- Uses React + Fluent UI v9 components.
- Returns a disposable `InspectorToken` (`packages/dev/inspector-v2/src/inspector.tsx:100`).
- Exposes a legacy `Inspector` class wrapper for backward compatibility:
  `packages/dev/inspector-v2/src/legacy/inspector.tsx:260` -
  `Inspector.Show(scene, v1Options)` calls `ConvertOptions` then `ShowInspector`.
- Attaches itself to `Scene.debugLayer` on import via
  `AttachDebugLayer()` (`packages/dev/inspector-v2/src/legacy/debugLayer.ts:54`),
  replacing the property descriptor with a `DebugLayerEx` that lazy-imports the
  v2 module.

### Inspector v1 (legacy)

- Entry: `packages/dev/inspector/src/inspector.ts:36` -
  `Inspector.Show(scene, options)` / `Inspector.Hide()`.
- Single static class managing three React roots (scene-explorer pane, action-tabs
  pane, optional embed host).
- Still imported when you reference the older `inspector` package directly.

## When to use which

- New code: use Inspector v2 (`ShowInspector` or `scene.debugLayer.show()`).
  All new extensibility (gizmos, scene explorer sections, property panes) lands
  there.
- Existing code that imports `BABYLON.Inspector.Show(...)`: keeps working via the
  v2 back-compat shim (`Inspector` class in
  `packages/dev/inspector-v2/src/legacy/inspector.tsx`).
- You only need the v1 package directly if you depend on internals of the old
  React tree (component classes, GlobalState, etc.).

## Loading patterns

### Side-import (Webpack/ESM)

```ts
import "@babylonjs/inspector"; // attaches v2 to Scene.debugLayer
import { Engine, Scene } from "@babylonjs/core";

const scene = new Scene(engine);
await scene.debugLayer.show();      // works through DebugLayerEx
```

Importing `@babylonjs/inspector` for side effects runs `AttachDebugLayer()`
(`packages/dev/inspector-v2/src/index.ts:144`).

### Direct API

```ts
import { ShowInspector } from "@babylonjs/inspector";

const token = ShowInspector(scene, { layoutMode: "inline" });
// ...later:
await token.dispose();
```

### UMD/CDN

`scene.debugLayer.show()` will `Tools.LoadBabylonScript(DebugLayer.InspectorURL)`
which fetches `babylon.inspector.bundle.js` from the CDN
(`packages/dev/core/src/Debug/debugLayer.ts:234`). Once loaded, the bundle exposes
`INSPECTOR` and the call proceeds.

## Debug viewers at a glance

Headless visualizers in `packages/dev/core/src/Debug/`:

| Class | File | Purpose |
|---|---|---|
| `AxesViewer` | `axesViewer.ts:14` | RGB world-axis arrows at a point |
| `BoneAxesViewer` | `boneAxesViewer.ts:13` | Axes attached to a `Bone` of a `Mesh` |
| `SkeletonViewer` | `skeletonViewer.ts:36` | Bone graph lines / spheres / spurs |
| `PhysicsViewer` | `physicsViewer.ts:32` | Show physics V1 impostors / V2 bodies / constraints / inertia |
| `DirectionalLightFrustumViewer` | `directionalLightFrustumViewer.ts:22` | Visualize directional-shadow camera frustum |
| `RayHelper` | `rayHelper.ts` | Draw a `Ray` (covered elsewhere) |

## In this directory

- `inspector-usage.md` - `ShowInspector` / legacy `Inspector.Show` usage.
- `inspector-extensibility.md` - service registry, side panes, custom property sections.
- `legacy-inspector.md` - Inspector v1 API and migration notes.
- `debug-axes-viewers.md` - `AxesViewer`, `BoneAxesViewer`.
- `skeleton-viewer.md` - `SkeletonViewer` modes and options.
- `physics-viewer.md` - `PhysicsViewer` for V1 impostors and V2 bodies.
- `light-frustum-viewer.md` - `DirectionalLightFrustumViewer`.
- `scene-explorer-and-property-editor.md` - Inspector UI walkthrough.
- `tips.md` - Performance, dev-only inclusion, embedded in a div.
