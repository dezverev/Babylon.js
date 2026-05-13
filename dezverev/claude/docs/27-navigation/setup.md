# Setup and integration

## 1. Install the WASM runtime

The plugin has a **peer/runtime dependency** on `recast-detour`:

```bash
npm i recast-detour
# or pull from the Babylon CDN
# <script src="https://preview.babylonjs.com/recast.js"></script>
```

The Babylon plugin source declares the symbol but never imports it:

```ts
// packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts:13
declare let Recast: any;
```

This is intentional — it lets you provide the implementation via any of:

- ES-module import (`import Recast from "recast-detour"`).
- A `<script>` tag that defines `window.Recast`.
- Manual injection (worker, CDN fetch, custom build).

## 2. Resolve the WASM module — **async**

`Recast` is exported as a *factory* (Emscripten convention). You **must await
it** before constructing `RecastJSPlugin`:

```ts
import Recast from "recast-detour";

const recast = await Recast(); // -> a fully-initialised module
```

If you skip the `await`, the constructor logs:

> `RecastJS is not ready. Please make sure you await Recast() before using the plugin.`

…and bails out without throwing (`recastJSPlugin.ts:48-58`). Any later
`createNavMesh` call will crash on the unset `bjsRECAST`.

## 3. Instantiate the plugin

```ts
import { RecastJSPlugin } from "@babylonjs/core/Navigation/Plugins/recastJSPlugin";

const navPlugin = new RecastJSPlugin(recast);
if (!navPlugin.isSupported()) {
    throw new Error("Recast is not available");
}
```

Signature:

```ts
// recastJSPlugin.ts:48
constructor(recastInjection: any = Recast)
```

The default argument means *if you have set `globalThis.Recast` to the
resolved module* you can call `new RecastJSPlugin()` with no args.

## 4. Scene wiring

> NOTE: Babylon **does not** expose a `scene.enableNavigationMesh(plugin)` or
> a `scene.navigationPlugin` accessor in core. Tasks that mention these are
> from older drafts; you simply hold the plugin instance yourself.

The crowd, however, *does* hook into the scene automatically:

```ts
// recastJSPlugin.ts:609-617
public constructor(plugin, maxAgents, maxAgentRadius, scene: Scene) {
    ...
    this._onBeforeAnimationsObserver = scene.onBeforeAnimationsObservable.add(() => {
        this.update(scene.getEngine().getDeltaTime() * 0.001 * plugin.timeFactor);
    });
}
```

So after `plugin.createCrowd(maxAgents, maxRadius, scene)` every frame Babylon
will:

1. Convert engine `deltaTime` (ms) to seconds.
2. Multiply by `plugin.timeFactor` (0 pauses, 2 doubles speed).
3. Call `crowd.update(dt)` which internally does substepping driven by
   `plugin.getTimeStep()` / `plugin.getMaximumSubStepCount()`.

`dispose()` on the crowd removes the observer (`recastJSPlugin.ts:913-918`).

## 5. Optional: build the navmesh on a worker

```ts
const ok = navPlugin.setWorkerURL(new URL("./navmesh-worker.js", import.meta.url));
```

When a worker is registered, `createNavMesh(meshes, params, completion)` posts
the flattened geometry and `parameters` to the worker, and the worker returns
a `Uint8Array` you then feed back via `buildFromNavmeshData()`. See
`recastJSPlugin.ts:200-205` for the wire protocol:
`[positions, offset, indices, indices.length, parameters]`.

A reference worker lives at
`packages/tools/playground/public/workers/navMeshWorker.js`.

## 6. Full async bootstrap

```ts
import { Engine, Scene, Vector3 } from "@babylonjs/core";
import { RecastJSPlugin } from "@babylonjs/core/Navigation/Plugins/recastJSPlugin";
import Recast from "recast-detour";

async function setupNav(scene: Scene) {
    const recast = await Recast();
    const nav = new RecastJSPlugin(recast);

    nav.setTimeStep(1 / 60);          // physics-style fixed step
    nav.setMaximumSubStepCount(10);   // cap on substeps per frame
    nav.timeFactor = 1;               // 0 = pause crowd

    return nav;
}
```

## Time-step controls reference

| Member | Default | Effect |
|--------|---------|--------|
| `setTimeStep(s)` / `getTimeStep()` | `1/60` | Fixed substep length in seconds. `0` disables fixed step (single variable step per frame). [`recastJSPlugin.ts:84`] |
| `setMaximumSubStepCount(n)` | `10` | Cap on substeps per frame; extra delta is *discarded*. `0` = unbounded. [`recastJSPlugin.ts:103`] |
| `timeFactor` (property) | `1` | Multiplier applied to the per-frame `deltaTime` before the crowd update. Clamped to ≥ 0. [`recastJSPlugin.ts:119`] |
