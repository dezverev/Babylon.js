# Navigation, NavMesh and Crowd (Recast)

Babylon's navigation subsystem is a thin TypeScript wrapper around the
[Recast & Detour](https://github.com/recastnavigation/recastnavigation) library
ported to WebAssembly as the npm package
[`recast-detour`](https://www.npmjs.com/package/recast-detour). Recast builds a
walkable navigation mesh from arbitrary triangle soup; Detour does query and
crowd simulation on top of it.

Babylon adds:

- A small **plugin contract** (`INavigationEnginePlugin`, `ICrowd`,
  `IObstacle`, `IAgentParameters`, `INavMeshParameters`) so consumers can swap
  the implementation. There is exactly one in-tree implementation,
  `RecastJSPlugin`.
- **Geometry marshalling** from `Mesh`/thin-instances into the flat
  `positions/indices` buffers Recast expects (world matrix bake, thin-instance
  expansion).
- **Vector3 plumbing**: every Recast `Vec3` is re-boxed as `Vector3` at the
  Babylon boundary, with a temp-vector cache to avoid GC.
- A **crowd update hook** wired to `scene.onBeforeAnimationsObservable` so
  agents are integrated every frame with substepping and a configurable
  `timeFactor`.
- An automatic per-agent **reachRadius observer** (`onReachTargetObservable`)
  the raw library does not provide.
- A **debug mesh builder** (`createDebugNavMesh`) that turns the internal
  Recast triangle dump into a Babylon `Mesh`.
- An optional **Web Worker offload** for navmesh build (`setWorkerURL`).

## Source map

| File | Purpose |
|------|---------|
| [`INavigationEngine.ts`](../../../../packages/dev/core/src/Navigation/INavigationEngine.ts) | All public interfaces: `INavigationEnginePlugin`, `ICrowd`, `IAgentParameters`, `INavMeshParameters`, `IObstacle` |
| [`Plugins/recastJSPlugin.ts`](../../../../packages/dev/core/src/Navigation/Plugins/recastJSPlugin.ts) | `RecastJSPlugin` and `RecastJSCrowd` implementations |
| [`Navigation/index.ts`](../../../../packages/dev/core/src/Navigation/index.ts) | Public barrel — re-exports everything above |

`packages/dev/core/src/Navigation/Navigation/INavigationEngine.ts:10` declares the
plugin interface. `recastJSPlugin.ts:18` and `:556` host the two concrete
classes.

## Async WASM-init pattern

`recast-detour` ships an Emscripten module. The global `Recast` symbol is
initially a *factory function* (`() => Promise<RecastInstance>`). Constructing
`RecastJSPlugin` while `Recast` is still a function logs an error and leaves
the plugin in an unsupported state:

```ts
// recastJSPlugin.ts:48-58
public constructor(recastInjection: any = Recast) {
    if (typeof recastInjection === "function") {
        Logger.Error("RecastJS is not ready. Please make sure you await Recast() before using the plugin.");
    } else {
        this.bjsRECAST = recastInjection;
    }
    if (!this.isSupported()) {
        Logger.Error("RecastJS is not available. Please make sure you included the js file.");
        return;
    }
    ...
}
```

Therefore the canonical bootstrap is:

```ts
import { RecastJSPlugin } from "@babylonjs/core/Navigation/Plugins/recastJSPlugin";
import Recast from "recast-detour";              // factory

const recast = await Recast();                   // resolve WASM
const navPlugin = new RecastJSPlugin(recast);    // ready to build navmesh
```

`isSupported()` simply checks that `bjsRECAST` is defined
(`recastJSPlugin.ts:532`); after `await Recast()` it returns `true`.

## Mental model

```
      Babylon Mesh[]
            │
            │ createNavMesh(meshes, params)
            ▼
    +---------------+      +---------------------+
    | rcConfig (cs, |───► Recast voxelisation ──►  Detour navmesh
    |  ch, walk*,...)|                                 │
    +---------------+                                  │
            │                                          ▼
            │                          ┌────────── path queries ──────────┐
            │                          │ getClosestPoint, computePath,    │
            │                          │ computePathSmooth, moveAlong,    │
            │                          │ getRandomPointAround             │
            │                          └──────────────────────────────────┘
            │
            │ createCrowd(maxAgents, maxRadius, scene)
            ▼
   ┌──────────────────────┐   onBeforeAnimationsObservable
   │ RecastJSCrowd        │◄──────────────────────────────── scene tick
   │  addAgent / Goto /   │   integrates dtCrowd at fixed step
   │  Teleport / params   │
   └──────────────────────┘
```

## Where to go next

- [setup.md](./setup.md) — install, async init, scene wiring
- [nav-mesh-creation.md](./nav-mesh-creation.md) — `createNavMesh` and every
  parameter
- [path-queries.md](./path-queries.md) — standalone queries (no crowd needed)
- [crowd-and-agents.md](./crowd-and-agents.md) — `ICrowd`, agents, movement
- [dynamic-obstacles.md](./dynamic-obstacles.md) — `tileSize`, obstacles,
  `update()`
- [debug-visualization.md](./debug-visualization.md) — `createDebugNavMesh`,
  path lines
- [gotchas.md](./gotchas.md) — the things that trip everyone up
