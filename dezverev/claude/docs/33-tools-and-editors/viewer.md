# Viewer (`@babylonjs/viewer`)

## What it is

`@babylonjs/viewer` is the published, web-component-first viewer for displaying a single 3D model (typically glTF) inside a web page. It bundles three cooperating layers — a framework-agnostic `Viewer` class with no DOM coupling, a canvas factory that owns engine creation and lifecycle, and a Lit-based `<babylon-viewer>` custom element with reactive HTML attributes — so the same logic can drive a vanilla DOM mount, a React app, or even Babylon Native (`packages/tools/viewer/README.md:5`). It loads glTF/.glb out of the box through the built-in glTF loader (the engine-side scene loader is documented in `../19-loaders-and-serializers/scene-loader.md`), drives an `ArcRotateCamera` with framing/auto-orbit behaviors, owns a `Scene` with optional auto-suspend rendering, environment IBL + skybox, optional IBL shadows, optional SSAO, tone mapping, hot-spots, and a companion `<babylon-viewer-annotation>` element for screen-space annotations.

The source is authored in `packages/tools/viewer/` as the internal `@tools/viewer` package and re-bundled / re-published from `packages/public/@babylonjs/viewer/` against the public `@babylonjs/core` / `@babylonjs/loaders` peer dependencies.

## Package metadata

### Published package `@babylonjs/viewer`

`packages/public/@babylonjs/viewer/package.json:1`

| Field | Value |
|---|---|
| `name` | `@babylonjs/viewer` (`packages/public/@babylonjs/viewer/package.json:2`) |
| `version` | `9.6.2` (`packages/public/@babylonjs/viewer/package.json:3`) |
| `type` | `module` (`packages/public/@babylonjs/viewer/package.json:4`) |
| `main` / `module` / `esnext` | `lib/index.js` (`packages/public/@babylonjs/viewer/package.json:5-7`) |
| `types` | `lib/index.d.ts` (`packages/public/@babylonjs/viewer/package.json:8`) |
| `files` | `lib/**`, `dist/**`, `assets/**`, `readme.md`, `docs/**`, `license.md` (`packages/public/@babylonjs/viewer/package.json:9-19`) |
| Runtime dep | `lit ^3.2.0` (`packages/public/@babylonjs/viewer/package.json:31-33`) |
| Peers | `@babylonjs/core ^9.0.0`, `@babylonjs/loaders ^9.0.0` (`packages/public/@babylonjs/viewer/package.json:34-37`) |
| Bundling dev deps | `rollup`, `rollup-plugin-dts`, `@rollup/plugin-typescript`, `@rollup/plugin-terser`, `rollup-plugin-minify-template-literals`, `sonda` (`packages/public/@babylonjs/viewer/package.json:38-53`) |

Key scripts (`packages/public/@babylonjs/viewer/package.json:20-30`):

- `build` → `clean` + `bundle:lib` + `bundle:dist:esm` — produces both the ESM library form (`lib/`) and the self-contained browser ESM bundles (`dist/`).
- `bundle:lib` → `rollup -c rollup.config.lib.mjs` — see [Rollup pipeline](#rollup-pipeline-published-package).
- `bundle:dist:esm` → `rollup -c rollup.config.dist.esm.mjs`.
- `analyze` → builds the ESM bundle then opens the Sonda bundle report.

### Internal authoring package `@tools/viewer`

`packages/tools/viewer/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/viewer` (`packages/tools/viewer/package.json:2`) |
| `private` | `true` (`packages/tools/viewer/package.json:4`) |
| Dev runtime deps | `@dev/core`, `@dev/loaders`, `lit` (`packages/tools/viewer/package.json:25-29`) |

Key scripts (`packages/tools/viewer/package.json:7-23`):

- `start:web` / `start:analyze` / `start:coverage` — three Vite dev modes (live source, minified analyze bundle, instrumented coverage bundle).
- `bundle:analyze`, `bundle:coverage`, `analyze`, `instrument`, `report-coverage` — bundle-size + coverage workflow (see [Analyze & coverage workflow](#analyze-and-coverage-workflow)).
- `import-chains` — explains why a specific module ended up in the bundle (`packages/tools/viewer/package.json:20`).

## Source layout (`packages/tools/viewer/src/`)

| File | Lines | Responsibility |
|---|---|---|
| `index.ts` | 21 | Public barrel; exports types and runtime values consumed by both packages (`packages/tools/viewer/src/index.ts:1`). |
| `viewer.ts` | 3279 | The framework-agnostic `Viewer` class, public option/result types, and `DefaultViewerOptions` (`packages/tools/viewer/src/viewer.ts:803`). |
| `viewerFactory.ts` | 172 | Engine + canvas binding via `CreateViewerForCanvas` (`packages/tools/viewer/src/viewerFactory.ts:48`). |
| `viewerElement.ts` | 1585 | Lit `ViewerElement` base + `<babylon-viewer>` `HTML3DElement` + `ConfigureCustomViewerElement` (`packages/tools/viewer/src/viewerElement.ts:158`). |
| `viewerAnnotationElement.ts` | 171 | `<babylon-viewer-annotation>` custom element for screen-space hotspot DOM markers (`packages/tools/viewer/src/viewerAnnotationElement.ts:13`). |
| `defaultEnvironment.ts` | 4 (one base64 string) | Inlined fallback `.env` IBL data URI used when no environment is provided. |
| `Shaders/`, `ShadersWGSL/` | — | Custom shaders for the high-quality IBL shadows ground material. |

## Three architectural layers

The README spells out the deliberate three-layer split (`packages/tools/viewer/README.md:5`):

1. **Pure JS** (`viewer.ts`) — owns the `Scene`, `ArcRotateCamera`, loaded model state, environment, post-processing, and shadows. It has no DOM coupling at all (`packages/tools/viewer/src/viewer.ts:799`): _"The Viewer is not tied to a specific UI framework and can be used with Babylon.js in a browser or with Babylon Native."_
2. **Canvas factory** (`viewerFactory.ts`) — chooses WebGPU vs. WebGL, instantiates the engine, creates a `Viewer`, attaches a `ResizeObserver` so canvas resizes mark the scene mutated without flickering (`packages/tools/viewer/src/viewerFactory.ts:131`), and attaches an `IntersectionObserver` so off-screen elements suspend rendering (`packages/tools/viewer/src/viewerFactory.ts:149`).
3. **Web Components** (`viewerElement.ts`) — a Lit `LitElement` subclass that maps reactive HTML attributes onto the underlying `Viewer` and re-emits `Observable`-style events as DOM `CustomEvent`s.

## Public API surface

### Exports from `src/index.ts`

`packages/tools/viewer/src/index.ts:1-21`

Type exports: `CameraAutoOrbit`, `EnvironmentOptions`, `HotSpot`, `LoadModelOptions`, `Model`, `PostProcessing`, `ShadowQuality`, `ToneMapping`, `ViewerDetails`, `ViewerHotSpotQuery`, `ViewerOptions`, `CanvasViewerOptions`, `ViewerElementEventMap`.

Runtime exports: `CreateHotSpotFromCamera`, `DefaultViewerOptions`, `Viewer`, `ViewerHotSpotResult`, `ConfigureCustomViewerElement`, `HTML3DElement`, `ViewerElement`, `CreateViewerForCanvas`, `HTML3DAnnotationElement`.

### `Viewer` class (`packages/tools/viewer/src/viewer.ts:803`)

Key constructor:

```ts
public constructor(
    private readonly _engine: AbstractEngine,
    private readonly _options?: Readonly<ViewerOptions>
)
```

`packages/tools/viewer/src/viewer.ts:963-966`. The constructor immediately creates a `Scene`, a `PBRMaterial` default material, an `ArcRotateCamera` with auto-rotation behavior, registers double-tap-to-focus and pointer / camera observers, builds an optional WebGPU `SnapshotRenderingHelper` (`packages/tools/viewer/src/viewer.ts:1062-1068`), and finally fires `onInitialized` with a `ViewerDetails` payload (`packages/tools/viewer/src/viewer.ts:1080-1090`).

Static initializer registers built-in loaders so glTF/.glb work without manual side-effect imports (`packages/tools/viewer/src/viewer.ts:804-806`):

```ts
static {
    registerBuiltInLoaders();
}
```

#### Observables (Babylon-style events on the class)

`packages/tools/viewer/src/viewer.ts:813-893`

- `onEnvironmentChanged`, `onEnvironmentConfigurationChanged`, `onEnvironmentError`
- `onShadowsConfigurationChanged`, `onPostProcessingChanged`
- `onModelChanged: Observable<Nullable<string | File | ArrayBufferView>>`, `onModelError`
- `onLoadingProgressChanged`, `onCameraAutoOrbitChanged`
- `onSelectedAnimationChanged`, `onAnimationSpeedChanged`, `onIsAnimationPlayingChanged`, `onAnimationProgressChanged`
- `onSelectedMaterialVariantChanged`, `onHotSpotsChanged`, `onCamerasAsHotSpotsChanged`

#### Model loading

`packages/tools/viewer/src/viewer.ts:1624` declares:

```ts
public async loadModel(source: string | File | ArrayBufferView, options?: LoadModelOptions, abortSignal?: AbortSignal): Promise<void>
public async resetModel(abortSignal?: AbortSignal): Promise<void>
```

`LoadModelOptions` is an alias for the core `LoadAssetContainerOptions` (`packages/tools/viewer/src/viewer.ts:115`). The engine-side function actually invoked is `LoadAssetContainerAsync` from `core/Loading/sceneLoader` (`packages/tools/viewer/src/viewer.ts:36`). For the engine-level loader, see `../19-loaders-and-serializers/scene-loader.md`.

#### Environment (IBL + skybox)

`packages/tools/viewer/src/viewer.ts:2317-2337`:

```ts
public async loadEnvironment(url: string, options?: LoadEnvironmentOptions, abortSignal?: AbortSignal): Promise<void>
public async resetEnvironment(options?: EnvironmentOptions, abortSignal?: AbortSignal): Promise<void>
```

`EnvironmentOptions` has `lighting?: boolean` and `skybox?: boolean` (`packages/tools/viewer/src/viewer.ts:604-616`). `LoadEnvironmentOptions` adds an optional `extension` (`packages/tools/viewer/src/viewer.ts:618-627`). When passing `"auto"`, the viewer uses the inline base64 `.env` from `defaultEnvironment.ts`. Cube textures (`.env`), HDR (`.hdr`), and (when the dependency is present) EXR are supported through the core texture types imported in `viewer.ts:9-13`.

`environmentConfig` (intensity / blur / rotation) is a get/set pair backed by `EnvironmentParams` (`packages/tools/viewer/src/viewer.ts:1131-1145`; type at `:137-152`).

#### Post-processing

`packages/tools/viewer/src/viewer.ts:1243-1270` — `postProcessing` getter / setter consuming `Partial<PostProcessing>`. The `PostProcessing` shape is `{ toneMapping: ToneMapping; contrast: number; exposure: number; ssao: SSAOOptions }` (`:161-181`). Tone-mapping values are `"none" | "standard" | "aces" | "neutral"` (`:104-105`), SSAO is `"enabled" | "disabled" | "auto"` (`:107-108`). When `ssao === "enabled"` and an SSAO2 pipeline isn't yet loaded, the lazy import `LazySSAODependenciesPromise` pulls it in dynamically (`packages/tools/viewer/src/viewer.ts:63-72`).

#### Shadows

`packages/tools/viewer/src/viewer.ts:1157-1169`:

```ts
public get shadowConfig(): Readonly<ShadowParams>
public async updateShadows(value: Partial<Readonly<ShadowParams>>): Promise<void>
```

`ShadowQuality` is `"none" | "normal" | "high"` (`:101-102`). High-quality shadows use the `IblShadowsRenderPipeline`; the constructor rejects the combination `quality === "high"` with `ssao === "enabled"` at `:967-969`.

#### Animation control

`packages/tools/viewer/src/viewer.ts:1455-1535` and `:2537-2562`:

- `animations: readonly string[]`
- `selectedAnimation: number` (set to `-1` to stop)
- `isAnimationPlaying: boolean`
- `animationSpeed: number`
- `animationProgress: number` (0-1)
- `toggleAnimation()`, `playAnimation()`, `pauseAnimation()` (async)

#### Camera

`packages/tools/viewer/src/viewer.ts:1100-1126` — `cameraAutoOrbit` getter/setter (`CameraAutoOrbit` defined at `:120-135`).

`packages/tools/viewer/src/viewer.ts:2637-2656`:

```ts
public resetCamera(reframe?: boolean): void
public updateCamera(pose: { alpha?: number; beta?: number; radius?: number; targetX?: number; targetY?: number; targetZ?: number }): void
```

#### Hot spots

`packages/tools/viewer/src/viewer.ts:1567-1591` — `hotSpots: Record<string, HotSpot>` setter and `camerasAsHotSpots: boolean`.

`packages/tools/viewer/src/viewer.ts:2809-2879`:

```ts
public getHotSpotToRef(query: Readonly<ViewerHotSpotQuery>, result: ViewerHotSpotResult): boolean
public queryHotSpot(name: string, result: ViewerHotSpotResult): boolean
public focusHotSpot(name: string): boolean
```

`ViewerHotSpotQuery` is a union of `{ type: "surface", meshIndex, ... HotSpotQuery }` and `{ type: "world", position, normal }` (`:634-661`). `ViewerHotSpotResult` carries `screenPosition`, `worldPosition`, `visibility` (-1..1) (`:673-688`).

`CreateHotSpotFromCamera(...)` (exported from `index.ts`) builds a world-type hotspot from a `Camera` position; the function is declared at `packages/tools/viewer/src/viewer.ts:388` and is invoked from the `camerasAsHotSpots` path (`packages/tools/viewer/src/viewer.ts:2939`).

#### Reset semantics

`packages/tools/viewer/src/viewer.ts:2680-2761`:

```ts
public reset(...flags: ResetFlag[])
```

`ResetFlag` is `"source" | "environment" | "camera" | "animation" | "post-processing" | "material-variant" | "shadow"` (`:99`). Without flags it resets everything that has a `DefaultViewerOptions` default.

#### Dispose

`packages/tools/viewer/src/viewer.ts:2763-2801` — clears every `Observable`, disposes abort controllers, the active model, all cached models, shadows, and the scene. Note: `dispose()` is overridden by `CreateViewerForCanvas` to also dispose the engine, resize/intersection observers, and the context-lost listener (`packages/tools/viewer/src/viewerFactory.ts:164-169`).

### `ViewerDetails`

`packages/tools/viewer/src/viewer.ts:426-466` — the payload handed to `onInitialized`. Exposes `scene`, `camera` (the underlying `ArcRotateCamera`), `model`, `suspendRendering(): IDisposable`, `markSceneMutated()`, `async pick(x, y)`, and `isIdle: boolean`. `suspendRendering` returns a token; rendering only resumes when every outstanding token is disposed.

### `ViewerOptions` and `DefaultViewerOptions`

`packages/tools/viewer/src/viewer.ts:471-602`. Notable defaults:

```ts
clearColor: [0, 0, 0, 0],
autoSuspendRendering: true,
environmentConfig: { intensity: 1, blur: 0.3, rotation: 0 },
environmentLighting: "auto",
environmentSkybox: "none",
cameraAutoOrbit: { enabled: false, delay: 2000, speed: 0.05 },
postProcessing: { toneMapping: "neutral", contrast: 1, exposure: 1, ssao: "auto" },
shadowConfig: { quality: "none" },
useRightHandedSystem: false,
```

`packages/tools/viewer/src/viewer.ts:575-602`.

### `CreateViewerForCanvas` factory

`packages/tools/viewer/src/viewerFactory.ts:48`. `CanvasViewerOptions` is `ViewerOptions & { onFaulted?: (error: Error) => void }` plus one of `{ engine?: undefined } & AbstractEngineOptions`, `{ engine: "WebGL" } & EngineOptions`, or `{ engine: "WebGPU" } & WebGPUEngineOptions` (`packages/tools/viewer/src/viewerFactory.ts:10-14`). `GetDefaultEngine()` chooses WebGPU only when chromium reports `"gpu" in navigator` (`:27-38`). On WebGPU initialization failure the factory falls back to WebGL (`:97-113`).

After construction the factory:

- Wires a `ResizeObserver` and defers the engine `resize()` to `onBeforeRenderObservable` (avoids flicker) (`:131-146`).
- Wires an `IntersectionObserver` so off-screen canvases suspend rendering automatically (`:149-161`).
- Overrides `viewer.dispose` to also tear down the engine and observers (`:164-169`).

### `<babylon-viewer>` custom element (`ViewerElement` + `HTML3DElement`)

`packages/tools/viewer/src/viewerElement.ts:158` defines `abstract class ViewerElement<ViewerClass extends Viewer = Viewer> extends LitElement` — the reusable base.

`packages/tools/viewer/src/viewerElement.ts:1559-1568` registers the concrete element:

```ts
@customElement("babylon-viewer")
export class HTML3DElement extends ViewerElement {
    public constructor(options?: Readonly<CanvasViewerOptions>) {
        super(Viewer, options);
    }
}
```

Two-way property bindings between the element attributes and the `Viewer` are declared in `_propertyBindings` (`packages/tools/viewer/src/viewerElement.ts:176-282`). Bound properties include `clearColor`, `skyboxBlur`, `environmentIntensity`, `environmentRotation`, `toneMapping`, `contrast`, `exposure`, `ssao`, `cameraAutoOrbit` / speed / delay, `animationSpeed`, `selectedAnimation`, `selectedMaterialVariant`, `hotSpots`, `camerasAsHotSpots`. Each binding registers an `Observable` listener on the viewer side and the element setter on the DOM side.

#### DOM event map

`packages/tools/viewer/src/viewerElement.ts:118-134` lists the custom events bubbled up via `dispatchEvent`:

| DOM event | Source observable |
|---|---|
| `viewerready` | `_viewerLock` resolves after `CreateViewerForCanvas` |
| `viewerrender` | After every rendered frame (`viewerElement.ts` render loop) |
| `environmentchange`, `environmentconfigurationchange` | `viewer.onEnvironmentChanged`, `onEnvironmentConfigurationChanged` |
| `environmenterror`, `modelerror` | Forwarded as `ErrorEvent` |
| `shadowsconfigurationchange` | `viewer.onShadowsConfigurationChanged` |
| `modelchange` | `viewer.onModelChanged` (carries the new source) |
| `loadingprogresschange` | `viewer.onLoadingProgressChanged` |
| `selectedanimationchange`, `animationspeedchange`, `animationplayingchange`, `animationprogresschange` | Animation observables |
| `selectedmaterialvariantchange` | `viewer.onSelectedMaterialVariantChanged` |

#### `ConfigureCustomViewerElement`

`packages/tools/viewer/src/viewerElement.ts:1571-1586`:

```ts
export function ConfigureCustomViewerElement(elementName: string, options: Readonly<CanvasViewerOptions>) {
    customElements.define(elementName, class extends HTML3DElement {
        public constructor() { super(options); }
    });
}
```

This is how the [viewer-configurator](./viewer-configurator.md) registers `<configured-babylon-viewer>` with snippet-loaded `ViewerOptions` (`packages/tools/viewer-configurator/src/components/babylonViewer/viewer.tsx:57`).

### `<babylon-viewer-annotation>` element

`packages/tools/viewer/src/viewerAnnotationElement.ts:13` — `@customElement("babylon-viewer-annotation")` registers `HTML3DAnnotationElement`. The element must be a direct child of `<babylon-viewer>` (`packages/tools/viewer/src/viewerAnnotationElement.ts:97-100`); it tracks the named hotspot via `viewerElement.queryHotSpot(name, result)` on every `viewerrender` event (`:108-127`) and uses `attachInternals()` to expose CSS custom states (`:state(invalid)`, `:state(back-facing)`) so authors can style the marker without JS. Default rendering is a CSS bubble with the hotspot name (`:152-155`).

## Rollup pipeline (published package)

### `rollup.config.lib.mjs` — library bundle to `lib/`

`packages/public/@babylonjs/viewer/rollup.config.lib.mjs:1`

- **Input**: the internal package source `../../../tools/viewer/src/index.ts` (`:13`).
- **External**: every `@babylonjs/(core|loaders|materials)` import — peers, not bundled (`:14`).
- **Plugins**: `rewriteDevImports({ core: "@babylonjs/core", loaders: "@babylonjs/loaders" })` rewrites the internal `core/...` / `loaders/...` aliases to their public counterparts, then `typescript` and `nodeResolve` (`:26`).
- **Output**: ESM only, sourcemaps on, preserves named exports, appends `.js` to externals (`:17-31`).
- **`onwarn`**: throws on any warning — bundle is treated as warning-free (`:27-30`).

A second config in the same file emits the `.d.ts` rollup using `rollup-plugin-dts` (`:33-41`).

### `rollup.config.dist.esm.mjs` — self-contained browser bundles to `dist/`

`packages/public/@babylonjs/viewer/rollup.config.dist.esm.mjs:1`

- **Input**: same as the lib rollup (`:12`).
- **Aliases**: `core` / `loaders` / `materials` redirect to the local `@dev/*/dist` builds — these ARE bundled into the output (no externals) (`:21-27`).
- **Output**: two configs sharing the base — `babylon-viewer.esm.js` (max) and `babylon-viewer.esm.min.js` (terser-minified, template-literal-minified, plus the `Sonda` bundle visualization plugin) (`:37-54`).

The README confirms how the dist bundles are consumed without a bundler (`packages/public/@babylonjs/viewer/readme.md:36-43`): `<script type="module" src="https://cdn.jsdelivr.net/npm/@babylonjs/viewer/dist/babylon-viewer.esm.min.js">`.

## Analyze and coverage workflow (internal package)

### `rollup.config.common.mjs` — shared base config

`packages/tools/viewer/rollup.config.common.mjs:1` — exports `createConfig(outDir)` which builds against the source with `preserveModules: true`, no source maps, ES output, and `alias` entries pointing `core` / `loaders` / `materials` at the `@dev/*/dist` builds (`:8-35`). Preserving module structure is essential for the folder-size flame chart.

### `rollup.config.analyze.mjs` — `npm run bundle:analyze`

`packages/tools/viewer/rollup.config.analyze.mjs:1` — extends the common config with `terser`, `minifyTemplateLiterals`, and `rollup-plugin-visualizer` (`raw-data` template emitted as `dist/analyze/stats.json`) (`:6-7`). Combined with `npm run analyze` (`packages/tools/viewer/package.json:19`) it invokes `scripts/folderSizeFlameChart.mjs` to render a flame chart of `dist/analyze/**/*.js`.

`npm run import-chains -- <substring>` reads the same `stats.json` and prints every import chain that pulled the matching module into the bundle (`packages/tools/viewer/package.json:20`, `packages/tools/viewer/README.md:22-29`).

### `rollup.config.coverage.mjs` — `npm run bundle:coverage`

`packages/tools/viewer/rollup.config.coverage.mjs:1` — same common base, output to `dist/coverage/original`. `npm run instrument` then runs `nyc instrument` against that directory to produce `dist/coverage/instrumented` (`packages/tools/viewer/package.json:21`). The dev server (`vite.config.mjs`) listens on `/api/saveCoverage` for the runtime to POST collected coverage data (`packages/tools/viewer/vite.config.mjs:32-50`).

### `generateCoverageReports.mjs`

`packages/tools/viewer/generateCoverageReports.mjs:1` — invoked by `npm run report-coverage`. It runs `nyc report --reporter html --reporter json-summary`, opens the report (`:17-21`), and then renders a second flame chart that scales each file's size by its uncovered statement percentage so users can see the byte cost of unused code (`:23-45`).

### Three Vite dev apps

`packages/tools/viewer/test/apps/web/` houses three HTML harnesses:

| HTML | Loaded script | Purpose |
|---|---|---|
| `index.html` | `/packages/tools/viewer/src/index.ts` | Full live-edit dev app with drag-drop, hotspot drawing demo, inspector toggle, engine toggle (WebGL/WebGPU) (`packages/tools/viewer/test/apps/web/index.html:180-397`). |
| `analyze.html` | `/packages/tools/viewer/dist/analyze/tools/viewer/src/index.js` | Verifies the analyze bundle actually runs (`packages/tools/viewer/test/apps/web/analyze.html:26`). |
| `coverage.html` | Instrumented bundle | Same as analyze but instrumented for coverage collection. |
| `test.html` | `/packages/tools/viewer/src/index.ts` | Minimal page used by Playwright visual tests (`packages/tools/viewer/test/apps/web/test.html:23`). |

`packages/tools/viewer/vite.config.mjs:16-19` prints the dev URL for each on startup. The dev server defaults to port `1342` (overridable via `VIEWER_PORT`).

## Test setup

### Playwright E2E + visualization

The Babylon monorepo's top-level `playwright.config.ts:1` defines a single `defineConfig` shared across all tools. Project `"viewer"` is registered in `packages/tools/tests/playwright.utils.ts:82-86`:

```ts
{
    name: "viewer",
    testMatch: "packages/tools/viewer/test/viewer.test.ts",
    use: getUseDefinition("Viewer"),
},
```

The test file itself (`packages/tools/viewer/test/viewer.test.ts:1-1156`) loads `test.html` from the viewer dev server. URL composition (`:8-9`):

```ts
const viewerUrl =
    (process.env.VIEWER_BASE_URL || getGlobalConfig().baseUrl.replace(cdnPort, process.env.VIEWER_PORT || ":1342"))
    + "/packages/tools/viewer/test/apps/web/test.html" + snapshot;
```

The test harness waits for at least 50 rendered frames after each test to flush async WebGPU validation errors (`:36-45`) and fails on unhandled page errors or BJS-prefixed console errors. Visual snapshots are written under `packages/tools/tests/test/visualization/ReferenceImages/` (top-level config, `playwright.config.ts:51`).

### Memory leak harness

The `testsMemoryLeaks` tool reads `VIEWER_PORT` / `VIEWER_BASE_URL` for the viewer scenario (`packages/tools/testsMemoryLeaks/src/config.ts:31`).

## Dev story / hot-reload

`packages/tools/viewer/vite.config.mjs:25` enables HMR by default and can be disabled with `ENABLE_HOT_RELOAD=false`. HTTPS is opt-in with `ENABLE_HTTPS=true`. Aliases redirect every `core`, `loaders`, `inspector`, `materials`, `serializers`, `gui`, `addons`, and `shared-ui-components` import to the corresponding `@dev/*/dist` build (`packages/tools/viewer/vite.config.mjs:56-66`) so a single `npm run watch` in `dev/core` will live-reload the viewer.

The published-package directory has its own much smaller `packages/public/@babylonjs/viewer/vite.config.mjs:1` that runs a static test page against the built `lib/` and `dist/` on port `1343`.

## Relationship to other packages

- **React / framework wrappers**: There is no `@babylonjs/viewer-react` package in this repository (verified by grep on `viewer-react` / `viewer/react`). The intended React story is to import `@babylonjs/viewer` for its side effect and reference `<babylon-viewer>` directly inside JSX — exactly what the [viewer-configurator](./viewer-configurator.md) does via its `IHTML3DElementAttributes` JSX declaration (`packages/tools/viewer-configurator/src/components/babylonViewer/viewer.tsx:26-35`).
- **Snippet server**: the viewer itself does not talk to the snippet server; the configurator does, then injects the resulting `ViewerOptions` through `ConfigureCustomViewerElement` (`packages/tools/viewer-configurator/src/components/babylonViewer/viewer.tsx:47-57`).
- **Sandbox**: the [sandbox](./sandbox.md) does NOT use `@babylonjs/viewer`; it talks to `core`/`loaders` directly through `SceneLoader` and `FilesInput`.
- **Loaders / glTF**: `Viewer`'s static initializer calls `registerBuiltInLoaders` (`packages/tools/viewer/src/viewer.ts:805`), which wires the glTF 2.0 loader. See `../19-loaders-and-serializers/scene-loader.md` and `../19-loaders-and-serializers/README.md`.
- **Inspector**: the dev harness wires the inspector through a dynamic `import("inspector/inspector")` and `ShowInspector(viewerDetails.scene, ...)` (`packages/tools/viewer/test/apps/web/index.html:320-332`). See `../20-inspector-and-debug/inspector-usage.md`.
