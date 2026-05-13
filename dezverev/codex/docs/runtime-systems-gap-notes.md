# Runtime Systems Gap Notes

## Purpose

This page condenses the Claude runtime topics that were not visible from `dezverev/codex/docs`: particles, physics, audio, XR, GUI, sprites, post-processes, frame graph, rendering helpers, IO, inspector/debug, behaviors, procedural textures, input, terrain, networking, navigation, skeletons/morph, performance, Flow Graph, Smart Assets, compute/shaders, and the materials library.

Use this page for quick orientation. Use `../engine-docs` for source tracing and `../../claude/docs` for detailed per-class notes.

## Existing Codex Coverage

| Runtime area | Source-oriented Codex page |
| --- | --- |
| Rendering pipeline and frame graph | `../engine-docs/rendering/rendering-pipeline.md`, `../engine-docs/rendering/webgl-webgpu-framegraph.md` |
| Materials, textures, shaders | `../engine-docs/materials/materials-textures-shaders.md` |
| Material libraries and Node Material | `../engine-docs/materials/material-libraries-node-material.md` |
| Meshes, terrain, geometry | `../engine-docs/worlds/terrain-meshes-geometry.md` |
| Culling, picking, collisions | `../engine-docs/worlds/culling-picking-collisions.md` |
| Particles, sprites, layers, post-processes | `../engine-docs/effects/particles-sprites-layers-postprocesses.md` |
| Lighting, shadows, probes | `../engine-docs/effects/lighting-shadows-gi.md` |
| Animation, physics, navigation | `../engine-docs/simulation/animation-physics-navigation.md` |
| Actions, behaviors, Flow Graph | `../engine-docs/simulation/actions-behaviors-flowgraph.md` |
| Assets, loaders, serialization, offline | `../engine-docs/io/assets-loaders-serialization-offline.md` |
| Networking patterns | `../engine-docs/io/networking-integration-patterns.md` |
| Input, cameras, GUI, XR, audio | `../engine-docs/interaction/input-cameras-gui-xr-audio.md` |
| Inspector/debug tooling | `../engine-docs/interaction/inspector-debugging-tools.md` |
| Build/test/performance operations | `../engine-docs/operations/repo-build-test-debug-performance.md` |

## Particles And Sprites

- `ParticleSystem` is CPU-authored and flexible: JavaScript update hooks, sub-emitters, gradients, custom starts/stops, and deep scene integration.
- `GPUParticleSystem` is the high-count path, but behavior must fit GPU/shader constraints.
- `SolidParticleSystem` batches mesh geometry into one mesh; it is useful for many mesh-like particles where geometry matters.
- `PointsCloudSystem` builds point-cloud geometry, not a sprite or particle simulation.
- `NodeParticleSystemSet` is the graph-authored path. It builds CPU particle systems from typed blocks and validates during `buildAsync(scene)`.
- Do not duplicate the Node Particle Editor docs here; use `../node-particle-editor-docs/README.md` for editor internals and generation guidance.
- Sprite choices: `SpriteManager` uses fixed cells, `SpritePackedManager` uses atlas metadata, and `SpriteMap` is tile-map/shader oriented.
- Sprite gotchas: fixed capacity, alpha sorting, picking precision, async texture readiness, and pixel-perfect/right-handed scene assumptions.

## Physics

- Prefer Physics V2 for new work: `PhysicsBody`, `PhysicsShape`, `PhysicsConstraint`, and a plugin. `PhysicsAggregate` is shorthand for common body/shape setup.
- Physics V1 is legacy impostor-based API. Keep it in mind when editing old samples or compatibility paths.
- Havok setup is async WASM/module bootstrap followed by `new HavokPlugin(...)` and `scene.enablePhysics(...)`.
- `Scene.enablePhysics` selects V1 or V2 behavior based on the plugin.
- `Scene._advancePhysicsEngineStep` wraps plugin stepping with before/after observables; timing issues often live around this boundary.
- V2 collisions, triggers, and raycasts are plugin/body-observable driven. Check observer lifetimes and body disposal before changing collision code.

## Audio

- New work should prefer Audio V2: explicit audio engines, buses/routing, static sounds, streaming sounds, spatial nodes, analyzers, and clearer lifecycle boundaries.
- Browser autoplay policies still rule the first sound. Expect an unlock/user-gesture step.
- Streaming and decoded/static sounds have different memory and latency tradeoffs.
- Spatial audio depends on listener/camera state and update cadence.
- Common operational gotchas: iOS behavior, CORS headers, format fallback, suspended contexts, and disposal of nodes/buses/analyzers.

## XR, GUI, And Input

- `WebXRDefaultExperience` is the fast path. `WebXRExperienceHelper` plus `WebXRSessionManager` is the manual path.
- XR features are attachable runtime capabilities with their own lifecycle, compatibility, and observable surfaces.
- Input sources, controllers, and hands are observable-driven. Avoid one-time assumptions about controller availability.
- Babylon GUI is rendered by Babylon, not the DOM. Fullscreen GUI uses a screen-space `AdvancedDynamicTexture`; mesh GUI uses a texture on geometry.
- GUI sizing, ideal dimensions, adaptive scaling, focus/keyboard behavior, pointer hit testing, and layout containers should be considered together.
- GUI-on-mesh and 3D GUI are common XR/UI patterns but have texture resolution, picking, and interaction-model costs.
- `DeviceSourceManager` is the modern normalized device layer. Scene pointer/keyboard observables are event-level. Legacy `GamepadManager` still exists and overlaps with device input.

## Post-Processes And Frame Graph

- `PostProcess` instances are camera/engine-attached render steps managed through a post-process chain.
- Debug post-process issues through observables, texture reuse/sharing, camera attachment, and shader compatibility with the active backend.
- Built-in post-process families include blur, FXAA, image processing, bloom, depth of field, screen-space reflections, TAA, and SSAO.
- The frame graph records tasks and passes; the texture manager allocates handles later.
- Render passes bind render-target handles lazily; history textures ping-pong across frames.
- Dangling handles expose unresolved outputs. Node Render Graph is an authoring layer over `FrameGraph`, not a separate render backend.

## Rendering Helpers And Scene Helpers

- `OutlineRenderer` is mesh-flag driven and separate from `HighlightLayer`.
- `EdgesRenderer` creates edge queues and has geometry/shader cost; it is not free debug decoration on large scenes.
- `ReflectionProbe` is a dynamic cube render target. Treat it like six extra renders when estimating cost.
- `EnvironmentHelper`, default lights/cameras/environments, `PhotoDome`, and `VideoDome` are convenience wrappers. Verify disposal, render target cost, media autoplay, and scene ownership.

## Loaders, Serializers, And Offline

- `SceneLoader` needs side-effect imports for loader registration, for example `import "@babylonjs/loaders/glTF"`.
- Draco, KTX2, meshopt, and related decoder URLs/packages are operational dependencies, not just loader details.
- Use `AssetContainer` for staged loading, hot-swap, and controlled scene insertion.
- Exporter choice matters: glTF, STL, USDZ, OBJ, BVH, and Babylon serialization preserve different feature sets.
- Offline IndexedDB/cache support is asset-cache infrastructure, not a multiplayer state store. Stale cache after asset changes is the main operational risk.

## Inspector, Behaviors, And Procedural Textures

- Distinguish `scene.debugLayer`, direct Inspector v2 APIs, and the legacy inspector wrapper.
- Inspector extension points live in services, property grids, scene explorer integration, and tool panels.
- `AxesViewer`, bone axes, physics viewers, and light-frustum helpers are runtime debug objects; dispose them like other scene resources.
- Behavior bugs are often observer lifetime or detach bugs. Prefer behavior/camera input plugins over embedding reusable app logic in raw input handlers.
- Runtime `ProceduralTexture` has explicit uniforms and refresh cadence. `refreshRate` controls render frequency.
- Procedural texture serialization exists, but shader/resource assumptions are app-sensitive.
- Smart Filters tooling is covered in package-tools notes; runtime Smart Filter behavior is still thinner in Codex than in Claude.

## Terrain And Navigation

- `CreateGround` and heightmap builders return `GroundMesh`; `CreateTiledGround` returns a plain `Mesh`.
- `GroundMesh.getHeightAtCoordinates` and normal queries use cached grid/triangle plane data. After deformation, call `updateCoordinateHeights()`, then update vertex buffers, normals, bounds, collision, and picking data as needed.
- Heightmap URL loading participates in scene pending-data readiness.
- Recast navigation uses async module/WASM setup and `RecastJSPlugin`. Worker builds and module resolution are operational concerns.
- Navigation time-step controls such as `setTimeStep`, `setMaximumSubStepCount`, and `timeFactor` affect crowd stability.
- Navmesh building flattens world-space mesh geometry, supports thin instances, does not auto-rebuild when source meshes move, and can serialize through `getNavmeshData` / `buildFromNavmeshData`.

## Networking

- Babylon is not a networking engine. It provides asset loading, serialization, animation, physics, input, and rendering primitives.
- It does not provide an authoritative server, replication protocol, rollback system, lobby, WebRTC signaling server, or anti-cheat model.
- A practical pattern is fixed simulation ticks, compact snapshots or deltas, interpolation delay, local prediction, and reconciliation.
- Avoid sending full scene serialization every tick. Serialize gameplay state deliberately and keep render-only state local.
- Physics plus networking needs ownership and correction rules; do not expect the physics plugin to solve distributed authority.

## Skeletons, Morphs, And Animation Performance

- `Skeleton.prepare` writes skin matrices or bone textures for rendering.
- Bone mutations must dirty the skeleton; linked transform nodes sync during prepare.
- Morph influence changes around zero/nonzero boundaries and target layout changes can trigger manager sync.
- Morph texture mode depends on caps; attribute mode has active-target limits.
- Use `AnimationGroup` for imported glTF clips, but validate target names and skeleton assumptions before debugging blending.

## Performance Ladder

1. Use `SceneInstrumentation` for scene-side counters.
2. Use `EngineInstrumentation` for GPU, shader compilation, and frame timing signals.
3. Use Performance Viewer/collector paths for capture/export.
4. Use browser DevTools for allocations, JS stacks, and GPU timeline detail.

Quick wins from the Claude pass:

- Freeze world matrices, materials, and active mesh lists where objects are static.
- Use instances, thin instances, LOD, merged meshes, and simplified materials deliberately.
- Reduce active lights per material and review shadow map counts.
- Avoid render-loop allocations, hidden texture uploads, shader define churn, and repeated material recompiles.

## Flow Graph And Smart Assets

- Flow Graph event blocks push signal flow; data connections are pull/lazy.
- Execution context stores variables, pending async state, logging, and runtime state.
- Parser, validator, serialization, and custom block registration are core contracts.
- Built-in block catalogs are useful when reviewing graph behavior; the Codex engine docs cover the runtime, while Claude has more catalog detail.
- Smart Assets remain one of the thinner Codex areas. Track `SmartAssetManager`, scene-owned manager creation, registration/loading/reload, observability, serialization, and how it differs from `AssetsManager`.

## Compute And Shaders

- `ComputeShader` is WebGPU-only. Code paths need backend probing and fallback behavior.
- Review bindings, workgroup sizing, dispatch size, indirect dispatch, readback cost, partial updates, `fastMode`, and disposal.
- `StorageBuffer` is the core data bridge for compute-style GPU data. Readback is a synchronization point.
- `ShaderStore` resolves GLSL/WGSL shader stores and includes.
- `Effect` compiles, caches, binds, and can be prewarmed; define changes and binding names affect cache keys and resource binding.
- GLSL/WGSL translation differences include type names, entry-point annotations, built-ins, uniforms/storage buffers, texture sampling, and include handling.

## Materials Library

- Terrain material: use for splat-map terrain layers; review UV scale and texture count.
- Water material: render-list and RTT cost dominate; keep reflection/refraction scope tight.
- Sky material: often pairs with directional light and environment generation; validate scene lighting assumptions.
- Grid material: good for debug, editor, floor, and projection-like visuals; do not mistake it for cheap arbitrary line rendering.
- Fire material: usually needs particles or geometry context for volume.
- Custom/PBRCustom materials are extension paths when Standard/PBR/NodeMaterial do not fit, but shader defines and uniform binding become your responsibility.

## Appendices

The existing Codex appendices already cover glossary, source index, package map, and senior review checklists:

- `../engine-docs/appendices/glossary.md`
- `../engine-docs/appendices/source-index.md`
- `../engine-docs/appendices/senior-sde-review-checklists.md`
- `../engine-docs/architecture/package-map.md`

The Claude appendix has a broader package-family map; use it when you need a second view of `packages/dev/core`, `loaders`, `serializers`, `materials`, `gui`, `inspector-v2`, `smartFilters`, and `buildTools`.
