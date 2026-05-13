# Build helpers (rollup + vite factories)

## 1. Overview

Three shared modules live at the root of `packages/public/` and act as
configuration factories for every distributable Babylon.js package:

| File | Role |
|---|---|
| `packages/public/rollupUMDHelper.mjs:536` (`commonUMDRollupConfiguration`) | Rollup factory for every UMD browser bundle (`babylon.js`, `babylon.gui.js`, editors, etc.). |
| `packages/public/rollupUtils.mjs:21` (`rewriteDevImports`, `appendJsToExternalPaths`) | Lower-level rollup helpers that rewrite bare dev-package imports to `@babylonjs/*` for ESM library builds. |
| `packages/public/viteToolsHelper.mjs:235` (`commonDevViteConfiguration`) | Vite factory used by every `packages/tools/*` dev server / production build. |

Every UMD `rollup.config.umd.mjs` in `packages/public/umd/*` consumes the
rollup factory (e.g. `packages/public/umd/babylonjs/rollup.config.umd.mjs:1`,
`packages/public/umd/babylonjs-gui/rollup.config.umd.mjs:1`). Every tool
dev-server in `packages/tools/*` consumes the vite factory (e.g.
`packages/tools/nodeEditor/vite.config.ts:4`,
`packages/tools/guiEditor/vite.config.ts:4`). The two ESM library bundles —
`@babylonjs/viewer` and `@babylonjs/inspector-v2` — use the lower-level
`rollupUtils.mjs` directly
(`packages/public/@babylonjs/viewer/rollup.config.lib.mjs:4`,
`packages/public/@babylonjs/inspector-v2/rollup.config.lib.mjs:6`).

---

## 2. `rollupUMDHelper.mjs`

### 2.1 Exported surface

- `commonUMDRollupConfiguration(options)` — `packages/public/rollupUMDHelper.mjs:536`. Main factory. Returns a single Rollup config object, or an array of configs (one per entry) when `options.entryPoints` is supplied (`rollupUMDHelper.mjs:735`).
- `babylonUMDExternalsPlugin(excludePackages, opts)` — `packages/public/rollupUMDHelper.mjs:258`. The externalization plugin (also used internally). Returns a plugin object whose `.globals` getter exposes dynamically-discovered sub-path globals (`rollupUMDHelper.mjs:302`).
- `umdGlobals` — `packages/public/rollupUMDHelper.mjs:120`. Frozen-style record mapping UMD module IDs to browser globals (`babylonjs` → `BABYLON`, `babylonjs-gui` → `BABYLON.GUI`, `babylonjs-inspector` → `INSPECTOR`, etc.).

### 2.2 `commonUMDRollupConfiguration` options

Documented inline at `packages/public/rollupUMDHelper.mjs:506-535`:

- `devPackageName` (required) — e.g. `"core"`, `"gui"`. Drives the UMD ID lookup in `devNameToUMDId` (`rollupUMDHelper.mjs:71`) and the default alias source (`../../../dev/{camelCase(name)}/src` — `rollupUMDHelper.mjs:562`).
- `devPackageAliasPath` — override for the alias source path.
- `mode` — `"development"` or `"production"`. Production enables terser (`rollupUMDHelper.mjs:653-660`).
- `namespace` — overrides the global name; falls back to `umdGlobals[umdId]` (`rollupUMDHelper.mjs:559`).
- `outputPath` — defaults to `./dist` (`rollupUMDHelper.mjs:542`).
- `alias` — extra alias entries, merged at `rollupUMDHelper.mjs:571-578`.
- `optionalExternalFunctionSkip` — extra dev-package names to bundle rather than externalize (`rollupUMDHelper.mjs:602`).
- `maxMode` / `minToMax` — control filename suffixing and post-write copy (`rollupUMDHelper.mjs:583-597`, `rollupUMDHelper.mjs:466-492`).
- `entryPoints` — `{ chunkName: inputFile }` map; emits one rollup config per entry because UMD forbids code-splitting (`rollupUMDHelper.mjs:735-801`).
- `overrideFilename` — string or function-per-chunk (`rollupUMDHelper.mjs:583-589`).
- `devMode` — switches the transpiler from `@rollup/plugin-typescript` to esbuild (`rollupUMDHelper.mjs:611-632`).
- `es6Mode` — externalize against `@babylonjs/*` package IDs instead of UMD IDs (`rollupUMDHelper.mjs:601`, `rollupUMDHelper.mjs:94`).

### 2.3 Plugin chain (in order)

Composed at `packages/public/rollupUMDHelper.mjs:634-662`:

1. `stubOptionalPeerDepsPlugin()` — `rollupUMDHelper.mjs:319`. Erases imports of `draco3dgltf` so the UMD wrapper doesn't externalize them (would crash at runtime since the global is `undefined` and consuming code uses `declare let` + `typeof X !== "undefined"` guards).
2. `babylonUMDExternalsPlugin(...)` — `rollupUMDHelper.mjs:258`. The externalization core (see 2.4).
3. `@rollup/plugin-alias` — imported at `rollupUMDHelper.mjs:12`, configured at `rollupUMDHelper.mjs:637`. Routes the in-progress dev package name to its `src/` (or to the gltf2 stub when `bundleGltf2Interface=true`, `rollupUMDHelper.mjs:577`).
4. `cssModuleNamespaceInteropPlugin()` — `rollupUMDHelper.mjs:43`. Rewrites `import * as styles from "*.module.scss"` to a default import (mirrors the equivalent vite plugin).
5. `@rollup/plugin-url` — imported at `rollupUMDHelper.mjs:18`, used at `rollupUMDHelper.mjs:642`. Inlines SVG/PNG/JPG/GIF assets as data URIs with `limit: Infinity`.
6. `rollup-plugin-postcss` — imported at `rollupUMDHelper.mjs:17`, used at `rollupUMDHelper.mjs:648`. `inject: true, extract: false, autoModules: true, use: ["sass"]`. Editor UMDs have no companion `.css` — styles inject at runtime.
7. Transpile plugins: either `esbuildTranspilePlugin` (`rollupUMDHelper.mjs:429`) when `devMode && !production`, or `@rollup/plugin-typescript` plus the `transpileExternalTsPlugin` fallback for sources outside the tsconfig rootDir (`rollupUMDHelper.mjs:389`, used at `rollupUMDHelper.mjs:614-632`).
8. `@rollup/plugin-node-resolve` with `mainFields: ["browser", "module", "main"], browser: true` (`rollupUMDHelper.mjs:650`).
9. `@rollup/plugin-commonjs` (`rollupUMDHelper.mjs:651`).
10. `rewriteDynamicExternalImportsPlugin(production)` — `rollupUMDHelper.mjs:361`. RenderChunk pass that swaps `import("babylonjs")` calls (left behind because rollup can't inline dynamic imports of externals) with `Promise.resolve(BABYLON)`, and replaces `process.env.NODE_ENV` with `"development"`/`"production"` so React doesn't reference the Node `process` global.
11. `terser` (production only) — `rollupUMDHelper.mjs:655`, `{ compress: { passes: 2, dead_code: true }, format: { comments: false } }`.
12. `copyMinToMaxPlugin` (when `minToMax && production`) — `rollupUMDHelper.mjs:466`. Post-write copy: `babylon.js → babylon.max.js` or `babylon.gui.min.js → babylon.gui.js`.

### 2.4 Externalization strategy (`babylonUMDExternalsPlugin`)

Defined at `packages/public/rollupUMDHelper.mjs:258`. For each `resolveId`:

- If the source touches `babylonjs-gltf2interface` and `bundleGltf2Interface` is false, it returns `{ id, external: true }` (`rollupUMDHelper.mjs:269-274`). Otherwise it falls through to the alias plugin (which redirects to `packages/public/glTF2Interface/babylonjs-gltf2interface.stub.ts`, `rollupUMDHelper.mjs:569`).
- It splits on `/` to get a leading package segment (`rollupUMDHelper.mjs:276`). Packages in `excludePackages` (always includes the package being built, `rollupUMDHelper.mjs:602`) are not externalized. `privatePackages = ["shared-ui-components"]` is also always bundled (`rollupUMDHelper.mjs:68`, `rollupUMDHelper.mjs:281`).
- Sub-path-sensitive globals come from `resolveSubPathNamespace` (`rollupUMDHelper.mjs:205`): `core/Debug/axesViewer → BABYLON.Debug`; `loaders/glTF/1.0/* → BABYLON.GLTF1`; `loaders/glTF/2.0/Extensions/* → BABYLON.GLTF2.Loader.Extensions`; `loaders/glTF/2.0/glTFLoaderInterfaces → BABYLON.GLTF2.Loader`; `loaders/glTF/2.0/* → BABYLON.GLTF2`. The plugin emits a **synthetic external ID** using `::` as a separator (`rollupUMDHelper.mjs:292`) and stashes the global in `extraGlobals`, exposed via a getter at `rollupUMDHelper.mjs:302`.

### 2.5 Output shape

Output config at `packages/public/rollupUMDHelper.mjs:708-733`:

- `format: "umd"`, `name: outputName`, `exports: "named"`.
- `globals: resolveGlobal` — closure at `rollupUMDHelper.mjs:608` that checks `externalsPlugin.globals` (sub-path discoveries), then `umdGlobals`, then `es6Globals`, then falls back to the bare id.
- `extend: true` (`rollupUMDHelper.mjs:721`) so each bundle emits `global.BABYLON = global.BABYLON || {}` and merges into the shared namespace rather than overwriting it.
- `inlineDynamicImports: true` (`rollupUMDHelper.mjs:723`) because UMD forbids code-splitting.
- `sourcemap: true` with a `sourcemapPathTransform` (`rollupUMDHelper.mjs:689-706`) that rebases sources into `file://` URLs of `packages/{dev|tools}/<pkg>/src|dist/...` — handles the merged-sourcemap case where dev `dist/*.js.map` reports `sources: ['../../src/foo.ts']`.
- `treeshake: false` (`rollupUMDHelper.mjs:727`).
- `onwarn` suppresses `CIRCULAR_DEPENDENCY` (`rollupUMDHelper.mjs:729-732`).

### 2.6 Filename matrix

From `primaryFilename` at `packages/public/rollupUMDHelper.mjs:583-597`, combined with metadata at `rollupUMDHelper.mjs:167-186`:

| package | `maxMode` | dev (`mode=development`) | prod (`mode=production`) |
|---|---|---|---|
| `babylonjs` | `true` | `babylon.max.js` | `babylon.js` (+ `babylon.max.js` via `minToMax`) |
| `babylonjs-gui` | `false` | `babylon.gui.js` | `babylon.gui.min.js` (+ `babylon.gui.js` via `minToMax`) |
| `babylonjs-inspector` | `false` | `babylon.inspector-v2.bundle.js` | `babylon.inspector-v2.bundle.min.js` |

`isBundle: true` is set for the inspector packages (`rollupUMDHelper.mjs:174-175`) which appends `.bundle` to the base name (`rollupUMDHelper.mjs:590`).

### 2.7 Sample consumer

`packages/public/umd/babylonjs/rollup.config.umd.mjs:1-19`:

```js
import { commonUMDRollupConfiguration } from "../../rollupUMDHelper.mjs";
// ...
export default commonUMDRollupConfiguration({
    mode,                 // ROLLUP_MODE=production switches to terser
    devMode,              // ROLLUP_DEVMODE=true switches transpiler to esbuild
    devPackageName: "core",
    namespace: "BABYLON",
    outputPath: path.resolve("."),
    maxMode: true,        // dev → babylon.max.js  ;  prod → babylon.js
    minToMax: true,       // after prod build, also write babylon.max.js
    alias: { core: path.resolve("../../../dev/core/src") },
});
```

`packages/public/umd/babylonjs-gui/rollup.config.umd.mjs:7-17` is a near-twin: `devPackageName: "gui"`, `namespace: "BABYLON.GUI"`, no `maxMode` (so dev → `babylon.gui.js`, prod → `babylon.gui.min.js`).

---

## 3. `rollupUtils.mjs`

Total file is 52 lines. Used only by the two ESM library bundles
(`@babylonjs/viewer`, `@babylonjs/inspector-v2`).

### 3.1 Exports

- `rewriteDevImports(devPackageMap)` — `packages/public/rollupUtils.mjs:21`. Rollup plugin. For each entry in the map, intercepts `resolveId` and returns `{ id: replacement + source.slice(pkg.length), external: true }` (`rollupUtils.mjs:26-28`). Null values in the map are skipped (the alias plugin handles those — see `packages/public/@babylonjs/inspector-v2/rollup.config.lib.mjs:13`). The map must be ordered **longest-first** to prevent prefix collisions (`rollupUtils.mjs:18`); the inspector-v2 config notes this explicitly (`gui-editor/guiEditor` before `gui`, `rollup.config.lib.mjs:9-19`).
- `appendJsToExternalPaths(id)` — `packages/public/rollupUtils.mjs:46`. Used as Rollup's `output.paths` callback. Appends `.js` only to `@babylonjs/*` subpath specifiers; matches `/^@babylonjs\/[^/]+\/.+/` and skips already-suffixed ids (`rollupUtils.mjs:47-50`). Other externals (react, fluentui) already resolve through node's package exports.

### 3.2 Consumers

- `packages/public/@babylonjs/viewer/rollup.config.lib.mjs:4` — uses both helpers. Map is `{ core: "@babylonjs/core", loaders: "@babylonjs/loaders" }` (`rollup.config.lib.mjs:7-10`). Emits an ES bundle (`format: "es"`, `rollup.config.lib.mjs:22`) and a `.d.ts` rollup via `rollup-plugin-dts` (`rollup.config.lib.mjs:33-41`).
- `packages/public/@babylonjs/inspector-v2/rollup.config.lib.mjs:6` — only the JS config; treats `@babylonjs/*`, `@fluentui*`, `react*`, `usehooks-ts` as external (`rollup.config.lib.mjs:23-44`). Routes `shared-ui-components` to the dev source via `@rollup/plugin-alias` (`rollup.config.lib.mjs:59`).

Both configs treat warnings as errors via `onwarn` (`viewer rollup.config.lib.mjs:28-30`, `inspector-v2 rollup.config.lib.mjs:64-67`).

---

## 4. `viteToolsHelper.mjs`

### 4.1 Exports

- `commonDevViteConfiguration(options)` — `packages/public/viteToolsHelper.mjs:235`. Returns a Vite config object.
- `babylonDevExternalsPlugin(externals)` — `packages/public/viteToolsHelper.mjs:87`. Vite plugin that rewrites bare dev-package imports to `globalThis.BABYLON[...]` property accesses. Exported so tools can layer it manually (the playground does, `packages/tools/playground/vite.config.ts:5`).
- `babylonGlobals` — `packages/public/viteToolsHelper.mjs:61`. Mirror of `umdGlobals` for use in `productionExternals` declarations.

### 4.2 Options

Documented at `packages/public/viteToolsHelper.mjs:216-233`:

- `port` (required).
- `aliases` — bare-prefix → absolute path. Resolved to absolute via `resolve()` at `viteToolsHelper.mjs:255` and emitted as `resolve.alias`.
- `publicDir` — Vite static dir, default `"public"` (`viteToolsHelper.mjs:239`).
- `enableHttps` / `enableHmr` — env-var fallbacks at `viteToolsHelper.mjs:249-252`. HMR default true, controlled by `ENABLE_HOT_RELOAD`; HTTPS controlled by `ENABLE_HTTPS`.
- `productionExternals` — `{ id: globalVar }`. Wired to `build.rollupOptions.external` (keys) and `output.globals` (the map) at `viteToolsHelper.mjs:304-309`.
- `cdnExternals` — when present, installs `babylonDevExternalsPlugin` (`viteToolsHelper.mjs:258-260`). Selects the "Babylon-from-CDN" architecture for the dev server.
- `outDir` — default `"dist"` (`viteToolsHelper.mjs:244`).

### 4.3 Plugin chain

Built at `packages/public/viteToolsHelper.mjs:257-260`:

1. `@vitejs/plugin-react` — imported at `viteToolsHelper.mjs:12`, invoked at `viteToolsHelper.mjs:257`. (Uses the default React transformer; the playground separately wires `vite-plugin-svgr` in `packages/tools/playground/vite.config.ts:138`.)
2. `cssModuleNamespaceInteropPlugin()` — `viteToolsHelper.mjs:37`. `enforce: "pre"`. Rewrites `import * as styles from "*.module.scss"` to a default import so `styles["graph-canvas"]` continues to resolve against the class map (Vite emits CSS modules as ES modules, where a namespace import returns the module-namespace, not the default export).
3. `babylonDevExternalsPlugin(cdnExternals)` — conditional. The plugin runs `enforce: "pre"` (`viteToolsHelper.mjs:98`) and handles:
   - `resolveId` returns a virtual `\0externalized:...` id so the dep-optimizer scan succeeds (`viteToolsHelper.mjs:103-107`).
   - `load` for the virtual id emits `const _g = globalThis["BABYLON"]... ?? {}; export default _g; export const __esModule = true;` (`viteToolsHelper.mjs:109-118`).
   - `transform` rewrites every form of import statement to direct global property access — side-effect imports (`viteToolsHelper.mjs:139-141`), `typeof import("…")` and `import("…").Type` in type positions become `any` (`viteToolsHelper.mjs:147-154`), runtime dynamic imports become `Promise.resolve(GLOBAL ?? {})` (`viteToolsHelper.mjs:156-160`), and named/namespace/default imports become destructuring assignments from the global (`viteToolsHelper.mjs:164-193`). `import type {...}` is erased (`viteToolsHelper.mjs:168`).

### 4.4 Server / build / optimizeDeps

- `server.port: port`, `server.host: "::"`, `server.headers: { "Access-Control-Allow-Origin": "*" }`, `server.fs.allow: ["../.."]` (monorepo aliases reach outside the project root) — `viteToolsHelper.mjs:283-296`.
- `base: "./"` — relative-base build so HTML assets resolve at arbitrary sub-paths during preview deployments (e.g. `/PLAYGROUND/refs/pull/N/merge/`) — `viteToolsHelper.mjs:269`.
- `build.outDir: outDir`, `build.sourcemap: true`, `build.rollupOptions.external = Object.keys(productionExternals)`, `build.rollupOptions.output.globals = productionExternals` — `viteToolsHelper.mjs:301-310`.
- `optimizeDeps.exclude` is the union of aliased keys and `cdnExternals` keys — these are aliased or rewritten and the dep optimizer's esbuild scan would fail on the bare `core/...` specifiers it finds inside dev `dist/` files (`viteToolsHelper.mjs:313-319`).
- `resolve.extensions: [".ts", ".tsx", ".js", ".jsx", ".mjs", ".scss", ".css"]` — `viteToolsHelper.mjs:273`.

### 4.5 Consumers (at least 2)

- `packages/tools/nodeEditor/vite.config.ts:4-21`: `port: 1340 (NME_PORT)`, aliases `shared-ui-components`, `cdnExternals: { "@dev/core": "BABYLON", core: "BABYLON", loaders: "BABYLON" }`, `productionExternals: { babylonjs: "BABYLON", "babylonjs-loaders": "BABYLON" }`. Layers a `node-editor-dev-shim` middleware that serves `/babylon.nodeEditor.js`.
- `packages/tools/guiEditor/vite.config.ts:4-21`: `port: 1341 (GUIEDITOR_PORT)`, `cdnExternals: { "@dev/core": "BABYLON", core: "BABYLON", gui: "BABYLON.GUI" }`, `productionExternals: { babylonjs: "BABYLON", "babylonjs-gui": "BABYLON.GUI" }`. Layers a `gui-editor-dev-shim` middleware that serves `/babylon.guiEditor.js` and exposes both `BABYLON.GuiEditor` and `BABYLON.GUIEditor` for compatibility.
- `packages/tools/playground/vite.config.ts:113-127` uses `commonDevViteConfiguration` directly and then layers `babylonDevExternalsPlugin` separately (`vite.config.ts:137`) because it omits `cdnExternals` from the factory call and applies the externals plugin **after** the base plugins so it runs in a fixed order alongside the Monaco shims.

The other tool packages with `vite.config.ts` (`babylonServer`, `devHost`, `flowGraphEditor`, `nodeGeometryEditor`, `nodeParticleEditor`, `nodeRenderGraphEditor`, `sandbox`, `smartFiltersEditor`, `viewer-configurator`, `vsm`) all route through the same factory.

---

## 5. Cross-cutting patterns

- **CSS-module namespace interop is duplicated by design.** Both `rollupUMDHelper.mjs:43` and `viteToolsHelper.mjs:37` carry the same regex and rewrite (`IMPORT_NS_RE = /\bimport\s+\*\s+as\s+(\w+)\s+from\s+(["'][^"']+\.module\.(?:scss|css|less|sass)["'])/g`). The vite version uses `enforce: "pre"` (`viteToolsHelper.mjs:43`); the rollup version sits as a plain transform plugin. The vite plugin's docblock at `viteToolsHelper.mjs:19-36` explains why: Vite emits CSS modules as ES modules so namespace imports would return the module namespace, not the class map. The rollup plugin docblock at `rollupUMDHelper.mjs:34-42` notes it mirrors the vite version so source code stays unified.
- **Externalization rule is uniform: Babylon dev-package roots → globals.** UMD output uses `BABYLON`/`BABYLON.GUI`/etc. via `umdGlobals` (`rollupUMDHelper.mjs:120`); ESM library output uses `@babylonjs/*` via `devNameToES6Id` (`rollupUMDHelper.mjs:94`) selected by `es6Mode` (`rollupUMDHelper.mjs:601`); Vite tools use `globalThis.BABYLON[...]` chains via `babylonDevExternalsPlugin` (`viteToolsHelper.mjs:90-92`). `private` packages (currently `shared-ui-components`, `rollupUMDHelper.mjs:68`) are **never** externalized — they always bundle.
- **Source maps are emitted everywhere.** Rollup UMD: `sourcemap: true` (`rollupUMDHelper.mjs:716`) plus `inlineSources: true` on the TS plugin (`rollupUMDHelper.mjs:623`) plus the `sourcemapPathTransform` rebase at `rollupUMDHelper.mjs:689`. Vite tools: `build.sourcemap: true` (`viteToolsHelper.mjs:303`). Rollup library: `sourcemap: true` (`packages/public/@babylonjs/viewer/rollup.config.lib.mjs:21`).
- **Declarations are NOT emitted by these factories.** `@rollup/plugin-typescript` is invoked with `declaration: false, declarationMap: false` at `packages/public/rollupUMDHelper.mjs:617-618` and again at `rollupUMDHelper.mjs:749-750`. The viewer lib config is the only path that emits `.d.ts` and it does so via `rollup-plugin-dts` in a separate rollup pass (`packages/public/@babylonjs/viewer/rollup.config.lib.mjs:34-41`). Type declarations for the rest of the packages come from the `tsc -b` step that runs alongside the rollup build.
- **`process.env.NODE_ENV` is rewritten at chunk-render time.** Both factories deal with React shipping `process.env.NODE_ENV` references that would crash in browsers. Rollup: literal replacement in `renderChunk` (`rollupUMDHelper.mjs:370-371`) — `"development"` in dev, `"production"` in prod. Vite handles this natively via its own define system.
- **Dynamic-import-of-external rewrites are shared.** Rollup replaces `import("babylonjs")` with `Promise.resolve(BABYLON)` (`rollupUMDHelper.mjs:373-376`). Vite-side `babylonDevExternalsPlugin` does the analogous `Promise.resolve(globalThis.BABYLON ?? {})` rewrite (`viteToolsHelper.mjs:159-160`). Both exist because dynamic imports of externals can't be inlined and would otherwise leave ES2020 syntax in builds that target `es6`/`es2020`.

---

## 6. Gotchas

- **Sub-path globals depend on the source text containing `/glTF/2.0`, etc.** `resolveSubPathNamespace` at `packages/public/rollupUMDHelper.mjs:205` substring-matches normalized paths. Refactoring the `glTF/2.0` directory or renaming `Debug/axesViewer` etc. silently breaks the synthetic-external-id pathway and the affected sub-modules will then resolve to the wrong UMD global.
- **`gltf2interface` switches its mode based on `devMode && !production`.** `bundleGltf2Interface` is true only on dev+esbuild builds (`rollupUMDHelper.mjs:568`) because esbuild does NOT inline TypeScript const-enum values. Production builds (which go through tsc) keep `babylonjs-gltf2interface` externalized and rely on `BABYLON.GLTF2`. Switching `devMode` on for a production build would break this — the conditional explicitly gates on `!production`.
- **`stubOptionalPeerDepsPlugin` deliberately deletes imports instead of stubbing.** `rollupUMDHelper.mjs:319-350` notes that rollup would rename `const DracoDecoderModule = undefined` to `DracoDecoderModule$1`, which breaks worker functions stringified via `.toString()` that expect the original global name. The plugin therefore erases the import outright; consuming code must `declare let X` + `typeof X !== "undefined"` guard.
- **`copyMinToMaxPlugin` is attached only to the first per-entry config.** When `entryPoints` is supplied with multiple entries, the helper only attaches the copy plugin once to avoid copying the same files multiple times — see the comment at `packages/public/rollupUMDHelper.mjs:737-738`. (But inspect the code: each per-entry config at `rollupUMDHelper.mjs:776` actually adds the plugin with `[chunkName]` if `minToMax && production`, so the dedup story is "one chunkName per config" rather than "first-only" — re-read `rollupUMDHelper.mjs:739-777` if relying on this.)
- **`onwarn` swallows circular-dependency warnings.** `rollupUMDHelper.mjs:729-732` (and `:795-798`). Other warnings still print. The lib-mode configs do the opposite — they throw on every warning (`packages/public/@babylonjs/viewer/rollup.config.lib.mjs:28-30`).
- **`treeshake: false` for UMD output.** `rollupUMDHelper.mjs:727`. Bundle size is preserved because Babylon registers side-effecting modules at import time (decorators, loader registration). Turning treeshaking on would silently drop these registrations.
- **`server.fs.allow: ["../.."]` only walks up two levels.** `viteToolsHelper.mjs:294`. Tools that need access deeper than the monorepo root must override (the playground does, `packages/tools/playground/vite.config.ts:319-322`).
- **`babylonDevExternalsPlugin`'s `transform` uses regex over text.** Templated `import { X } from "core/..."` is matched textually via `viteToolsHelper.mjs:164`. Multi-line named imports up to a `}` are supported via `{[^}]+}`, but quote nesting or unusual whitespace in source files can defeat the regex. Side-effect imports and `typeof import("…")` annotations have their own regexes (`viteToolsHelper.mjs:140-149`).
- **Two private maps shadow the public ones.** `babylonGlobals` (`viteToolsHelper.mjs:61`) is a subset of `umdGlobals` (`rollupUMDHelper.mjs:120`) — it omits the node-editor-family entries and `babylonjs-shared-ui-components`. Tools that need editor globals must spell them out in their own `productionExternals` rather than relying on the export.
