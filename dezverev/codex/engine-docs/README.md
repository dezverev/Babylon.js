# Babylon.js Engine Docs

## Table of Contents

1. [Purpose](#purpose)
2. [How to Use This Set](#how-to-use-this-set)
3. [Generated Documentation Map](#generated-documentation-map)
4. [Senior Deep Dives](#senior-deep-dives)
5. [Primary Source Anchors](#primary-source-anchors)
6. [External Reference Anchors](#external-reference-anchors)
7. [Coverage Notes](#coverage-notes)

## Purpose

This documentation set is a source-oriented handbook for this Babylon.js fork. It is meant to explain how the engine is put together, where major systems live, what the runtime boundaries are, and how a developer should reason about extensions or fixes.

It is not a tutorial replacement for the public Babylon.js docs. The emphasis here is internal structure: packages, classes, lifecycle, extension points, tradeoffs, and the source paths that matter.

## How to Use This Set

Read `architecture/package-map.md` first to understand the package layout, then move to the subsystem that matches the work in front of you. Each page starts with its own table of contents and ends with source paths or operational notes where useful.

For a first pass through the engine, use the overview pages. For implementation or review work, use the senior deep dives; they trace source paths, hot paths, ownership, extension points, failure modes, and review checklists.

For debugging production behavior, prefer this order:

1. `architecture/engine-scene-lifecycle.md`
2. The subsystem overview page for the behavior.
3. The matching `deep-dives/*-source-tracing.md` page.
4. `deep-dives/debugging-performance-source-tracing.md`
5. `appendices/source-index.md`

For adding new engine behavior, start with the subsystem overview, read the matching deep dive, then use `appendices/senior-sde-review-checklists.md` before writing or reviewing code.

## Generated Documentation Map

### Architecture

- [Engine and Scene Lifecycle](architecture/engine-scene-lifecycle.md)
- [Package Map](architecture/package-map.md)

### Rendering

- [Rendering Pipeline](rendering/rendering-pipeline.md)
- [WebGL, WebGPU, and Frame Graph](rendering/webgl-webgpu-framegraph.md)

### Materials

- [Materials, Textures, and Shaders](materials/materials-textures-shaders.md)
- [Material Libraries and Node Material](materials/material-libraries-node-material.md)

### Worlds, Meshes, and Terrain

- [Terrain, Meshes, and Geometry](worlds/terrain-meshes-geometry.md)
- [Culling, Picking, and Collisions](worlds/culling-picking-collisions.md)

### Effects

- [Particles, Sprites, Layers, and Postprocesses](effects/particles-sprites-layers-postprocesses.md)
- [Lighting, Shadows, and Global Illumination](effects/lighting-shadows-gi.md)
- [Node Particle Editor and Graph Authoring Notes](../node-particle-editor-docs/README.md)

### Simulation

- [Animation, Physics, and Navigation](simulation/animation-physics-navigation.md)
- [Actions, Behaviors, and Flow Graph](simulation/actions-behaviors-flowgraph.md)

### IO, Assets, and Networking

- [Assets, Loaders, Serialization, and Offline Support](io/assets-loaders-serialization-offline.md)
- [Networking Integration Patterns](io/networking-integration-patterns.md)

### Interaction and Tools

- [Input, Cameras, GUI, XR, and Audio](interaction/input-cameras-gui-xr-audio.md)
- [Inspector and Debugging Tools](interaction/inspector-debugging-tools.md)

### Operations

- [Repository, Build, Test, Debug, and Performance](operations/repo-build-test-debug-performance.md)
- [Contribution Map](operations/contribution-map.md)

### Appendices

- [Source Index](appendices/source-index.md)
- [Glossary](appendices/glossary.md)
- [Senior SDE Review Checklists](appendices/senior-sde-review-checklists.md)

## Senior Deep Dives

These pages are intended for senior SDE onboarding, implementation planning, and code review. They go deeper than the subsystem overviews and are organized around source tracing rather than API usage.

- [Runtime Architecture Source Tracing](deep-dives/runtime-architecture-source-tracing.md)
- [Rendering Backends and Frame Graph Source Tracing](deep-dives/rendering-backends-framegraph-source-tracing.md)
- [Materials and Shaders Source Tracing](deep-dives/materials-shaders-source-tracing.md)
- [Geometry, Terrain, and Spatial Source Tracing](deep-dives/geometry-terrain-spatial-source-tracing.md)
- [Effects, Lighting, and Particles Source Tracing](deep-dives/effects-lighting-particles-source-tracing.md)
- [Simulation Systems Source Tracing](deep-dives/simulation-systems-source-tracing.md)
- [IO, Networking, and Asset Pipeline Source Tracing](deep-dives/io-networking-asset-pipeline-source-tracing.md)
- [Interaction, XR, GUI, and Audio Source Tracing](deep-dives/interaction-xr-gui-audio-source-tracing.md)
- [Debugging and Performance Source Tracing](deep-dives/debugging-performance-source-tracing.md)

## Primary Source Anchors

- Core runtime: `packages/dev/core/src`
- Engine implementations and platform abstraction: `packages/dev/core/src/Engines`
- Scene root: `packages/dev/core/src/scene.ts`
- Materials and shaders: `packages/dev/core/src/Materials`, `packages/dev/core/src/Shaders`, `packages/dev/core/src/ShadersWGSL`
- Node particle runtime and editor: `packages/dev/core/src/Particles/Node`, `packages/tools/nodeParticleEditor`
- Optional material package: `packages/dev/materials/src`
- Loaders package: `packages/dev/loaders/src`
- Serializers package: `packages/dev/serializers/src`
- GUI package: `packages/dev/gui/src`
- Inspector package: `packages/dev/inspector/src`
- Tooling and build scripts: `packages/dev/buildTools`, `scripts`, `package.json`, `nx.json`

## External Reference Anchors

- Upstream repository: https://github.com/BabylonJS/Babylon.js
- Public documentation entry point: https://doc.babylonjs.com/
- Feature/specification overview: https://www.babylonjs.com/specifications/
- Playground: https://playground.babylonjs.com/

## Coverage Notes

This set uses local source as the authority. Public Babylon.js docs are useful for user-facing examples and API-level explanations, while these pages focus on how the fork is organized internally.

Networking has its own page even though Babylon.js is not a multiplayer network engine. The page explains how HTTP asset loading, `WebRequest`, `SceneLoader`, streaming media, and app-level WebSocket/WebRTC state replication fit around the runtime.
