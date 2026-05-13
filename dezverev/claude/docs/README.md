# Babylon.js — Engine Documentation (Internal Edition)

A from-the-source documentation set for this fork of [BabylonJS/Babylon.js](https://github.com/BabylonJS/Babylon.js). Written by reading the code in `packages/dev/core/`, `packages/dev/loaders/`, `packages/dev/serializers/`, `packages/dev/materials/`, `packages/dev/gui/`, `packages/dev/inspector-v2/`, `packages/dev/proceduralTextures/`, `packages/dev/smartFilters/`, and friends.

For the public Babylon documentation, see [doc.babylonjs.com](https://doc.babylonjs.com/). This set duplicates none of it intentionally — instead it's organized around the **subsystem boundaries inside the repo** and quotes `file_path:line_number` extensively so you can jump from a doc straight to the source.

## Status

The documentation set is split into 32 topics. Topics have varying coverage depth:

| Symbol | Meaning |
|---|---|
| ✓ | All planned files present |
| ◐ | Some files present; topic partial |
| ◔ | One or two files (overview only) |
| · | (Reserved for future expansion) |

Topics marked ◐ have been deepened in a cross-reference pass against `dezverev/codex/engine-docs/`. The codex set is a complementary, more architecture-oriented documentation pass; see [Cross-reference with the codex set](#cross-reference-with-the-codex-set) below.

## Table of Contents

### Foundations

- ◐ [01 — Engine & Scene](01-engine-and-scene/README.md) — Engine, ThinEngine, NullEngine, WebGPUEngine, Scene, Node, AssetContainer
- ✓ [02 — Math](02-math/README.md) — Vector / Matrix / Quaternion / Color / Curve3, performance pools
- ✓ [03 — Cameras](03-cameras/README.md) — ArcRotate, Free, Universal, Follow, stereo, XR, multi-camera setups
- ✓ [04 — Lights & Shadows](04-lights-and-shadows/README.md) — Directional / Point / Spot / Hemispheric / Rect-Area / IES, ShadowGenerator, CascadedShadowGenerator
- ◐ [05 — Meshes & Geometry](05-meshes-and-geometry/README.md) — TransformNode → Mesh, builders, instancing, vertex buffers, LOD
- ◐ [06 — Materials (core)](06-materials-core/README.md) — StandardMaterial, PBRMaterial, NodeMaterial, sub-block configurations
- ◐ [07 — Textures](07-textures/README.md) — sampling, RTT, dynamic, video, cube/IBL, formats
- ✓ [08 — Animations](08-animations/README.md) — Animation, AnimationGroup, easing, blending, IK/look controllers, retargeting

### Interactive & runtime systems

- ◐ [09 — Particle systems](09-particles/README.md) — CPU / GPU / Solid / PointsCloud + `NodeParticleSystemSet` (graph-authored, visual editor, full block catalog)
- ✓ [10 — Physics](10-physics/README.md) — V2 (Havok) + V1 (Cannon/Ammo/Oimo), bodies, shapes, constraints, raycast
- ✓ [11 — Audio](11-audio/README.md) — AudioV2 + legacy: engine, sounds, spatial, buses, analyzer
- ◐ [12 — XR (WebXR/AR/VR)](12-xr/README.md) — default experience, session manager, input, features
- ◐ [13 — GUI](13-gui/README.md) — 2D fundamentals + controls + layout containers; 3D GUI (`GUI3DManager`, holographic / touch / panel controls, MRDL materials); diegetic GUI-on-mesh patterns
- ✓ [14 — Sprites](14-sprites/README.md) — SpriteManager, SpritePackedManager, SpriteMap, animation, picking
- ◐ [15 — Post-Processes](15-post-processes/README.md) — base class, built-in PPs (more to come)
- ◐ [16 — Frame Graph](16-frame-graph/README.md) — concepts, texture manager (more to come)

### Rendering, IO & tooling

- ◐ [17 — Rendering & Layers](17-rendering-and-layers/README.md) — rendering manager, edges, outlines, depth/prepass
- ✓ [18 — Probes & Helpers](18-probes-and-helpers/README.md) — ReflectionProbe, PhotoDome, VideoDome, EnvironmentHelper, default scene helpers
- ✓ [19 — Loaders & Serializers](19-loaders-and-serializers/README.md) — SceneLoader, glTF/OBJ/STL/SPLAT/BVH plugin model; `WebRequest` customization (headers, modifiers, CDN bypass); Draco/KTX2/meshopt setup; AssetsManager; glTF/STL/USDZ/3MF/OBJ/BVH exporters
- ◐ [20 — Inspector & Debug](20-inspector-and-debug/README.md) — Inspector v2 + viewers (skeleton, physics, light frustum) partial
- ◐ [21 — Behaviors / Gizmos / Actions](21-behaviors-gizmos-actions/README.md) — behaviors covered; gizmos & actions partial
- ◔ [22 — Procedural & Smart Filters](22-procedural-and-smart-filters/README.md) — overview + procedural texture only
- ◐ [23 — Collisions / Picking / Culling](23-collisions-picking-culling/README.md) — built-in ellipsoid collisions, CPU + GPU picking (full), ray & RayHelper, frustum culling + 4 strategies, octrees (scene + per-mesh submesh), pointer events
- ◐ [24 — Input devices](24-input/README.md) — three input layers (DOM → DeviceSourceManager → scene observables), keyboard events, GamepadManager with Xbox/DualShock/DualSense classes

### Specialized subsystems

- ◐ [25 — Terrain](25-terrain/README.md) — ground builders & GroundMesh; splatting/dynamic terrain partial (see also `32-materials-library/terrain.md`)
- ✓ [26 — Networking & Multiplayer](26-networking-and-multiplayer/README.md) — what Babylon ships for networked scenarios + recommended patterns. Includes serialization, snapshot/delta, tick loop, interpolation, physics + networking, asset streaming, offline cache, WebRTC/WS patterns, gotchas.
- ◐ [27 — Navigation & NavMesh](27-navigation/README.md) — setup + navmesh creation; crowd/obstacles/debug partial
- ✓ [28 — Skeletons, Bones & Morph](28-skeletons-and-morph/README.md) — Skeleton, Bone, MorphTargetManager, MorphTarget, vertex skinning, IK/look controllers
- ✓ [29 — Performance & Instrumentation](29-performance/README.md) — EngineInstrumentation, SceneInstrumentation, perf collector, hardware scaling, material/mesh tuning, profiling recipes
- ✓ [30 — Flow Graph & Smart Assets](30-flow-graph-and-smart-assets/README.md) — Flow Graph coordinator/graph/blocks/built-in catalog + Smart Assets registry
- ✓ [31 — Compute & Shaders](31-compute-and-shaders/README.md) — Effect & ShaderStore, ComputeShader (WebGPU), StorageBuffer, GLSL↔WGSL practical differences
- ✓ [32 — Materials Library](32-materials-library/README.md) — Water, Fire, Grid, Terrain, Sky, Custom/PBRCustom, plus Cell/Fur/Gradient/Lava/Mix/Normal/ShadowOnly/Simple/TriPlanar overview

### Tools, editors & distribution

- ✓ [33 — Tools & Editors](33-tools-and-editors/README.md) — `packages/tools/`: NME / NGE / NPE / NRGE / GUI / FGE / Smart Filters editors, Viewer / Sandbox / Playground hosts, KTX2 decoder, snippet loader, reflector, accessibility renderer, ESLint plugin, test infrastructure (vitest / playwright / memlab)
- ✓ [34 — Publishing & Distribution](34-publishing-and-distribution/README.md) — `packages/public/`: ES6 (`@babylonjs/*`) and UMD (`babylonjs-*`) publish pipelines, shared rollup/vite build helpers, `create-babylonjs` CLI scaffolder, `babylonjs-gltf2interface` types package

### Appendices

- ✓ [99 — Appendices](99-appendices/README.md)
  - [glossary.md](99-appendices/glossary.md) — every term with a source-file pointer
  - [source-index.md](99-appendices/source-index.md) — lookup table: concept → in-tree file path
  - [package-map.md](99-appendices/package-map.md) — tour of `packages/dev/` and how the monorepo is organized

## How this is organized

Each topic folder is self-contained. Inside, you'll find:

- A `README.md` with the topic's overview and a mental model
- One file per major class or concept
- Often a `gotchas.md` capturing footguns

Source references throughout use the `file_path:line_number` format. In a code editor that supports it (VS Code, JetBrains), you can `Ctrl-click` / `Cmd-click` the reference to jump.

## Starting points by use case

| You want to... | Start here |
|---|---|
| Build a 3D scene from scratch | [00-getting-started.md](00-getting-started.md) then `01-engine-and-scene`, `03-cameras`, `05-meshes`, `06-materials-core` |
| Load a glTF model | `19-loaders-and-serializers`, `05-meshes`, `08-animations`, `28-skeletons-and-morph` |
| Add physics | `10-physics` |
| Add multiplayer | `26-networking-and-multiplayer` (THE chapter for this) |
| Add VR / AR | `12-xr` |
| Visualize terrain | `25-terrain` + `32-materials-library/terrain.md` |
| Add particle effects | `09-particles` |
| Add post-fx | `15-post-processes` |
| Build a UI overlay | `13-gui` |
| Author shaders | `31-compute-and-shaders` |
| Optimize a slow scene | `29-performance` |
| Add visual scripting | `30-flow-graph-and-smart-assets` |
| Get fancy materials (water/fire/grid) | `32-materials-library` |

## Notes on coverage

Topics marked ◐ or ◔ had their initial subagent run out of token budget partway through. The most-used topics in each category are covered, with the remaining files listed by reference. Each topic's README enumerates what's covered vs missing. The Networking, Performance, Skeletons, Flow Graph, Compute/Shaders, and Materials Library topics were filled in afterward in the main session.

For anything not covered, the source is at `packages/dev/core/src/` and is generally well-commented.

## Cross-reference with the codex set

A parallel documentation set exists at `dezverev/codex/engine-docs/`. It's organized by thematic groupings (architecture / rendering / materials / worlds / effects / simulation / io / interaction / operations / appendices / deep-dives) rather than by 32 numbered topics like this set. The codex docs are more architecture-oriented and shorter; this set is more class-by-class and longer.

Pages that map between the two sets:

| This set (`dezverev/claude/docs/`) | Codex (`dezverev/codex/engine-docs/`) |
|---|---|
| `01-engine-and-scene/` | `architecture/engine-scene-lifecycle.md` |
| `02-math/`, `05-meshes-and-geometry/`, `25-terrain/` | `worlds/terrain-meshes-geometry.md` |
| `04-lights-and-shadows/`, `09-particles/`, `14-sprites/`, `15-post-processes/`, `17-rendering-and-layers/` | `effects/lighting-shadows-gi.md`, `effects/particles-sprites-layers-postprocesses.md` |
| `06-materials-core/`, `07-textures/`, `31-compute-and-shaders/` | `materials/materials-textures-shaders.md` |
| `32-materials-library/` + `06-materials-core/node-material.md` | `materials/material-libraries-node-material.md` |
| `08-animations/`, `10-physics/`, `27-navigation/`, `28-skeletons-and-morph/` | `simulation/animation-physics-navigation.md` |
| `21-behaviors-gizmos-actions/`, `30-flow-graph-and-smart-assets/` | `simulation/actions-behaviors-flowgraph.md` |
| `19-loaders-and-serializers/`, `26-networking-and-multiplayer/offline-and-caching.md` | `io/assets-loaders-serialization-offline.md` |
| `26-networking-and-multiplayer/` | `io/networking-integration-patterns.md` |
| `03-cameras/`, `11-audio/`, `12-xr/`, `13-gui/`, `24-input/` | `interaction/input-cameras-gui-xr-audio.md` |
| `20-inspector-and-debug/`, `29-performance/` | `interaction/inspector-debugging-tools.md`, `operations/repo-build-test-debug-performance.md` |
| `16-frame-graph/`, `01-engine-and-scene/webgpu-vs-webgl.md` | `rendering/webgl-webgpu-framegraph.md` |
| `17-rendering-and-layers/`, `15-post-processes/` | `rendering/rendering-pipeline.md` |
| `99-appendices/` | `appendices/` (glossary, source-index, senior-sde-review-checklists) |
| (no equivalent) | `operations/contribution-map.md`, `operations/repo-build-test-debug-performance.md`, `appendices/senior-sde-review-checklists.md` |
| (no equivalent) | `deep-dives/*-source-tracing.md` — nine deep-dives focused on senior SDE onboarding / code review |
| `09-particles/node-particle-system.md` | `dezverev/codex/node-particle-editor-docs/` — separate codex doc set covering the Node Particle Editor (5 files: architecture-and-lifecycle, authoring-graph-model, block-catalog, serialization-and-validation, codex-generation-playbook). My single page summarizes the runtime API + full block catalog; the codex set goes deeper on editor internals and on how to generate graphs programmatically (e.g. for AI-driven particle authoring). |

**When to pick which**:

- Want a quick orientation across a thematic area? Read the codex page.
- Want a class-by-class deep dive on a specific subsystem? Read this set.
- Want "what file does X live in?" → use `99-appendices/source-index.md` (this set) or `appendices/source-index.md` (codex).
- Want a senior-engineer code-review checklist for this area? Use the codex `appendices/senior-sde-review-checklists.md` and the matching `deep-dives/*-source-tracing.md`.

The two sets aren't identical and weren't designed to be — they're complementary. The codex set was a single-author architectural pass; this set was a 32-topic parallel-agent buildout with handwritten gap-fills. Both reference the same source files.
