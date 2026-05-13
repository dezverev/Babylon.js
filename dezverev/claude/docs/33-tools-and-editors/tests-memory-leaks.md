# testsMemoryLeaks

The dedicated memory-leak gate for Babylon.js. Sits at `packages/tools/testsMemoryLeaks` and ships as `@tools/memory-leak-tests` (`packages/tools/testsMemoryLeaks/package.json:2`). It wraps Meta's [memlab](https://github.com/facebook/memlab) (`packages/tools/testsMemoryLeaks/package.json:25`) into a Babylon-aware runner that exercises scenes via Playground snippets, embedded "package" scenarios on `empty.html`, or the standalone Babylon Viewer custom element, then asks memlab to compare heap snapshots taken before and after disposal. Anything still retained above a tunable threshold fails the suite.

## What memlab actually does here

memlab does the heavy lifting. The runner builds an `IScenario` (`@memlab/core`) with `url`/`action`/`back`/`leakFilter`/`isPageLoaded`/`repeat` hooks. memlab then drives a real Chromium via Puppeteer through three states:

1. **Initial load** — navigates to `url()` (`baseUrl/empty.html` for playground/package scenarios, viewer host page for viewer). `beforeInitialPageLoad` sets the viewport to 1280×720 (`packages/tools/testsMemoryLeaks/src/scenarios.ts:423`). `isPageLoaded` waits for `document.readyState === "complete"` AND `window.__babylonLeakHarnessState.busy === false` (`packages/tools/testsMemoryLeaks/src/scenarios.ts:426`).
2. **Action** — `action(page)` runs `EvaluateInitializePlaygroundScene`/`EvaluateInitializePackageScene`/`EvaluateMountViewerScenario` in the page, then `WaitForHarnessIdleAsync` polls `__babylonLeakHarnessState.busy` until idle and rethrows `lastError` if set (`packages/tools/testsMemoryLeaks/src/scenarios.ts:403`). A snapshot is taken here.
3. **Back** — `back(page)` calls `EvaluateDisposePlaygroundScene` / `EvaluateUnmountViewerScenario`, again waits for the harness to idle. A second snapshot is taken here.

memlab diffs the two snapshots, finds nodes that are still retained after `back`, and runs them through our `leakFilter`. The runner then counts what survives the filter; non-zero means "leaked".

This is heap-snapshot based, **not** `FinalizationRegistry` or reference counting. The page harness exposes a single sync flag (`window.__babylonLeakHarnessState`) so memlab can wait deterministically for async teardown to finish before snapshotting.

## Suites

`ScenarioSuite = "ci" | "extended" | "packages" | "all"` (`packages/tools/testsMemoryLeaks/src/scenarios.ts:23`). Each definition declares which suites include it (`suites: Exclude<ScenarioSuite, "all">[]`, `packages/tools/testsMemoryLeaks/src/scenarios.ts:36`):

| Suite | Intent | Includes |
|---|---|---|
| `ci` | PR-facing gate — fast, deterministic | 4 core playground scenarios (`packages/tools/testsMemoryLeaks/src/scenarios.ts:95`–`149`) |
| `extended` | Local "broader sweep" | All `ci` items + 3 additional playgrounds + the 3 core stack scenarios + viewer-boombox |
| `packages` | Bundle-level coverage on `empty.html` | All `package`-kind scenarios (no playgrounds, no viewer) |
| `all` | Everything in `DefaultScenarioDefinitions` | 22 scenarios at the time of writing |

`ResolveScenarioDefinitions(suite, scenarioIds?, definitions?)` (`packages/tools/testsMemoryLeaks/src/scenarios.ts:382`) filters by suite or by explicit id list; unknown ids throw `Unknown memory leak scenario(s): ...`.

## Scenario definitions

Three discriminator kinds (`MemoryLeakScenarioDefinition`, `packages/tools/testsMemoryLeaks/src/scenarios.ts:88`):

### `playground`

`IPlaygroundScenarioDefinition` (`packages/tools/testsMemoryLeaks/src/scenarios.ts:50`). Loads a snippet from `snippet.babylonjs.com` via `fetch(snippetUrl + playgroundId.replace(/#/g, "/"))`, sanitizes `export` keywords, rewrites texture/scene asset URLs to `pgRoot`, then `eval(code + "\ncreateScene(engine)")` (`packages/tools/testsMemoryLeaks/src/browserActions.ts:194`).

Options on top of the base definition:

| Field | Meaning | Code |
|---|---|---|
| `renderCount` | Frames rendered after the scene reports ready | `packages/tools/testsMemoryLeaks/src/browserActions.ts:205` |
| `toggleInspector` | Briefly `debugLayer.show()` then `hide()` mid-action. Kept *out* of `ci` because the legacy inspector retains a static scene reference after `hide()` and would fail the PR gate for the wrong reason (`packages/tools/testsMemoryLeaks/README.md:81`) | `packages/tools/testsMemoryLeaks/src/browserActions.ts:243` |
| `simulateCameraMove` | Nudges `alpha`/`beta`/`position.z` on the active camera and re-renders | `packages/tools/testsMemoryLeaks/src/browserActions.ts:229` |
| `exerciseAnimationGroups` | Starts every `animationGroup`, renders `max(renderCount, 12)` frames, stops + resets, then `scene.stopAllAnimations()` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:210` |

### `package`

`IPackageScenarioDefinition` (`packages/tools/testsMemoryLeaks/src/scenarios.ts:78`). Hosts deterministic scenarios on the Babylon Server's `empty.html`, picked by `packageScenario` string. The browser action is a giant `if/else if` ladder in `EvaluateInitializePackageScene` (`packages/tools/testsMemoryLeaks/src/browserActions.ts:265`). Current scenario ids and where they branch:

| Scenario | Branch | Covers |
|---|---|---|
| `core-feature-stack` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:365` | Audio (legacy `BABYLON.AudioEngine` + WebAudio buffer), physics, particles, navigation, on top of a mesh-and-light scene |
| `core-rendering-materials-shadows-stack` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:568` | Render targets, PBR/standard materials, shadow generators |
| `core-textures-render-targets-postprocess-stack` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:667` | Dynamic textures, raw textures, RTTs, post-process chains |
| `gui-fullscreen-ui` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:765` | `@babylonjs/gui` fullscreen ADT + controls |
| `gui-mesh-adt` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:807` | Mesh-attached ADT controls |
| `loaders-boombox-import` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:859` | Remote glTF (`assets.babylonjs.com/meshes/boombox.glb`) via `SceneLoader` |
| `loaders-obj-direct-load` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:875` | OBJ direct load |
| `loaders-stl-direct-load` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:896` | STL direct load |
| `materials-library-stack` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:906` | `@babylonjs/materials` (extra materials package) |
| `postprocesses-digital-rain-stack` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:954` | `@babylonjs/post-processes` stack |
| `procedural-textures-stack` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:985` | `@babylonjs/procedural-textures` stack |
| `serializers-gltf-export` | `packages/tools/testsMemoryLeaks/src/browserActions.ts:1025` | `@babylonjs/serializers` glTF export |
| `serializers-glb-export` | (same file, after `serializers-gltf-export`) | GLB export path |

### `viewer`

`IViewerScenarioDefinition` (`packages/tools/testsMemoryLeaks/src/scenarios.ts:66`). Loads a separate viewer host page (`viewerBaseUrl + urlPath`), injects `viewerHtml` (e.g. `<babylon-viewer source="..." environment="auto" animation-auto-play>`), waits until at least `minFrameCount` frames have rendered, then unmounts. Currently only `viewer-boombox-web-component` (`packages/tools/testsMemoryLeaks/src/scenarios.ts:359`), reserved for the `extended` suite because it depends on a separate Vite dev server (`packages/tools/testsMemoryLeaks/README.md:67`).

### Common fields

`IBaseScenarioDefinition` (`packages/tools/testsMemoryLeaks/src/scenarios.ts:28`) — `id`, `name`, `packageName`, `suites`, plus tuning knobs:

| Field | Default in runner | Purpose |
|---|---|---|
| `repeat` | `0` (`packages/tools/testsMemoryLeaks/src/scenarios.ts:439`) | memlab repeat count for the action/back cycle |
| `timeoutMs` | 60000 (`packages/tools/testsMemoryLeaks/src/scenarios.ts:432`) | Per-phase wait timeout |
| `settleAfterReadyMs` | 150ms typical | Extra wait after scene reports ready (lets RAF-driven teardown / async loaders flush) |
| `settleAfterDisposeMs` | 150ms typical | Extra wait after dispose, before the post-snapshot is taken |
| `leakFilterOptions` | `CreateBabylonLeakFilter()` defaults | Per-scenario tuning of the leak filter |

## The leak filter

`CreateBabylonLeakFilter` (`packages/tools/testsMemoryLeaks/src/filters.ts:29`) returns a memlab `leakFilter` callback `(node, snapshot, leakedNodeIds) => boolean`. A node is reported as a leak only when **all** of the following hold:

| Check | Threshold / default | Code |
|---|---|---|
| `node.retainedSize >= minRetainedSize` | 40,000 bytes (raised to 50,000 for the viewer scenario via `leakFilterOptions: { minRetainedSize: 50000 }` at `packages/tools/testsMemoryLeaks/src/scenarios.ts:371`) | `packages/tools/testsMemoryLeaks/src/filters.ts:37` |
| `node.pathEdge?.type` not in `ignoredEdgeTypes` | `internal`, `hidden`, `weak` (`packages/tools/testsMemoryLeaks/src/filters.ts:22`) | `packages/tools/testsMemoryLeaks/src/filters.ts:41` |
| `node.type` not in `ignoredTypes` | `hidden` | `packages/tools/testsMemoryLeaks/src/filters.ts:45` |
| `node.name` not in `ignoredNames` | `FontAwesomeConfig`, `WebGL2RenderingContext` (`packages/tools/testsMemoryLeaks/src/filters.ts:19`) | `packages/tools/testsMemoryLeaks/src/filters.ts:49` |
| Not an unnamed `object` and not literally named `"Object"` | — | `packages/tools/testsMemoryLeaks/src/filters.ts:53` |
| `node.name` does not include any `ignoredNameFragments` | `system ` | `packages/tools/testsMemoryLeaks/src/filters.ts:57` |
| `node.type` does not include `system ` | — | `packages/tools/testsMemoryLeaks/src/filters.ts:61` |

`WebGL2RenderingContext` is whitelisted because Chromium keeps a context reference alive past dispose; FontAwesome is irrelevant browser-chrome state. The 40 KB floor is the noise floor below which any "leak" is statistically junk on a real Babylon page.

## Browser-side harness state

Every action sets a global `window.__babylonLeakHarnessState = { busy, status, lastError? }` (`packages/tools/testsMemoryLeaks/src/browserActions.ts:89`). The runner's `WaitForHarnessIdleAsync` polls this until `!busy`, then `evaluate`s once more to read `lastError` and rethrows if present (`packages/tools/testsMemoryLeaks/src/scenarios.ts:403`). This is the contract that fixed the legacy "start button + dispose button" race described in the README (`packages/tools/testsMemoryLeaks/README.md:71`).

Each action also re-seeds `Math.random` deterministically (`Math.sin(seed++) * 10000`, stored as `window.__babylonOriginalMathRandom` for restore) so any scenario with stochastic geometry / particles produces identical snapshots run-to-run (`packages/tools/testsMemoryLeaks/src/browserActions.ts:120`).

## Running

Scripts live in `packages/tools/testsMemoryLeaks/package.json:11`:

| Script | What it runs |
|---|---|
| `test` | `npm run compile && node ./dist/index.js --suite ci` — the PR gate |
| `test:all` | `--suite all` |
| `test:packages` | `--suite packages` |
| `test:unit` | `node ./scripts/run-unit-tests.cjs` — vitest unit tests for the runner itself (filters / scenarios / runner), with a Jest fallback (`packages/tools/testsMemoryLeaks/scripts/run-unit-tests.cjs:24`) |
| `list` | Compiles, then `--list` to print all scenario ids |

Root-level entry points (`package.json` at repo root):

- `npm run test:memory-leaks` — `npm run test -w @tools/memory-leak-tests` (the `ci` suite).
- `npm run test:memory-leaks:unit` — runner unit tests.
- `npm run test:memory-leaks:all` / `:packages` — full / packages suite.
- `npm run test:integration` chains `playwright integration` then the memlab `ci` suite, so PRs that don't trigger the dedicated job still cover memlab through integration.

Single scenario: `npm run test -w @tools/memory-leak-tests -- --scenario core-playground-2FDQT5-1508`. Multiple: `--scenario id1,id2`. `--no-fail-fast` keeps the runner going after a leaked scenario; `--skip-warmup` skips memlab's warmup phase; `--work-dir` / `--chromium-binary` override memlab defaults. CLI parsing at `packages/tools/testsMemoryLeaks/src/cli.ts:31`.

### Required servers

The Babylon Server must be serving `empty.html` at `http://localhost:1337` unless `CDN_BASE_URL` is set (`packages/tools/testsMemoryLeaks/src/config.ts:30`). The viewer scenario additionally needs a viewer host page on `:1342` (or `VIEWER_PORT` / `VIEWER_BASE_URL`, `packages/tools/testsMemoryLeaks/src/config.ts:31`). The workspace task is `CDN Serve and watch (Dev)` (`packages/tools/testsMemoryLeaks/README.md:65`).

## What success / failure looks like

`RunScenarioSuite` (`packages/tools/testsMemoryLeaks/src/runner.ts:157`) sequences scenarios and prints:

- `[memleak 1/4] running <id> (<kind>) — <name> [<packageName>] ...` on start (`packages/tools/testsMemoryLeaks/src/runner.ts:77`).
- `[memleak 1/4] passed <id> in 12.3s` on a clean scenario.
- `[memleak 1/4] LEAKED <id> in 12.3s` followed by `<id>: detected N leak(s). Memlab artifacts: <dir>` on a leak. `failFast` (default `true`) throws `MemoryLeakRunnerError` immediately; with `--no-fail-fast` it accumulates and throws at the end.

When the runner is invoked from CI, the CLI also emits a GitHub-flavored markdown summary into `$MEMLEAK_COMMENT_FILE` containing a pass/leak count, a leaked-scenarios table, and a collapsible passed-scenarios list (`packages/tools/testsMemoryLeaks/src/cli.ts:66`).

The memlab artifacts directory (`runResult.getRootDirectory()`) contains the snapshot pair plus memlab's retainer trace for every flagged node — that is where you go after a failure to see *what* leaked and which retainer kept it alive.

## Source layout

| File | Role |
|---|---|
| `packages/tools/testsMemoryLeaks/src/index.ts:1` | Public API + CLI entry guard (`require.main === module`) |
| `packages/tools/testsMemoryLeaks/src/cli.ts:31` | Argv parsing, `--list` rendering, markdown comment generation |
| `packages/tools/testsMemoryLeaks/src/config.ts:26` | Resolves `baseUrl`, `viewerBaseUrl`, `snippetUrl`, `pgRoot`, `assetsUrl` from env / override |
| `packages/tools/testsMemoryLeaks/src/scenarios.ts:93` | `DefaultScenarioDefinitions` — the 22 scenarios. `CreateMemlabScenario` builds the `IScenario` per kind (`packages/tools/testsMemoryLeaks/src/scenarios.ts:451`) |
| `packages/tools/testsMemoryLeaks/src/browserActions.ts:77` | `EvaluateInitializePlaygroundScene`, `EvaluateInitializePackageScene`, `EvaluateMountViewerScenario` plus their dispose/unmount counterparts; all `page.evaluate`-able |
| `packages/tools/testsMemoryLeaks/src/filters.ts:29` | The leak filter |
| `packages/tools/testsMemoryLeaks/src/runner.ts:130` | `RunScenario` / `RunScenarioSuite` driving memlab `run()` |

Runner unit tests are at `packages/tools/testsMemoryLeaks/test/unit/`:

- `filters.test.ts` — the filter callback's accept/reject rules.
- `scenarios.test.ts` — `ResolveScenarioDefinitions` and `CreateMemlabScenario` shape.
- `runner.test.ts` — CLI parsing and the pass/leak/error paths against a mocked memlab `run`.
- `testFramework.ts` — Vitest/Jest abstraction so the same tests run under either harness.

## Adding a scenario

1. Append a new definition to `DefaultScenarioDefinitions` (`packages/tools/testsMemoryLeaks/src/scenarios.ts:93`). Pick the smallest useful suite (`ci` only if the teardown path is deterministic and fast).
2. For `playground`: pick a Playground id that already has a clean dispose — the runner's playground action does not patch the snippet beyond URL rewriting and `export` sanitization.
3. For `package`: add a new `packageScenario` discriminator to the union (`packages/tools/testsMemoryLeaks/src/browserActions.ts:52`) and add an `else if` branch in `EvaluateInitializePackageScene` (`packages/tools/testsMemoryLeaks/src/browserActions.ts:365`). The branch must set `globalWindow.scene` so the shared `EvaluateDisposePlaygroundScene` cleanup path works.
4. If the scenario triggers a real retainer that should be tolerated (e.g. a singleton built into a polyfill), tune via `leakFilterOptions` rather than relaxing global defaults.
5. Add a `scenarios.test.ts` row asserting suite membership.

## See also

- [tests.md](tests.md) — the Playwright/vitest test runners. They are separate from this package; memlab does not consume `@tools/test-tools`.
- [test-tools.md](test-tools.md) — the shared utility lib for the other runners.
- [../29-performance/README.md](../29-performance/README.md) — runtime performance instrumentation. Memory-leak tests catch retained objects; perf tests catch slowdowns; both are part of the regression gate.
