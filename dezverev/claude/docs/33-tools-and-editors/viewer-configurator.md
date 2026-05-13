# Viewer Configurator

## What it is

The Viewer Configurator is a small React web app whose only job is to drive a live `@babylonjs/viewer` instance and emit the HTML snippet / JSON `ViewerOptions` that reproduce its current state. The user drops a model, fiddles with environment, post-processing, shadow, camera, animation, and hotspot settings, and the right pane shows two equivalent serializations (one to paste into a webpage, one to feed into the JS API). State is shared with other users by `POST`-ing the JSON payload to `https://snippet.babylonjs.com` and persisting the returned snippet ID in the URL hash. It is built on the `shared-ui-components/modularTool` shell so it composes a `ViewerService` and a `ConfiguratorService` rather than being a single monolithic component.

The configurator does **not** maintain its own renderer — it embeds the [viewer](./viewer.md) component and reads from it. See `../19-loaders-and-serializers/scene-loader.md` for the underlying model-loading machinery.

## Package metadata

`packages/tools/viewer-configurator/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/viewer-configurator` (`packages/tools/viewer-configurator/package.json:2`) |
| `private` | `true` (`packages/tools/viewer-configurator/package.json:3`) |
| `sideEffects` | `false` (`packages/tools/viewer-configurator/package.json:32`) |
| Runtime deps | `@dnd-kit/core`, `@dnd-kit/modifiers`, `@dnd-kit/sortable`, `@dev/core`, `@dev/loaders`, `@dev/materials`, `@dev/shared-ui-components`, `@tools/viewer` (`packages/tools/viewer-configurator/package.json:14-23`) |
| Dev deps | `@fluentui/react-components`, `@fluentui/react-icons`, `react`, `react-dom` (`packages/tools/viewer-configurator/package.json:24-31`) |

Scripts (`packages/tools/viewer-configurator/package.json:5-13`):

- `serve` / `serve:dev` → `vite`
- `serve:https` → `vite --host :: --https`
- `serve:prod` → `vite build && vite preview`
- `build` / `build:deployment` → `npm run clean && vite build`

The Vite dev server defaults to port `3003` (`packages/tools/viewer-configurator/vite.config.ts:8`):

```ts
port: parseInt(process.env.VIEWER_CONFIGURATOR_PORT ?? "3003"),
```

Aliases redirect `core`, `loaders`, `materials`, `viewer`, and `shared-ui-components` at the dev builds inside the monorepo (`packages/tools/viewer-configurator/vite.config.ts:9-15`).

## HTML host

`packages/tools/viewer-configurator/index.html:1` is the Vite entry — a single `<div id="root">` plus `<script type="module" src="/src/index.tsx">` (`:26-27`). Custom font is pulled from typekit (`:9`).

## Source layout (`packages/tools/viewer-configurator/src/`)

| File | Lines | Role |
|---|---|---|
| `index.tsx` | 15 | Boots the modular tool shell via `MakeModularTool` (`packages/tools/viewer-configurator/src/index.tsx:6`). |
| `viewerService.tsx` | 77 | Service that hosts the embedded viewer in the shell's central content area and exposes the viewer element + parsed `ViewerOptions` (`packages/tools/viewer-configurator/src/viewerService.tsx:13`). |
| `configuratorService.tsx` | 59 | Service that mounts the `Configurator` panel as a right-side pane and adds a toolbar Documentation button (`packages/tools/viewer-configurator/src/configuratorService.tsx:13`). |
| `modelLoader.ts` | 92 | `PickModel` / `LoadModel` helpers that route through `FilesInputStore` so glTF/.bin/.png companion files are recognized (`packages/tools/viewer-configurator/src/modelLoader.ts:43`). |
| `components/babylonViewer/viewer.tsx` | 86 | React wrapper that registers the custom element name `configured-babylon-viewer` and seeds it from the snippet referenced in `window.location.hash` (`packages/tools/viewer-configurator/src/components/babylonViewer/viewer.tsx:46-57`). |
| `components/configurator/configurator.tsx` | 1697 | All UI controls and the two snippet generators (HTML attributes + JSON options) (`packages/tools/viewer-configurator/src/components/configurator/configurator.tsx:929`, `:935`). |
| `components/icons.ts` | — | Babylon logo SVG used in the side-pane header. |

## Modular tool composition (`src/index.tsx`)

```ts
MakeModularTool({
    namespace: "ViewerConfigurator",
    containerElement: document.getElementById("root")!,
    serviceDefinitions: [ViewerServiceDefinition, ConfiguratorServiceDefinition],
    toolbarMode: "compact",
    showThemeSelector: true,
    rightPaneDefaultWidth: 400,
    rightPaneMinWidth: 300,
});
```

`packages/tools/viewer-configurator/src/index.tsx:6-14`. The `MakeModularTool` host is provided by `@dev/shared-ui-components/modularTool/modularTool`. The two service definitions wire themselves into the shell:

- `ViewerServiceDefinition` registers a central-content slot whose `component` renders the `Viewer` React wrapper (`packages/tools/viewer-configurator/src/viewerService.tsx:53-56`).
- `ConfiguratorServiceDefinition` registers a right-side pane and a toolbar item with `shellService.addSidePane({ ... })` / `addToolbarItem({ ... })` (`packages/tools/viewer-configurator/src/configuratorService.tsx:17-49`). The toolbar item opens `https://doc.babylonjs.com/toolsAndResources/viewerConfigurator` (`packages/tools/viewer-configurator/src/configuratorService.tsx:45`).

## How the embedded viewer is created

`packages/tools/viewer-configurator/src/components/babylonViewer/viewer.tsx:43-60` runs once on mount:

```ts
let options: ViewerOptions = {};
if (window.location.hash) {
    try {
        const id = window.location.hash.substring(1).replace("#", "/");
        const response = await fetch(`https://snippet.babylonjs.com/${id}`);
        options = JSON.parse((await response.json()).jsonPayload);
    } catch (error: unknown) {
        Logger.Error(`Failed to load snippet from URL: ${error}`);
    }
}

ConfigureCustomViewerElement("configured-babylon-viewer", options);
props.onOptionsLoaded(options);
```

`ConfigureCustomViewerElement` is the viewer's helper that calls `customElements.define(name, class extends HTML3DElement { constructor() { super(options); } })` (`packages/tools/viewer/src/viewerElement.ts:1575`). The configurator registers a uniquely-named element (`configured-babylon-viewer`) that internally uses the loaded snippet's options as its construction defaults.

Engine override via `?engine=webgl|webgpu` query param is honored at `packages/tools/viewer-configurator/src/components/babylonViewer/viewer.tsx:63-68`.

## Drag-and-drop model loading

`packages/tools/viewer-configurator/src/viewerService.tsx:30-46` attaches `dragover` (preventing default) and `drop` listeners on the viewer element. The drop handler delegates to `LoadModel` from `modelLoader.ts`, which:

1. Iterates over `DataTransfer.files`, identifies the scene file by extension against the `SceneLoader`'s registered plugin metadata (`packages/tools/viewer-configurator/src/modelLoader.ts:47-58`).
2. Registers companion files in `FilesInputStore.FilesToLoad` so the glTF loader can resolve `.bin` and image siblings (`packages/tools/viewer-configurator/src/modelLoader.ts:54-60`).
3. Calls `viewerElement.viewerDetails?.viewer.loadModel(source, options)` (`packages/tools/viewer-configurator/src/modelLoader.ts:77`).
4. Clears `FilesInputStore.FilesToLoad` afterwards so the global store doesn't leak between drops (`packages/tools/viewer-configurator/src/modelLoader.ts:81`).

`PickModel` is the same flow triggered through `<input type="file">` (`packages/tools/viewer-configurator/src/modelLoader.ts:85-91`).

## Snippet generation

`packages/tools/viewer-configurator/src/components/configurator/configurator.tsx:929-932` builds the HTML snippet:

```ts
const htmlSnippet = useMemo(() => {
    const formattedAttributes = attributes.map((attribute) => `\n  ${attribute}`).join("");
    return `<babylon-viewer ${formattedAttributes}\n>${children}\n</babylon-viewer>`;
}, [attributes, children]);
```

The attributes list (`:801-917`) only emits a property when its `configState.canReset` is true (i.e. it differs from the viewer's default), so the snippet stays minimal. Attributes emitted (when set): `source`, `environment` / `environment-lighting` + `environment-skybox`, `skybox-blur`, `clear-color`, `skybox-intensity`, `skybox-rotation`, `shadow-quality`, `tone-mapping`, `contrast`, `exposure`, `ssao`, `camera-orbit`, `camera-target`, `camera-auto-orbit` / `-speed` / `-delay`, `selected-animation`, `animation-speed`, `animation-auto-play`, `material-variant`, and `hotspots` (a single JSON blob).

Children: one `<babylon-viewer-annotation hotSpot="...">` per registered hotspot (`:920-926`).

The JSON snippet (`packages/tools/viewer-configurator/src/components/configurator/configurator.tsx:935-1057`) serializes the same state as a JS-style `ViewerOptions` object — same fields but using camelCase keys (`environmentLighting`, `environmentConfig: { blur, intensity, rotation }`, `postProcessing: { toneMapping, contrast, exposure, ssao }`, `shadowConfig: { quality }`, `cameraOrbit`, `cameraTarget`, `cameraAutoOrbit`, `selectedAnimation`, `animationSpeed`, `animationAutoPlay`, `selectedMaterialVariant`, `hotSpots`).

`outputFormat` toggle (HTML vs. JSON) determines which string is shown in the textarea (`:1305-1314`). The combobox content is rendered with a Fluent UI MessageBar describing how each format is consumed.

## Snippet server interaction

The Save and Load flows hit `https://snippet.babylonjs.com` directly without going through `@tools/snippet-loader`.

**Load** (`packages/tools/viewer-configurator/src/components/babylonViewer/viewer.tsx:48-55`) — on mount, if `window.location.hash` is non-empty:

```ts
const id = window.location.hash.substring(1).replace("#", "/");
const response = await fetch(`https://snippet.babylonjs.com/${id}`);
options = JSON.parse((await response.json()).jsonPayload);
```

The `#` separating snippet ID and revision is converted to `/` so the resulting URL is `https://snippet.babylonjs.com/<id>/<revision>`.

**Save** (`packages/tools/viewer-configurator/src/components/configurator/configurator.tsx:1203-1235`):

```ts
let url = "https://snippet.babylonjs.com";
if (window.location.hash) {
    url = `${url}/${window.location.hash.substring(1)}`;
}

const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ payload: jsonSnippet }),
});

const result = await response.json();
let id = result.id;
if (result.version) {
    id = `${id}#${result.version}`;
}
window.location.hash = id;
```

The button is disabled while the POST is in flight (`canSaveSnippet` state, `:1201-1232`). Errors go through a browser `alert`. Subsequent loads happen on a page reload by reading the new hash (so the configurator is effectively a deep-link generator).

**Copy** writes the HTML snippet to the clipboard via `navigator.clipboard.writeText(htmlSnippet)` (`packages/tools/viewer-configurator/src/components/configurator/configurator.tsx:1197-1199`).

## Persistence summary

| What | Where |
|---|---|
| Current configuration | The URL hash (e.g. `#abcde#3`). Reloading the page re-fetches the snippet and re-applies. |
| Theme | `shared-ui-components/modularTool` shell's theme persistence (handled by the shell, not the configurator code). |
| LocalStorage | None added by the configurator itself. |
| Snippet payload | Posted as `{ payload: jsonSnippet }`. The server returns `{ id, version }`. |

There is no local file save/download — the configurator round-trips through the public snippet service exclusively.

## Relationship to other tools

- **`@tools/viewer`** — direct dependency. The configurator only registers a custom element subclass through `ConfigureCustomViewerElement`; it never reaches into the `Viewer` class. See [viewer](./viewer.md).
- **`@dev/shared-ui-components/modularTool`** — the shell, theming, side-pane, and toolbar registration come from here. The same shell hosts other editors in this folder (NGE, NPE, NRG, flow graph editor, smart filters editor).
- **Snippet server** — `https://snippet.babylonjs.com`. The configurator talks to it directly via `fetch`; it does not go through `@tools/snippet-loader` (see [snippet-loader](./snippet-loader.md)). Engine-side, the same URL is `Constants.SnippetUrl` (`packages/dev/core/src/Engines/constants.ts:987`).
- **Documentation link** — toolbar Documentation button opens `https://doc.babylonjs.com/toolsAndResources/viewerConfigurator` (`packages/tools/viewer-configurator/src/configuratorService.tsx:45`).
