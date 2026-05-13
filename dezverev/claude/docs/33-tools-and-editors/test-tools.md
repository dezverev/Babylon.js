# test-tools

Shared utility library consumed by every browser-driven Babylon.js test runner (Playwright/Puppeteer). It packages the small set of `page.evaluate`-able functions that init an engine, build a scene, time render passes, and tear everything down, plus the statistical machinery used by the performance suite. Published internally as `@tools/test-tools` (`packages/tools/testTools/package.json:2`).

## Package shape

| File | Role |
|---|---|
| `packages/tools/testTools/src/index.ts:9` | `getGlobalConfig()` — resolves `baseUrl`/`snippetUrl`/`pgRoot`/`assetsUrl` from env (`CDN_BASE_URL`, `CDN_PORT`) with optional dev-host (`http://localhost:1338`) override |
| `packages/tools/testTools/src/index.ts:28` | Re-exports `utils` (engine/perf helpers) and `visualizationUtils` (vis-test helpers) |
| `packages/tools/testTools/src/utils.ts` | Engine setup, render-pass timing, statistical comparison (`comparePerformance`) |
| `packages/tools/testTools/src/visualizationUtils.ts` | Visualization-test engine setup, playground/script/scene preparation, render-loop driver |
| `packages/tools/testTools/src/window.d.ts:13` | Augments `Window` with `engine`/`scene`/`canvas`/`BABYLON`/`classesConstructed`/`seed` used by all browser-side helpers |
| `packages/tools/testTools/src/vitest.d.ts:1` | Pulls in `vitest/globals` for callers that use `describe`/`it` from the type ambient declaration |

`package.json` (`packages/tools/testTools/package.json:11`) only ships build/compile/clean scripts — there are no test scripts here because the package itself is a library. A `postcompile` step (`packages/tools/testTools/package.json:16`, `packages/tools/testTools/scripts/copyDeclaration.js`) re-copies `window.d.ts` into `dist/` so dependents can pick up the global `Window` augmentation.

## Engine and scene helpers (utils.ts)

All accept the test harness's `Window` shape and stash state in `window.engine` / `window.scene` so callers can mix and match.

| Export | Purpose | Location |
|---|---|---|
| `evaluateInitEngine({ engineName?, baseUrl?, parallelCompilation? })` | Creates a `BABYLON.Engine` or `BABYLON.WebGPUEngine` against `#babylon-canvas`, disables offline support, returns `!!engine`. Calls `window.gc?.()` first | `packages/tools/testTools/src/utils.ts:21` |
| `evaluateCreateScene` | Lazily constructs a `BABYLON.Scene` on the current engine | `packages/tools/testTools/src/utils.ts:59` |
| `evaluateRenderScene({ renderCount, warmupFrames?, measureGpuTime? })` | Awaits `whenReadyAsync`, runs warmup frames, times `renderCount` calls to `scene.render()`. Optional WebGPU GPU-time measurement via `device.queue.onSubmittedWorkDone()` (works on macOS Metal where timestamp queries return 0). Returns `{ wallTime, gpuTimePerFrame }` | `packages/tools/testTools/src/utils.ts:74` |
| `evaluateDisposeScene` / `evaluateDisposeEngine` | Dispose and `window.gc?.()` afterwards | `packages/tools/testTools/src/utils.ts:142`, `packages/tools/testTools/src/utils.ts:151` |
| `evaluateDefaultScene` | Builds a canonical "free camera + hemispheric light + sphere + ground" scene used by smoke/perf tests | `packages/tools/testTools/src/utils.ts:160` |
| `prepareLeakDetection(classes?)` | Monkeypatches `dispose` on a set of classes (`BABYLON.Camera`, `TransformNode`, `Scene`, `Vector3`, `BaseTexture`, `Material` by default) and attaches source-mapped stack traces (`window.sourceMappedStackTrace.mapStackTrace`) at construction. Pushes records into `window.classesConstructed[id]` keyed by a random id, with `__disposeCalled` set on the instance after dispose runs. Hooks into `engine.onNewSceneAddedObservable` + every `onNew*AddedObservable` on the scene | `packages/tools/testTools/src/utils.ts:190` |
| `logPageErrors(page, debug?)` | Attaches a console/`pageerror`/`requestfailed` listener that prints serialized arguments. Swallows execution-context-destroyed errors that fire mid-navigation | `packages/tools/testTools/src/utils.ts:1438` |

The `evaluateInitEngine` helper hard-codes a few defaults that matter:

- WebGPU path constructs `new BABYLON.WebGPUEngine` with `antialias: false`, awaits `initAsync()` (`packages/tools/testTools/src/utils.ts:42`).
- WebGL1 vs WebGL2 selected via `disableWebGL2Support: engineName === "webgl1"` (`packages/tools/testTools/src/utils.ts:47`).
- `renderEvenInBackground = true` so headless tabs still tick (`packages/tools/testTools/src/utils.ts:53`).
- `getCaps().parallelShaderCompile = undefined` to force synchronous shader compilation, removing a race condition in golden-image tests (`packages/tools/testTools/src/utils.ts:54`).

## Statistical engine for `comparePerformance`

`utils.ts` ships its own small statistics namespace so the perf suite does not pull in a `simple-statistics` dependency in the browser bundle.

| Function | Returns | Location |
|---|---|---|
| `performanceStats.mean(values)` | Arithmetic mean | `packages/tools/testTools/src/utils.ts:269` |
| `performanceStats.stddev(values)` | Sample standard deviation | `packages/tools/testTools/src/utils.ts:278` |
| `performanceStats.coefficientOfVariation(values)` | `stddev / mean` | `packages/tools/testTools/src/utils.ts:290` |
| `performanceStats.trimmed(values, count)` | Sort, drop `count` from each end | `packages/tools/testTools/src/utils.ts:304` |
| `performanceStats.welchTTest(A, B)` | Independent t-test for sequential mode, returns `{ t, df, pValue }` | `packages/tools/testTools/src/utils.ts:318` |
| `performanceStats.pairedTTest(differences)` | Paired t-test (one-tailed B > A) for interleaved mode | `packages/tools/testTools/src/utils.ts:347` |
| `tDistCDF(t, df)` | Approximate t-distribution CDF via `regularizedIncompleteBeta` (Lentz's method) | `packages/tools/testTools/src/utils.ts:375` |
| `lnGamma(z)` | Lanczos approximation used by the beta function | `packages/tools/testTools/src/utils.ts:455` |

### `comparePerformance` — the high-level API

Signature: `comparePerformance(page, baseUrl, createSceneFunction, options?, evaluateArg?): Promise<PerformanceComparisonResult>` at `packages/tools/testTools/src/utils.ts:1135`.

Defaults (`packages/tools/testTools/src/utils.ts:556`):

| Option | Default | Notes |
|---|---|---|
| `numberOfPasses` | 5 | Auto-raised to `trimCount*2 + 3` to keep stats meaningful (`packages/tools/testTools/src/utils.ts:1148`) |
| `framesToRender` | 400 | Overridden by `targetPassTimeMs > 0` |
| `warmupFrames` | 120 | Inner-loop warmup before timing |
| `warmupPasses` | 6 | Outer warmup; ends early when two consecutive measurements are within 5% (`isWarmupSettled`, `packages/tools/testTools/src/utils.ts:696`) |
| `acceptedThreshold` | 0.15 | 15% — accommodates the stable build (prod-minified CDN) vs dev (unminified) gap |
| `maxCov` | 0.10 | Above this the result is marked inconclusive |
| `trimCount` | 1 | Outliers dropped from each end |
| `pValueThreshold` | 0.05 | Welch / paired t-test cutoff |
| `confirmationPasses` | 6 | Extra interleaved rounds when a regression is detected |
| `cdnVersion` / `cdnVersionB` | `""` | Pin baseline / candidate to CDN version (`v{x}.{y}.{z}/empty.html`) |
| `engineName` | `"webgl2"` | `"webgpu"` switches both engine init and GPU-time measurement |
| `interleaved` | `true` | Two-page paired sampling on Playwright; falls back to randomized sequential on Puppeteer |

Pipeline (`comparePerformance` -> `collectInterleavedSamples` -> `buildResult` -> optional confirmation/retry):

1. **Interleaved sampling** (`packages/tools/testTools/src/utils.ts:898`) — opens a second Playwright page via `page.context().newPage()` / `browser.newContext().newPage()` so stable and dev pages each load once, and the loop alternates one measured pass per page. This produces paired samples that share thermal/GC noise. If a second page cannot be created (Puppeteer, restricted contexts), falls back to `collectSequentialSamples` (`packages/tools/testTools/src/utils.ts:1029`).
2. **Trimming** (`buildInterleavedResult`, `packages/tools/testTools/src/utils.ts:845`) — sorts rounds by paired diff, drops `trimCount` from each end so worst-case warmup pairs do not poison the t-test.
3. **Significance check** (`buildResult`, `packages/tools/testTools/src/utils.ts:1206`) — `ratio > 1 + acceptedThreshold` AND `pValue < pValueThreshold`. Either alone is treated as noise.
4. **Noise gate** — uses CoV of the *mean estimate* (`cov / sqrt(n)`) rather than raw sample CoV, so 10 noisy samples can still produce a confident verdict. Above `maxCov` the summary gets `[INCONCLUSIVE]` and `passed = true`.
5. **Confirmation pass** (`packages/tools/testTools/src/utils.ts:1262`) — on suspected regression, runs `max(confirmationPasses, trimCount*2+3)` extra interleaved passes, merges samples, and reruns `buildResult`. Summary is prefixed `[CONFIRMED]`.
6. **Retry on inconclusive** (`packages/tools/testTools/src/utils.ts:1318`) — additional sampling, re-trims combined raw arrays (avoids double-trimming which would deflate CoV). Summary prefix `[RETRY RESOLVED]` or `[RETRY INCONCLUSIVE]`.

Time budget: `deadline = compareStartTime + 240_000` (`packages/tools/testTools/src/utils.ts:1145`). All collection loops bail out early past the deadline as long as the minimum sample count has been reached.

Page URL resolution (`resolvePageUrl`, `packages/tools/testTools/src/utils.ts:582`):

| `type` | `cdnVersion` | Result |
|---|---|---|
| `"dev"` | any | `baseUrl + "/empty.html"` |
| `"stable"` | `""` | `baseUrl + "/empty-stable.html"` |
| `"stable"` | `"latest"` | `https://cdn.babylonjs.com/empty.html` |
| `"stable"` | `"7.0.0"` | `https://cdn.babylonjs.com/v7.0.0/empty.html` |

Transient BrowserStack errors (`socket idle`, `tunnel`, `econnreset`, `econnrefused`, `epipe`, `session expired`) get one retry on navigation and are rethrown rather than silently skipped (`isTransientBrowserStackError`, `packages/tools/testTools/src/utils.ts:681`).

API-incompatibility errors are *expected* when testing against older CDN baselines and downgrade to `{ skipped: ... }`: messages matching `is not a constructor`, `is not defined`, `is not a function`, or `Cannot read properties of undefined` (`packages/tools/testTools/src/utils.ts:666`).

The older sequential API `checkPerformanceOfScene` (`packages/tools/testTools/src/utils.ts:1396`) is kept for back-compat: `numberOfPasses=5`, `framesToRender=10000`, sort + pop/shift two from each end, average. New tests should call `comparePerformance`.

## Visualization helpers (visualizationUtils.ts)

These power the Playwright golden-image suite in `@tools/tests`.

| Export | Purpose | Location |
|---|---|---|
| `evaluateInitEngineForVisualization(engineName, useReverseDepthBuffer, useNonCompatibilityMode, baseUrl)` | Disposes any prior engine, sets `BABYLON.SceneLoader.ShowLoadingScreen = false`, `ForceFullSceneLoadingForIncremental = true`, `NodeMaterial.UseNativeShaderLanguageOfEngine = true`, then creates an engine. WebGL path uses `useHighPrecisionFloats: true` + `forceSRGBBufferSupportState: true` and disables dithering for pixel-stable output. WebGPU path uses `enableAllFeatures` + `setMaximumLimits` and pre-calls `prepareGlslangAndTintAsync` so the first frame is not blocked on WGSL toolchain init | `packages/tools/testTools/src/visualizationUtils.ts:6` |
| `evaluatePrepareScene({ sceneMetadata, globalConfig })` | Reseeds `Math.random` with `Math.sin(seed++) * 10000` (deterministic golden-image renders), then resolves the test's source: `sceneFolder + sceneFilename` (Babylon scene), `playgroundId` (fetches `snippetUrl + id.replace(/#/g, "/")`, sanitizes `export` keywords, fixes texture/scene URL prefixes, retries up to 5 times), or `scriptToRun` (HTTP fetch, asset-path rewrite, optional `replace`/`replaceUrl` text substitution, `eval` + `functionToCall(engine)`) | `packages/tools/testTools/src/visualizationUtils.ts:63` |
| `evaluateRenderSceneForVisualization(renderCount)` | Runs `engine.runRenderLoop` until the scene is fully ready, `renderCount` frames have elapsed, AND every `AdvancedDynamicTexture` reports `guiIsReady()`. Stops the loop and resolves `true`. Disables auto-rotate on `ArcRotateCamera` so screenshots are reproducible | `packages/tools/testTools/src/visualizationUtils.ts:196` |

The deterministic `Math.random` patch (`packages/tools/testTools/src/visualizationUtils.ts:81`) and the GUI-ready gate (`packages/tools/testTools/src/visualizationUtils.ts:212`) are the two things that turn a pile of playground snippets into a stable golden-image pipeline.

## Callers

`@tools/test-tools` is a dev dependency of every package that drives a browser-based test:

| Caller | What it uses |
|---|---|
| `packages/tools/tests/package.json:30` | Main test runner — every Playwright suite |
| `packages/tools/tests/test/unit/moduleFileSize.test.ts:1` | `getGlobalConfig().baseUrl` to fetch `fileSizes.json` for the ES6 module-size regression test |
| `packages/tools/tests/test/playwright/visualizationPlaywright.utils.ts:5` | Both `getGlobalConfig` and re-exports `evaluateInitEngineForVisualization`/`evaluatePrepareScene`/`evaluateRenderSceneForVisualization` (with overrides) for vis tests |
| `packages/tools/tests/test/performance/scene.test.ts:2` | `comparePerformance`, `evaluateDefaultScene`, `getGlobalConfig` for the curated perf suite |
| `packages/tools/tests/test/performance/playgrounds.test.ts` | Same trio for playground-snippet perf benchmarks |
| `packages/tools/tests/test/performance/visualization.test.ts` | Reuses `comparePerformance` to generate ~1330 perf tests from the visualization config |
| `packages/tools/tests/test/playwright/interaction.test.ts:2`, `interaction.tools.test.ts`, `performance.test.ts` | Playwright suites for interaction and legacy perf flows |
| `packages/tools/tests/test/audioV2/utils/audioV2.utils.ts:3` | Audio test harness for `baseUrl` + assets URL composition |
| `packages/tools/sandbox/test/interaction.sandbox.test.ts` | Sandbox Playwright test harness |
| `packages/tools/playground/test/interactions.playground.test.ts` | Playground Playwright test harness |
| `packages/tools/viewer/test/viewer.test.ts` | Viewer custom-element Playwright tests |
| `packages/tools/flowGraphEditor/test/playwright/fge.utils.ts` | Flow Graph Editor Playwright tests |
| `packages/dev/serializers/test/integration/glTFSerializer.test.ts` | Integration test for glTF export |
| `packages/dev/serializers/test/integration/bvhSerializer.test.ts` | Integration test for BVH export |
| `packages/dev/loaders/test/integration/babylon.sceneLoader.test.ts` | Integration test for scene loaders |

There are 20 importers total (grep `"@tools/test-tools"`).

## See also

- [tests.md](tests.md) — the consumer-side suites (vitest unit, Playwright visualization/interaction/performance, audio).
- [tests-memory-leaks.md](tests-memory-leaks.md) — the memlab-based runner that uses a similar `evaluateInit/Prepare/Dispose` shape but bypasses `@tools/test-tools` and inlines its own browser actions.
- [../29-performance/README.md](../29-performance/README.md) — runtime perf instrumentation that the perf suite measures.
