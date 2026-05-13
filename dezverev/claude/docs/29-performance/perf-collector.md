# PerformanceViewer collector & strategies

`packages/dev/core/src/Misc/PerformanceViewer/performanceViewerCollector.ts` is the data-collection layer that feeds the Inspector v2's perf graphs. You can use it standalone for custom HUDs.

## Architecture

```
+--- PerformanceViewerCollector ---+
|  strategies[]                    |
|  datasetsObservable.notify(...)  |  <- per-frame data emission
|  exportDataToCsv()               |
|  saveDataToCsv()                 |
+----------------------------------+
                ^
                | each strategy emits one number per frame
+--- PerfStrategyFactory ----------+
|  FpsStrategy                     |
|  CpuStrategy                     |
|  GpuFrameTimeStrategy            |
|  ShaderCompilationTimeStrategy   |
|  ActiveCamerasStrategy           |
|  ActiveMeshesStrategy            |
|  ActiveIndicesStrategy           |
|  ActiveBonesStrategy             |
|  ActiveParticlesStrategy         |
|  DrawCallsStrategy               |
|  FrameTimeStrategy               |
|  RenderTimeStrategy              |
|  InterFrameTimeStrategy          |
|  ParticlesStrategy               |
|  SpritesStrategy                 |
|  AnimationsTimeStrategy          |
|  PhysicsTimeStrategy             |
|  CameraRenderTimeStrategy        |
|  RenderTargetsTimeStrategy       |
+----------------------------------+
```

Each `*Strategy` is a factory function returning `{ id, getData, dispose }`. The collector calls `getData()` once per frame and pushes the result into an in-memory ring buffer.

## Quick usage

```ts
import { PerformanceViewerCollector, PerfStrategyFactory } from "@babylonjs/core/Misc/PerformanceViewer";

const collector = new PerformanceViewerCollector(scene, []);
collector.addCollectionStrategies(
    PerfStrategyFactory.FpsStrategy,
    PerfStrategyFactory.FrameTimeStrategy,
    PerfStrategyFactory.GpuFrameTimeStrategy,
    PerfStrategyFactory.DrawCallsStrategy,
    PerfStrategyFactory.ActiveMeshesStrategy,
);

collector.start();

// Subscribe to data emissions:
collector.datasetsObservable.add((event) => {
    // event.datasets contains { id, color, hidden, data: [...] }
});

// Export CSV for offline analysis:
collector.saveDataToCsv();    // triggers a download
```

## Combining with Inspector v2

Inspector v2's Performance pane is a `PerformanceViewerCollector` consumer. When you `Inspector.Show(scene)`, the pane spins up a collector and provides a UI for picking strategies, toggling graphs, exporting CSV. The same data is exposed via the underlying API if you want a custom HUD instead.

## Custom strategies

A strategy is anything matching the `IPerfDatasetMetadata` / function shape. Roll your own:

```ts
import type { IPerfMetadata } from "@babylonjs/core/Misc/PerformanceViewer/performanceViewerCollector";

function MyCustomStrategy(scene: Scene): { id: string; getData: () => number; dispose?: () => void; metadata?: IPerfMetadata } {
    return {
        id: "myMetric",
        metadata: { color: "#ff8800", category: "custom" },
        getData: () => myCustomMetricForFrame(scene),
    };
}

collector.addCollectionStrategy(MyCustomStrategy);
```

Examples: count of particles per system, your own GPU-readback debug value, network latency, asset load count.

## CSV export

```ts
collector.exportDataToCsv();   // returns the CSV string
collector.saveDataToCsv();     // saves as `dataset.csv` via browser download
```

CSV columns: timestamp + one column per active strategy. Easy to slurp into a spreadsheet for offline timeline analysis.

## Memory & buffer size

The collector keeps a ring buffer per strategy. Default capacity is 1000 frames. For long sessions, periodically clear or save:

```ts
collector.clear();           // wipes the buffer
collector.start();           // restart fresh
```

The dataset notification frequency is per-frame; for 60 fps, that's 60 events/sec. If you subscribe and do heavy work in the callback, you'll create your own perf problem.

## Stop / dispose

```ts
collector.stop();          // pause data collection
collector.dispose();       // free everything
```

`dispose` removes all internal observers from the scene.

## When to use which

| Need | Pick |
|---|---|
| One-off "how slow is this scene right now?" | Inspector v2 perf pane |
| Custom in-game HUD | `PerformanceViewerCollector` + your own renderer |
| Offline analysis / regression tests | `PerformanceViewerCollector` + CSV export |
| Just one or two numbers | `SceneInstrumentation` / `EngineInstrumentation` directly (lighter) |
