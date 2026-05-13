# Glossary

Terms used throughout this documentation set. Each entry points at the relevant in-tree source file when the term denotes a class or concrete subsystem.

## Runtime objects

**Engine** — Owns the rendering backend, frame loop, GPU resources. Base class `AbstractEngine` (`Engines/abstractEngine.ts`); concrete: `Engine` (WebGL2), `WebGPUEngine`, `NullEngine`, `NativeEngine`.

**AbstractEngine** — Shared engine base. `packages/dev/core/src/Engines/abstractEngine.ts`.

**EngineStore** — Global registry of all active engines (`Engines/engineStore.ts`). `EngineStore.Instances`, `EngineStore.LastCreatedScene`. Engine instances register themselves here at construction.

**Scene** — Top-level container: cameras, lights, meshes, materials, animations, particles, physics, observables. `scene.ts`.

**Node** — Base scene-graph object: identity, parent/child, enabled state. `node.ts`.

**TransformNode** — Node with position/rotation/scaling. No geometry. `Meshes/transformNode.ts`.

**AbstractMesh** — Base for renderable / pickable / collidable mesh-like objects. `Meshes/abstractMesh.ts`.

**Mesh** — Concrete geometry-bearing mesh; submeshes; material binding; draw logic. `Meshes/mesh.ts`.

**SceneComponent** — Internal pattern that lets subsystems attach work into scene lifecycle phases. Each major subsystem registers a `SceneComponent` so `scene.ts` doesn't have to import every implementation. `sceneComponent.ts`.

**Observable** — Babylon's event fan-out primitive. Used for engine/scene lifecycle, input, loading, render hooks, property changes. `Misc/observable.ts`.

**AssetContainer** — Holds parsed assets detached from any scene; lets you stage and unstage groups of nodes. `assetContainer.ts`.

## Geometry & rendering

**Geometry** — Vertex/index buffers, often shared by many meshes. `Meshes/geometry.ts`.

**VertexData** — CPU-side vertex/index data shape used by builders. `Meshes/mesh.vertexData.ts`.

**SubMesh** — A range of indices in a `Mesh` with its own material slot. `Meshes/subMesh.ts`.

**Material** — Surface description. Base: `Material.ts`. Standard: `StandardMaterial`. PBR: `PBRMaterial`. Node-based: `NodeMaterial`.

**Effect** — Compiled shader program + defines + attribute/uniform binding metadata. `Materials/effect.ts`.

**ShaderStore** — Registry of named shader sources for `Effect` construction. `Engines/shaderStore.ts`.

**Texture / BaseTexture / ThinTexture** — Hierarchy of GPU-backed image/data sources. `Materials/Textures/`.

**RenderTargetTexture (RTT)** — Texture rendered by the engine instead of loaded from disk. Used by shadows, mirrors, reflection probes, post-process pipelines.

**UniformBuffer** — GPU uniform buffer abstraction. `Materials/uniformBuffer.ts`.

**StorageBuffer** — GPU storage buffer for read/write data (WebGPU only). `Buffers/storageBuffer.ts`.

**ComputeShader** — WebGPU-only compute pipeline wrapper. `Compute/computeShader.ts`.

**RenderingGroup** — Ordering bucket used by `RenderingManager`. Meshes/particles/sprites with `renderingGroupId` end up in the matching group. `Rendering/renderingGroup.ts`.

**FrameGraph** — Declarative rendering task graph. Used for advanced multi-pass setups; complements/replaces imperative `runRenderLoop` for snapshot-friendly content. `FrameGraph/`.

## Cameras, lights, shadows

**Camera** — Base camera. Subclasses: `FreeCamera`, `ArcRotateCamera`, `UniversalCamera`, `FollowCamera`, etc. `Cameras/`.

**CameraInput** — Plugin object that converts device input into camera behavior. `Cameras/Inputs/`.

**Light** — Base light. Subclasses: `DirectionalLight`, `PointLight`, `SpotLight`, `HemisphericLight`, `RectAreaLight`. `Lights/`.

**ShadowGenerator** — Renders depth-from-light maps for a light, then samples them in materials. `Lights/Shadows/shadowGenerator.ts`.

**CascadedShadowGenerator** — Multi-cascade directional-light shadows for large-extent terrains. `Lights/Shadows/cascadedShadowGenerator.ts`.

## Animation & rigging

**Animation** — Keyframe data plus interpolation. `Animations/animation.ts`.

**Animatable** — Runtime playback instance. `Animations/animatable.core.ts`.

**AnimationGroup** — Grouped animation playback across many targets (typical glTF animation unit). `Animations/animationGroup.ts`.

**Skeleton** — Bone hierarchy + transform matrices, drives skinning. `Bones/skeleton.ts`.

**Bone** — A node in a skeleton. `Bones/bone.ts`.

**MorphTarget / MorphTargetManager** — Per-vertex deltas blended by weight. `Morph/`.

## Physics & navigation

**PhysicsEngine** — Scene-attached coordinator. V1 (`Physics/`) and V2 (`Physics/v2/`).

**PhysicsBody** (V2) — A simulated body with motion type, mass, shape, velocity. `Physics/v2/physicsBody.ts`.

**PhysicsShape** (V2) — Collider geometry: `PhysicsShapeSphere`, `PhysicsShapeBox`, `PhysicsShapeMesh`, `PhysicsShapeHeightField`, etc.

**PhysicsConstraint** (V2) — Joints: `Hinge`, `Distance`, `Lock`, `Slider`, `BallAndSocket`, `SixDoF`, `Spring`.

**PhysicsImpostor** (V1) — Legacy body wrapper. `Physics/v1/physicsImpostor.ts`.

**Havok / Cannon / Ammo / Oimo** — Backend physics engines wired through plugins.

**NavigationPlugin** — Pathfinding backend (Recast/Detour). `Navigation/`.

## Particles, sprites, layers

**ParticleSystem** — CPU-driven particle simulation. `Particles/particleSystem.ts`.

**GPUParticleSystem** — Transform-feedback / compute particle simulation. `Particles/gpuParticleSystem.ts`.

**SolidParticleSystem** — Mesh-based pseudo-particles where each particle is a mesh in a single draw call. `Particles/solidParticleSystem.ts`.

**Sprite / SpriteManager** — 2D billboarded textured quads. `Sprites/`.

**EffectLayer / HighlightLayer / GlowLayer** — RTT-based effect compositing layers. `Layers/`.

**UtilityLayerRenderer** — Separate render pass for gizmos / 3D GUI / debug overlays. `Rendering/utilityLayerRenderer.ts`.

**LensFlareSystem** — Screen-space flare effects. `LensFlares/`.

## Input & XR

**DeviceSourceManager** — Unified device input API for keyboard/mouse/touch/gamepad. `DeviceInput/InputDevices/deviceSourceManager.ts`.

**GamepadManager** — Legacy gamepad API. `Gamepads/gamepadManager.ts`.

**WebXRDefaultExperience** — Bundle that sets up VR/AR session, camera, input, features. `XR/webXRDefaultExperience.ts`.

**WebXRExperienceHelper** — Lower-level XR session helper. `XR/webXRExperienceHelper.ts`.

**WebXRFeaturesManager** — Manages opt-in XR features (hit test, hand tracking, teleportation, anchors, depth sensing, etc.). `XR/webXRFeaturesManager.ts`.

**WebXRInputSource** — One controller or hand. `XR/webXRInputSource.ts`.

**Behavior** — Reusable component attached to a node. `Behaviors/`.

**ActionManager** — Trigger/action system per mesh or per scene. `Actions/actionManager.ts`.

**FlowGraph** — Node/data/event-graph runtime logic. `FlowGraph/flowGraph.ts`.

## GUI & inspector

**AdvancedDynamicTexture** — 2D GUI hosting controls; renders to a texture. `packages/dev/gui/src/2D/advancedDynamicTexture.ts`.

**GUI3DManager** — 3D GUI manager for in-scene mesh-based controls. `packages/dev/gui/src/3D/gui3DManager.ts`.

**Control / Control3D** — Base GUI control classes (2D and 3D respectively).

**Inspector** — Optional React-based scene inspector/editor UI. `packages/dev/inspector/` (v1) or `packages/dev/inspector-v2/` (modern).

**DebugLayer** — Core-side bridge to inspector. `Debug/debugLayer.ts`.

## Assets, IO, networking

**SceneLoader** — Plugin-based asset import facade. `Loading/sceneLoader.ts`.

**Loader Plugin** — Format-specific parser implementation; `.babylon` (core), `.gltf/.glb`, `.obj`, `.stl`, `.splat`, `.bvh` (loaders package).

**AssetsManager** — Task-based batch asset loading helper. `Misc/assetsManager.ts`.

**WebRequest** — Wrapper around XHR/fetch with global `CustomRequestHeaders` and `CustomRequestModifiers`. `Misc/webRequest.ts`.

**IOfflineProvider / Database** — IndexedDB-backed asset cache. `Offline/`.

**SmartAssetManager** — Scene-level asset registry that resolves URLs lazily. `SmartAssets/`.

**SceneSerializer** — Walks a scene and emits `.babylon` JSON. `Misc/sceneSerializer.ts`.

**Exporter (glTF / STL / USDZ / 3MF / OBJ / BVH)** — Format-specific exporter plugins. `packages/dev/serializers/`.

## Instrumentation & performance

**EngineInstrumentation** — GPU frame time and shader compile counters. `Instrumentation/engineInstrumentation.ts`.

**SceneInstrumentation** — Per-phase scene timings (frame, render, RTT, particles, sprites, physics, animations, camera). `Instrumentation/sceneInstrumentation.ts`.

**PerformanceViewerCollector** — Aggregates timer counters into ring buffers for HUD or Inspector graphs. `Misc/PerformanceViewer/performanceViewerCollector.ts`.

**PerfCounter** — Tracks `current`, `average`, `lastSecAverage`, `min`, `max`. `Misc/perfCounter.ts`.

## Tooling & build

**Nx target** — Build/test operation in the monorepo's Nx project graph (used in `nx.json` and `package.json`).

**ES6 build** — Tree-shakeable modular output (`@babylonjs/core` etc.).

**UMD build** — Classic script-style bundle (legacy single-file `babylonjs.js`).

**Side-import** — `import "@babylonjs/loaders/glTF"` to register a plugin into the core registry without a named binding.

**Snapshot rendering** (WebGPU) — Pre-recorded render commands replayed each frame for near-zero CPU overhead per frame. `engine.snapshotRendering = true`.

**Inspector v2** — Modern Inspector implementation (`packages/dev/inspector-v2/`). The legacy `inspector/` is preserved for migrations.
