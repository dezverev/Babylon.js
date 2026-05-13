# Havok Setup (Physics V2)

The Havok plugin is the recommended V2 backend. It is implemented in `packages/dev/core/src/Physics/v2/Plugins/havokPlugin.ts:311`.

## Installing

```bash
npm install @babylonjs/havok
```

`@babylonjs/havok` is a separate package — it ships the **Havok WASM** module bundled with a JS loader. It is not part of `@babylonjs/core` to avoid pulling ~600KB of WASM into projects that don't use physics.

## WASM async init

Havok runs as a WebAssembly module that must be downloaded and instantiated **before** you can construct the plugin. The package exports a default async function:

```ts
import HavokPhysics from "@babylonjs/havok";
const HK = await HavokPhysics();   // HK is the WASM exports object
```

This:
1. Fetches `HavokPhysics_umd.wasm` from the same origin as the bundle (or wherever you've configured the asset URL).
2. Compiles + instantiates it.
3. Returns the exports namespace expected by `HavokPlugin`.

If the WASM file is hosted elsewhere or you have CSP constraints, pass a custom URL:

```ts
const HK = await HavokPhysics({
    locateFile: (path) => `/assets/${path}`,
});
```

(`HavokPhysics()` accepts an emscripten-style `Module` options object.)

## Constructing the plugin

`HavokPlugin` constructor (`havokPlugin.ts:519`):

```ts
public constructor(
    _useDeltaForWorldStep: boolean = true,
    hpInjection: any = HK,                       // the WASM exports (typically pass the awaited HavokPhysics())
    parameters: HavokPluginParameters = {},
);
```

`HavokPluginParameters` (`havokPlugin.ts:280`):

| Field | Default | Meaning |
|-------|---------|---------|
| `maxQueryCollectorHits` | 1 | Maximum hits a multi-raycast can return. Bump for shotgun raycasts / multi-target queries. |
| `floatingOriginWorldRadius` | 100000 | Half-edge of each floating-origin world region (advanced — for very large worlds). |

`_useDeltaForWorldStep`:
- `true` (default) — Havok steps with the frame delta. Variable timestep.
- `false` — Havok always steps with `_fixedTimeStep` (default 1/60 s). More deterministic but you must accumulate frame time yourself or accept the slip.

## Complete bootstrap

```ts
import "@babylonjs/core/Physics/physicsEngineComponent";
import HavokPhysics from "@babylonjs/havok";
import { Engine, Scene, Vector3 } from "@babylonjs/core";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";

async function main(canvas: HTMLCanvasElement) {
    const engine = new Engine(canvas, true);
    const scene  = new Scene(engine);

    // 1. Await the WASM module
    const havokInstance = await HavokPhysics();

    // 2. Build the plugin
    const havokPlugin = new HavokPlugin(true, havokInstance, {
        maxQueryCollectorHits: 16,
    });

    // 3. Enable physics on the scene
    scene.enablePhysics(new Vector3(0, -9.81, 0), havokPlugin);

    // (... your scene setup here ...)

    engine.runRenderLoop(() => scene.render());
}
```

**Do not** instantiate `HavokPlugin` before awaiting `HavokPhysics()`. The constructor logs an error and returns early if the WASM is not ready (`havokPlugin.ts:524`).

## Module load patterns

### Top-level await (modern bundlers)

```ts
const HK = await HavokPhysics();
```

### React / framework

```tsx
function Game() {
    const [hkReady, setHkReady] = useState(false);
    const havokRef = useRef<any>();
    useEffect(() => {
        HavokPhysics().then((hk) => {
            havokRef.current = hk;
            setHkReady(true);
        });
    }, []);
    if (!hkReady) return <div>Loading physics…</div>;
    // ... build scene with new HavokPlugin(true, havokRef.current)
}
```

### Dynamic import (lazy)

```ts
async function enableHavok(scene: Scene) {
    const { default: HavokPhysics } = await import("@babylonjs/havok");
    const { HavokPlugin } = await import("@babylonjs/core/Physics/v2/Plugins/havokPlugin");
    const hk = await HavokPhysics();
    scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, hk));
}
```

## Where the WASM call lives

`HavokPlugin` keeps the WASM exports in `this._hknp` (`havokPlugin.ts:315`) and calls into it for everything:
- `this._hknp.HP_World_Create()` — `world` handle (line 535).
- `this._hknp.HP_World_SetGravity(world, [x,y,z])` (line 572).
- `this._hknp.HP_World_Step(world, dt)` is invoked from `executeStep`.

If the wasm exports aren't there (e.g. wrong import or running in a non-browser env without `WebAssembly` support), `isSupported()` returns false and every plugin call no-ops.

## Floating origin (advanced)

`HavokPlugin` supports multiple internal worlds keyed by spatial region (each `floatingOriginWorldRadius` wide) for very large scenes where single-precision floats break down far from origin. This is opt-in via `scene.floatingOriginMode = true` — see `havokPlugin.ts:364`+ for the region selection logic. For 99% of projects you can ignore it.
