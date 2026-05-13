# Repository, Build, Test, Debug, and Performance

## Table of Contents

1. [Workspace Shape](#workspace-shape)
2. [Package Families](#package-families)
3. [Build Commands](#build-commands)
4. [Assets and Shaders](#assets-and-shaders)
5. [Tests](#tests)
6. [Lint and Format](#lint-and-format)
7. [Local Development Hosts](#local-development-hosts)
8. [Performance Entry Points](#performance-entry-points)
9. [Operational Notes](#operational-notes)

## Workspace Shape

This fork is an npm workspace and Nx monorepo.

Top-level anchors:

- `package.json` defines workspace scripts and npm workspace packages.
- `nx.json` defines Nx task defaults and cacheable operations.
- `tsconfig.devpackages.json` builds dev package source.
- `tsconfig.smartFilters.json` covers smart filter packages.
- `eslint.config.mjs` defines lint policy.
- `vitest.config.mts` defines unit test projects.
- `playwright.config.ts` and related configs define visualization/integration/performance browser tests.

The `workspaces` entry is `packages/**/*`, so package-level `package.json` files under `packages` participate in npm workspace commands.

## Package Families

Primary source families:

- `packages/dev/core`: engine runtime and most public API.
- `packages/dev/gui`: Babylon GUI package.
- `packages/dev/loaders`: optional scene/model loaders.
- `packages/dev/materials`: optional material library.
- `packages/dev/postProcesses`: optional postprocess package.
- `packages/dev/proceduralTextures`: optional procedural textures.
- `packages/dev/serializers`: exporters and serializers.
- `packages/dev/inspector`, `packages/dev/inspector-v2`: debugging UI.
- `packages/dev/buildTools`: local build tooling.
- `packages/tools`: dev servers, test tools, editors, and support tools.
- `packages/public`: public distributable package shapes.

## Build Commands

Important root scripts from `package.json`:

- `build:dev`: assets, source, and Babylon server declaration build.
- `build:source`: TypeScript build through `tsconfig.devpackages.json`.
- `build:umd`: UMD libraries and tools through Nx.
- `build:es6`: ES module libraries and tools through Nx.
- `build:assets`: global asset preparation through build tools.
- `build:shaders`: shader build through build tools.
- `build:tools`: build local build tools and snippet loader.
- `clean`: clean all package targets and rebuild tools.

Use targeted package builds when possible. Full `build:es6` and `build:umd` can be expensive because they cover libraries and tool packages.

## Assets and Shaders

Shader and asset generation is first-class:

- `watch:shaders`
- `watch:assets`
- `build:assets`
- `build:assets:smart-filters`
- `build:shaders`

The engine contains GLSL and WGSL sources under:

- `packages/dev/core/src/Shaders`
- `packages/dev/core/src/ShadersWGSL`
- package-specific shader folders.

Generated shader artifacts are part of the build contract. When a rendering change touches shader includes or smart filter blocks, run the narrowest shader/asset command that covers the edited area.

## Tests

Important root scripts:

- `test`: `vitest run --project=unit`
- `test:unit`: builds smart-filter assets, then runs unit tests.
- `test:visualization`: Playwright visualization tests.
- `test:integration`: Playwright integration tests plus memory leak package tests.
- `test:memory-leaks`: memory leak tests package.
- `test:performance`: Playwright performance project.
- `test:interactions`: Playwright interaction project.
- `test:audioV2`: audio V2 browser tests.
- `test:graphTools`: graph tools browser tests.
- `test:docs`: typedoc generator script.
- `test:escheck`: package ES compatibility checks through Nx.

For docs-only edits in `dezverev/codex`, a repository build is not needed. For source edits, run focused tests first, then broaden based on the touched subsystem.

## Lint and Format

Root scripts:

- `lint`: alias for `lint:check`.
- `lint:check`: ESLint over package source.
- `lint:changed`: changed-file lint helper.
- `format:check`: Prettier check over package source.
- `format:fix`: Prettier write over package source.
- `precommit`: lint-staged.

Docs under `dezverev/codex` are not included in the package-source prettier/lint globs unless local rules change.

## Local Development Hosts

Root scripts:

- `start`: Nx watch/dev host server flow for root and Babylon server.
- `start:devhost`: serves `@tools/dev-host`.
- `watch:dev`: build-tools watch flow.
- `watch:source:dev`: TypeScript project watch.
- `test:visualization:ui`: Playwright UI for visualization tests.
- `test:visualization:devhost`: visualization tests using dev host config.

Use these when inspecting rendering behavior manually. For engine debugging, the dev host plus inspector is usually faster than repeatedly building packaged bundles.

## Performance Entry Points

Source areas:

- `packages/dev/core/src/Misc/perfCounter.ts`
- `packages/dev/core/src/Misc/performanceMonitor.ts`
- `packages/dev/core/src/Misc/PerformanceViewer`
- `packages/dev/core/src/Instrumentation`
- `packages/dev/core/src/Rendering`
- `packages/dev/core/src/Debug/debugLayer.ts`
- `packages/dev/gui/src/2D/adtInstrumentation.ts`

Runtime questions to isolate:

- Is the CPU spending time selecting active meshes?
- Is the GPU bound by draw calls, render targets, postprocesses, shadows, particles, or shader cost?
- Are dynamic textures or GUI controls updating too often?
- Are assets or shaders compiling during interactive frames?
- Are skeleton, morph target, or physics updates dominating the frame?

## Operational Notes

- Respect `AGENTS.md`: generated Codex docs belong under `dezverev/codex`.
- Avoid broad build commands for documentation-only changes.
- Prefer `rg` for source discovery.
- Use local source as the authority for this fork.
- When touching source, check package-level boundaries before adding imports across packages.
- Keep optional packages optional; do not accidentally make core depend on loaders/material libraries/tools.
