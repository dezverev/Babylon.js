# 01 — Engine & Scene

The Engine & Scene subsystem is the root of Babylon.js. Every Babylon.js application is exactly:

1. A single **Engine** instance — wraps a GPU backend (WebGL2, WebGPU, NullEngine, or NativeEngine) and a `<canvas>` (or `OffscreenCanvas`).
2. One or more **Scene** instances — hold the lights, cameras, meshes, materials, animations and the entire scene graph.
3. A **render loop** owned by the engine that calls `scene.render()` on every animation frame.

```text
+--------------------+        owns N         +----------+
|      Engine        | ----rendering-------> |  Scenes  |
| (WebGL/WebGPU/Null)|                       +----------+
+--------------------+
        ^   |
        |   | runRenderLoop(fn) calls fn each frame
        |   v
+--------------------+
|  requestAnimation- |   (or customAnimationFrameRequester)
|       Frame        |
+--------------------+
```

## Class hierarchy

The class hierarchy for engines is:

```text
AbstractEngine                packages/dev/core/src/Engines/abstractEngine.ts:209
   |
   +-- ThinEngine             packages/dev/core/src/Engines/thinEngine.ts:111
   |       |
   |       +-- Engine         packages/dev/core/src/Engines/engine.ts:57
   |               |
   |               +-- NullEngine
   |                       packages/dev/core/src/Engines/nullEngine.ts:74
   |
   +-- ThinWebGPUEngine
           |
           +-- WebGPUEngine   packages/dev/core/src/Engines/webgpuEngine.ts:280
```

- `AbstractEngine` defines the abstract API the rest of the codebase consumes — `runRenderLoop`, `resize`, `dispose`, `getCaps`, `_renderFrame`, the observable events, etc. (`abstractEngine.ts:209`).
- `ThinEngine` is a minimal WebGL implementation suitable for headless or shader-only work (`thinEngine.ts:111`).
- `Engine` adds the rest of the WebGL surface used by the full Babylon.js feature set (fullscreen, instrumentation, post processes, DOM events). This is what most apps instantiate (`engine.ts:57`).
- `WebGPUEngine` is the WebGPU sibling — *not* a subclass of `Engine`. Both descend from `AbstractEngine`, so `Scene` and the rest of the runtime program against the abstract base class.
- `NullEngine` is a render-less server/test variant.

## When to pick which engine

| Engine             | Constructor                                                                                   | Use case                                                                |
| ------------------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `Engine`           | `new Engine(canvas, antialias?, options?, adaptToDeviceRatio?)` — sync (`engine.ts:373`)      | Default for browser apps targeting WebGL2 (falls back to WebGL1).       |
| `WebGPUEngine`     | `await WebGPUEngine.CreateAsync(canvas, options?)` — async (`webgpuEngine.ts:620`)            | Browser apps targeting WebGPU. Requires async init for adapter+device.  |
| `NullEngine`       | `new NullEngine(options?)` (`nullEngine.ts:105`)                                              | Node.js servers, unit tests, headless render-target generation.         |
| `ThinEngine`       | `new ThinEngine(canvas, antialias?, options?)` (`thinEngine.ts:270`)                          | Compute/effects work; you do not need the full Scene system.            |
| `EngineFactory`    | `await EngineFactory.CreateAsync(canvas, options?)` (`engineFactory.ts:17`)                   | Auto-pick: WebGPU if supported, else WebGL, else Null.                  |

`EngineFactory.CreateAsync` returns the best-supported `AbstractEngine`:

```typescript
import { EngineFactory } from "@babylonjs/core";

const canvas = document.getElementById("renderCanvas") as HTMLCanvasElement;
const engine = await EngineFactory.CreateAsync(canvas, {
    antialias: true,
    stencil: true,
    adaptToDeviceRatio: true,
});

// `engine` is `AbstractEngine` — works for both WebGL and WebGPU paths.
```

See `packages/dev/core/src/Engines/engineFactory.ts:17`.

## Render loop overview

The render loop lives in `AbstractEngine`:

1. `engine.runRenderLoop(fn)` pushes `fn` onto `_activeRenderLoops` (`abstractEngine.ts:1036`).
2. On the first push, the engine schedules `_boundRenderFunction` via `requestAnimationFrame` (`abstractEngine.ts:1044`).
3. Each frame, `_renderLoop(timestamp)` → `_processFrame(timestamp)` runs:
   - frame-rate gating via `_isOverFrameTime` (uses `maxFPS`)
   - `beginFrame()` → `onBeginFrameObservable`
   - child canvases via `_renderViews()`
   - **main frame**: `_renderFrame()` iterates `_activeRenderLoops` and invokes each user callback — this is where you call `scene.render()`
   - `endFrame()` → increments `_frameId` → `onEndFrameObservable`
4. After the user callback returns, the loop re-queues itself via `_queueNewFrame` (`abstractEngine.ts:1005`).

A minimal app looks like:

```typescript
import { Engine, Scene, ArcRotateCamera, HemisphericLight, MeshBuilder, Vector3 } from "@babylonjs/core";

const canvas = document.getElementById("renderCanvas") as HTMLCanvasElement;
const engine = new Engine(canvas, true);
const scene = new Scene(engine);

const camera = new ArcRotateCamera("cam", -Math.PI / 2, Math.PI / 3, 4, Vector3.Zero(), scene);
camera.attachControl(canvas, true);
new HemisphericLight("h", new Vector3(0, 1, 0), scene);
MeshBuilder.CreateBox("box", { size: 1 }, scene);

engine.runRenderLoop(() => scene.render());
window.addEventListener("resize", () => engine.resize());
```

Multiple scenes? Call them all in the loop function — they share one frame.

```typescript
engine.runRenderLoop(() => {
    sceneA.render();
    sceneB.render(/* updateCameras */ true, /* ignoreAnimations */ false);
});
```

## Sibling docs in this folder

- [`engine.ts.md`](./engine.ts.md) — Engine deep dive: constructor, capabilities, render loop, instrumentation.
- [`scene.ts.md`](./scene.ts.md) — Scene deep dive: `render()` pipeline, mesh/material lifecycle, perf knobs.
- [`webgpu-vs-webgl.md`](./webgpu-vs-webgl.md) — Concrete WebGPU vs WebGL comparison, gotchas, feature matrix.
- [`scene-components.md`](./scene-components.md) — How `ISceneComponent` plugs into the render pipeline.
- [`asset-container.md`](./asset-container.md) — Bulk asset lifecycle (`addAllToScene`, `instantiateModelsToScene`, ...).
- [`observables-and-events.md`](./observables-and-events.md) — Babylon's `Observable` pattern and the most useful Engine/Scene events.
