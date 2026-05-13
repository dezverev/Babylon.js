# 33 — Tools & Editors

`packages/tools/`

Companion tools that ship alongside the engine but live in a separate npm scope. These are the editors (NME / NGE / NPE / NRGE / GUI / FGE / Smart Filters), the runtime viewer/sandbox/playground hosts, the dev-time infrastructure (servers, ktx2 decoder, snippet loader, reflector, ESLint plugin, accessibility renderer), and the test harnesses (unit/visualization/perf/memory-leak). Each tool builds independently and depends on `packages/dev/*` for the engine itself.

This section focuses on the **tool packages**. For the engine-side runtime that each tool edits, see the cross-linked subject section.

## Files

### Graph editors

| File | Tool | npm | Runtime cross-link |
|---|---|---|---|
| [node-material-editor.md](node-material-editor.md) | `packages/tools/nodeEditor` | `@babylonjs/node-editor` | [../06-materials-core/node-material.md](../06-materials-core/node-material.md) |
| [node-geometry-editor.md](node-geometry-editor.md) | `packages/tools/nodeGeometryEditor` | `@babylonjs/node-geometry-editor` | [../05-meshes-and-geometry/](../05-meshes-and-geometry/) |
| [node-particle-editor.md](node-particle-editor.md) | `packages/tools/nodeParticleEditor` | `@babylonjs/node-particle-editor` | [../09-particles/node-particle-system.md](../09-particles/node-particle-system.md) |
| [node-render-graph-editor.md](node-render-graph-editor.md) | `packages/tools/nodeRenderGraphEditor` | `@babylonjs/node-render-graph-editor` | [../16-frame-graph/](../16-frame-graph/) |
| [flow-graph-editor.md](flow-graph-editor.md) | `packages/tools/flowGraphEditor` | (internal) | [../30-flow-graph-and-smart-assets/](../30-flow-graph-and-smart-assets/) |

### GUI & Smart Filters editors

| File | Tool | npm | Runtime cross-link |
|---|---|---|---|
| [gui-editor.md](gui-editor.md) | `packages/tools/guiEditor` | `@babylonjs/gui-editor` | [../13-gui/](../13-gui/) |
| [smart-filters-editor.md](smart-filters-editor.md) | `packages/tools/smartFiltersEditor` | (web app) | [../22-procedural-and-smart-filters/](../22-procedural-and-smart-filters/) |
| [smart-filters-editor-control.md](smart-filters-editor-control.md) | `packages/tools/smartFiltersEditorControl` | `@babylonjs/smart-filters-editor-control` | [../22-procedural-and-smart-filters/](../22-procedural-and-smart-filters/) |
| [smart-filters-debugger.md](smart-filters-debugger.md) | `packages/tools/smartFiltersDebugger` | (Chrome extension) | [../22-procedural-and-smart-filters/](../22-procedural-and-smart-filters/) |

### Runtime hosts (viewer / sandbox / playground)

| File | Tool | npm |
|---|---|---|
| [viewer.md](viewer.md) | `packages/tools/viewer` | `@babylonjs/viewer` |
| [viewer-configurator.md](viewer-configurator.md) | `packages/tools/viewer-configurator` | (web app) |
| [sandbox.md](sandbox.md) | `packages/tools/sandbox` | (web app) |
| [playground.md](playground.md) | `packages/tools/playground` | `@babylonjs/playground` |

### Dev infrastructure, decoders, plugins

| File | Tool | npm |
|---|---|---|
| [ktx2-decoder.md](ktx2-decoder.md) | `packages/tools/ktx2Decoder` | `@babylonjs/ktx2decoder` |
| [snippet-loader.md](snippet-loader.md) | `packages/tools/snippetLoader` | (internal) |
| [reflector.md](reflector.md) | `packages/tools/reflector` | (relay binary) |
| [babylon-server.md](babylon-server.md) | `packages/tools/babylonServer` | (internal) |
| [dev-host.md](dev-host.md) | `packages/tools/devHost` | (internal) |
| [eslint-babylon-plugin.md](eslint-babylon-plugin.md) | `packages/tools/eslintBabylonPlugin` | (internal) |
| [accessibility.md](accessibility.md) | `packages/tools/accessibility` | `@babylonjs/accessibility` |
| [vsm.md](vsm.md) | `packages/tools/vsm` | (alpha, not published) |

### Test infrastructure

| File | Tool | Purpose |
|---|---|---|
| [tests.md](tests.md) | `packages/tools/tests` | Vitest + Playwright runner home (unit / visualization / perf / interaction) |
| [tests-memory-leaks.md](tests-memory-leaks.md) | `packages/tools/testsMemoryLeaks` | memlab-based heap-snapshot diffing |
| [test-tools.md](test-tools.md) | `packages/tools/testTools` | Shared visualization / performance / fixture utilities |

## Patterns worth knowing

These show up across multiple tools — easier to learn once than rediscover.

1. **The five graph editors are templated copies.** NME / NGE / NPE / NRGE all share the same `Show(options)` singleton, `_PopupWindow` host detachment, and Vite dev-shim that captures `Show(...)` args via a `babylon<Name>EditorReady` `CustomEvent`. They differ only by edit target and dev-server port. FGE has roughly 3× the surface area (execution state machine, breakpoints, debug overlay, multi-graph tabs, glTF round-trip). See [node-material-editor.md](node-material-editor.md) and [flow-graph-editor.md](flow-graph-editor.md).
2. **`popupHelper.ts` host detachment is shared infrastructure.** The GUI editor, all node graph editors, and both Smart Filters tools route through `packages/dev/sharedUiComponents/src/popupHelper.ts:9`. When `hostElement` is omitted, `CreatePopup` does `window.open` + style copy + return a parent `<div>`. This is how the Inspector and Playground host them.
3. **Dynamic-import dance for CDN bootstrap.** Every Vite-built tool relies on `babylonDevExternalsPlugin` (from [../34-publishing-and-distribution/build-helpers.md](../34-publishing-and-distribution/build-helpers.md)) rewriting `import { X } from "core/..."` into `globalThis.BABYLON.*` access. The tool's `main.ts` therefore dynamic-imports its real entry only after the CDN script has populated `window.BABYLON`. The Sandbox and Playground use the same shim pattern.
4. **Snippet server is `https://snippet.babylonjs.com`.** All node-graph editors, GUI editor, Smart Filters editor, viewer-configurator, and Playground save/load via POST/GET to this endpoint. The base URL is canonical in `packages/dev/core/src/Engines/constants.ts:987`.
5. **Most graph editors edit `_CurrentState` singletons.** State lives at module scope; the same `Show(options)` host detachment + React mount runs on every call. This makes "edit two NodeMaterials simultaneously" impossible — only one editor instance per tab.

## See also

- [../34-publishing-and-distribution/](../34-publishing-and-distribution/) — how every `packages/tools/*` package gets published to npm (ES6 hosts, UMD bundles, rollup/vite helpers).
- [../99-appendices/package-map.md](../99-appendices/package-map.md) — the `packages/dev/` side that these tools edit.
