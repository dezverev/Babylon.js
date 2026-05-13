# Inspector and Debugging Tools

## Table of Contents

1. [Debugging Surface](#debugging-surface)
2. [DebugLayer](#debuglayer)
3. [Inspector Package](#inspector-package)
4. [Scene Explorer](#scene-explorer)
5. [Property Grids](#property-grids)
6. [Instrumentation and Performance Viewer](#instrumentation-and-performance-viewer)
7. [Debugging Workflows](#debugging-workflows)
8. [Source Paths](#source-paths)

## Debugging Surface

Babylon debugging is split between core hooks and optional UI tooling. Core exposes `scene.debugLayer`, instrumentation classes, debug helpers, and performance counters. The inspector package renders a React-based UI for scene exploration and editing.

This split lets applications ship core without bundling the full inspector unless they need it.

## DebugLayer

`DebugLayer` lives in `packages/dev/core/src/Debug/debugLayer.ts`.

It is attached to `Scene` through a prototype property:

- `scene.debugLayer` lazily creates a `DebugLayer`.
- `DebugLayer.InspectorURL` defaults to an inspector bundle URL based on the engine version.
- `DebugLayer.Config` sets default inspector behavior.
- `IInspectorOptions` controls overlay/embed behavior, explorer visibility, resizing, popup support, initial tab, context menus, and additional nodes.

`DebugLayer` acts as the bridge from core to the optional inspector UI. When the inspector is globally present, it can use that instance; otherwise it can load the configured inspector bundle.

## Inspector Package

The inspector implementation lives under `packages/dev/inspector/src`.

Top-level files:

- `inspector.ts`
- `inspectorGizmoManager.ts`
- `textureHelper.ts`
- `tools.ts`
- `index.ts`

The package is UI-heavy and built from React components. It depends on core object contracts, inspectable metadata, and property change observables.

## Scene Explorer

Scene explorer components live under:

- `packages/dev/inspector/src/components/sceneExplorer`
- `packages/dev/inspector/src/components/sceneExplorer/entities`

Entity tree items exist for scenes, cameras, lights, meshes, materials, textures, skeletons, sounds, particle systems, sprite managers, postprocesses, render pipelines, animation groups, frame graphs, and GUI controls.

The scene explorer answers the first debugging question: what is currently in the scene? It is also a practical source map for object categories that the inspector considers first-class.

## Property Grids

Property grid components live under:

- `packages/dev/inspector/src/components/actionTabs/tabs/propertyGrids`

There are specialized grids for:

- Cameras.
- Lights.
- Materials and textures.
- Meshes.
- Particle systems.
- Postprocesses and rendering pipelines.
- Animations and curve editor.
- Sounds.
- Metadata.
- GUI controls.

When adding a new engine object type, inspectability often requires both runtime metadata and inspector UI support. The property grid layer is where new object state becomes editable.

## Instrumentation and Performance Viewer

Core instrumentation paths:

- `packages/dev/core/src/Instrumentation`
- `packages/dev/core/src/Misc/perfCounter.ts`
- `packages/dev/core/src/Misc/performanceMonitor.ts`
- `packages/dev/core/src/Misc/PerformanceViewer`
- `packages/dev/gui/src/2D/adtInstrumentation.ts`

Use instrumentation to answer whether a slowdown is CPU scene work, GPU rendering, GUI texture updates, shader compilation, particles, draw calls, active meshes, or asset loading.

The performance viewer pieces collect and display measurements, but the best debugging loop is still narrow:

1. Reproduce with the inspector closed.
2. Capture baseline counters.
3. Enable the smallest instrumentation needed.
4. Change one scene/system variable.
5. Compare counters again.

## Debugging Workflows

### Object Visibility

Check:

- Mesh enabled state.
- Visibility and alpha.
- Layer mask.
- Material readiness.
- Bounding info.
- Active camera frustum.
- Rendering group.
- Scene block material dirty state.

### Picking Problems

Check:

- Mesh pickability.
- Pointer observable flow.
- Predicate functions.
- Bounding info.
- Thin instances or custom intersection paths.
- GUI hit testing above the scene.

### Material Problems

Check:

- Texture load state.
- Material defines.
- Effect compilation errors.
- Shader include availability.
- WebGL/WebGPU feature support.
- Inspector material property grid.

### Performance Problems

Check:

- Active meshes.
- Draw calls.
- Particles.
- Postprocesses.
- Render targets.
- GUI update frequency.
- Skeleton and morph target counts.
- Texture sizes and dynamic texture churn.

## Source Paths

- `packages/dev/core/src/Debug/debugLayer.ts`
- `packages/dev/core/src/Instrumentation`
- `packages/dev/core/src/Misc/perfCounter.ts`
- `packages/dev/core/src/Misc/performanceMonitor.ts`
- `packages/dev/core/src/Misc/PerformanceViewer`
- `packages/dev/inspector/src`
- `packages/dev/inspector-v2/src`
- `packages/dev/gui/src/2D/adtInstrumentation.ts`
