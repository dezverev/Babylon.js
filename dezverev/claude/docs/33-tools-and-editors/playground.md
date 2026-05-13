# Playground

## What it is

The Babylon.js Playground is the public live-editing app at `playground.babylonjs.com`. It is the only first-party tool that compiles user JS/TS in the browser via Monaco's `monaco-editor` plus Microsoft's `@typescript/ata` ambient type-acquisition service, executes the result against a Babylon engine that is pulled from CDN as a UMD, and shares the resulting snippet via `https://snippet.babylonjs.com`. The editor is a multi-file (V2 manifest) workspace with file tabs, file explorer, search-in-files, code-lens for local packages, and a custom code analysis service. The Run output goes into a side-by-side `canvasZone` whose engine can be hot-swapped between WebGL1, WebGL2, and WebGPU. There is no published `@babylonjs/playground` npm package — this is an internal `@tools/playground` Vite app deployed via the CDN bootstrap pattern.

For the snippet protocol itself see [snippet-loader](./snippet-loader.md). For Inspector integration see `../20-inspector-and-debug/inspector-usage.md`.

## Package metadata

`packages/tools/playground/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/playground` (`packages/tools/playground/package.json:2`) |
| `private` | `true` (`packages/tools/playground/package.json:3`) |
| `sideEffects` | `true` (`packages/tools/playground/package.json:31`) |
| Dev runtime deps | `monaco-editor ^0.55.1`, `react`, `react-dom`, `@typescript/ata`, `es-module-lexer`, `@tools/snippet-loader`, `@dev/build-tools`, `@dev/core` |
| Build deps | `vite-plugin-svgr`, `@svgr/plugin-svgo`, `@types/uuid` (`packages/tools/playground/package.json:19-30`) |

Scripts (`packages/tools/playground/package.json:5-15`):

- `serve` / `serve:dev` → `vite`
- `serve:https` → `vite --host :: --https`
- `serve:prod` → `vite build && vite preview`
- `build:deployment` → `npm run clean && vite build` (the only build path that produces shippable assets)
- `typecheck` → `tsc -p tsconfig.build.json --noEmit`

Dev server defaults to port `1338` (`packages/tools/playground/vite.config.ts:114`):

```ts
port: parseInt(process.env.PLAYGROUND_PORT ?? "1338"),
```

The Vite config aliases only `shared-ui-components`; Babylon imports (`core/*`, `@dev/core`) are rewritten to `globalThis.BABYLON.*` at build time by the `babylonDevExternalsPlugin` (`packages/tools/playground/vite.config.ts:115-126`, `:137`).

## HTML entry points

The playground supports three runtime modes selected by the host page (the same JS bundle is reused; only the runtime mode passed to `Playground.Show` differs):

| File | `RuntimeMode` | Purpose |
|---|---|---|
| `index.html` | — | Vite dev entry (`packages/tools/playground/index.html:38-63`). |
| `full.html` | `Full = 1` | Standalone rendering page for embedding (no monaco UI) (`packages/tools/playground/full.html`). |
| `frame.html` | `Frame = 2` | Embeddable iframe variant with rendering + footer (`packages/tools/playground/frame.html`). |
| `debug.html` | — | Debug dev variant. |

`RuntimeMode` is defined at `packages/tools/playground/src/globalState.ts:15-19`:

```ts
export enum RuntimeMode {
    Editor = 0,
    Full = 1,
    Frame = 2,
}
```

The `Playground.render()` method branches on `runtimeMode` to render different React trees (`packages/tools/playground/src/playground.tsx:202-265`).

## Source layout

### Top-level

| File | Lines | Role |
|---|---|---|
| `src/main.ts` | 59 | Vite entry. Imports `monacoWorkerSetup`, waits for `babylonPlaygroundReady` event from the CDN shim, then dynamically imports `./playground` and calls `Playground.Show(...)` (`packages/tools/playground/src/main.ts:23-58`). |
| `src/playground.tsx` | 274 | The `Playground` React root. Owns `_globalState`, `SaveManager`, `LoadManager`, `ShortcutManager`. `Playground.Show(host, mode, version, bundles)` is the public entry (`packages/tools/playground/src/playground.tsx:268-273`). |
| `src/globalState.ts` | 156 | Observables + state shared across editor, renderer, save/load, snippet metadata, file manifest. Defines `EditionMode`, `RuntimeMode`, `ISaveOptions`, `IEngineSwitchDialogRequest`, `IDiagnosticInfo` (`packages/tools/playground/src/globalState.ts:9-57`). |
| `src/monacoWorkerSetup.ts` | 33 | Sets up `MonacoEnvironment.getWorker` to route `typescript`/`javascript` worker requests to a single pre-bundled IIFE in dev and to per-file workers in production (`packages/tools/playground/src/monacoWorkerSetup.ts:18-33`). |
| `src/index.ts` | 1 | Re-exports `./playground`. |
| `src/legacy/legacy.ts` | 10 | Side-effect file that publishes `Playground` on `globalThis.BABYLON.Playground` for the CDN bootstrap (`packages/tools/playground/src/legacy/legacy.ts:1-11`). |

### Component layer (`src/components/`)

| File | Lines | Role |
|---|---|---|
| `editor/monacoComponent.tsx` | (large) | Monaco host: tabs, file explorer, search panel, activity bar, drag-and-drop tab reorder, theme. Instantiates `MonacoManager` (`packages/tools/playground/src/components/editor/monacoComponent.tsx:46-86`). |
| `editor/fileExplorerComponent.tsx` | — | Sidebar file tree. |
| `editor/searchPanelComponent.tsx` | — | Search-in-files. |
| `editor/activityBarComponent.tsx` | — | Activity bar (explorer / search / session). |
| `editor/fileDialog.tsx`, `localSessionDialog.tsx` | — | Create/rename/duplicate file and local-session restore dialogs. |
| `rendererComponent.tsx` | 560 | The Babylon canvas, engine creation, FPS counter, Inspector mount point. |
| `headerComponent.tsx` | 91 | Top header with the snippet title. |
| `footerComponent.tsx` | 104 | Bottom footer with FPS, error display, and command bar mounting. |
| `commandBarComponent.tsx` | 364 | Run, Save, Download, New, Insert snippet, Format, Examples, etc. |
| `commandDropdownComponent.tsx` | 188 | Hamburger sub-menus (theme, font size, language, engine, debug layer). |
| `commandButtonComponent.tsx` | 28 | One toolbar button. |
| `examplesComponent.tsx` | 188 | Examples drawer — fetches Azure-Search-backed sample catalog from `babylonjs-newdocs.search.windows.net` (`packages/tools/playground/src/components/examplesComponent.tsx:26-27`). |
| `hamburgerMenu.tsx` | 187 | Mobile menu. |
| `metadataComponent.tsx` | 100 | Snippet title/description/tags dialog. |
| `qrCodeComponent.tsx` | 45 | QR code generator for share URLs (uses globally loaded jquery.qrcode). |
| `errorDisplayComponent.tsx` | 57 | Compilation/runtime error toast. |
| `engineSwitchDialog.tsx` | 91 | "Switch engine?" confirm dialog used when a loaded snippet requests a different engine (`packages/tools/playground/src/globalState.ts:151-155`). |
| `waitRingComponent.tsx` | 41 | Loading spinner — Playwright waits for this to disappear (`packages/tools/playground/test/interactions.playground.test.ts:21`). |

### Tools layer (`src/tools/`)

| File | Lines | Role |
|---|---|---|
| `monaco/monacoManager.ts` | 1086 | Orchestrator. Owns `EditorHost`, `FilesManager`, `TsPipeline`, `TypingsService` (ATA), `TemplatesService`, `CompletionService`, `CodeAnalysisService`, `DefinitionService`, `CodeLensService`, `CreateV2Runner` (`packages/tools/playground/src/tools/monaco/monacoManager.ts:37-49`). |
| `monaco/run/runner.ts` | — | V2 multi-file runner. `CreateV2Runner` is invoked by Run to bundle in-memory files and execute (`packages/tools/playground/src/tools/monaco/run/runner.ts`). |
| `monaco/files/*` | — | In-memory file system (`FilesManager`). |
| `monaco/ts/*` | — | TypeScript transpile pipeline. |
| `monaco/typings/*` | — | Ambient type acquisition (ATA) and local package resolution. |
| `monaco/language/*` | — | Shader languages and color provider registration. |
| `monaco/completion/*`, `monaco/codeLens/*`, `monaco/analysis/*`, `monaco/navigation/*` | — | Monaco IDE extensions. |
| `loadManager.ts` | 303 | URL → snippet load. Listens for `hashchange`, parses `/pg/<id>/revision/<n>` paths, falls back to `?pg=<id>&revision=<n>`. Delegates to `@tools/snippet-loader`'s `FetchSnippet` + `ParseSnippetResponse` (`packages/tools/playground/src/tools/loadManager.ts:7`). |
| `saveManager.ts` | 153 | Save flow. Calls `@tools/snippet-loader`'s `SaveSnippet` with `{ type: "playground", manifest, engine }` and updates `window.location` to the new ID#revision (`packages/tools/playground/src/tools/saveManager.ts:91-150`). |
| `downloadManager.ts` | 303 | "Download as zip" — dynamically loads `esbuild-wasm@0.21.5` from unpkg, bundles the V2 snapshot from the runner, and packages a single self-contained `index.html` into `playground-bundled.zip` via global JSZip + FileSaver (`packages/tools/playground/src/tools/downloadManager.ts:249-279`). |
| `snippet.ts` | 88 | `V2Manifest` type + `GenerateV2Manifest` + `PackSnippetData` (used for local save) (`packages/tools/playground/src/tools/snippet.ts:9-88`). |
| `localSession.ts` | 352 | LocalStorage-backed autosave / "last edit" recovery. |
| `playgroundCommandService.ts` | 291 | Wires keyboard shortcuts and toolbar commands. |
| `shortcutManager.ts` | 35 | Global shortcut registration. |
| `debounce.ts` | 61 | Debounce helper. |
| `utilities.ts` | 99 | localStorage helpers, language switching, `ParseQuery`, etc. |

### Public assets (`public/`)

| File | Purpose |
|---|---|
| `index.js` | CDN bootstrap. Defines `Versions` with `Latest`, `local`, `8.56.2`, `7.54.2`, ... entries — each is an ordered list of Babylon UMD bundle URLs (`packages/tools/playground/public/index.js:4-100+`). Sequentially loads them, then `babylon.playground.js`, then calls `BABYLON.Playground.Show(host, mode, version, bundles)`. |
| `babylon.playground.js` | Tiny shim that registers `BABYLON.Playground.Show` to dispatch the `babylonPlaygroundReady` event picked up by `main.ts` (`packages/tools/playground/public/babylon.playground.js:13-25`). |
| `templates.json` | Built-in code snippet templates (used by `TemplatesService`). |
| `procedural.json` | Procedural texture metadata used in examples. |
| `libs/jszip.min.js`, `libs/fileSaver.js` | Global JSZip + FileSaver used by `downloadManager.ts` (`packages/tools/playground/index.html:43-44`). |
| `scenes/`, `sounds/`, `textures/`, `imgs/` | Bundled assets used in stock playgrounds and the UI. |
| `workers/` | Pre-built Monaco worker artifacts emitted for production. |

## Boot sequence

1. `index.html` loads ordered scripts: typekit CSS, Font Awesome, DatGUI, JSZip, FileSaver, jQuery + jquery-qrcode, then Ammo / Havok / Recast / Cannon / Oimo / earcut / Assets.js from CDN (`packages/tools/playground/index.html:41-57`).
2. `public/index.js` is loaded (provides `Versions` global and the actual CDN script-loading logic).
3. `src/main.ts` is loaded as a `<script type="module">`. Because Babylon imports are rewritten to `globalThis.BABYLON.*`, `main.ts` must wait for `BABYLON` to exist — it does so by listening for the `babylonPlaygroundReady` event (`packages/tools/playground/src/main.ts:27-33`).
4. The CDN bootstrap's `BABYLON.Playground.Show` stub fires `babylonPlaygroundReady` (via the `babylon.playground.js` shim).
5. `main.ts` dynamically imports `./playground` and calls `Playground.Show(host, mode, version, bundles)`.
6. `Playground.Show` does `createRoot(hostElement).render(<Playground …/>)` (`packages/tools/playground/src/playground.tsx:268-273`).
7. The `Playground` constructor instantiates `SaveManager`, `LoadManager`, `ShortcutManager` (`packages/tools/playground/src/playground.tsx:113-117`). Each subscribes to `globalState` observables.
8. `LoadManager._checkHash` parses the URL on construction (`packages/tools/playground/src/tools/loadManager.ts:14-15`, `:108-150`). If a snippet ID is found, it fetches and hydrates the editor.

## Monaco integration

### `MonacoManager` (`packages/tools/playground/src/tools/monaco/monacoManager.ts`)

The `MonacoManager` constructor (`:62-…`) subscribes to ~all `globalState.on*RequiredObservable`s and routes them to the corresponding monaco / runner action. It owns the language toggle, file CRUD, hydration from a V2 manifest, and the Run pipeline.

Key sub-services (`packages/tools/playground/src/tools/monaco/monacoManager.ts:38-49`):

- `EditorHost` — wraps Monaco's editor instance.
- `FilesManager` — in-memory file system tied to monaco models.
- `TsPipeline` — TypeScript transpile pipeline.
- `TypingsService` — `@typescript/ata`-driven `.d.ts` acquisition + local package resolution.
- `TemplatesService`, `CompletionService`, `CodeAnalysisService`, `DefinitionService`, `CodeLensService` — IDE features.

The Run path produces a `V2Runner` via `CreateV2Runner` (`:20`) which bundles the in-memory files (with TS transpilation where needed), wires Blob-URL imports as `__pg__/<path>`, and ultimately calls `createScene` (or `createEngine` + `createScene`).

### Worker bundling

Monaco's ESM build ships ~1100 individual files. The playground works around this in three ways:

1. **Dev mode main thread** — a custom Vite plugin (`monaco-esm-bundle`) intercepts every `monaco-editor/*` resolveId and serves a single esbuild-bundled ESM virtual module (`packages/tools/playground/vite.config.ts:155-187`). CSS is injected at load time via inline `<style>` tags (`:42-110`).
2. **Dev mode workers** — `monaco-worker-bundle` plugin runs esbuild per-worker (editor / ts) and serves them at `/__monaco-worker-{editor,ts}.js` (`packages/tools/playground/vite.config.ts:188-220`). `MonacoEnvironment.getWorker` returns `new Worker(...)` pointing at those URLs (`packages/tools/playground/src/monacoWorkerSetup.ts:20-26`).
3. **Production** — `MonacoEnvironment.getWorker` points at pre-built `./ts.worker.js` and `./editor.worker.js` files emitted by the build (`packages/tools/playground/src/monacoWorkerSetup.ts:27-31`).

### TS vs JS toggle

`globalState.language` is `"JS"` or `"TS"` (`packages/tools/playground/src/globalState.ts:78`). It is persisted to localStorage under the `"language"` key. Default entry/active file paths flip between `index.js` and `index.ts` based on this value (`:93`, `:97`). `Utilities.SwitchLanguage(...)` (referenced from `loadManager.ts:187`) handles the round-trip when a loaded snippet's language disagrees with the current setting.

## Snippet server (load + save)

`globalState.SnippetServerUrl = "https://snippet.babylonjs.com"` (`packages/tools/playground/src/globalState.ts:68`). Both directions go through `@tools/snippet-loader`:

- **Load**: `LoadManager._processPlaygroundResultAsync` is invoked after `FetchSnippet` returns a parsed `IPlaygroundSnippetResult` (`packages/tools/playground/src/tools/loadManager.ts:158-200+`). On engine mismatch it shows the engine switch dialog (`:165-181`). On multi-file payloads it sends a `V2Manifest` through `onV2HydrateRequiredObservable` so `MonacoManager` can rebuild the workspace.
- **Save**: `SaveManager._saveSnippetAsync` builds a `V2Manifest` via `GenerateV2Manifest`, calls `SaveSnippet({ type: "playground", manifest, engine: activeEngineVersion }, { snippetUrl, snippetId, metadata })`, and patches the URL — preserving `/pg/<id>/revision/<n>` paths if used, falling back to `#<id>#<rev>` hashes otherwise (`packages/tools/playground/src/tools/saveManager.ts:99-150`).

URL forms supported by `LoadManager._checkHash` (`packages/tools/playground/src/tools/loadManager.ts:108-150`):

| URL form | Effect |
|---|---|
| `#<id>` or `#<id>#<rev>` | Standard hash load. |
| `?pg=<id>&revision=<n>` (no hash) | Converted to `#<id>#<n>`. |
| `/pg/<id>` or `/pg/<id>/revision/<n>` | Path-based load; the Save flow preserves this URL shape. |

## Local save / load

`SaveManager._localSaveSnippet` writes a JSON file via `showSaveFilePicker` (FileSystem Access API) — single-file output of `PackSnippetData(globalState)` (`packages/tools/playground/src/tools/saveManager.ts:52-85`). `LoadManager._pickJsonFileAsync` uses `showOpenFilePicker` to restore that JSON (`packages/tools/playground/src/tools/loadManager.ts:66-95`). Both fall back gracefully on cancellation.

`localSession.ts` (`packages/tools/playground/src/tools/localSession.ts`) keeps an autosaved last-edit copy in `localStorage` under per-user keys so a crash or close doesn't lose work.

## Download as zip

`DownloadManager.downloadAsync()` (`packages/tools/playground/src/tools/downloadManager.ts:249-279`):

1. Asks the runner for a `V2PackSnapshot` (`:13-20`) — the manifest, the rewritten code with `__pg__/...` import specifiers, and the resolved CDN bare-import map.
2. Loads `esbuild-wasm@0.21.5` ESM from `https://unpkg.com` via `importShim` (`:25-46`).
3. Runs an esbuild build with two plugins — a snapshot-loader for `__pg__/...` (`:65-96`) and a CDN-loader for bare imports — producing a single bundled JS string.
4. Wraps that bundle in `index.html` (`_buildSingleFileHtmlFromBundle`).
5. Uses globally-loaded `JSZip` + `saveAs` to emit `playground-bundled.zip` (`packages/tools/playground/src/tools/downloadManager.ts:265-268`).

## Examples loader

`ExamplesComponent` (`packages/tools/playground/src/components/examplesComponent.tsx:26-27`, `:60-90+`) fetches the official examples catalog from Babylon's docs Azure Search index:

```
https://babylonjs-newdocs.search.windows.net/indexes/playgrounds/docs
    ?api-version=2020-06-30&$top=1000
    &api-key=820DCA4087091C0386B0F0A266710390
    &$filter=isMain%20eq%20true
```

Each entry has `title`, `documentationPage`, `imageUrl`, `playgroundId`, `description`, `category`. The component groups them by `category`. Clicking an entry loads the playground by ID through the standard hash-based flow.

## Tests

The Playwright project `"playground"` is registered at `packages/tools/tests/playwright.utils.ts:62-66`:

```ts
{
    name: "playground",
    testMatch: "**/*.playground.test.ts",
    use: getUseDefinition("Playground"),
},
```

`packages/tools/playground/test/interactions.playground.test.ts:1` is the desktop/mobile smoke test. The URL is composed from `getGlobalConfig().baseUrl` with `PLAYGROUND_PORT` (default `:1338`) (`packages/tools/playground/test/interactions.playground.test.ts:7`). The test waits for `#canvasZone`, `#monacoHost`, `#pg-header` visibility and `#wait-ring` to disappear (`:18-21`).

`packages/tools/playground/test/unit/` contains additional unit specs.

## Build pipeline (`vite.config.ts`)

Highlights from `packages/tools/playground/vite.config.ts:128-326`:

- **`babylonDevExternalsPlugin({ "@dev/core": "BABYLON", core: "BABYLON" })`** (`:137`) — rewrites every `core/...` / `@dev/core` import to `globalThis.BABYLON.*` so the production bundle has zero Babylon code.
- **`svgr` plugin** (`:138-146`) — converts SVG imports to React components (uses `@svgr/plugin-svgo` and `prefixIds` so multiple inlined SVGs don't collide on `id` attributes).
- **`monaco-esm-bundle`** virtual module + **`monaco-worker-bundle`** middleware (described above).
- Various production shim emitters that produce a `babylon.playground.js` analogue to the sandbox shim.

## Relationship to other tools

- **`@tools/snippet-loader`** (see [snippet-loader](./snippet-loader.md)) — single source of truth for both load (`FetchSnippet` / `ParseSnippetResponse` / `IPlaygroundSnippetResult`) and save (`SaveSnippet`). The playground does not call `fetch("https://snippet.babylonjs.com")` directly.
- **Inspector** — opened via `globalState.onInspectorRequiredObservable`. The Inspector v2 UMD is loaded by `public/index.js`. See `../20-inspector-and-debug/inspector-usage.md`.
- **Sandbox** — both rely on the same CDN bootstrap pattern (`BABYLON.<Tool>.Show` shim + `dispatchEvent` to bridge to the Vite ES module bundle). The sandbox bootstrap is documented in [sandbox](./sandbox.md).
- **Editors launched from the playground** — the CDN bootstrap also loads `nodeEditor`, `nodeGeometryEditor`, `nodeRenderGraphEditor`, `guiEditor` UMD bundles so the playground can open them inline (`packages/tools/playground/public/index.js:10-17`). Documentation for those lives in this folder: `node-material-editor.md`, `node-geometry-editor.md`, `node-render-graph-editor.md`, `gui-editor.md`.
- **No published npm package** — `@babylonjs/playground` does not exist on npm; deployment is via the CDN at `playground.babylonjs.com`. Confirmed by grep on `"@babylonjs/playground"` (no matches in the repo).
