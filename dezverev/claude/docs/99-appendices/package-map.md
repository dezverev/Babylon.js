# Package map

The repo is a monorepo managed by Nx + Lerna. Two top-level package categories:

- `packages/dev/` — the editable source for each published npm package.
- `packages/public/` and `packages/tools/` — generated or tooling-only packages.

This doc focuses on `packages/dev/` — that's where you actually edit Babylon code.

## packages/dev/ layout

```
packages/dev/
├── core/                  @babylonjs/core           main engine
├── loaders/               @babylonjs/loaders        glTF / OBJ / STL / SPLAT / BVH
├── serializers/           @babylonjs/serializers    glTF / STL / USDZ / 3MF / OBJ / BVH export
├── materials/             @babylonjs/materials      Water / Fire / Grid / Terrain / Sky / etc.
├── postProcesses/         @babylonjs/post-processes additional post-fx (Ascii, Digital Rain, etc.)
├── proceduralTextures/    @babylonjs/procedural-textures   bundled procedural textures
├── gui/                   @babylonjs/gui            2D + 3D GUI
├── inspector/             @babylonjs/inspector      legacy inspector
├── inspector-v2/          @babylonjs/inspector-v2   modern inspector
├── smartFilters/          @babylonjs/smart-filters  image-processing graph engine
├── smartFilterBlocks/     @babylonjs/smart-filter-blocks  block library for smart filters
├── sharedUiComponents/    internal (Inspector building blocks)
├── lottiePlayer/          Lottie animation player (uses smart filters)
├── addons/                miscellaneous community-style add-ons
├── buildTools/            internal — code generation, shader builds
└── (test helpers and legacy stuff)
```

## packages/dev/core — the engine

This is where 95% of engine source lives. Subfolder structure under `src/`:

| Folder | What's in it | Docs |
|---|---|---|
| `Actions/` | `ActionManager`, action classes, triggers | `21-behaviors-gizmos-actions` |
| `Animations/` | `Animation`, `AnimationGroup`, easing, `Animatable` | `08-animations` |
| `assetContainer.ts` | `AssetContainer` for staged content | `01-engine-and-scene` |
| `Audio/` | Legacy `AudioEngine`, `Sound`, `SoundTrack` | `11-audio` |
| `AudioV2/` | Modern AudioEngineV2, static/streaming sounds, spatial, buses | `11-audio` |
| `BakedVertexAnimation/` | Texture-baked vertex animations | `05-meshes-and-geometry` |
| `Behaviors/` | Built-in behaviors (drag, framing, follow, hand constraint, etc.) | `21-behaviors-gizmos-actions` |
| `Bones/` | `Skeleton`, `Bone`, IK / look controllers | `28-skeletons-and-morph` |
| `Buffers/` | Vertex buffers, storage buffers | `05-meshes-and-geometry`, `31-compute-and-shaders` |
| `Cameras/` | All camera classes; input plugins; rig modes | `03-cameras` |
| `Collisions/` | Built-in ellipsoid collisions; picking | `23-collisions-picking-culling` |
| `Compat/` | Backwards-compatibility shims |  |
| `Compute/` | WebGPU compute shaders | `31-compute-and-shaders` |
| `Culling/` | Bounding info, octrees, frustum, rays | `23-collisions-picking-culling` |
| `Debug/` | `AxesViewer`, `SkeletonViewer`, `PhysicsViewer`, `RayHelper`, `DebugLayer` | `20-inspector-and-debug` |
| `Decorators/` | Property decorators for serialization |  |
| `DeviceInput/` | Modern `DeviceSourceManager`, web/native device systems | `24-input` |
| `Engines/` | `AbstractEngine`, `Engine`, `WebGPUEngine`, `NullEngine`, `NativeEngine`, `ThinEngine`; engine extensions; `ShaderStore` | `01-engine-and-scene` |
| `Events/` | `KeyboardEventTypes`, `PointerEventTypes`, helpers | `24-input` |
| `FlowGraph/` | Visual scripting runtime: coordinator, graph, blocks | `30-flow-graph-and-smart-assets` |
| `FrameGraph/` | Declarative frame graph (texture manager, tasks) | `16-frame-graph` |
| `Gamepads/` | Legacy gamepad API (`Xbox360Pad`, `DualShockPad`, `GenericPad`) | `24-input` |
| `Gizmos/` | Transform/rotation/scale/bounding-box/light/camera gizmos | `21-behaviors-gizmos-actions` |
| `Helpers/` | `EnvironmentHelper`, `PhotoDome`, `VideoDome` | `18-probes-and-helpers` |
| `Inputs/` | Higher-level input manager (per-scene pointer/keyboard) | `24-input` |
| `Instrumentation/` | `EngineInstrumentation`, `SceneInstrumentation` | `29-performance` |
| `Layers/` | `Layer`, `EffectLayer`, `HighlightLayer`, `GlowLayer`, `UtilityLayerRenderer` | `17-rendering-and-layers` |
| `Legacy/` | Backwards-compat exports |  |
| `LensFlares/` | `LensFlare`, `LensFlareSystem` | `17-rendering-and-layers` |
| `LibDeclarations/` | TypeScript ambient declarations |  |
| `Lights/` | `Light` subclasses, `ShadowGenerator`, `CascadedShadowGenerator` | `04-lights-and-shadows` |
| `Loading/` | `SceneLoader`, plugins, `SceneLoaderFlags` | `19-loaders-and-serializers` |
| `Materials/` | All material classes, `Effect`, texture classes, sub-blocks (clearcoat, sheen, etc.) | `06-materials-core`, `07-textures`, `31-compute-and-shaders` |
| `Maths/` | `Vector2/3/4`, `Matrix`, `Quaternion`, `Plane`, `Color3/4`, curves, paths, etc. | `02-math` |
| `Meshes/` | `Mesh`, `AbstractMesh`, `TransformNode`, builders, instancing, thin instances, LOD, CSG | `05-meshes-and-geometry` |
| `Misc/` | Utilities: `Observable`, `Tools`, `WebRequest`, `assetsManager`, `sceneSerializer`, decorators, perf counters, performance viewer | many |
| `Morph/` | `MorphTarget`, `MorphTargetManager` | `28-skeletons-and-morph` |
| `Navigation/` | Recast/Detour nav-mesh plugin | `27-navigation` |
| `node.ts` | `Node` base class | `01-engine-and-scene` |
| `ObjectModel/` | Class registry, runtime type info |  |
| `Offline/` | `Database`, `IOfflineProvider` | `19-loaders-and-serializers`, `26-networking-and-multiplayer` |
| `Particles/` | CPU, GPU, Solid particles, emitters, sub-emitters, helpers | `09-particles` |
| `Physics/` | V1 + V2; Havok / Cannon / Ammo / Oimo plugins | `10-physics` |
| `PostProcesses/` | Built-in post-fx + rendering pipelines | `15-post-processes` |
| `Probes/` | `ReflectionProbe` | `18-probes-and-helpers` |
| `Rendering/` | `RenderingManager`, edges, outline, depth, prepass, motion blur prep, IBL shadows | `17-rendering-and-layers` |
| `scene.ts` | `Scene` class | `01-engine-and-scene` |
| `sceneComponent.ts` | `ISceneComponent` extension contract | `01-engine-and-scene` |
| `Shaders/` | GLSL `.fx` shader source files (WebGL) | `31-compute-and-shaders` |
| `ShadersWGSL/` | WGSL `.fx` shader source files (WebGPU) | `31-compute-and-shaders` |
| `SmartAssets/` | Scene-level asset registry | `30-flow-graph-and-smart-assets` |
| `Sprites/` | `SpriteManager`, `SpritePackedManager`, `SpriteMap` | `14-sprites` |
| `States/` | Engine state objects (blend, depth, stencil, alpha) |  |
| `XR/` | WebXR session, camera, input, features | `12-xr` |

## packages/dev/loaders/

| Subfolder | Format |
|---|---|
| `glTF/` | glTF 1.0 + 2.0 + extensions |
| `OBJ/` | Wavefront OBJ + MTL |
| `STL/` | Binary + ASCII STL |
| `SPLAT/` | Gaussian splatting (.splat, .ply, .spz, .sog) |
| `BVH/` | BioVision motion capture |
| `legacy/` | Compat re-exports |

Side-import to register: `import "@babylonjs/loaders/glTF"`.

## packages/dev/serializers/

| Subfolder | Format |
|---|---|
| `glTF/` | glTF 2.0 export (.gltf + bin or .glb) |
| `stl/` | STL export |
| `USDZ/` | Apple AR Quick Look |
| `3MF/` | 3D printing format |
| `OBJ/` | Wavefront OBJ + MTL |
| `BVH/` | Motion capture |
| `legacy/` | Compat re-exports |

## packages/dev/materials/

Drop-in `PushMaterial` subclasses:

```
cell custom fire fur gradient grid lava mix normal shadowOnly simple sky terrain triPlanar water
```

Plus `legacy/` for older API surface. Detail: `32-materials-library/`.

## packages/dev/gui/

`src/2D/` — `AdvancedDynamicTexture`, `Control`, all 2D controls, layout containers.
`src/3D/` — `GUI3DManager`, holographic controls, panels, MR materials.

## packages/dev/inspector-v2/

The modern inspector. React-based, modular panes, service registry. Used via `Inspector.Show(scene)`. The older `packages/dev/inspector/` is kept for backward compatibility.

## packages/dev/smartFilters/ & smartFilterBlocks/

Graph-based image-processing pipeline. The engine compiles a node graph into a single shader at runtime. Used by Lottie player and by anyone authoring custom image effects without a full NodeMaterial.

## packages/dev/buildTools/

Internal-only. Houses code generation for shader exports (turning `.fx` files into bundled `Effect.ShadersStore["foo"] = "..."` modules) and TypeScript declaration generation.

## Tooling files at the repo root

| File | Purpose |
|---|---|
| `package.json` | Workspace root, scripts |
| `lerna.json` | Lerna package management |
| `nx.json` | Nx task scheduling |
| `tsconfig*.json` | TS compiler configs (build / test / dev) |
| `vitest.config.mts` | Unit test config |
| `playwright.*.config.ts` | E2E / visualization / performance test configs |
| `eslint.config.mjs` | Linter config |

## How packages depend on each other

```
core   <-- loaders
core   <-- serializers
core   <-- materials
core   <-- gui
core   <-- inspector / inspector-v2
core   <-- postProcesses
core   <-- proceduralTextures
core   <-- smartFilters (via smartFilterBlocks)
core   <-- addons
core   <-- lottiePlayer (via smartFilters)
```

`core` has no `packages/dev/` siblings as dependencies. Everything else depends on `core`. This is enforced by Nx project graph.
