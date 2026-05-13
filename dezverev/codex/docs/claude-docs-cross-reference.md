# Claude Docs Cross-Reference

## Purpose

This page maps `dezverev/claude/docs` to the Codex-authored documentation in `dezverev/codex`. The Claude set is broader and more class-by-class; the Codex set is shorter, source-oriented, and split across:

- `dezverev/codex/docs`: quick Codex bridge notes and package-tools notes.
- `dezverev/codex/engine-docs`: engine subsystem architecture and source tracing.
- `dezverev/codex/node-particle-editor-docs`: focused Node Particle Editor authoring notes.

The practical rule is: use `codex/docs` for orientation, then jump to `engine-docs` or Claude's deeper topic pages when a task needs class-level detail.

## Coverage Map

| Claude topic | Primary Codex coverage | Gap filled in `codex/docs` |
| --- | --- | --- |
| `00-getting-started.md` | Partial via `engine-docs` source maps | [Foundations Overview](./foundations-overview.md) |
| `01-engine-and-scene/` | `../engine-docs/architecture/engine-scene-lifecycle.md`, `../engine-docs/architecture/package-map.md` | [Foundations Overview](./foundations-overview.md) |
| `02-math/` | Thin coverage in subsystem pages | [Foundations Overview](./foundations-overview.md) |
| `03-cameras/` | `../engine-docs/interaction/input-cameras-gui-xr-audio.md` | [Foundations Overview](./foundations-overview.md) |
| `04-lights-and-shadows/` | `../engine-docs/effects/lighting-shadows-gi.md` | [Foundations Overview](./foundations-overview.md) |
| `05-meshes-and-geometry/` | `../engine-docs/worlds/terrain-meshes-geometry.md` | [Foundations Overview](./foundations-overview.md) |
| `06-materials-core/`, `07-textures/` | `../engine-docs/materials/materials-textures-shaders.md` | [Foundations Overview](./foundations-overview.md) |
| `08-animations/` | `../engine-docs/simulation/animation-physics-navigation.md` | [Foundations Overview](./foundations-overview.md) |
| `09-particles/` | `../engine-docs/effects/particles-sprites-layers-postprocesses.md`, `../node-particle-editor-docs/README.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `10-physics/`, `27-navigation/`, `28-skeletons-and-morph/` | `../engine-docs/simulation/animation-physics-navigation.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `11-audio/`, `12-xr/`, `13-gui/`, `24-input/` | `../engine-docs/interaction/input-cameras-gui-xr-audio.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `14-sprites/`, `15-post-processes/`, `17-rendering-and-layers/` | `../engine-docs/effects/particles-sprites-layers-postprocesses.md`, `../engine-docs/rendering/rendering-pipeline.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `16-frame-graph/` | `../engine-docs/rendering/webgl-webgpu-framegraph.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `18-probes-and-helpers/` | Partial in effects/worlds/rendering docs | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `19-loaders-and-serializers/` | `../engine-docs/io/assets-loaders-serialization-offline.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `20-inspector-and-debug/` | `../engine-docs/interaction/inspector-debugging-tools.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `21-behaviors-gizmos-actions/`, `30-flow-graph-and-smart-assets/` | `../engine-docs/simulation/actions-behaviors-flowgraph.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `22-procedural-and-smart-filters/` | Partial in materials/tooling docs | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `23-collisions-picking-culling/` | `../engine-docs/worlds/culling-picking-collisions.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `25-terrain/` | `../engine-docs/worlds/terrain-meshes-geometry.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `26-networking-and-multiplayer/` | `../engine-docs/io/networking-integration-patterns.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `29-performance/` | `../engine-docs/operations/repo-build-test-debug-performance.md`, `../engine-docs/deep-dives/debugging-performance-source-tracing.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `31-compute-and-shaders/` | Partial in materials/rendering docs | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `32-materials-library/` | `../engine-docs/materials/material-libraries-node-material.md` | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) |
| `33-tools-and-editors/` | Existing package tools docs | [Packages Tools Claude Additions](./packages-tools-claude-additions.md) |
| `34-publishing-and-distribution/` | Partial in package map and tools docs | [Public Packages And Distribution](./public-packages-and-distribution.md) |
| `99-appendices/` | `../engine-docs/appendices/*`, `../engine-docs/architecture/package-map.md` | This map plus runtime notes |

## Practical Reading Paths

| Need | Start here | Then read |
| --- | --- | --- |
| First local Babylon scene | [Foundations Overview](./foundations-overview.md) | `../../claude/docs/00-getting-started.md` |
| Source-level runtime change | `../engine-docs/README.md` | Matching `../engine-docs/deep-dives/*` page |
| Tool/editor change | [Packages Tools Overview](./packages-tools-overview.md) | [Packages Tools Claude Additions](./packages-tools-claude-additions.md) |
| Publish/package wrapper change | [Public Packages And Distribution](./public-packages-and-distribution.md) | `../../claude/docs/34-publishing-and-distribution/README.md` |
| Runtime topic not in package-tools notes | [Runtime Systems Gap Notes](./runtime-systems-gap-notes.md) | Matching Claude numbered folder |

## Notes From The Cross-Reference

- `codex/docs` used to describe only `packages/tools`; runtime topics were available only through `engine-docs`.
- Claude's docs often contain operational API guidance that is intentionally more user-facing than the Codex engine docs.
- The new Codex bridge notes keep the operational guidance but avoid copying the class-by-class Claude pages.
- Claude uses public package names such as `@babylonjs/node-editor`; the Codex package-tools notes also show source workspace names such as `@tools/node-editor`. Treat those as different layers, not contradictions.
- Claude's public UMD package notes reference `packages/public/umd/*/config.json`; the Codex warning about missing `./config.json` applies to `packages/tools/*` package scripts.
