# Packages Tools Package Notes

## Table Of Contents

1. [Graph And Visual Editors](#graph-and-visual-editors)
2. [Smart Filters And Viewer Tools](#smart-filters-and-viewer-tools)
3. [Hosted Apps And Local Servers](#hosted-apps-and-local-servers)
4. [Test And Utility Packages](#test-and-utility-packages)

## Graph And Visual Editors

### `packages/tools/nodeEditor`

- Package: `@tools/node-editor`
- Purpose: Node Material Editor for `core/Materials/Node/nodeMaterial`; supports material, postprocess, Smart Filter, particle, procedural, and Gaussian modes.
- Public API: `src/index.ts` re-exports `NodeEditor`; `src/nodeEditor.ts` exposes `NodeEditor.Show(options)` and `INodeEditorOptions`.
- Options: requires `nodeMaterial`; optional `hostElement`, `customSave`, `customLoadObservable`, `backgroundColor`.
- Source anchors: `src/graphEditor.tsx`, `src/globalState.ts`, `src/blockTools.ts`, `src/serializationTools.ts`, `src/graphSystem/registerTo*`, `src/components/preview`, `src/components/nodeList`, `src/components/propertyTab`.
- Development notes: adding a material block usually touches `blockTools.ts`, display/property ledgers, default input/port design, and sometimes custom property UI.
- Gotcha: serialization temporarily changes `Texture.SerializeBuffers` based on `DataStorage("EmbedTextures")`.

### `packages/tools/guiEditor`

- Package: `@tools/gui-editor`
- Purpose: visual editor for Babylon GUI `AdvancedDynamicTexture` and 2D controls.
- Public API: `src/index.ts` re-exports `GUIEditor`; `src/guiEditor.ts` exposes async `GUIEditor.Show(options, embed?)` and `IGUIEditorOptions`.
- Options: `liveGuiTexture`, `customLoad`, `customSave`, `currentSnippetToken`, `customLoadObservable`, `hostElement`.
- Source anchors: `src/workbenchEditor.tsx`, `src/diagram/workbench.tsx`, `src/diagram/artBoard.tsx`, `src/guiNodeTools.ts`, `src/keyboardManager.ts`, `src/components/guiList`, `src/components/propertyTab/propertyGrids/gui`, `src/components/sceneExplorer`.
- Development notes: embedded use reuses existing state when an existing host and snippet token are passed.
- Gotcha: clipboard, cut/paste, and keyboard listeners register on the host document, so embedded hosts must account for event capture.

### `packages/tools/nodeGeometryEditor`

- Package: `@tools/node-geometry-editor`
- Purpose: editor for procedural `core/Meshes/Node/nodeGeometry`.
- Public API: `src/index.ts` re-exports `NodeGeometryEditor`; `src/nodeGeometryEditor.ts` exposes `NodeGeometryEditor.Show(options)`.
- Options: requires `nodeGeometry`; optional `hostScene`, `hostMesh`, `hostElement`, `customSave`, `customLoadObservable`, `backgroundColor`.
- Source anchors: `src/graphEditor.tsx`, `src/blockTools.ts`, `src/serializationTools.ts`, `src/graphSystem/*`, `src/components/preview/previewManager.ts`.
- Development notes: if `hostMesh` is passed, the editor resync path builds the geometry and updates that mesh.
- Gotcha: preview imports serializers and materials paths; `registerElbowSupport.ts` still imports Node Material connection-point types as a copy-forward detail.

### `packages/tools/nodeParticleEditor`

- Package: `@tools/node-particle-editor`
- Purpose: editor for `core/Particles/Node/nodeParticleSystemSet`.
- Public API: `src/index.ts` re-exports `NodeParticleEditor`; `src/nodeParticleEditor.ts` exposes `NodeParticleEditor.Show(options)`.
- Options: requires `nodeParticleSet` and `hostScene`; optional `hostElement`, `customSave`, `customLoadObservable`, `backgroundColor`, `disposeOnClose` defaulting to `true`.
- Source anchors: `src/graphEditor.tsx`, `src/blockTools.ts`, `src/serializationTools.ts`, `src/graphSystem/display`, `src/graphSystem/properties`, `src/components/preview`.
- Development notes: display managers cover emitter, system, update, trigger, and condition nodes; property managers cover mesh shape, texture source, input, and debug settings.
- Gotcha: custom load notifies `onBuildRequiredObservable`, unlike several sibling editors that notify `onBuiltObservable`.

### `packages/tools/nodeRenderGraphEditor`

- Package: `@tools/node-render-graph-editor`
- Purpose: editor for `core/FrameGraph/Node/nodeRenderGraph`, render passes, post-processes, layers, textures, and GUI frame-graph blocks.
- Public API: `src/index.ts` re-exports `NodeRenderGraphEditor`; `src/nodeRenderGraphEditor.ts` exposes `NodeRenderGraphEditor.Show(options)`.
- Options: requires `nodeRenderGraph`; optional `hostScene`, `hostElement`, `customSave`, `customLoadObservable`, `customBlockDescriptions`.
- Source anchors: `src/blockTools.ts`, `src/graphEditor.tsx`, `src/serializationTools.ts`, `src/components/propertyTab/textureMemoryUsagePropertyTabComponent.tsx`, `src/graphSystem/display/postProcessDisplayManager.ts`, `src/components/preview/previewManager.ts`.
- Development notes: `GlobalState.noAutoFillExternalInputs` mirrors `nodeRenderGraph.options.autoFillExternalInputs === false`; undo preserves host-provided external inputs.
- Gotcha: GUI frame-graph integration uses `gui/2D/FrameGraph/renderGraphGUIBlock`; Vite aliases `gui` to built output, so GUI dist can be part of the inner loop.

### `packages/tools/flowGraphEditor`

- Package: `@tools/flow-graph-editor`
- Purpose: visual builder/debugger/tester for `core/FlowGraph`, including execution controls, variables, multi-graph coordinator tabs, scene preview, snippets, templates, and glTF interactivity workflows.
- Public API: `src/index.ts` re-exports `FlowGraphEditor`; `src/flowGraphEditor.ts` exposes `FlowGraphEditor.Show(options)` and `IFlowGraphEditorOptions`.
- Options: requires `flowGraph`; optional `hostScene`, `hostElement`, `customSave`, `customLoadObservable`.
- Source anchors: `src/allBlockNames.ts`, `src/blockTools.ts`, `src/compositeTemplates.ts`, `src/serializationTools.ts`, `src/sceneContext.ts`, `src/variableUtils.ts`, `src/components/graphControls`, `src/components/graphTabBar`, `src/components/variables`, `src/components/preview/scenePreviewComponent.tsx`, `src/components/help/helpContent.ts`.
- Development notes: if the graph already has a coordinator, the editor uses it for multi-graph mode. Serialization is coordinator-level but supports legacy single-graph data.
- Gotcha: `MANUAL.md` says updates there must be reflected in `src/components/help/helpContent.ts`.

### `packages/tools/vsm`

- Package: `@tools/visual-state-manager`
- Purpose: early Visual State Manager skeleton; README says it is not ready for public use.
- Public API: `src/index.ts` exports `VSM` from `src/vsm.ts`; `VSM.Show({ hostElement? })` renders the React workbench or opens a popup.
- Source anchors: `src/stateMachine/*`, `src/actions/*`, `src/components/*`, `src/context/*`, `src/initialLayout.tsx`, `src/workbench.tsx`.
- Development notes: depends on `@dev/core`, `@dev/gui`, `@dev/shared-ui-components`, and React.
- Gotcha: `VSM_PORT` defaults to `1342`, which conflicts with viewer; the workbench currently hardcodes a scene mesh named `"sphere"`.

## Smart Filters And Viewer Tools

### `packages/tools/smartFiltersEditorControl`

- Package: `@tools/smart-filters-editor-control`
- Purpose: reusable React graph/editor control used by the Smart Filters editor application and debugger extension.
- Public API: `src/index.ts` exports `SmartFilterEditorControl`, `SmartFilterEditorOptions`, `GlobalState`, block registration helpers, serialization helpers, texture cache, log types, editor block helpers, and webcam helpers.
- Source anchors: `src/smartFilterEditorControl.ts`, `src/graphSystem/*`, `src/components/{preview,propertyTab,log,nodeList}`, `src/configuration/*`, `src/sharedComponents/*`, `src/helpers/*`.
- Development notes: editability depends on passing `rebuildRuntime`; without it, the control installs a read-only lock for structural edits.
- Gotcha: preview and WebGL1 state are persisted in `localStorage`.

### `packages/tools/smartFiltersEditor`

- Package: `@tools/smart-filters-editor`
- Purpose: Vite web app for creating and editing Smart Filters; deployed as the Smart Filters Editor.
- Entrypoint: `index.html` loads `src/app.ts`.
- Source anchors: `src/app.ts`, `src/smartFilterRenderer.ts`, `src/customBlockManager.ts`, `src/smartFilterLoadSave/*`, `src/blockRegistration/*`, `src/texturePresets.ts`.
- Development notes: the app hosts `SmartFilterEditorControl.Show(options)` and wires Smart Filter deserialization, custom block registration, runtime rendering, optimization toggles, load/save/copy/paste, texture presets, and snippet server integration.
- Gotcha: local development needs Smart Filter source and asset watchers/builds first; optimizer and custom blocks use `localStorage`; snippet URLs use `https://snippet.babylonjs.com`.

### `packages/tools/smartFiltersDebugger`

- Package: `@tools/smart-filters-debugger`
- Purpose: local Chrome/Edge Manifest V3 extension for inspecting a page's current Smart Filter.
- Entrypoints: `src/assets/manifest.json`, `src/background.ts`, `src/editorLauncher.ts`.
- Source anchors: `rollup.config.umd.mjs`, `src/assets/icons/*`.
- Development notes: the background script injects `scripts/editorLauncher.js` into frames in the `MAIN` world; the launcher reads `window.currentSmartFilter` and `window.thinEngine`, then calls `SmartFilterEditorControl.Show({ engine, filter })`.
- Gotcha: intended for local "Load unpacked" use from `packages/tools/smartFiltersDebugger/dist`; structure edits and input texture changes are documented as unsupported.

### `packages/tools/viewer`

- Package: `@tools/viewer`
- Purpose: alpha source implementation for the new `@babylonjs/viewer`.
- Public API: `src/index.ts` exports `Viewer`, `DefaultViewerOptions`, `CreateHotSpotFromCamera`, `ViewerHotSpotResult`, `CreateViewerForCanvas`, `ViewerElement`, `HTML3DElement`, `ConfigureCustomViewerElement`, `HTML3DAnnotationElement`, and option/detail types.
- Source anchors: `src/viewer.ts`, `src/viewerFactory.ts`, `src/viewerElement.ts`, `src/viewerAnnotationElement.ts`, `src/Shaders/*`, `src/ShadersWGSL/*`, `test/viewer.test.ts`, `test/apps/web/*`.
- Development notes: `viewer.ts` is the pure JS layer, `viewerFactory.ts` binds a viewer to a canvas, and `viewerElement.ts` exposes the web component layer.
- Gotcha: package `npm run test` intentionally exits with an error; use the root Playwright viewer project. The default engine prefers WebGPU on Chromium when available, and high shadows conflict with SSAO enabled.

### `packages/tools/viewer-configurator`

- Package: `@tools/viewer-configurator`
- Purpose: React/Fluent modular tool for visually configuring viewer options and generating HTML/JSON snippets.
- Entrypoint: `index.html` loads `src/index.tsx`, which calls `MakeModularTool` with `ViewerServiceDefinition` and `ConfiguratorServiceDefinition`.
- Source anchors: `src/viewerService.tsx`, `src/configuratorService.tsx`, `src/components/babylonViewer/viewer.tsx`, `src/components/configurator/configurator.tsx`, `src/modelLoader.ts`.
- Development notes: depends on `@tools/viewer`, `@dev/core`, `@dev/loaders`, `@dev/materials`, `@dev/shared-ui-components`, Fluent UI, dnd-kit, and React.
- Gotcha: Vite aliases `viewer` to `../viewer/dist/tsbuild`, so build viewer first. Snippet generation currently emits `skybox-intensity` and `skybox-rotation`, while `viewerElement.ts` expects `environment-intensity` and `environment-rotation`.

## Hosted Apps And Local Servers

### `packages/tools/playground`

- Package: `@tools/playground`
- Purpose: full Babylon.js Playground app with Monaco, snippet save/load, multi-file V2 runner, render canvas, examples, metadata, engine switching, and inspector integration.
- Public API: `src/index.ts` exports `Playground`; `src/playground.tsx` exposes `Playground.Show(hostElement, mode, version, bundles)`.
- Source anchors: `src/components`, `src/tools`, `src/tools/monaco`, `public/scenes`, `public/textures`, `test/unit`, `test/interactions.playground.test.ts`.
- Hosted pages: `index.html`, `debug.html`, `full.html`, and `frame.html` load `/index.js` and then `/src/main.ts`; production `public/index.js` loads Babylon bundles and `babylon.playground.js`.
- Development notes: runtime relies on global `BABYLON`; Vite rewrites `@dev/core` and `core` imports to `globalThis.BABYLON`.
- Gotcha: local bootstrap expects Babylon Server on `1337` unless using distribution/version/snapshot query paths.

### `packages/tools/sandbox`

- Package: `@tools/sandbox`
- Purpose: hosted model/texture viewer for glTF, GLB, OBJ, Babylon, and other loader-backed assets, with drag/drop, URL loading, PWA file handling, environment controls, inspector, and reflector mode.
- Public API: `src/index.ts` exports `Sandbox`; `src/sandbox.tsx` exposes `Sandbox.Show(...)` and `Sandbox.CaptureScreenshotAsync(...)`.
- Source anchors: `src/components/renderingZone.tsx`, `src/components/reflectorZone.tsx`, `src/tools/environmentTools.ts`, `Assets`, `public/manifest.webmanifest`, `public/sw.js`, `test/interaction.sandbox.test.ts`.
- Hosted pages: dev `index.html` loads `/src/main.ts`; production `public/index.html` loads physics libraries and `public/index.js`, which loads Babylon bundles and `babylon.sandbox.js`.
- Development notes: dev mode aliases source packages; production externalizes to `BABYLON`, `BABYLON.GUI`, and `ADDONS`.
- Gotcha: dev mode does not follow the same CDN bootstrap path as production.

### `packages/tools/devHost`

- Package: `@tools/dev-host`
- Purpose: small Vite app for focused ES module runtime scenarios while developing engine features.
- Entrypoint: `index.html` loads `/src/index.ts`; it routes by lowercase `?exp=` to `lottie`, `bodytracking`, or default `testscene`.
- Source anchors: `src/testScene`, `src/lottie`, `src/bodyTracking`, `src/babylon.glTF2Interface.ts`, `readme.md`.
- Development notes: useful for source-level runtime checks where a full Playground or Sandbox cycle is too heavy.
- Gotcha: default port `1338` overlaps Playground. `playwright.devhost.config.ts` starts this server for dev-host tests.

### `packages/tools/babylonServer`

- Package: `@tools/babylon-server`
- Purpose: local CDN and demo/test host for UMD Babylon bundles, declaration files, static wasm/physics assets, and simple scene pages.
- Entrypoints: Vite plugin in `vite.config.ts`; helper APIs `LoadPlaygroundAsync` and `GetPlaygroundId` in `src/playground.ts`; UMD global wrappers under `src/core`, `src/gui`, `src/loaders`, `src/inspector`, `src/accessibility`, and related package folders.
- Source anchors: `vite.config.ts`, `declarationConfigDev.json`, `scripts/ensureUmdBuilds.mjs`, `scripts/ensureDeclarationBuilds.mjs`, `scripts/generateScripts.js`, `public/*`, `src/sceneJs.js`, `src/sceneTs.ts`.
- Development notes: watches selected `packages/dev/*/src` and `packages/tools/*/src` directories and rebuilds affected UMD packages with `build:dev:fast`.
- Gotcha: `serve` first runs declaration and UMD freshness checks; `NO_WATCH=true`, `ENABLE_LIVE_RELOAD=true`, and `ENABLE_HTTPS=true` alter behavior.

### `packages/tools/reflector`

- Package: `@tools/reflector`
- Purpose: small WebSocket bridge for reflecting a scene from Inspector into Sandbox reflector mode.
- Entrypoint: `src/index.ts` starts a `ws` server, pairs two connected clients, broadcasts `$$connected` and `$$disconnected`, and forwards messages.
- Relationships: `packages/dev/core/src/Misc/reflector.ts` sends serialized scene data; `packages/tools/sandbox/src/components/reflectorZone.tsx` receives it; `packages/dev/inspector-v2/src/components/tools/reflectorTools.tsx` exposes the UI.
- Gotcha: the server only works with two clients. `start:ssl` expects `cert/cert.pem` and `cert/key.pem`; SSL server creation currently hardcodes listen port `1234` in source.

## Test And Utility Packages

### `packages/tools/accessibility`

- Package: `@tools/accessibility`
- Purpose: renders accessible HTML twins for Babylon scene nodes and GUI controls so screen readers and keyboard users can interact with 3D content.
- Public API: `src/index.ts` exports `HtmlTwin`; main entry is `HTMLTwinRenderer.Render(scene, options?)` in `src/HtmlTwin/htmlTwinRenderer.ts`.
- Source anchors: `README.md`, `src/HtmlTwin/htmlTwinSceneTree.tsx`, `src/HtmlTwin/htmlTwinItemAdapter.tsx`, `src/HtmlTwin/htmlTwinNodeItem.ts`, `src/HtmlTwin/htmlTwinGUIItem.ts`.
- Development notes: imports `core/*` and `gui/*`; public packaging flows through `packages/public/@babylonjs/accessibility` and `packages/public/umd/babylonjs-accessibility`.
- Gotcha: README and source differ on where the React host is mounted; check current source before changing DOM assumptions.

### `packages/tools/ktx2Decoder`

- Package: `@tools/ktx2decoder`
- Purpose: dev-source KTX2 decoder/transcoder implementation for public `@babylonjs/ktx2decoder` and UMD `babylonjs-ktx2decoder`.
- Public API: `src/index.ts` re-exports `KTX2Decoder`, `KTX2FileReader`, `Transcoder`, `TranscoderManager`, WASM/ZSTD helpers, and transcoder classes.
- Source anchors: `src/ktx2Decoder.ts`, `src/ktx2FileReader.ts`, `src/transcodeDecisionTree.ts`, `src/Transcoders/*`, `src/wasmMemoryManager.ts`, `src/zstddec.ts`, `rollup.config.umd.mjs`.
- Development notes: imports decoder types from `packages/dev/core/src/Materials/Textures/ktx2decoderTypes.ts`; consumed by core KTX2 texture loading and by public package wrappers.
- Gotcha: reader rejects 3D textures, array textures, and cube textures; transcoder priority is registered in `src/ktx2Decoder.ts`.

### `packages/tools/snippetLoader`

- Package: `@tools/snippet-loader`
- Purpose: central load/parse/save utility for Babylon snippet server payloads, including playground V1/V2, node editors, GUI, animation, particles, sprites, and shader material snippets.
- Public API: `src/index.ts` exports `LoadSnippet`, `ParseSnippetResponse`, `CreateTypeScriptTranspiler`, `FetchSnippet`, `SaveSnippet`, constants, and result/input types from `src/types.ts`.
- Source anchors: `src/snippetLoader.ts`, `src/fetchSnippet.ts`, `src/saveSnippet.ts`, `src/types.ts`.
- Development notes: used by Playground load/save managers, Flow Graph Editor preview, Babylon Server, and visualization tests.
- Gotcha: `FetchSnippet("ABC#2")` requests `ABC/2`; no revision becomes `/0`. `moduleFormat: "script"` expects global `BABYLON`.

### `packages/tools/tests`

- Package: `@tools/tests`
- Purpose: main repo test harness package for Vitest checks, Playwright visualization/interaction/performance/audio tests, ES6 import smoke tests, and bundle-size reports.
- Public scripts: `test`, `test:debug`, `update`, `build`, `test:es6-packages`, `analyse`, `generate-file-size-report`, `test:playwright`.
- Source anchors: `build.mjs`, `playwright.utils.ts`, `test/playwright/visualizationPlaywright.utils.ts`, `test/visualization/config.json`, `test/audioV2/*`, `test/performance/*`.
- Development notes: uses `@tools/test-tools` for browser helpers and `@tools/snippet-loader` for playground snippet preloading.
- Gotcha: root `playwright.config.ts` does not start Babylon Server; tests assume `localhost:1337` or `CDN_BASE_URL`.

### `packages/tools/testsMemoryLeaks`

- Package: `@tools/memory-leak-tests`
- Purpose: Memlab-based memory leak runner for Babylon scenes, playground snippets, viewer pages, and package-focused scenarios.
- Public entrypoints: `src/index.ts` exports the library and runs CLI when invoked; `src/cli.ts` parses `--suite`, `--scenario`, `--work-dir`, `--chromium-binary`, `--no-fail-fast`, `--skip-warmup`, and `--list`.
- Source anchors: `src/scenarios.ts`, `src/runner.ts`, `src/browserActions.ts`, `src/filters.ts`.
- Development notes: root scripts `test:memory-leaks*` and `test:integration` call this package.
- Gotcha: scenarios assume Babylon Server/viewer URLs from `GetGlobalConfig` and page globals such as `window.BABYLON`, `#babylon-canvas`, and optional `window.gc`.

### `packages/tools/testTools`

- Package: `@tools/test-tools`
- Purpose: reusable browser test helpers consumed by integration, performance, visualization, audio, viewer, sandbox, playground, and graph-tool tests.
- Public API: `src/index.ts` exports `getGlobalConfig`, `src/utils.ts`, and `src/visualizationUtils.ts`.
- Key APIs: `evaluateInitEngine`, `evaluateCreateScene`, `evaluateRenderScene`, `evaluateDisposeScene`, `comparePerformance`, `checkPerformanceOfScene`, `logPageErrors`, `evaluatePrepareScene`.
- Development notes: `postcompile` copies declaration support from `src/window.d.ts` to `dist`.
- Gotcha: helpers mutate `window.engine` and `window.scene` and expect Babylon Server pages with `#babylon-canvas`.

### `packages/tools/eslintBabylonPlugin`

- Package: `eslint-plugin-babylonjs`
- Purpose: custom ESLint plugin for Babylon repository docs, imports, and build-safety rules.
- Public API: `src/index.ts` exports the CommonJS plugin object.
- Rules: `babylonjs/syntax`, `babylonjs/available`, `babylonjs/existing`, `babylonjs/no-cross-package-relative-imports`, `babylonjs/no-directory-barrel-imports`, `babylonjs/no-downlevel-iteration`, `babylonjs/require-context-save-before-apply-states`.
- Development notes: root `eslint.config.mjs` imports `packages/tools/eslintBabylonPlugin/dist/index.js`, so `npm run build:tools` builds it before lint.
- Gotcha: several rules rely on repo `tsconfig.json` path mappings and TypeScript parser services.

