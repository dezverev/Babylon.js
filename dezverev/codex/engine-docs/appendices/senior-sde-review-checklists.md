# Senior SDE Review Checklists

## Table of Contents

1. [Purpose](#purpose)
2. [Universal Engine Change Checklist](#universal-engine-change-checklist)
3. [Runtime and Lifecycle](#runtime-and-lifecycle)
4. [Rendering](#rendering)
5. [Materials and Shaders](#materials-and-shaders)
6. [Geometry, Terrain, and Spatial Systems](#geometry-terrain-and-spatial-systems)
7. [Particles, Effects, and Lighting](#particles-effects-and-lighting)
8. [Simulation](#simulation)
9. [IO, Assets, and Networking](#io-assets-and-networking)
10. [Interaction, XR, GUI, and Audio](#interaction-xr-gui-and-audio)
11. [Performance and Debugging](#performance-and-debugging)

## Purpose

This appendix turns the deep dives into review prompts. Use it before approving non-trivial engine work, especially changes that touch shared lifecycle, rendering, shader generation, scene graph ownership, asset loading, or frame-time hot paths.

## Universal Engine Change Checklist

- Does the change belong in core, an optional package, a tool package, or app-level code?
- Does it preserve existing public API behavior and legacy compatibility shims?
- Does it work across WebGL/WebGPU/native boundaries where relevant?
- Are disposal, observer removal, request abort, and GPU resource release handled?
- Are async callbacks safe if the scene/engine/object is disposed before completion?
- Does the change create global mutable state? If yes, is it isolated and documented?
- Does it add per-frame allocations?
- Are tests or repros scoped to the touched subsystem?
- Does the change require shader/asset generation?
- Does the inspector need runtime metadata or a property grid update?

## Runtime and Lifecycle

- Is ownership clear between `Engine`, `Scene`, `Node`, `TransformNode`, `Mesh`, material, texture, and component?
- Does the code run in the correct lifecycle phase?
- Are scene observables used as contracts rather than incidental event buses?
- Are observers removed on dispose?
- Are active requests and async tasks removed from tracking lists?
- Does multi-scene behavior remain valid?
- Does the change assume `EngineStore.LastCreatedScene` when a scene should be explicit?

## Rendering

- Does the change affect active mesh selection, render target rendering, rendering groups, or postprocess ordering?
- Does it respect alpha/blending/depth/stencil behavior?
- Does it work under both WebGL and WebGPU abstractions?
- Are WebGPU-specific concepts isolated behind backend code?
- Does shader/effect compilation happen at a safe time?
- Are uniform buffers and bind/update paths consistent?
- Does it interact with prepass, geometry buffer, frame graph, or snapshot rendering?
- Are new render passes measurable and debuggable?

## Materials and Shaders

- Are material defines deterministic and cache-friendly?
- Does readiness account for textures, effects, fallback paths, and feature flags?
- Are GLSL and WGSL paths both considered?
- Are shader includes added consistently?
- Are texture channels documented and compatible with loaders such as glTF?
- Does transparency require render-order or depth changes?
- Are material plugin flags isolated from unrelated materials?
- Does cloning/serialization/disposal include new state?

## Geometry, Terrain, and Spatial Systems

- Is vertex/index/buffer ownership clear?
- Are geometry updates dynamic only when needed?
- Are bounding info and world matrices invalidated when geometry/transforms change?
- Are instances and thin instances handled separately where needed?
- Does terrain generation avoid per-frame rebuilds?
- Does picking/collision behavior match mesh flags and predicates?
- Are octree/culling assumptions still valid?
- Does the change scale to large worlds or geospatial cameras?

## Particles, Effects, and Lighting

- Is the CPU/GPU split explicit?
- If this is a node particle change, is it clear whether the change is runtime graph API, editor UI, or both?
- Does particle update allocate per particle or per frame?
- Are GPU particle paths and fallback paths considered?
- Are emitters and gradients evaluated in the expected space/time?
- For node particles, does `NodeParticleSystemSet.buildAsync(scene)` validate the graph and does serialization round-trip through `parseSerializedObject`?
- For node particles, are palette entries, property panels, display managers, and type-ledger adapters updated when a user-facing block changes?
- Do shadow changes multiply render passes unexpectedly?
- Are reflection probes and render targets disposed?
- Does a postprocess require depth, normals, motion vectors, prepass, or geometry buffer?
- Is light count or clustered/area/IES behavior affected?

## Simulation

- Does animation timing use the right delta source?
- Are animation groups coordinated across target lifetimes?
- Are skeleton/bone/morph matrices and dirty flags updated correctly?
- Does physics code target v1, v2, or both?
- Is plugin-specific behavior kept behind plugin contracts?
- Are bodies/shapes/constraints disposed with their scene objects?
- Are navigation plugin assumptions optional and explicit?
- Do actions, behaviors, and flow graphs clean up observers and targets?

## IO, Assets, and Networking

- Is the loader plugin boundary respected?
- Are module-level loader APIs and legacy `SceneLoader` methods compatible?
- Are request headers/modifiers applied intentionally?
- Are active requests removed on success, error, and abort?
- Is `AssetContainer` used for staged loads or streaming worlds?
- Are generated Babylon IDs avoided as authoritative network IDs?
- Does app-level networking send compact domain state instead of serialized scene graphs?
- Are asset version/hash/cache invalidation rules clear?

## Interaction, XR, GUI, and Audio

- Is input capture separated from gameplay policy?
- Are camera input changes implemented as plugins where possible?
- Is picking cost bounded?
- Does GUI code avoid unnecessary dynamic texture invalidation?
- Does XR code handle unsupported features and session failure?
- Are XR attach/detach/dispose paths symmetric?
- Does audio respect browser unlock/autoplay and scene disposal?
- Are V1 and V2 audio concepts kept separate?

## Performance and Debugging

- Which counter or instrumentation proves the performance claim?
- Was the measurement taken with inspector/debug UI closed when appropriate?
- Is the bottleneck CPU scene work, GPU draw/pass cost, shader compile, asset upload, or GC?
- Does the change add observers to hot frame paths?
- Does it create new render targets, passes, materials, or effects?
- Does it add texture uploads during interaction?
- Can the feature be disabled or isolated for debugging?
- Does the performance viewer or inspector need a new collection strategy?
