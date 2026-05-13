# SceneInstrumentation

`packages/dev/core/src/Instrumentation/sceneInstrumentation.ts:12`

Twelve CPU timers covering distinct phases of `scene.render()`. All opt-in via `capture*` flags.

```ts
export class SceneInstrumentation implements IDisposable {
    public scene: Scene;
    constructor(scene: Scene);

    // Active mesh evaluation
    public get activeMeshesEvaluationTimeCounter(): PerfCounter;
    public get captureActiveMeshesEvaluationTime(): boolean;
    public set captureActiveMeshesEvaluationTime(value: boolean);

    // Render targets (shadow maps, mirror, reflection probes)
    public get renderTargetsRenderTimeCounter(): PerfCounter;
    public get captureRenderTargetsRenderTime(): boolean;
    public set captureRenderTargetsRenderTime(value: boolean);

    // Full frame
    public get frameTimeCounter(): PerfCounter;
    public get captureFrameTime(): boolean;
    public set captureFrameTime(value: boolean);

    // Main render only
    public get renderTimeCounter(): PerfCounter;
    public get captureRenderTime(): boolean;
    public set captureRenderTime(value: boolean);

    // Between end-of-frame and next begin-of-frame
    public get interFrameTimeCounter(): PerfCounter;
    public get captureInterFrameTime(): boolean;
    public set captureInterFrameTime(value: boolean);

    // Sub-systems
    public get particlesRenderTimeCounter(): PerfCounter;
    public set captureParticlesRenderTime(value: boolean);
    public get spritesRenderTimeCounter(): PerfCounter;
    public set captureSpritesRenderTime(value: boolean);
    public get physicsTimeCounter(): PerfCounter;
    public set capturePhysicsTime(value: boolean);
    public get animationsTimeCounter(): PerfCounter;
    public set captureAnimationsTime(value: boolean);
    public get cameraRenderTimeCounter(): PerfCounter;
    public set captureCameraRenderTime(value: boolean);

    // Draw call counter (always on)
    public get drawCallsCounter(): PerfCounter;

    public dispose(): void;
}
```

## How `capture*` flags work

Each setter hooks observers on the scene's observables when set true, and removes them when set false (see `sceneInstrumentation.ts:90–114` for the pattern). Off by default — zero cost when you don't capture.

Example:

```ts
public set captureActiveMeshesEvaluationTime(value: boolean) {
    if (value === this._captureActiveMeshesEvaluationTime) return;
    this._captureActiveMeshesEvaluationTime = value;
    if (value) {
        this._onBeforeActiveMeshesEvaluationObserver =
            this.scene.onBeforeActiveMeshesEvaluationObservable.add(() => {
                this._activeMeshesEvaluationTime.beginMonitoring();
            });
        this._onAfterActiveMeshesEvaluationObserver =
            this.scene.onAfterActiveMeshesEvaluationObservable.add(() => {
                this._activeMeshesEvaluationTime.endMonitoring(false);
            });
    } else {
        this.scene.onBeforeActiveMeshesEvaluationObservable.remove(this._onBeforeActiveMeshesEvaluationObserver);
        this.scene.onAfterActiveMeshesEvaluationObservable.remove(this._onAfterActiveMeshesEvaluationObserver);
    }
}
```

## What each counter means

### `activeMeshesEvaluationTimeCounter`

Time spent in `scene._evaluateActiveMeshes`: frustum culling, occlusion culling, layerMask filtering, computing `scene.activeMeshes`. **High when you have many meshes** (thousands). Fix: `scene.freezeActiveMeshes()` if scene composition is stable, or `mesh.alwaysSelectAsActiveMesh = true` to skip per-mesh frustum tests.

### `renderTargetsRenderTimeCounter`

All RTT passes: shadow maps, reflection probes, mirrors, motion blur prepass, geometry buffer. Includes time spent inside `RenderTargetTexture.render()`. **High when you have many or large RTTs**. Fix: reduce shadow map size, lower `refreshRate` on reflection probes, share GBuffers.

### `frameTimeCounter`

Wall-clock from `engine.beginFrame()` to `engine.endFrame()`. Includes everything: animations, physics, RTTs, main render, post-fx, GUI. Your "is the app smooth?" headline number.

### `renderTimeCounter`

Subset of `frameTime`: just the active-camera scene render. Excludes RTT passes (those are in `renderTargetsRenderTime`). Use to isolate "is my main render path expensive?" vs "are my shadows expensive?".

### `interFrameTimeCounter`

Wall-clock from `endFrame` to next `beginFrame`. If high, the browser/system is doing something between Babylon frames — VSync wait, GC, other tabs. Not Babylon's fault.

### `particlesRenderTimeCounter` / `spritesRenderTimeCounter`

Time spent rendering CPU `ParticleSystem`s and sprites. GPU particles are not included (they're part of the main render). Sprite batches are usually cheap unless you have thousands of overlapping sprites.

### `physicsTimeCounter`

Time spent in `physicsEngine.step()`. For Havok V2 this is mostly WASM execution. High when constraints, contacts, or body count get large. Fix: increase substep size, sleep idle bodies, reduce constraint resolution iterations.

### `animationsTimeCounter`

Time spent in `scene._animate` for `Animatable`s and `AnimationGroup`s. High when you have many skeletons or many animated properties. Fix: lower animation tick rate, share animations across instances, kill unused animations.

### `cameraRenderTimeCounter`

Per-camera render. Useful for split-screen scenarios — confirms each camera's contribution.

### `drawCallsCounter`

Always populated (no opt-in). Number of draw calls submitted last frame. Healthy ranges:

| Platform | Target |
|---|---|
| Desktop Chrome / Firefox / Safari | < 2000 |
| Quest 3 / mobile Chrome | < 500 |
| Quest 2 / low-end mobile | < 200 |

If you're over budget, attack instancing (`InstancedMesh`, thin instances), merge static meshes (`Mesh.MergeMeshes`), and reduce material variants.

## Reading counters

```ts
const si = new SceneInstrumentation(scene);
si.captureFrameTime = true;
si.captureRenderTime = true;
si.captureRenderTargetsRenderTime = true;
si.captureActiveMeshesEvaluationTime = true;

scene.onAfterRenderObservable.add(() => {
    const total  = si.frameTimeCounter.lastSecAverage;
    const render = si.renderTimeCounter.lastSecAverage;
    const rtt    = si.renderTargetsRenderTimeCounter.lastSecAverage;
    const cull   = si.activeMeshesEvaluationTimeCounter.lastSecAverage;
    console.log(`frame ${total.toFixed(2)} = render ${render.toFixed(2)} + rtt ${rtt.toFixed(2)} + cull ${cull.toFixed(2)} + ...`);
});
```

All `PerfCounter` outputs are milliseconds (CPU wall-clock), except `EngineInstrumentation.gpuFrameTimeCounter` which is nanoseconds.

## Reset & dispose

`PerfCounter` accumulates statistics for its lifetime. To reset:

```ts
si.frameTimeCounter.fetchNewFrame();    // marks start of a new measurement window
```

When done:

```ts
si.dispose();
```

Removes all observers and frees the perf counters. Re-enabling capture after dispose throws.

## Frame budget breakdown

Sum the relevant counters to verify your total adds up:

```
frameTime ≈ animationsTime + physicsTime + renderTargetsRenderTime
          + cameraRenderTime + particlesRenderTime + spritesRenderTime
          + post-processing (not separately captured) + overhead
```

A common diagnostic: if `frameTime - sum(parts) > 5 ms`, the gap is in untracked work (post-fx, observable callbacks, GUI). Add `console.time` around suspected blocks to narrow down.
