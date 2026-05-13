# Contribution Map

## Table of Contents

1. [Choosing the Right Package](#choosing-the-right-package)
2. [Core Feature Changes](#core-feature-changes)
3. [Rendering and Shader Changes](#rendering-and-shader-changes)
4. [Loader Changes](#loader-changes)
5. [Material Library Changes](#material-library-changes)
6. [GUI and Inspector Changes](#gui-and-inspector-changes)
7. [Tests and Validation](#tests-and-validation)
8. [Documentation and Examples](#documentation-and-examples)
9. [Source Paths](#source-paths)

## Choosing the Right Package

Use this rule of thumb:

- Runtime primitives used by many systems belong in `packages/dev/core`.
- Optional file formats belong in `packages/dev/loaders`.
- Optional material types belong in `packages/dev/materials`.
- Exporters belong in `packages/dev/serializers`.
- Optional postprocesses belong in `packages/dev/postProcesses`.
- GUI controls belong in `packages/dev/gui`.
- Debug UI belongs in `packages/dev/inspector` or `packages/dev/inspector-v2`.
- Build and code generation belongs in `packages/dev/buildTools` or `scripts`.

Avoid moving optional behavior into core unless the feature is a genuine engine primitive. Core package weight and dependency direction matter.

## Core Feature Changes

Core changes usually touch one or more of:

- `scene.ts`
- `Engines`
- `Meshes`
- `Materials`
- `Rendering`
- `Cameras`
- `Collisions`
- `Physics`
- `Particles`
- `Animations`
- `Misc`

Before adding a core API:

1. Check whether the feature can be an optional helper or plugin.
2. Identify disposal ownership.
3. Identify observables/events.
4. Confirm serialization behavior.
5. Confirm WebGL/WebGPU/native implications.
6. Add focused tests or playground-style repro coverage.

Public API changes need extra care because Babylon has a broad ecosystem and generated docs.

## Rendering and Shader Changes

Rendering changes often span TypeScript and shader code.

Check:

- `packages/dev/core/src/Engines`
- `packages/dev/core/src/Rendering`
- `packages/dev/core/src/FrameGraph`
- `packages/dev/core/src/Materials`
- `packages/dev/core/src/Shaders`
- `packages/dev/core/src/ShadersWGSL`
- `packages/dev/core/src/PostProcesses`

Questions to answer:

- Does this work on both WebGL and WebGPU?
- Does it require shader defines?
- Does it affect material readiness?
- Does it need UBO changes?
- Does it interact with prepass, geometry buffer, render targets, or frame graph?
- Does it change render order, transparency, depth, or stencil behavior?

Run shader/asset generation commands when shader sources change.

## Loader Changes

Loader changes belong under `packages/dev/loaders/src`.

For glTF, check:

- `glTF/glTFFileLoader.ts`
- `glTF/2.0/glTFLoader.ts`
- `glTF/2.0/glTFLoaderExtensionRegistry.ts`
- `glTF/2.0/Extensions`
- `glTF/2.0/*MaterialLoadingAdapter.ts`

Loader changes should preserve:

- Progress reporting.
- Abort behavior where possible.
- Extension registration boundaries.
- Plugin options.
- Direct-load behavior.
- Root URL handling.

Do not make loader packages required for core.

## Material Library Changes

Material library changes belong in `packages/dev/materials/src`.

Current material families include:

- `terrain`
- `water`
- `sky`
- `grid`
- `fire`
- `lava`
- `fur`
- `normal`
- `triPlanar`
- `shadowOnly`
- `gradient`
- `cell`
- `mix`
- `simple`
- `custom`

When adding or changing a material:

1. Check shader includes and generated shader files.
2. Keep defines explicit.
3. Validate texture channel conventions.
4. Confirm serialization and cloning behavior.
5. Check inspector support if editable properties should show up.

## GUI and Inspector Changes

GUI package changes should stay in `packages/dev/gui/src` unless they require core input/rendering changes.

Inspector changes should stay in:

- `packages/dev/inspector/src`
- `packages/dev/inspector-v2`
- `packages/dev/sharedUiComponents`

For new inspectable engine properties:

1. Add runtime property metadata if needed.
2. Add or update property grid controls.
3. Confirm property-change observable behavior.
4. Avoid making core depend directly on inspector UI.

## Tests and Validation

Use focused validation first:

- Unit tests: `npm run test`
- Package-specific tests where package scripts exist.
- Visualization tests for rendering differences.
- Interaction tests for input/camera/GUI behavior.
- Audio V2 tests for audio graph changes.
- Performance tests for frame-time changes.
- `test:docs` for generated API docs when public API shape changes.

For docs-only edits under `dezverev/codex`, verify file presence and link shape rather than running engine builds.

## Documentation and Examples

This generated docs set belongs under `dezverev/codex/engine-docs`.

Public-facing documentation belongs upstream in the official docs system, not in this fork-local internal handbook. If a feature change needs public docs, identify the official docs page or repository path separately.

Examples and playground snippets should be treated as behavioral contracts. When a source change alters a common example path, search the repo and public docs before assuming the example is obsolete.

## Source Paths

- `package.json`
- `nx.json`
- `contributing.md`
- `tsconfig.devpackages.json`
- `vitest.config.mts`
- `playwright.config.ts`
- `packages/dev/core/src`
- `packages/dev/loaders/src`
- `packages/dev/materials/src`
- `packages/dev/gui/src`
- `packages/dev/inspector/src`
- `packages/dev/buildTools`
- `scripts`
