# Source Index

## Table of Contents

1. [Core Runtime](#core-runtime)
2. [Rendering](#rendering)
3. [Materials](#materials)
4. [Meshes, Terrain, and Worlds](#meshes-terrain-and-worlds)
5. [Effects](#effects)
6. [Simulation](#simulation)
7. [IO and Assets](#io-and-assets)
8. [Interaction](#interaction)
9. [Tools and Operations](#tools-and-operations)
10. [Senior Deep Dives](#senior-deep-dives)

## Core Runtime

| Area | Source Paths | Related Docs |
| --- | --- | --- |
| Engine base | `packages/dev/core/src/Engines` | `architecture/engine-scene-lifecycle.md`, `rendering/webgl-webgpu-framegraph.md`, `deep-dives/runtime-architecture-source-tracing.md` |
| Scene | `packages/dev/core/src/scene.ts` | `architecture/engine-scene-lifecycle.md`, `deep-dives/runtime-architecture-source-tracing.md`, `deep-dives/debugging-performance-source-tracing.md` |
| Observables | `packages/dev/core/src/Misc/observable.ts` | `architecture/engine-scene-lifecycle.md`, `deep-dives/runtime-architecture-source-tracing.md` |
| Math | `packages/dev/core/src/Maths` | `worlds/terrain-meshes-geometry.md`, `simulation/animation-physics-navigation.md` |
| Helpers | `packages/dev/core/src/Helpers`, `packages/dev/core/src/Misc` | subsystem pages |

## Rendering

| Area | Source Paths | Related Docs |
| --- | --- | --- |
| Render managers | `packages/dev/core/src/Rendering` | `rendering/rendering-pipeline.md`, `deep-dives/rendering-backends-framegraph-source-tracing.md` |
| Frame graph | `packages/dev/core/src/FrameGraph` | `rendering/webgl-webgpu-framegraph.md`, `deep-dives/rendering-backends-framegraph-source-tracing.md` |
| Engines | `packages/dev/core/src/Engines/WebGL`, `packages/dev/core/src/Engines/WebGPU`, `packages/dev/core/src/Engines/Native` | `rendering/webgl-webgpu-framegraph.md`, `deep-dives/rendering-backends-framegraph-source-tracing.md` |
| Shaders | `packages/dev/core/src/Shaders`, `packages/dev/core/src/ShadersWGSL` | `materials/materials-textures-shaders.md`, `deep-dives/materials-shaders-source-tracing.md` |
| Postprocesses | `packages/dev/core/src/PostProcesses`, `packages/dev/postProcesses/src` | `effects/particles-sprites-layers-postprocesses.md`, `deep-dives/effects-lighting-particles-source-tracing.md` |

## Materials

| Area | Source Paths | Related Docs |
| --- | --- | --- |
| Core materials | `packages/dev/core/src/Materials` | `materials/materials-textures-shaders.md`, `deep-dives/materials-shaders-source-tracing.md` |
| Textures | `packages/dev/core/src/Materials/Textures` | `materials/materials-textures-shaders.md`, `deep-dives/materials-shaders-source-tracing.md` |
| Node material | `packages/dev/core/src/Materials/Node` | `materials/material-libraries-node-material.md`, `deep-dives/materials-shaders-source-tracing.md` |
| Material library | `packages/dev/materials/src` | `materials/material-libraries-node-material.md`, `deep-dives/materials-shaders-source-tracing.md` |

## Meshes, Terrain, and Worlds

| Area | Source Paths | Related Docs |
| --- | --- | --- |
| Meshes | `packages/dev/core/src/Meshes` | `worlds/terrain-meshes-geometry.md`, `deep-dives/geometry-terrain-spatial-source-tracing.md` |
| Geometry | `packages/dev/core/src/Meshes/geometry.ts`, `packages/dev/core/src/Meshes/mesh.vertexData.ts` | `worlds/terrain-meshes-geometry.md`, `deep-dives/geometry-terrain-spatial-source-tracing.md` |
| Buffers | `packages/dev/core/src/Buffers` | `worlds/terrain-meshes-geometry.md`, `deep-dives/geometry-terrain-spatial-source-tracing.md` |
| Culling | `packages/dev/core/src/Culling` | `worlds/culling-picking-collisions.md`, `deep-dives/geometry-terrain-spatial-source-tracing.md` |
| Collisions | `packages/dev/core/src/Collisions` | `worlds/culling-picking-collisions.md`, `deep-dives/geometry-terrain-spatial-source-tracing.md` |
| Terrain material | `packages/dev/materials/src/terrain` | `worlds/terrain-meshes-geometry.md`, `deep-dives/geometry-terrain-spatial-source-tracing.md` |

## Effects

| Area | Source Paths | Related Docs |
| --- | --- | --- |
| Particles | `packages/dev/core/src/Particles` | `effects/particles-sprites-layers-postprocesses.md`, `deep-dives/effects-lighting-particles-source-tracing.md` |
| Node particles | `packages/dev/core/src/Particles/Node`, `packages/tools/nodeParticleEditor` | `effects/particles-sprites-layers-postprocesses.md`, `deep-dives/effects-lighting-particles-source-tracing.md`, `../../node-particle-editor-docs/README.md` |
| Sprites | `packages/dev/core/src/Sprites` | `effects/particles-sprites-layers-postprocesses.md`, `deep-dives/effects-lighting-particles-source-tracing.md` |
| Layers | `packages/dev/core/src/Layers` | `effects/particles-sprites-layers-postprocesses.md`, `deep-dives/effects-lighting-particles-source-tracing.md` |
| Lens flares | `packages/dev/core/src/LensFlares` | `effects/particles-sprites-layers-postprocesses.md`, `deep-dives/effects-lighting-particles-source-tracing.md` |
| Lights | `packages/dev/core/src/Lights` | `effects/lighting-shadows-gi.md`, `deep-dives/effects-lighting-particles-source-tracing.md` |
| Probes | `packages/dev/core/src/Probes` | `effects/lighting-shadows-gi.md`, `deep-dives/effects-lighting-particles-source-tracing.md` |
| GI/IBL | `packages/dev/core/src/Rendering/GlobalIllumination`, `packages/dev/core/src/Rendering/IBLShadows` | `effects/lighting-shadows-gi.md`, `deep-dives/effects-lighting-particles-source-tracing.md` |

## Simulation

| Area | Source Paths | Related Docs |
| --- | --- | --- |
| Animations | `packages/dev/core/src/Animations` | `simulation/animation-physics-navigation.md`, `deep-dives/simulation-systems-source-tracing.md` |
| Bones/skeletons | `packages/dev/core/src/Bones` | `simulation/animation-physics-navigation.md`, `deep-dives/simulation-systems-source-tracing.md` |
| Morph targets | `packages/dev/core/src/Morph` | `simulation/animation-physics-navigation.md`, `deep-dives/simulation-systems-source-tracing.md` |
| Physics | `packages/dev/core/src/Physics` | `simulation/animation-physics-navigation.md`, `deep-dives/simulation-systems-source-tracing.md` |
| Navigation | `packages/dev/core/src/Navigation` | `simulation/animation-physics-navigation.md`, `deep-dives/simulation-systems-source-tracing.md` |
| Actions | `packages/dev/core/src/Actions` | `simulation/actions-behaviors-flowgraph.md`, `deep-dives/simulation-systems-source-tracing.md` |
| Behaviors | `packages/dev/core/src/Behaviors` | `simulation/actions-behaviors-flowgraph.md`, `deep-dives/simulation-systems-source-tracing.md` |
| FlowGraph | `packages/dev/core/src/FlowGraph` | `simulation/actions-behaviors-flowgraph.md`, `deep-dives/simulation-systems-source-tracing.md` |

## IO and Assets

| Area | Source Paths | Related Docs |
| --- | --- | --- |
| Scene loading | `packages/dev/core/src/Loading` | `io/assets-loaders-serialization-offline.md`, `deep-dives/io-networking-asset-pipeline-source-tracing.md` |
| Assets manager | `packages/dev/core/src/Misc/assetsManager.ts` | `io/assets-loaders-serialization-offline.md`, `deep-dives/io-networking-asset-pipeline-source-tracing.md` |
| Web requests | `packages/dev/core/src/Misc/webRequest.ts`, `packages/dev/core/src/Misc/fileTools.ts` | `io/assets-loaders-serialization-offline.md`, `io/networking-integration-patterns.md`, `deep-dives/io-networking-asset-pipeline-source-tracing.md` |
| Offline cache | `packages/dev/core/src/Offline` | `io/assets-loaders-serialization-offline.md`, `deep-dives/io-networking-asset-pipeline-source-tracing.md` |
| Loaders | `packages/dev/loaders/src` | `io/assets-loaders-serialization-offline.md`, `deep-dives/io-networking-asset-pipeline-source-tracing.md` |
| Serializers | `packages/dev/serializers/src` | `io/assets-loaders-serialization-offline.md`, `deep-dives/io-networking-asset-pipeline-source-tracing.md` |

## Interaction

| Area | Source Paths | Related Docs |
| --- | --- | --- |
| Cameras | `packages/dev/core/src/Cameras` | `interaction/input-cameras-gui-xr-audio.md`, `deep-dives/interaction-xr-gui-audio-source-tracing.md` |
| Input devices | `packages/dev/core/src/DeviceInput`, `packages/dev/core/src/Inputs`, `packages/dev/core/src/Gamepads` | `interaction/input-cameras-gui-xr-audio.md`, `deep-dives/interaction-xr-gui-audio-source-tracing.md` |
| GUI | `packages/dev/gui/src` | `interaction/input-cameras-gui-xr-audio.md`, `deep-dives/interaction-xr-gui-audio-source-tracing.md` |
| XR | `packages/dev/core/src/XR` | `interaction/input-cameras-gui-xr-audio.md`, `deep-dives/interaction-xr-gui-audio-source-tracing.md` |
| Audio | `packages/dev/core/src/Audio`, `packages/dev/core/src/AudioV2` | `interaction/input-cameras-gui-xr-audio.md`, `deep-dives/interaction-xr-gui-audio-source-tracing.md` |
| Inspector | `packages/dev/inspector/src`, `packages/dev/inspector-v2` | `interaction/inspector-debugging-tools.md`, `deep-dives/debugging-performance-source-tracing.md` |

## Tools and Operations

| Area | Source Paths | Related Docs |
| --- | --- | --- |
| Root scripts | `package.json` | `operations/repo-build-test-debug-performance.md` |
| Nx | `nx.json` | `operations/repo-build-test-debug-performance.md` |
| TypeScript | `tsconfig*.json` | `operations/repo-build-test-debug-performance.md` |
| Tests | `vitest.config.mts`, `playwright*.config.ts` | `operations/repo-build-test-debug-performance.md` |
| Build tools | `packages/dev/buildTools`, `scripts` | `operations/repo-build-test-debug-performance.md` |
| Node Particle Editor | `packages/tools/nodeParticleEditor` | `effects/particles-sprites-layers-postprocesses.md`, `deep-dives/effects-lighting-particles-source-tracing.md`, `../../node-particle-editor-docs/README.md` |
| Contribution flow | `contributing.md` | `operations/contribution-map.md`, `appendices/senior-sde-review-checklists.md` |

## Senior Deep Dives

| Deep Dive | Best Used For |
| --- | --- |
| `deep-dives/runtime-architecture-source-tracing.md` | Engine, scene, lifecycle, object ownership, disposal, and compatibility reviews |
| `deep-dives/rendering-backends-framegraph-source-tracing.md` | Render traversal, WebGL/WebGPU boundaries, frame graph, postprocesses, and snapshot rendering |
| `deep-dives/materials-shaders-source-tracing.md` | Materials, textures, shader defines/includes, PBR, Node Material, and material libraries |
| `deep-dives/geometry-terrain-spatial-source-tracing.md` | Mesh/geometry buffers, terrain, culling, picking, collisions, and large-world concerns |
| `deep-dives/effects-lighting-particles-source-tracing.md` | Particles, sprites, layers, postprocesses, lights, shadows, probes, IBL, and GI |
| `deep-dives/simulation-systems-source-tracing.md` | Animation, skeletons, morph targets, physics, navigation, actions, behaviors, and FlowGraph |
| `deep-dives/io-networking-asset-pipeline-source-tracing.md` | Asset requests, loaders, containers, serializers, offline cache, and multiplayer integration boundaries |
| `deep-dives/interaction-xr-gui-audio-source-tracing.md` | Input, cameras, pointer events, GUI, XR, audio, and platform event boundaries |
| `deep-dives/debugging-performance-source-tracing.md` | Instrumentation, inspector, frame-time diagnosis, counters, and performance playbooks |
