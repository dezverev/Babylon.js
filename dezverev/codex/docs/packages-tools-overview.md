# Packages Tools Overview

## Table Of Contents

1. [Purpose](#purpose)
2. [Package Families](#package-families)
3. [Package Map](#package-map)
4. [Build And Packaging Shape](#build-and-packaging-shape)
5. [Local Hosts And Ports](#local-hosts-and-ports)
6. [Cross-Package Wiring](#cross-package-wiring)
7. [Common Gotchas](#common-gotchas)

## Purpose

`packages/tools` is the working area for Babylon.js development tools rather than the core runtime itself. It contains visual editors, local browser apps, test harnesses, a local CDN-style server, loader utilities, and small support services.

The main implementation rule is to treat these packages as repo-local tools with their own build contracts. Some are publishable through `packages/public/@babylonjs/*`; others are only private infrastructure.

## Package Families

- Graph and visual editors: `nodeEditor`, `guiEditor`, `nodeGeometryEditor`, `nodeParticleEditor`, `nodeRenderGraphEditor`, `flowGraphEditor`, `smartFiltersEditorControl`, `smartFiltersEditor`, `vsm`.
- Hosted/demo apps: `playground`, `sandbox`, `devHost`, `viewer-configurator`.
- Local server and support services: `babylonServer`, `reflector`, `smartFiltersDebugger`.
- Runtime helper libraries: `accessibility`, `ktx2Decoder`, `snippetLoader`, `viewer`.
- Test infrastructure: `tests`, `testsMemoryLeaks`, `testTools`.
- Repo lint tooling: `eslintBabylonPlugin`.

## Package Map

| Directory | Workspace package | Main role |
| --- | --- | --- |
| `accessibility` | `@tools/accessibility` | HTML twin renderer for screen reader and keyboard access to scenes and GUI controls. |
| `babylonServer` | `@tools/babylon-server` | Local CDN, declaration host, UMD bundle server, and simple scene host. |
| `devHost` | `@tools/dev-host` | Small Vite app for focused ES module runtime scenarios such as lottie and test scenes. |
| `eslintBabylonPlugin` | `eslint-plugin-babylonjs` | Custom ESLint rules for docs, imports, and build-safety checks. |
| `flowGraphEditor` | `@tools/flow-graph-editor` | Visual builder/debugger for `core/FlowGraph` and glTF interactivity workflows. |
| `guiEditor` | `@tools/gui-editor` | Visual editor for Babylon GUI `AdvancedDynamicTexture` and 2D controls. |
| `ktx2Decoder` | `@tools/ktx2decoder` | KTX2 decoder/transcoder source for the public KTX2 package and UMD bundle. |
| `nodeEditor` | `@tools/node-editor` | Node Material Editor for `NodeMaterial` graphs. |
| `nodeGeometryEditor` | `@tools/node-geometry-editor` | Editor for procedural `NodeGeometry` graphs. |
| `nodeParticleEditor` | `@tools/node-particle-editor` | Editor for `NodeParticleSystemSet` graphs. |
| `nodeRenderGraphEditor` | `@tools/node-render-graph-editor` | Editor for `NodeRenderGraph`, frame graph passes, textures, layers, and post-processes. |
| `playground` | `@tools/playground` | Full Playground app with Monaco, snippet save/load, engine switching, and rendering. |
| `reflector` | `@tools/reflector` | Two-client WebSocket bridge used by Inspector and Sandbox reflector mode. |
| `sandbox` | `@tools/sandbox` | Model/scene viewer with drag/drop, URL load, PWA handling, environment controls, and inspector access. |
| `smartFiltersDebugger` | `@tools/smart-filters-debugger` | Local browser extension for inspecting page-exposed Smart Filters. |
| `smartFiltersEditor` | `@tools/smart-filters-editor` | Hosted Smart Filters editor application. |
| `smartFiltersEditorControl` | `@tools/smart-filters-editor-control` | Reusable React graph/editor control used by Smart Filters editor and debugger. |
| `snippetLoader` | `@tools/snippet-loader` | Load, parse, execute, and save Babylon snippet server payloads. |
| `tests` | `@tools/tests` | Vitest, Playwright, ES6 smoke, visualization, audio, performance, and bundle-size test harness. |
| `testsMemoryLeaks` | `@tools/memory-leak-tests` | Memlab-based memory leak runner and scenario catalog. |
| `testTools` | `@tools/test-tools` | Shared browser test utilities and performance comparison helpers. |
| `viewer` | `@tools/viewer` | Alpha source implementation for the new `@babylonjs/viewer`. |
| `viewer-configurator` | `@tools/viewer-configurator` | Modular UI for configuring viewer options and generating snippets. |
| `vsm` | `@tools/visual-state-manager` | Early Visual State Manager skeleton. |

## Build And Packaging Shape

The root scripts drive most broad builds:

- `npm run build:dev`: assets, source, and Babylon Server declaration build.
- `npm run build:source`: TypeScript build through `tsconfig.devpackages.json`.
- `npm run build:es6:tools`: ES module build for tool packages that ship publicly.
- `npm run build:umd:tools`: UMD build for editor and inspector packages.
- `npm run build:tools`: local build tools, custom ESLint plugin, and snippet loader.
- `npm run build:source:smart-filters`: smart filter assets plus the smart filter TypeScript build graph.

Most React editor packages follow this shape:

- `src/index.ts` re-exports the editor class.
- `src/<tool>.ts` contains the public `Show(...)` API.
- `src/legacy/legacy.ts` creates global browser compatibility symbols.
- `src/main.ts`, `index.html`, `public/index.js`, and `public/babylon.*.js` handle browser app bootstrap.
- `build` runs clean plus TypeScript compile, then asset processing through `postcompile`.
- `build:deployment` usually runs a Vite production build.

Public package wrappers live outside `packages/tools`:

- ES/public package wrappers: `packages/public/@babylonjs/*`
- UMD package wrappers: `packages/public/umd/*`
- UMD output served by Babylon Server: `packages/public/umd/<package>`

## Local Hosts And Ports

| Tool | Default port | Override |
| --- | ---: | --- |
| Babylon Server | `1337` | `CDN_PORT` |
| Playground | `1338` | `PLAYGROUND_PORT` |
| Dev Host | `1338` | `TOOLS_PORT` |
| Sandbox | `1339` | `SANDBOX_PORT` |
| Node Material Editor | `1340` | `NME_PORT` |
| GUI Editor | `1341` | `GUIEDITOR_PORT` |
| Viewer | `1342` | `VIEWER_PORT` |
| Visual State Manager | `1342` | `VSM_PORT` |
| Node Geometry Editor | `1343` | `NGE_PORT` |
| Node Render Graph Editor | `1344` | `NRGE_PORT` |
| Node Particle Editor | `1345` | `NPE_PORT` |
| Smart Filters Editor | `1346` | `SFE_PORT` |
| Flow Graph Editor | `1347` | `FGE_PORT` |
| Viewer Configurator | `3003` | `VIEWER_CONFIGURATOR_PORT` |
| Reflector | `1234` | npm `--port` config for non-SSL mode |

Two conflicts matter during local work:

- Playground and Dev Host both default to `1338`.
- Viewer and VSM both default to `1342`.

## Cross-Package Wiring

`tsconfig.json` defines source aliases for editor packages and helper packages, including:

- `node-editor/*`, `node-geometry-editor/*`, `node-render-graph-editor/*`, `node-particle-editor/*`
- `flow-graph-editor/*`, `gui-editor/*`, `accessibility/*`, `viewer/*`, `ktx2decoder/*`
- `@tools/snippet-loader`, `smart-filters-editor-control`

`tsconfig.build.json` maps comparable aliases to `dist`. This matters because some tools import other tool packages through their build output rather than raw source.

`tsconfig.devpackages.json` includes the classic tool packages and the KTX2 decoder in the broad dev build graph. `tsconfig.smartFilters.json` separately wires Smart Filters packages:

- `packages/dev/smartFilters`
- `packages/dev/smartFilterBlocks`
- `packages/tools/smartFiltersEditorControl`
- `packages/tools/smartFiltersDebugger`
- `packages/tools/smartFiltersEditor`

Browser tests are mostly root-driven:

- `vitest.config.mts` includes `packages/**/test/unit/**/*.test.{ts,tsx}`.
- `playwright.config.ts` uses projects from `packages/tools/tests/playwright.utils.ts`.
- `playwright.devhost.config.ts` starts `@tools/dev-host` automatically for dev-host tests.
- The main Playwright config does not automatically start `@tools/babylon-server`; visualization, interaction, performance, and viewer tests expect Babylon Server or `CDN_BASE_URL`.

## Common Gotchas

- Several package-level `build:declaration` scripts reference `./config.json`, but no `config.json` exists directly under any `packages/tools/*` directory in this checkout. Babylon Server has its own declaration config at `packages/tools/babylonServer/declarationConfigDev.json`.
- The graph/editor dev bootstrap intentionally uses dynamic import in `src/main.ts` so `window.BABYLON` exists before Vite-externalized imports evaluate.
- Babylon Server `serve` first runs declaration and UMD freshness checks; starting it can trigger builds.
- Many tool apps use Vite aliases or dist aliases for `core`, `gui`, `loaders`, `shared-ui-components`, `smart-filters`, or `viewer`. If a dev server resolves stale `dist`, rebuild the dependency package first.
- Docs and README files sometimes describe intended behavior rather than current source. For example, `accessibility` says it creates the host div after the canvas, while current `HTMLTwinRenderer.Render` creates the React root on the rendering canvas.

