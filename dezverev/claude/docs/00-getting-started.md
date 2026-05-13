# Getting started

Five minutes from `npm install` to a rendered cube. Then a pointer at where to go next.

## Install

```bash
npm install @babylonjs/core
# optional, side-import only what you use:
npm install @babylonjs/loaders @babylonjs/materials @babylonjs/gui @babylonjs/inspector-v2 @babylonjs/havok
```

## Minimal scene (WebGL)

```html
<canvas id="renderCanvas" style="width:100%;height:100vh;"></canvas>
<script type="module">
    import { Engine } from "@babylonjs/core/Engines/engine";
    import { Scene } from "@babylonjs/core/scene";
    import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
    import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
    import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
    import { Vector3 } from "@babylonjs/core/Maths/math.vector";

    const canvas = document.getElementById("renderCanvas");
    const engine = new Engine(canvas, true);
    const scene = new Scene(engine);

    const camera = new ArcRotateCamera("cam", -Math.PI / 2, Math.PI / 3, 6, Vector3.Zero(), scene);
    camera.attachControl(canvas, true);

    new HemisphericLight("light", new Vector3(0, 1, 0), scene);

    const box = MeshBuilder.CreateBox("box", { size: 1 }, scene);

    engine.runRenderLoop(() => scene.render());
    window.addEventListener("resize", () => engine.resize());
</script>
```

You should see a rotatable shaded cube on a black background. If you don't, the most common causes:

- The canvas has zero width or height — set CSS dimensions.
- You imported the whole `babylonjs` (legacy single-bundle) and mixed it with `@babylonjs/core` (modular). Pick one.
- The browser blocked WebGL. Open devtools console.

## Minimal scene (WebGPU)

WebGPU initialization is async. Use `WebGPUEngine` and await `initAsync`:

```ts
import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";

const canvas = document.getElementById("renderCanvas") as HTMLCanvasElement;
const engine = new WebGPUEngine(canvas);
await engine.initAsync();
const scene = new Scene(engine);
// ... rest is identical to WebGL
```

Check support before constructing:

```ts
if (await WebGPUEngine.IsSupportedAsync) { /* use WebGPU */ }
else { /* fall back to Engine() */ }
```

See `01-engine-and-scene/webgpu-vs-webgl.md`.

## Load a glTF model

```ts
import "@babylonjs/loaders/glTF";       // side-import registers the .gltf/.glb plugin
import { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";

const result = await SceneLoader.ImportMeshAsync("", "/models/", "wizard.glb", scene);
result.meshes[0].position.y = 0;
result.animationGroups[0]?.start(true);
```

See `26-networking-and-multiplayer/asset-streaming.md` for the full loader story (Draco/meshopt/KTX2 decoder setup).

## Open the inspector

```ts
import "@babylonjs/inspector-v2";
import { Inspector } from "@babylonjs/inspector-v2";

Inspector.Show(scene, { embedMode: true });
```

The inspector adds a debug pane over your canvas with the scene tree, per-object properties, render statistics, and a tools panel. Indispensable during development.

See `20-inspector-and-debug/README.md`.

## Add an environment / PBR setup

For physically-based lighting:

```ts
import { CubeTexture } from "@babylonjs/core/Materials/Textures/cubeTexture";

scene.createDefaultEnvironment({
    createGround: true,
    createSkybox: true,
    environmentTexture: CubeTexture.CreateFromPrefilteredData("/env/studio.env", scene),
});
```

Now any `PBRMaterial` you create will pick up IBL automatically. See `18-probes-and-helpers/environment-helper.md` and `06-materials-core/pbr-material.md`.

## Add physics

```ts
import HavokPhysics from "@babylonjs/havok";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";

const havokInstance = await HavokPhysics();
scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, havokInstance));

import { PhysicsBody, PhysicsShapeSphere, PhysicsMotionType } from "@babylonjs/core/Physics/v2";

const ball = MeshBuilder.CreateSphere("ball", { diameter: 1 }, scene);
ball.position.y = 5;
const body = new PhysicsBody(ball, PhysicsMotionType.DYNAMIC, false, scene);
body.shape = new PhysicsShapeSphere(Vector3.Zero(), 0.5, scene);
```

See `10-physics/havok-setup.md`.

## What to read next

| If you're building... | Read |
|---|---|
| A web 3D viewer with no logic | `01-engine-and-scene`, `03-cameras`, `06-materials-core`, `19-loaders-and-serializers`, `20-inspector-and-debug` |
| A 3D web game | + `09-particles`, `10-physics`, `13-gui`, `24-input`, `29-performance` |
| A multiplayer game | + `26-networking-and-multiplayer` (whole chapter) |
| A WebXR/AR experience | + `12-xr` |
| A configurator (single product, user-customizable) | + `06-materials-core`, `08-animations`, `30-flow-graph-and-smart-assets` (for non-programmer customization) |
| A visualization / data viz | + `02-math`, `05-meshes-and-geometry`, `07-textures`, `31-compute-and-shaders` |
| A specialized renderer (terrain, fluid, custom) | + `15-post-processes`, `16-frame-graph`, `31-compute-and-shaders`, `32-materials-library` |

## Idioms you'll see throughout

- **Side-effect imports** to register plugins: `import "@babylonjs/loaders/glTF"`. Don't omit them.
- **Observable everywhere**: `scene.onBeforeRenderObservable.add(cb)` returns an `Observer` you should `remove()` on cleanup.
- **Async setup** for WebGPU, Havok, Draco, KTX2 — most modern features require `await`.
- **`*ToRef` variants** of math functions write into a passed-in destination instead of allocating. Use in hot loops. See `02-math/performance-tips.md`.
- **`.dispose()` is mandatory** for engine-owned resources (textures, meshes, materials, scenes, engines). The GC won't help — these own GPU resources.

Welcome.
