# Sandbox

## What it is

The Babylon Sandbox is the public drag-and-drop model viewer hosted at `sandbox.babylonjs.com`. It is a React app whose central canvas accepts drag-dropped `.glb`/`.gltf`/`.obj`/`.babylon`/`.splat`/`.ply`/`.sog`/`.spz`/`.stl` files plus environment textures (`.dds`/`.env`/`.exr`/`.hdr`), wires them through `core/Loading/sceneLoader` and `core/Misc/filesInput`, renders the result, and exposes the Inspector for further introspection. It supports two side modes triggered by the host name or `?reflector` query: a "3D commerce" preset that flips the tone mapper to KHR PBR neutral, and a "reflector" mode that streams scene state from a remote `ws://` endpoint instead of loading local files. It is installable as a PWA via a manifest plus service worker, accepts files via the `LaunchQueue` API on installed launches, and falls back to a `<input type="file">` picker otherwise.

For the underlying loaders see `../19-loaders-and-serializers/scene-loader.md` and `../19-loaders-and-serializers/files-input.md`. For the Inspector wiring see `../20-inspector-and-debug/inspector-usage.md`.

## Package metadata

`packages/tools/sandbox/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/sandbox` (`packages/tools/sandbox/package.json:2`) |
| `private` | `true` (`packages/tools/sandbox/package.json:3`) |
| `main` / `module` | `dist/index.js` (`packages/tools/sandbox/package.json:9-10`) |
| `types` | `dist/index.d.ts` (`packages/tools/sandbox/package.json:8`) |
| `sideEffects` | `true` (`packages/tools/sandbox/package.json:36`) |
| Runtime deps | `react`, `react-dom` (`packages/tools/sandbox/package.json:23-26`) |
| Dev deps | `@dev/build-tools`, `@dev/core`, `@dev/loaders`, `@dev/inspector`, `@types/dagre`, `@types/react`, `@types/react-dom` (`packages/tools/sandbox/package.json:27-35`) |

Scripts (`packages/tools/sandbox/package.json:11-22`):

- `serve` / `serve:dev` → `vite` (Vite dev server)
- `serve:https` → `vite --host :: --https`
- `serve:prod` → `vite build && vite preview`
- `build` → `npm run clean && npm run compile` (TypeScript declaration build)
- `build:deployment` → `npm run clean && vite build` (production bundle)
- `postcompile` → `build-tools -c pa`

Dev server defaults to port `1339` (`packages/tools/sandbox/vite.config.ts:7`):

```ts
port: parseInt(process.env.SANDBOX_PORT ?? "1339"),
```

Aliases redirect the `core`, `gui`, `loaders`, `serializers`, `materials`, `addons`, `shared-ui-components` imports to `@dev/*/dist` builds (`packages/tools/sandbox/vite.config.ts:8-16`).

## HTML entry points

| File | Purpose |
|---|---|
| `index.html` (dev) | Vite-served dev page: `<div id="host-element">` + `<script type="module" src="/src/main.ts">` (`packages/tools/sandbox/index.html:28-30`). |
| `public/index.html` (prod) | CDN-hosted production page that loads Ammo, Havok, Cannon, and Oimo from CDN then `index.js` (`packages/tools/sandbox/public/index.html:44-49`). |
| `public/index.js` | CDN bootstrap — sequentially loads `babylon.js`, addons, loaders, serializers, materials, GUI, and inspector v2 from `https://preview.babylonjs.com`, then loads the generated `babylon.sandbox.js` shim and calls `BABYLON.Sandbox.Show(hostElement, versionInfo)` (`packages/tools/sandbox/public/index.js:46-70`, `:168-172`). |

The production split (CDN UMDs + generated shim) exists because the sandbox is shipped via the Babylon CDN — `BABYLON` must be defined globally before any sandbox code runs. The shim is emitted by a custom Vite plugin (see [Build pipeline](#build-pipeline)).

## Source layout (`packages/tools/sandbox/src/`)

| File | Lines | Role |
|---|---|---|
| `main.ts` | 39 | Vite entry. Dev mode shows immediately with version `"dev"`; production waits for the `babylonSandboxReady` event before calling `Sandbox.Show` (`packages/tools/sandbox/src/main.ts:13-39`). |
| `sandbox.tsx` | 649 | The `Sandbox` React root component. Owns URL parsing, drop text, error overlay, welcome dialog, PWA install prompt, folder-access prompt, and `Sandbox.Show` / `Sandbox.CaptureScreenshotAsync` static APIs (`packages/tools/sandbox/src/sandbox.tsx:48`). |
| `globalState.ts` | 69 | Singleton-ish bag of observables and config flags shared across all sandbox components (`packages/tools/sandbox/src/globalState.ts:6`). |
| `index.ts` | 1 | Re-exports `./sandbox`. |
| `legacy/legacy.ts` | 10 | Side-effect file that publishes `Sandbox` on `globalThis.BABYLON.Sandbox` for the CDN bootstrap (`packages/tools/sandbox/src/legacy/legacy.ts:1-11`). |
| `components/renderingZone.tsx` | 456 | The actual `Engine` + `FilesInput` host. Drag-drop, texture loading, camera framing, lighting, gltf plugin hooks. |
| `components/reflectorZone.tsx` | 140 | WebSocket-driven scene mirror — `ws://${hostname}:${port}` (`packages/tools/sandbox/src/components/reflectorZone.tsx:24`). |
| `components/footer.tsx` | 185 | Footer toolbar (toggle inspector, switch engine, open file, environment, screenshot dropdown, etc). |
| `components/animationBar.tsx` | 164 | Animation slider / play/pause / speed. |
| `components/welcomeDialog.tsx` | 60 | First-run dialog shown when launching from `?from=3dviewer`. |
| `components/dropUpButton.tsx`, `footerButton.tsx`, `footerFileButton.tsx` | small | Footer UI primitives. |
| `tools/environmentTools.ts` | 95 | Skybox presets, env texture loading (`.env`/`.hdr`/`.exr`), per-skybox rotation (`packages/tools/sandbox/src/tools/environmentTools.ts:12`). |
| `tools/localStorageHelper.ts` | 33 | LocalStorage wrapper for the default skybox index and welcome-dialog "do not show again" flag (`packages/tools/sandbox/src/tools/localStorageHelper.ts:3`). |
| `scss/` | — | Sandbox stylesheets. |
| `img/`, `Assets/` | — | Logos, fullscreen logo, icons. |
| `public/` | — | PWA manifest, service worker, CDN bootstrap. |

## Lifecycle / entry flow

1. `public/index.js` sequences CDN script tags (Ammo, Havok, Cannon, Oimo, then Babylon `babylon.js`/addons/loaders/serializers/materials/gui/inspector), then loads `babylon.sandbox.js` (`packages/tools/sandbox/public/index.js:168-172`).
2. `babylon.sandbox.js` (generated at build time) injects all CSS as `<style>` blocks, loads the Vite-built ES module entry, and registers `BABYLON.Sandbox.Show(...)` as a stub that dispatches `babylonSandboxReady` (`packages/tools/sandbox/vite.config.ts:78-98`).
3. `src/main.ts:22-38` listens for that event and calls the real `Sandbox.Show(hostElement, versionInfo)`.
4. `Sandbox.Show` calls `React.createRoot(hostElement).render(<Sandbox …/>)` (`packages/tools/sandbox/src/sandbox.tsx:638-642`).
5. The `Sandbox` constructor parses the URL via `_checkUrl` (`packages/tools/sandbox/src/sandbox.tsx:270-398`) and wires global observables. It also calls `EnvironmentTools.HookWithEnvironmentChange(this._globalState)` to start tracking skybox changes (`packages/tools/sandbox/src/sandbox.tsx:123`).
6. The first render mounts either `<RenderingZone>` (default) or `<ReflectorZone>` (when reflector mode is active) (`packages/tools/sandbox/src/sandbox.tsx:438-442`).
7. `RenderingZone.componentDidMount` creates the engine (WebGPU iff `?webgpu` and `navigator.gpu` exists), instantiates a `FilesInput` for drag-and-drop, and either loads `assetUrl` from the query string or waits for files (`packages/tools/sandbox/src/components/renderingZone.tsx:69-189`).

## URL parameters

`Sandbox._checkUrl` parses `location.search` (`packages/tools/sandbox/src/sandbox.tsx:288-397`):

| Param | Effect |
|---|---|
| `3dcommerce` | Sets `commerceMode = true`, forces KHR PBR neutral tone mapping in `RenderingZone.onSceneLoaded` (`packages/tools/sandbox/src/components/renderingZone.tsx:300-303`). Same effect when the host starts with `3dcommerce`. |
| `from=3dviewer` | Loads the welcome Yeti model from `https://assets.babylonjs.com/meshes/YetiSmall.glb`, sets the Studio skybox, and may show the welcome dialog (`packages/tools/sandbox/src/sandbox.tsx:299-314`). |
| `asset` / `asseturl` | `globalState.assetUrl` — loaded at startup via `RenderingZone.loadAssetFromUrl` (`packages/tools/sandbox/src/components/renderingZone.tsx:374-396`). |
| `autorotate` | Enables `ArcRotateCamera`'s `useAutoRotationBehavior`. |
| `camera` | Index of the camera to activate after load (`:173-175`). |
| `cameraposition` | Comma-separated `Vector3` for camera position. |
| `clearcolor` | Hex color (no `#`). |
| `environment` | URL for a `.env`/`.hdr`/`.exr` skybox. |
| `kiosk=true` | Hides the footer. |
| `skybox=false` | Suppresses default skybox creation. |
| `tonemapping` | `standard` / `aces` / `khr_pbr_neutral`. |
| `reflector`, `hostname`, `port` | Switches to reflector mode and configures the WebSocket endpoint (`packages/tools/sandbox/src/sandbox.tsx:379-394`). Also triggered when host starts with `reflector`. |
| `webgpu` (in `location.href`) | Selects WebGPU when `navigator.gpu` is present (`packages/tools/sandbox/src/components/renderingZone.tsx:70`). |

## Supported file extensions

`Sandbox._getSupportedExtensions` queries `BABYLON.GetRegisteredSceneLoaderPluginMetadata()` and produces the human-readable string shown in the drop text (`packages/tools/sandbox/src/sandbox.tsx:405-425`). The fallback when the API is missing is `"babylon, gltf, glb, obj, ply, sog, splat, spz or stl"` (`packages/tools/sandbox/src/sandbox.tsx:406`). The `.json` extension is filtered out because the Splat loader registers it generically (`packages/tools/sandbox/src/sandbox.tsx:411`).

Texture-only drops are routed through `IsTextureAsset` (`packages/tools/sandbox/src/components/renderingZone.tsx:33-46`) which whitelists `ktx`, `ktx2`, `png`, `jpg`, `jpeg`, `webp`. A texture drop creates a 1×1 unlit-PBR plane scaled to the texture's aspect ratio and shows the texture in the inspector preview (`packages/tools/sandbox/src/components/renderingZone.tsx:332-372`).

Environment drops (`.dds`/`.env`/`.exr`/`.hdr`) are diverted to `EnvironmentTools.SkyboxPath` and replace the IBL without resetting the scene (`packages/tools/sandbox/src/components/renderingZone.tsx:137-146`).

## Drag-and-drop pipeline (`FilesInput`)

`RenderingZone.initEngine` creates a `FilesInput` with the engine, the scene-loaded callback, and an `onProcessFileCallback` that intercepts texture and environment files before they reach the scene loader (`packages/tools/sandbox/src/components/renderingZone.tsx:103-158`). Key wiring:

- `FilesInput.FilesToLoad[name] = file` — companion textures/.bin files are registered so the glTF loader can find them (`packages/tools/sandbox/src/components/renderingZone.tsx:142`).
- `filesInput.loadAsync` is replaced with a function that diverts texture-only drops to `loadTextureAsset(...)` and otherwise delegates to `SceneLoader.LoadAsync("file:", sceneFile, this._engine, onProgress)` (`packages/tools/sandbox/src/components/renderingZone.tsx:160-173`).
- `filesInput.monitorElementForDragNDrop(this._canvas)` attaches the listeners (`packages/tools/sandbox/src/components/renderingZone.tsx:175`).
- `globalState.filesInput` and `onFilesInputReady` notify the welcome-mode and PWA launch-queue logic in `sandbox.tsx` that the input is ready (`packages/tools/sandbox/src/components/renderingZone.tsx:177-178`).

## PWA + LaunchQueue support

The sandbox ships as a PWA via `public/manifest.webmanifest` and `public/sw.js`. `sandbox.tsx` registers two pieces of platform integration:

- **`beforeinstallprompt`** is captured to surface a custom install button (`packages/tools/sandbox/src/sandbox.tsx:126-132`). The deferred event is held in `_deferredInstallPrompt` and surfaced from `_handleInstallClickAsync` (`:246-258`).
- **`launchQueue`** (Chromium PWA file handler API) is wired in `_setupLaunchQueueHandler` (`packages/tools/sandbox/src/sandbox.tsx:551-580`). Files opened from the OS (double-click) flow through here. For file types that may need sibling files (`gltf`, `obj`, `babylon`) the sandbox first shows a folder-access prompt (`:467-489`) so it can call `showDirectoryPicker` in response to a user click (it cannot do so directly from the launch-queue callback, which is not a user gesture). The picked directory is recursed and all files are registered into `FilesInputStore.FilesToLoad` (`:522-537`).

## Welcome dialog and "do not show again"

`LocalStorageHelper.GetWelcomeDialogDismissed()` (`packages/tools/sandbox/src/tools/localStorageHelper.ts:23-25`) reads the `"WelcomeDialogDismissed"` key. The dialog is shown only on `?from=3dviewer` launches that are not already running as a PWA and haven't been previously dismissed (`packages/tools/sandbox/src/sandbox.tsx:307-313`). The PWA `beforeinstallprompt` handler also clears that flag so the dialog re-appears if the user has uninstalled (`packages/tools/sandbox/src/sandbox.tsx:129-130`).

There is **no recently-opened files list** and **no IndexedDB storage** — the only persistent state is the active skybox index and the welcome-dialog dismissal flag in localStorage.

## Inspector integration

The sandbox prefers Inspector v2 when present and falls back to the legacy `scene.debugLayer` (`packages/tools/sandbox/src/globalState.ts:40-53`):

```ts
const inspectorV2Module: InspectorV2Module | undefined = (<any>globalThis).INSPECTOR;
if (inspectorV2Module?.ShowInspector) {
    this._inspectorToken = inspectorV2Module.ShowInspector(this.currentScene);
} else {
    this.currentScene.debugLayer.show();
}
```

`GlobalState.showDebugLayer` / `hideDebugLayer` are called from the footer button. The active token is disposed on hide. The Inspector bundle itself is loaded by the CDN bootstrap script (`packages/tools/sandbox/public/index.js:53-58`). See `../20-inspector-and-debug/inspector-usage.md`.

## Reflector mode

When triggered (host starts with `reflector`, or `?reflector`), the central content is `<ReflectorZone>` instead of `<RenderingZone>` (`packages/tools/sandbox/src/sandbox.tsx:438-441`). The reflector opens a `WebSocket` to `ws://${reflector.hostname}:${reflector.port}` and listens for server messages (default port `1234`, default hostname `localhost`, `packages/tools/sandbox/src/sandbox.tsx:278`). Messages starting with the `$$` prefix are treated as serialized scene updates (`packages/tools/sandbox/src/components/reflectorZone.tsx:11-30`). See [reflector](./reflector.md) for the engine-side reflector code that produces these messages.

## Screenshot API

`Sandbox.CaptureScreenshotAsync(size, mimeType?)` is exposed as a static method on the class for embedders (`packages/tools/sandbox/src/sandbox.tsx:644-647`):

```ts
public static async CaptureScreenshotAsync(size: IScreenshotSize | number, mimeType?: string): Promise<string> {
    const scene = await this._SceneLoadedDeferred.promise;
    return await CreateScreenshotAsync(scene.getEngine(), scene.activeCamera!, size, mimeType);
}
```

The static `_SceneLoadedDeferred` resolves the first time a scene loads successfully (`packages/tools/sandbox/src/sandbox.tsx:177`).

## Build pipeline

`packages/tools/sandbox/vite.config.ts` configures:

- The common dev configuration (port, aliases, productionExternals mapping like `babylonjs` → `BABYLON`, `babylonjs-gui` → `BABYLON.GUI`, etc., `:17-24`).
- A `babylonDevExternalsPlugin` (build-only) that rewrites every `core/...` / `gui/...` etc. import to access through `globalThis.BABYLON.*` (`:36-44`). This means the production bundle contains zero Babylon code — it all comes from the CDN UMDs.
- A `generate-sandbox-shim` plugin that emits `dist/babylon.sandbox.js` at build time (`:60-100`). The shim inlines CSS as `<style>` tags (so screenshots in Playwright never catch FOUC) and registers `BABYLON.Sandbox.Show` as a stub that captures args and dispatches `babylonSandboxReady`.

## Tests

`packages/tools/sandbox/test/interaction.sandbox.test.ts:1` is a Playwright spec that loads the sandbox at the URL composed from `getGlobalConfig().baseUrl` with the dev port replaced by `SANDBOX_PORT` (default `:1339`) (`packages/tools/sandbox/test/interaction.sandbox.test.ts:11-13`). The `waitForSandboxReady` helper waits for `#canvasZone` and `document.fonts.ready` before screenshots to avoid FOUC (`:21-26`). The sandbox project is registered in the shared Playwright config (`packages/tools/tests/playwright.utils.ts:67-71`).

`packages/tools/sandbox/test/LogoSandbox.png` is the visual reference image (other reference images live under `packages/tools/tests/test/visualization/ReferenceImages/`, set by `playwright.config.ts:51`).

## Relationship to other tools

- **`@dev/loaders`** is a direct dev dependency, ensuring all glTF/.glb/OBJ/STL/SPLAT loaders are registered (`packages/tools/sandbox/package.json:30`). See `../19-loaders-and-serializers/scene-loader.md`.
- **`@dev/inspector`** powers the optional Inspector v2 panel. See `../20-inspector-and-debug/inspector-usage.md`.
- **Reflector** — `ReflectorZone` connects to a Babylon Reflector server. See [reflector](./reflector.md).
- **`@babylonjs/viewer`** — the sandbox does NOT use the new viewer; the viewer's `RenderingZone`-equivalent logic is hand-rolled here for backward compatibility with reflector, PWA, multi-engine, and 3D commerce features.
- **CDN bootstrap** — Production loads `babylon.js` from `https://preview.babylonjs.com` and `Inspector v2` from the same path (`packages/tools/sandbox/public/index.js:43-58`). Localhost dev (`hostname === "localhost"` and not standalone PWA) uses the babylon-server at port `1337` instead (`packages/tools/sandbox/public/index.js:60-69`).
