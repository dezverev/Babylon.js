# Profiling recipes

A checklist-driven guide to diagnosing performance problems in a Babylon scene. Start at the top; only descend further when the previous diagnostic clears.

## Step 1: Where's the time going?

```ts
const ei = new EngineInstrumentation(engine);
ei.captureGPUFrameTime = true;

const si = new SceneInstrumentation(scene);
si.captureFrameTime = true;
si.captureRenderTime = true;
si.captureRenderTargetsRenderTime = true;
si.captureActiveMeshesEvaluationTime = true;
si.captureAnimationsTime = true;
si.capturePhysicsTime = true;

scene.onAfterRenderObservable.add(() => {
    const f = si.frameTimeCounter.lastSecAverage;
    const g = ei.gpuFrameTimeCounter.lastSecAverage / 1e6;
    console.log(
        `CPU frame ${f.toFixed(1)}ms  GPU ${g.toFixed(1)}ms ` +
        `render=${si.renderTimeCounter.lastSecAverage.toFixed(1)} ` +
        `rtt=${si.renderTargetsRenderTimeCounter.lastSecAverage.toFixed(1)} ` +
        `cull=${si.activeMeshesEvaluationTimeCounter.lastSecAverage.toFixed(1)} ` +
        `anim=${si.animationsTimeCounter.lastSecAverage.toFixed(1)} ` +
        `phys=${si.physicsTimeCounter.lastSecAverage.toFixed(1)} ` +
        `draws=${si.drawCallsCounter.current}`
    );
});
```

Run for ~10 seconds. The hot row tells you which subsystem to attack.

## Step 2: CPU-bound or GPU-bound?

- **CPU frame > GPU**: CPU-bound. Skip to Step 3.
- **GPU > CPU**: GPU-bound. Skip to Step 4.
- **Both high**: do them in series.

## Step 3: CPU bottleneck diagnosis

### Many meshes? → `activeMeshesEvaluationTime` is high.

- `scene.freezeActiveMeshes()` if scene composition is stable.
- `mesh.alwaysSelectAsActiveMesh = true` for known-visible large meshes (skybox, terrain).
- Octree: `scene.createOrUpdateSelectionOctree()` for very dense scenes.

### Many static props? → many draw calls but low per-mesh cost.

- `InstancedMesh` / thin instances for clones.
- `Mesh.MergeMeshes` for static identical-material props.

### Animation churn? → `animationsTime` is high.

- Stop unused `AnimationGroup`s explicitly (`ag.stop()`).
- Use baked vertex animation textures for background crowds (see `05-meshes-and-geometry/baked-vertex-animation.md`).
- Reduce `Animatable` count by sharing animations.

### Physics? → `physicsTime` is high.

- Sleep idle bodies (Havok auto-sleeps; verify with the inspector).
- Reduce contact iteration count: `physicsEngine.setSubTimeStep(1/120)` instead of higher rates.
- Use simpler shapes (`PhysicsShapeBox` over `PhysicsShapeMesh`).
- For mesh shapes, decompose into convex hulls offline.

### Materials churn? → `shaderCompilationTime` keeps ticking up.

- Find which material is dirty each frame. Use the Inspector's material panel (it shows shader recompiles in the dev console with `Tools.LogLevelPerformanceWarn`).
- Likely culprit: animating a property that triggers `markAsDirty(LIGHT_DIRTY_FLAG)` or similar.
- Fix: set the property once at init, not per frame.

### Allocations? → GC pauses.

- Open Chrome devtools → Performance panel.
- Record 10 seconds.
- Look for tall green spikes labelled "Minor GC" or "Major GC".
- Find them in the flame chart → click → reveals the call site.
- Common culprits: `new Vector3(...)` per frame, `Array.map()` per frame, `Object.assign({}, ...)` per frame.

## Step 4: GPU bottleneck diagnosis

### Fragment-bound? → screen size matters.

- Halve the canvas size temporarily. If GPU time drops proportionally, you're fragment-bound.
- Fix: `engine.setHardwareScalingLevel(2)`, simpler materials (Standard over PBR for non-hero objects), fewer post-processes.

### Many lights? → check `material.maxSimultaneousLights`.

- PBR with 4 dynamic lights costs ~2× a Standard with 4 directional. Use Standard or unlit for non-hero geo.
- Bake static lighting to lightmaps for level geometry.

### Shadow maps? → `renderTargetsRenderTime` is high.

- Reduce `shadowGenerator.getShadowMap().getRenderSize()` (default 1024; 512 is often fine).
- Use `shadowGenerator.useExponentialShadowMap = true` for cheap soft shadows.
- Limit `addShadowCaster` to actually-visible casters.
- For directional sun shadows, use `CascadedShadowGenerator` with 2 cascades, not 4.

### Many overdraws? → alpha-blended objects.

- Avoid stacking many transparent surfaces (foliage, smoke). Use alpha-test where possible (`transparencyMode = ALPHATEST`).
- Use `renderingGroupId` to render translucents in the right order without sort cost.

### Many post-processes? → pipeline cost.

- `DefaultRenderingPipeline.bloomScale` can be `0.5` instead of `1.0` (bloom at quarter resolution looks fine).
- Disable post-fx you're not visually using.

### High-poly mesh? → vertex-bound rare on desktop, real on mobile.

- LOD levels.
- Decimate hero meshes to ~50K verts max for mobile.
- Avoid morph targets + skinning combined on >100K-vertex meshes.

## Step 5: First-frame stalls

If the perf is fine after a few seconds but the first frame takes 500 ms:

- `engineInstrumentation.captureShaderCompilationTime = true` → see how much is shader compile.
- Pre-warm: `material.forceCompilation(mesh, () => ...)` for every material on the loading screen.
- For WebGPU: `engine.snapshotRendering = true` after first render to lock in pipelines.
- Use `import "@babylonjs/core/Engines/WebGPU/Extensions/engine.snapshotRendering"` if needed.
- For glTF loads: set `GLTFFileLoader.compileMaterials = true` so the loader pre-compiles during load instead of on first render.

## Step 6: Memory leaks

Symptoms: frame time slowly rises over minutes; GPU memory grows.

- `engine.scenes` should not keep growing — verify you `scene.dispose()` discarded scenes.
- `scene.meshes`, `scene.materials`, `scene.textures` should plateau, not grow.
- `texture.dispose()` is required when you create textures dynamically (RTTs, dynamic textures).
- Subscribed observers: every `.add()` returns an `Observer` you should `.remove()` on cleanup.

```ts
const obs = scene.onBeforeRenderObservable.add(myCallback);
// later:
scene.onBeforeRenderObservable.remove(obs);
```

## Reference baselines

For a moderate scene on a recent desktop, expect:

| Metric | Healthy | Worrying | Bad |
|---|---|---|---|
| Frame time | < 8 ms | 8–16 ms | > 16 ms |
| Draw calls | < 500 | 500–2000 | > 2000 |
| Active meshes eval | < 0.5 ms | 0.5–2 ms | > 2 ms |
| Shader compile total | One-time spike | Tickling up each frame | Constant >0.5 ms/frame |

Quest 2 budgets are roughly 4× tighter — aim for < 200 draw calls and < 6 ms total frame time.
