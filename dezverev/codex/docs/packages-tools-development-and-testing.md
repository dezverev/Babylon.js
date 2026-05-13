# Packages Tools Development And Testing

## Table Of Contents

1. [Fast Orientation](#fast-orientation)
2. [Build Commands](#build-commands)
3. [Serve Commands](#serve-commands)
4. [Test Commands](#test-commands)
5. [Editor Development Pattern](#editor-development-pattern)
6. [Smart Filters Development Pattern](#smart-filters-development-pattern)
7. [Viewer Development Pattern](#viewer-development-pattern)
8. [Known Source Mismatches](#known-source-mismatches)

## Fast Orientation

Start with the package's `package.json`, `src/index.ts`, and `vite.config.*` when present. For most tool packages, the source public surface is small and the heavy behavior is behind React components or helper modules.

Useful repo-level files:

- `package.json`: root build/test/serve scripts.
- `tsconfig.json`: source aliases.
- `tsconfig.build.json`: built-output aliases.
- `tsconfig.devpackages.json`: broad dev package build references.
- `tsconfig.smartFilters.json`: Smart Filters build references.
- `vitest.config.mts`: unit test project discovery.
- `playwright.config.ts`: Babylon Server-backed Playwright projects.
- `playwright.devhost.config.ts`: Dev Host-backed Playwright projects.

## Build Commands

Prefer narrow workspace commands when changing one package:

```sh
npm run build -w @tools/node-editor
npm run build -w @tools/flow-graph-editor
npm run build -w @tools/snippet-loader
npm run build -w @tools/test-tools
```

Use root commands when the dependency graph matters:

```sh
npm run build:source
npm run build:es6:tools
npm run build:umd:tools
npm run build:tools
npm run build:source:smart-filters
```

Important distinctions:

- `build:source` uses `tsconfig.devpackages.json`.
- `build:source:smart-filters` uses `tsconfig.smartFilters.json` plus Smart Filter shader/assets generation.
- `build:umd:tools` builds public UMD outputs for editor and inspector packages.
- `build:tools` builds local build tooling, the custom ESLint plugin, and the snippet loader.

## Serve Commands

Babylon Server is the local CDN-style host that many app/test flows expect:

```sh
npm run serve -w @tools/babylon-server
```

Useful Babylon Server variants:

```sh
npm run serve:live -w @tools/babylon-server
npm run serve:no-watch -w @tools/babylon-server
npm run watch:declaration:dev -w @tools/babylon-server
```

Main app hosts:

```sh
npm run serve -w @tools/playground
npm run serve -w @tools/sandbox
npm run serve -w @tools/dev-host
npm run serve -w @tools/smart-filters-editor
npm run start:web -w @tools/viewer
npm run serve -w @tools/viewer-configurator
```

Graph/editor hosts:

```sh
npm run serve -w @tools/node-editor
npm run serve -w @tools/gui-editor
npm run serve -w @tools/node-geometry-editor
npm run serve -w @tools/node-render-graph-editor
npm run serve -w @tools/node-particle-editor
npm run serve -w @tools/flow-graph-editor
npm run serve -w @tools/visual-state-manager
```

Port conflicts to remember:

- Playground and Dev Host both default to `1338`.
- Viewer and VSM both default to `1342`.

Override ports with the env vars listed in [Packages Tools Overview](./packages-tools-overview.md#local-hosts-and-ports).

## Test Commands

Unit tests:

```sh
npm run test
npm run test:unit
vitest run --project=unit packages/tools/flowGraphEditor/test/unit/variableUtils.test.ts
```

Playwright tests:

```sh
npm run test:visualization
npm run test:interactions
npm run test:performance
npm run test:graphTools
npm run test:audioV2
npm run test:visualization:devhost
```

Package-specific test scripts:

```sh
npm run test:e2e -w @tools/flow-graph-editor
npm run test:e2e:ui -w @tools/flow-graph-editor
npm run test -w @tools/smart-filters-editor-control
npm run test:unit -w @tools/memory-leak-tests
npm run test -w @tools/memory-leak-tests
npm run test:packages -w @tools/memory-leak-tests
```

Memory leak root scripts:

```sh
npm run test:memory-leaks
npm run test:memory-leaks:unit
npm run test:memory-leaks:all
npm run test:memory-leaks:packages
```

Test harness notes:

- `@tools/tests` contains the Playwright project definitions and many test files, but root scripts are the normal entrypoint.
- Main Playwright tests expect Babylon Server to be reachable at `localhost:1337` or `CDN_BASE_URL`.
- `playwright.devhost.config.ts` starts `@tools/dev-host` itself.
- `@tools/test-tools` helpers mutate browser globals such as `window.engine` and `window.scene`.
- Viewer has Playwright tests, but package `npm run test` is a stub failure. Use the root viewer Playwright project.

## Editor Development Pattern

The classic graph and visual editors share a pattern:

- Public API in `src/<editor>.ts`, usually `EditorName.Show(options)`.
- React root and global state are created by `Show`.
- Ledger registration happens before rendering: display managers, property managers, type ledger, and sometimes export data/default input registries.
- Save/load routes go through `serializationTools.ts` or custom load/save callbacks.
- Browser app bootstraps through `index.html`, `public/index.js`, `public/babylon.*.js`, and `src/main.ts`.
- Legacy globals are in `src/legacy/legacy.ts`.

When adding graph node support, check these areas before assuming one file is enough:

- block palette/category registration
- display manager
- property tab manager
- type ledger
- default input/port design
- export serialization
- preview/build behavior
- unit/e2e coverage

The Flow Graph Editor is more complex than the node editors because it handles coordinators, execution contexts, variables, snippet-backed scene preview, and glTF interactivity data.

## Smart Filters Development Pattern

The Smart Filters tools are wired by `tsconfig.smartFilters.json`, not only `tsconfig.devpackages.json`.

Typical source areas:

- Runtime: `packages/dev/smartFilters`
- Built-in blocks: `packages/dev/smartFilterBlocks`
- Reusable editor control: `packages/tools/smartFiltersEditorControl`
- Hosted app: `packages/tools/smartFiltersEditor`
- Local extension: `packages/tools/smartFiltersDebugger`

Useful commands:

```sh
npm run build:assets:smart-filters
npm run build:source:smart-filters
npm run watch:assets:smart-filters
npm run watch:source:smart-filters
npm run serve -w @tools/smart-filters-editor
npm run watch -w @tools/smart-filters-debugger
```

The editor control becomes structurally editable only when the host passes `rebuildRuntime`. Without it, the graph is effectively read-only for structure-changing operations.

## Viewer Development Pattern

`packages/tools/viewer` has three layers:

- `src/viewer.ts`: pure JS viewer layer.
- `src/viewerFactory.ts`: canvas binding layer.
- `src/viewerElement.ts`: web component layer.

Useful commands:

```sh
npm run start:web -w @tools/viewer
npm run analyze -w @tools/viewer
npm run import-chains -w @tools/viewer -- standardmaterial
npm run start:coverage -w @tools/viewer
```

`viewer-configurator` depends on built viewer output through a Vite alias, so build or watch viewer before debugging configurator behavior.

```sh
npm run build -w @tools/viewer
npm run serve -w @tools/viewer-configurator
```

## Known Source Mismatches

These are not necessarily bugs; they are source facts to verify before relying on package docs or scripts:

- Several package scripts reference `build:declaration` with `./config.json`, but no `packages/tools/*/config.json` files are present in this checkout. The affected packages are `guiEditor`, `nodeEditor`, `flowGraphEditor`, `ktx2Decoder`, `vsm`, `nodeGeometryEditor`, `nodeRenderGraphEditor`, `playground`, `nodeParticleEditor`, and `sandbox`.
- `accessibility` README says an accessibility host is generated after the canvas, while current `HTMLTwinRenderer.Render` creates a React root on `scene.getEngine().getRenderingCanvas()`.
- `babylonServer/src/sceneJs.js` imports generated `src/createScene.js` and `src/createEngine.js`; those files are generated by `scripts/generateScripts.js` rather than committed.
- `reflector` SSL mode expects certificate files and currently hardcodes listen port `1234` in source.
- `viewer-configurator` snippet generation and `viewerElement.ts` currently use different names for some environment/skybox attributes.

