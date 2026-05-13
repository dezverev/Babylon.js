# ES6 publish pipeline (`@babylonjs/*`)

## 1. Overview

The directory `packages/public/@babylonjs/` holds **24 publish hosts**, one per ES6 npm
package. Each subdirectory is a *thin* scaffold: only build configuration, license,
readme, and (for `core`) a `watcher.cjs`. The actual TypeScript source lives in
`packages/dev/<pkg>/src` or `packages/tools/<pkg>/src`. At build time, `tsc` (and/or
Rollup) compiles that source **into the host directory**, then `npm publish` ships the
host as the named npm package.

Layout of a host (canonical, `core/`):

| File | Role |
|---|---|
| `package.json` | npm metadata, build scripts, peer/dev deps |
| `config.tasks.json` | Pipeline of post-`tsc` tasks consumed by `build-tools -c run-tasks` |
| `watcher.cjs` | (core only) chokidar watcher rebuilding the package on source change |
| `tsconfig.build.json` | Compiler config that emits **into the host root** with `rootDir` pointed at `packages/dev/<pkg>/src` |
| `tsconfig.json` | Pass-through editor/IDE tsconfig (extends repo root) |
| `license.md` / `NOTICE.md` / `readme.md` | Shipped verbatim |
| `node.cmd` | One-line Windows shim: `@node.exe %*` (see `packages/public/@babylonjs/core/node.cmd:1`) |

The orchestrator is **Nx** (`nx.json:1-26`); Lerna is configured for releases
(`lerna.json:1-5`, `"version": "independent"`, allowed branches `master`, `preview`).
Repo-level scripts (`package.json:65-67`) drive `nx run-many` over the host projects.

There are three host *flavors*:

| Flavor | Build pipeline | Examples |
|---|---|---|
| **Thin TSC** | `tsc -b tsconfig.build.json` then `build-tools -c tp` + `add-js-to-es6` | `core`, `gui`, `loaders`, `materials`, `serializers`, `post-processes`, `procedural-textures`, `addons`, `ktx2decoder`, `shared-ui-components`, `lottie-player`, `smart-filters`, `smart-filters-blocks`, `test-tools` |
| **Rollup UMD** (legacy editor distros) | `rollup -c rollup.config.umd.mjs` (prod) + `build-tools -c pud` for `.d.ts` | `accessibility`, `inspector` (publishes as `@babylonjs/inspector-legacy`), `gui-editor`, `node-editor`, `node-geometry-editor`, `node-particle-editor`, `node-render-graph-editor` |
| **Rollup ESM library** | `rollup -c rollup.config.lib.mjs` + dts | `inspector-v2` (publishes as `@babylonjs/inspector`), `viewer` |

## 2. The publish-host anatomy (canonical example: `core/`)

### 2.1 `package.json`

- Name + version: `packages/public/@babylonjs/core/package.json:2-3`
- Entry points all point at `index.js`/`index.d.ts` at the package root, not under `dist/` (`packages/public/@babylonjs/core/package.json:4-6,36-37`) — i.e. `tsc` emits directly into the publish dir.
- `files` whitelist (`packages/public/@babylonjs/core/package.json:7-16`) includes compiled `.js`, `.d.ts`, `.map`, `.wasm`, `.license`, and the markdown files. Source is **not** shipped.
- Scripts (`packages/public/@babylonjs/core/package.json:17-23`):
  - `clean` — `rimraf` everything except cmd/md/json/build.json/tasks.json/cjs (i.e. everything except the scaffold).
  - `compile` — `tsc -b tsconfig.build.json && build-tools -c tp --outDir . --buildType es6 --basePackage @babylonjs/core --appendJS`. The `tp` (transform-paths) post-step rewrites import specifiers (e.g. `core/Misc/foo` → `@babylonjs/core/Misc/foo`) and appends `.js` to ESM imports.
  - `postcompile` — `build-tools -c run-tasks` (reads `config.tasks.json`).
  - `watch` — `node ./watcher.cjs`.
- `devDependencies` use **workspace `@dev/*`** packages (`packages/public/@babylonjs/core/package.json:24-27`) — the npm workspaces graph (root `package.json:55-57`) wires them to the in-repo source.
- `sideEffects` is a literal array (`packages/public/@babylonjs/core/package.json:38-41`): everything is side-effectful *except* `src/Maths/ThinMaths/**` — preserves tree-shaking for the math fast-paths.
- `"type": "module"` (`packages/public/@babylonjs/core/package.json:37`) — published as native ESM.

### 2.2 `config.tasks.json` — the post-compile task pipeline

This is the unique-per-package wiring file consumed by `build-tools -c run-tasks`
(implemented in `packages/dev/buildTools/src/index.ts:22-42`). The dispatcher reads
`config.tasks.json` and invokes each command with `args` pushed onto a shared
`externalArgs` array, then routes to the handler via the switch at
`packages/dev/buildTools/src/index.ts:44-107`.

`core/` task graph (`packages/public/@babylonjs/core/config.tasks.json:1-35`):

| Step | Command | Purpose |
|---|---|---|
| 1 | `declarations-es6` (`config.tasks.json:4-6`) | Run `declarationsEs6.ts` to splice ambient declarations from `packages/dev/core/src/LibDeclarations` and append `Engines/engine.d.ts` (`-atf`). `-cete` flag toggles concatenation. |
| 2 | `add-js-to-es6` (`config.tasks.json:7-9`) | Append `.js` to relative import specifiers in compiled JS. |
| 3 | `prepare-es6-build` (`config.tasks.json:10-13`) | Final ESM massaging; `-cf Engines/constants.js` likely flags the constants file for special handling (see `prepareEs6Build.ts`). |
| 4-8 | `cp` x5 (`config.tasks.json:14-33`) | Copy WASM / wasm-loader assets (`draco*.*`, `basisTranscoder/1`, `glslang`, `twgsl`, `meshopt*.*`) from `packages/tools/babylonServer/public/` into the published `assets/` subtree. |

Other thin hosts ship leaner `postcompile` chains (just `build-tools -c add-js-to-es6`,
e.g. `packages/public/@babylonjs/gui/package.json:18`). `ktx2decoder` inlines its WASM
copies into the `postcompile` script directly
(`packages/public/@babylonjs/ktx2decoder/package.json:20`).

**Nx integration.** The repo `nx.json` declares cacheable operations `build`, `test`,
`lint`, `package`, `prepare` (`nx.json:7`) and `dependsOn: ["^build"]` for the `build`
target (`nx.json:12-14`), i.e. each host implicitly builds its workspace dependencies
first. Hosts are not enumerated in `nx.json`; instead the root scripts
`build:es6:libs` and `build:es6:tools` (`package.json:66-67`) explicitly list the
target projects.

### 2.3 `watcher.cjs` (core only)

`packages/public/@babylonjs/core/watcher.cjs:1-51` — kept as CommonJS for older Node
compatibility (`watcher.cjs:9`).

- Watches `../../../dev/core/src/**/*.ts` via chokidar
  (`packages/public/@babylonjs/core/watcher.cjs:16-18`). **Does not** watch shaders
  directly; the comment notes that shader changes are picked up via the *dev* watcher
  (`watcher.cjs:6-8`).
- On any FS event, runs `npm run compile` via `exec`
  (`packages/public/@babylonjs/core/watcher.cjs:36-50`).
- Guards against re-entry with a `running` flag and a 1 Hz polling interval that
  reruns the compile if a change arrived while a build was already in flight
  (`packages/public/@babylonjs/core/watcher.cjs:20-34`).
- Logs to stdout/stderr only — no HMR, no incremental in-process reload. Each cycle
  is a full `npm run compile`, which is expensive
  (`packages/public/@babylonjs/core/watcher.cjs:5-7`).

No other `@babylonjs/*` host has a `watcher.cjs`; iteration on other packages relies
on the root `npm run watch:dev` / `watch:source:dev` scripts (`package.json:71,77-78`)
that drive `tsc -b -w` over `tsconfig.devpackages.json`.

### 2.4 `tsconfig.build.json` vs `tsconfig.json`

| File | Purpose |
|---|---|
| `tsconfig.build.json` (`packages/public/@babylonjs/core/tsconfig.build.json:1-21`) | Used by `npm run compile`. Extends repo `tsconfig.build.json` (`tsconfig.build.json:1-67`). Sets `outDir: "./"`, `rootDir: "../../../dev/core/src"`, `target: ES2020`, and `paths` aliases `core/*` → `../../../dev/core/src/*`, `@lts/core/*` → `../../../lts/core/src/*`. |
| `tsconfig.json` (`packages/public/@babylonjs/core/tsconfig.json:1-7`) | Editor/IDE config. Extends the repo `tsconfig.json` with an empty `compilerOptions` block — exists so IDEs treat the directory as a project root without overriding repo defaults. |

The split lets `npm run compile` opt into rebuild-specific options
(`importHelpers`, `declaration: true`, package-specific `paths`) while leaving the
default IDE experience identical to the repo-wide one.

### 2.5 License / NOTICE policy

- Every host ships `license.md` (Apache 2.0 verbatim,
  `packages/public/@babylonjs/core/license.md:1`).
- `NOTICE.md` is present **only** on hosts that vendor third-party binary assets:
  `core/` lists Draco 1.5.6, Basis transcoder, GLSLang 11.8.0, TWGSL, meshoptimizer
  (`packages/public/@babylonjs/core/NOTICE.md:1-25`); also present on `addons/` and
  `ktx2decoder/`. The `files` array opts NOTICE.md in only where it exists
  (e.g. `packages/public/@babylonjs/core/package.json:15`).
- `readme.md` is package-specific marketing/docs;
  `packages/public/@babylonjs/core/readme.md:1-108` shows install + canonical import
  examples.

## 3. Per-package table

| Host directory | npm name | Source (dev/tools) | Notable peerDependencies |
|---|---|---|---|
| `accessibility` | `@babylonjs/accessibility` (`accessibility/package.json:2`) | `@tools/accessibility` → `packages/tools/accessibility` (`accessibility/package.json:29`) | `@babylonjs/core ^9.0.0`, `@babylonjs/gui ^9.0.0`, `@types/react >=16.7.3` (`accessibility/package.json:20-25`) |
| `addons` | `@babylonjs/addons` (`addons/package.json:2`) | `@dev/addons` → `packages/dev/addons` (`addons/package.json:23`) | `@babylonjs/core ^9.0.0` (`addons/package.json:26-28`) |
| `core` | `@babylonjs/core` (`core/package.json:2`) | `@dev/core` → `packages/dev/core` (`core/package.json:26`) | *none declared* — `core` is the root of the dep graph |
| `gui` | `@babylonjs/gui` (`gui/package.json:2`) | `@dev/gui` → `packages/dev/gui` (`gui/package.json:23`) | `@babylonjs/core ^9.0.0` (`gui/package.json:25-27`) |
| `gui-editor` | `@babylonjs/gui-editor` (`gui-editor/package.json:2`) | `@tools/gui-editor` → `packages/tools/guiEditor` (`gui-editor/package.json:29`) | `@babylonjs/core ^9.0.0`, `@babylonjs/gui ^9.0.0`, react types (`gui-editor/package.json:20-25`) |
| `inspector` | `@babylonjs/inspector-legacy` (`inspector/package.json:2`) — **note the rename** | `@dev/inspector-legacy` → `packages/dev/inspector` (`inspector/package.json:45`) | `@babylonjs/{addons,core,gui,gui-editor,loaders,materials,serializers}` (range `^8.0.0 \|\| ^9.0.0`), react types (`inspector/package.json:26-36`) |
| `inspector-v2` | `@babylonjs/inspector` (`inspector-v2/package.json:2`) — the current Inspector | `@dev/inspector` → `packages/dev/inspector-v2` (`inspector-v2/package.json:52`) | All v9 `@babylonjs/*` peers, `@fluentui/react-components ^9.70.0`, react `>=16.14.0 <20.0.0`, `usehooks-ts` (`inspector-v2/package.json:34-49`) |
| `ktx2decoder` | `@babylonjs/ktx2decoder` (`ktx2decoder/package.json:2`) | `@tools/ktx2decoder` → `packages/tools/ktx2Decoder` (`ktx2decoder/package.json:25`) | `@babylonjs/core ^9.0.0` (`ktx2decoder/package.json:27-29`) |
| `loaders` | `@babylonjs/loaders` (`loaders/package.json:2`) | `@dev/loaders` → `packages/dev/loaders` (`loaders/package.json:23`) | `@babylonjs/core ^9.0.0`, `babylonjs-gltf2interface ^9.0.0` (`loaders/package.json:26-29`) |
| `lottiePlayer` | `@babylonjs/lottie-player` (`lottiePlayer/package.json:2`) | `@dev/core` (no dedicated dev pkg; tsconfig points at `packages/dev/lottiePlayer/src` per `lottiePlayer/tsconfig.build.json:6,14`) | `@babylonjs/core ^7.47.3 \|\| ^8.0.1 \|\| ^9.0.0` (`lottiePlayer/package.json:45-47`) |
| `materials` | `@babylonjs/materials` (`materials/package.json:2`) | `@dev/materials` → `packages/dev/materials` (`materials/package.json:23`) | `@babylonjs/core ^9.0.0` (`materials/package.json:25-27`) |
| `node-editor` | `@babylonjs/node-editor` (`node-editor/package.json:2`) | `@tools/node-editor` → `packages/tools/nodeEditor` (`node-editor/package.json:27`) | `@babylonjs/core ^9.0.0`, react types (`node-editor/package.json:20-24`) |
| `node-geometry-editor` | `@babylonjs/node-geometry-editor` (`node-geometry-editor/package.json:2`) | `@tools/node-geometry-editor` → `packages/tools/nodeGeometryEditor` (`node-geometry-editor/package.json:27`) | `@babylonjs/core ^9.0.0`, react types (`node-geometry-editor/package.json:20-24`) |
| `node-particle-editor` | `@babylonjs/node-particle-editor` (`node-particle-editor/package.json:2`) | `@tools/node-particle-editor` → `packages/tools/nodeParticleEditor` (`node-particle-editor/package.json:25`) | `@babylonjs/core ^9.0.0` only (`node-particle-editor/package.json:20-22`); react is dev-only (`node-particle-editor/package.json:26-29`) |
| `node-render-graph-editor` | `@babylonjs/node-render-graph-editor` (`node-render-graph-editor/package.json:2`) | `@tools/node-render-graph-editor` → `packages/tools/nodeRenderGraphEditor` (`node-render-graph-editor/package.json:27`) | `@babylonjs/core ^9.0.0`, react types (`node-render-graph-editor/package.json:20-24`) |
| `post-processes` | `@babylonjs/post-processes` (`post-processes/package.json:2`) | `@dev/post-processes` → `packages/dev/postProcesses` (`post-processes/package.json:23`) | `@babylonjs/core ^9.0.0` (`post-processes/package.json:25-27`) |
| `procedural-textures` | `@babylonjs/procedural-textures` (`procedural-textures/package.json:2`) | `@dev/procedural-textures` → `packages/dev/proceduralTextures` (`procedural-textures/package.json:23`) | `@babylonjs/core ^9.0.0` (`procedural-textures/package.json:25-27`) |
| `serializers` | `@babylonjs/serializers` (`serializers/package.json:2`) | `@dev/serializers` → `packages/dev/serializers` (`serializers/package.json:23`) | `@babylonjs/core ^9.0.0`, `babylonjs-gltf2interface ^9.0.0` (`serializers/package.json:26-29`) |
| `shared-ui-components` | `@babylonjs/shared-ui-components` (`shared-ui-components/package.json:2`) | `@dev/shared-ui-components` → `packages/dev/sharedUiComponents` (`shared-ui-components/package.json:25`) | `dagre`, `react`, `react-dnd`, `react-dom` etc. (`shared-ui-components/package.json:27-34`) |
| `smart-filters` | `@babylonjs/smart-filters` (`smart-filters/package.json:2`) | `@dev/smart-filters` → `packages/dev/smartFilters` (sources copied into the host via `copySrc`, `smart-filters/package.json:40`) | `@babylonjs/core ^7.47.3 \|\| ^8.0.1 \|\| ^9.0.0` (`smart-filters/package.json:50-52`) |
| `smart-filters-blocks` | `@babylonjs/smart-filters-blocks` (`smart-filters-blocks/package.json:2`) | `@dev/smart-filters` (sources of `packages/dev/smartFilterBlocks` copied via `copySrc`, `smart-filters-blocks/package.json:38`) | `@babylonjs/core ^7.47.3 \|\| ^8.0.1 \|\| ^9.0.0` (`smart-filters-blocks/package.json:47-49`); runtime dep `@babylonjs/smart-filters 9.6.2` (`smart-filters-blocks/package.json:50-52`) |
| `test-tools` | `@babylonjs/test-tools` (`test-tools/package.json:2`) — **`"private": true`** (`test-tools/package.json:3`) | self-contained — empty deps blocks (`test-tools/package.json:18-21`) | none |
| `ui-controls` | *not yet published* — only a `readme.md` in the host (host has no `package.json`); the related UMD package lives at `packages/public/umd/babylonjs-ui-controls/` | n/a | n/a |
| `viewer` | `@babylonjs/viewer` (`viewer/package.json:2`) | self-contained `src/` in `packages/tools/viewer` via Rollup config (`viewer/rollup.config.lib.mjs`) | `@babylonjs/core ^9.0.0`, `@babylonjs/loaders ^9.0.0` (`viewer/package.json:34-37`); runtime dep `lit ^3.2.0` (`viewer/package.json:31-33`) |

Two important rename relationships (the host directory name doesn't always match the
npm name):

| Directory | npm name |
|---|---|
| `inspector` | `@babylonjs/inspector-legacy` (`packages/public/@babylonjs/inspector/package.json:2`) |
| `inspector-v2` | `@babylonjs/inspector` (`packages/public/@babylonjs/inspector-v2/package.json:2`) |
| `lottiePlayer` | `@babylonjs/lottie-player` (`packages/public/@babylonjs/lottiePlayer/package.json:2`) |

## 4. How a publish actually happens

The release flow is driven from repo root by a small set of node scripts and Lerna:

1. **Bump versions.** `scripts/updateVersion.js` is the entry point.
   - Reads the current version from `packages/public/umd/babylonjs/package.json`
     (`scripts/versionUtils.js:22-28`) — the UMD `babylonjs` package is the version
     source of truth.
   - Reads `.build/config.json` to decide major/minor/revision
     (`scripts/updateVersion.js:10,175-184`).
   - Walks every `packages/public/**/package.json` and rewrites `version`,
     `dependencies`, and `devDependencies` for any name starting with `babylonjs`,
     `@babylonjs`, or `create-babylonjs` (`scripts/updateVersion.js:138-167`).
   - `updateDependencies` preserves existing semver modifiers (`^`, `~`) — if the
     current pin uses a caret, the rewritten pin keeps it
     (`scripts/updateVersion.js:80-115`).
   - On a **major** bump, also rewrites all `peerDependencies` matching
     `babylonjs*`/`@babylonjs/*` to the new `^X.Y.Z` range via
     `updatePeerDependencies` (`scripts/updateVersion.js:117-136,204-207`). Non-major
     bumps leave peer ranges alone — that's why the per-package table above shows
     `^9.0.0` peers even on a `9.6.2` source tree.
   - Also rewrites the embedded version string in
     `packages/dev/core/src/Engines/abstractEngine.ts`
     (`scripts/updateVersion.js:14-26`) and the `_CdnVersion` constants in
     `packages/dev/core/src/Misc/tools.ts` and
     `packages/tools/ktx2Decoder/src/transcoder.ts`
     (`scripts/updateVersion.js:28-50`).
   - Regenerates the changelog (`scripts/updateVersion.js:5,195-201`) and writes
     `.build/release-notes.md`.

2. **Build all packages.** Repo `package.json` exposes the orchestrator scripts
   (`package.json:65-67`):
   - `build:es6` → `build:assets:smart-filters && build:es6:libs && build:es6:tools`.
   - `build:es6:libs` invokes
     `nx run-many --target=build --parallel --maxParallel=6 --projects=@babylonjs/core,@babylonjs/gui,...` (the explicit project list at `package.json:66`).
   - `build:es6:tools` does the same for editor/Rollup-bundled hosts
     (`package.json:67`).
   - Each project's `build` script (e.g. `packages/public/@babylonjs/core/package.json:18`) runs `clean → compile → postcompile (run-tasks)`.
   - `build:umd` covers the UMD distros (`package.json:63-64`).

3. **Tag.** `scripts/tagVersion.js` reads the current version from the UMD source,
   then `git add . && git commit -m "Version update X.Y.Z" && git tag -a X.Y.Z`
   (`scripts/tagVersion.js:14-18`).

4. **Publish.** Driven by Lerna in independent-version mode
   (`lerna.json:1-5`): `packages: ["packages/**/*"]`, `version: "independent"`,
   `allowBranch: ["master", "preview"]`. Lerna walks the workspaces, finds every
   non-`private` package, and `npm publish`es. Hosts that don't ship to npm carry
   `"private": true` — e.g. `@babylonjs/test-tools`
   (`packages/public/@babylonjs/test-tools/package.json:3`) and
   `@babylonjs/inspector-legacy`
   (`packages/public/@babylonjs/inspector/package.json:4`).

Note: the actual `lerna publish` command and CI YAML are **not** wired into the
root `package.json`'s `scripts` block. They live in the Azure pipelines (not under
the repo root in this fork) — the scripts here only prep state for the publish.

## 5. Gotchas

- **Version pinning convention.** `devDependencies` between hosts pin to **exact**
  versions (no caret): `"@babylonjs/core": "9.6.2"` in e.g.
  `packages/public/@babylonjs/gui/package.json:22`. `peerDependencies` use **caret
  major** ranges: `"@babylonjs/core": "^9.0.0"` in
  `packages/public/@babylonjs/gui/package.json:26`. The `updateDependencies` helper
  (`scripts/updateVersion.js:80-115`) preserves whichever modifier already exists, so
  do not hand-edit a `^9.6.2` into a host devDependency unless you intend to keep that
  modifier across all future bumps.
- **Multi-major peer ranges.** Smart Filters and lottie-player widen the peer to
  `^7.47.3 || ^8.0.1 || ^9.0.0` (`smart-filters/package.json:51`,
  `smart-filters-blocks/package.json:48`, `lottiePlayer/package.json:46`) — these
  packages must remain ABI-compatible with v7/v8 cores. Inspector-legacy widens to
  `^8.0.0 || ^9.0.0` (`inspector/package.json:27`). `updateDependencies` will *append*
  new versions to such " || "-joined ranges rather than replace them
  (`scripts/updateVersion.js:103-107`).
- **No `*` wildcards** in any published `peerDependencies` / `dependencies`. Every
  range is explicit.
- **Watcher is core-only and slow.** `packages/public/@babylonjs/core/watcher.cjs:5-8`
  explicitly warns: each FS event triggers a full `npm run compile`. There is no
  HMR, no incremental compile in the host. For day-to-day dev, use repo-level
  `npm run watch:dev` (`package.json:77`) which drives `tsc -b -w` over the dev
  workspaces — the host only needs rebuilding when you actually want to test the
  published shape.
- **Shaders are not watched by `watcher.cjs`.** The comment at
  `packages/public/@babylonjs/core/watcher.cjs:6-7` notes you must run the dev
  watcher to pick up shader edits.
- **Source rooting.** `core/`, `gui/`, `materials/`, etc. set
  `rootDir: "../../../dev/<pkg>/src"` and `outDir: "./"` (e.g.
  `packages/public/@babylonjs/core/tsconfig.build.json:4-5`). The host therefore
  becomes "polluted" with compiled `.js`/`.d.ts`/`.map` after a build; `clean`
  scripts use a negative-glob `rimraf` (`packages/public/@babylonjs/core/package.json:19`)
  to keep only the scaffold files. **Do not** add new non-source files to a host
  unless you also extend the clean glob's whitelist.
- **`config.tasks.json` only runs when invoked.** `build-tools -c run-tasks` reads
  this file (`packages/dev/buildTools/src/index.ts:24,28`); hosts that don't call
  `run-tasks` in their `postcompile` (most non-`core` thin hosts) won't execute it
  even if the file exists. Most hosts skip it entirely — they only need
  `add-js-to-es6` (`packages/public/@babylonjs/gui/package.json:18`).
- **Host name vs npm name.** Three rename traps documented in section 3: the directory
  `inspector/` ships as `@babylonjs/inspector-legacy`, `inspector-v2/` ships as the
  current `@babylonjs/inspector`, and `lottiePlayer/` ships as
  `@babylonjs/lottie-player`. Refer to the directory by its filesystem name when
  editing build configs, but to the npm name when reading peerDependency ranges or
  release notes.
- **`ui-controls/` is empty.** The host has only a `readme.md` and no `package.json`
  — there is no `@babylonjs/ui-controls` ES6 package yet. The UMD variant
  `babylonjs-ui-controls` lives at `packages/public/umd/babylonjs-ui-controls/`.
