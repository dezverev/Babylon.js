# 34 — Publishing & Distribution

`packages/public/`

Everything in this section is about how source under `packages/dev/*` and `packages/tools/*` actually gets shipped to npm. Three flavors of published package coexist: ES6 modules (`@babylonjs/*` scope), UMD bundles (`babylonjs-*` flat names), and two standalone packages (`create-babylonjs` CLI scaffolder, `babylonjs-gltf2interface` types-only). All builds route through three shared helper modules at the root of `packages/public/`.

## Files

| File | Covers |
|---|---|
| [es6-packages.md](es6-packages.md) | `packages/public/@babylonjs/*` — 24 thin TSC / Rollup-ESM publish hosts that turn `packages/dev/*` and `packages/tools/*` source into the `@babylonjs/<name>` ES6 packages. Documents `config.tasks.json`, `watcher.cjs`, the 3 host flavors (TSC / Rollup-UMD-for-editors / Rollup-ESM-library), the directory-vs-npm rename traps, and the actual publish flow via `scripts/updateVersion.js` + `scripts/tagVersion.js` + lerna. |
| [umd-packages.md](umd-packages.md) | `packages/public/umd/*` — 18 UMD bundle hosts producing `babylonjs-*` flat-name packages for CDN consumption (`window.BABYLON.*` globals). Documents the two-source-of-truth global naming, the single 71-line `umdRollupCompatibility.test.ts` verification suite, the `checkNoChunks.js` chunk-emission guard, and per-package globals (`BABYLON`, `BABYLON.GUI`, `BABYLON.NodeEditor`, etc.). |
| [build-helpers.md](build-helpers.md) | `rollupUMDHelper.mjs`, `rollupUtils.mjs`, `viteToolsHelper.mjs` — the three shared factories every published package's build pipeline routes through. Documents the externalization strategies (three different ones — for UMD, ESM-library, and dev-vite), the tightly-ordered plugin chain in `commonUMDRollupConfiguration`, sub-path global resolution, and `commonDevViteConfiguration`. |
| [create-babylonjs.md](create-babylonjs.md) | `packages/public/create-babylonjs` — the `npm create babylonjs` CLI scaffolder. Generates a starter project from in-source template-literal strings (no on-disk fixtures); produces ES6 or UMD-CDN flavors with Vite/Webpack/Rollup bundler options. |
| [gltf2-interface.md](gltf2-interface.md) | `packages/public/glTF2Interface` — the types-only `babylonjs-gltf2interface` package (1655-line `babylon.glTF2Interface.d.ts`). Catalogs the full extension surface: ~16 `KHR_materials_*` PBR layers, 8-type MSFT_audio_emitter, 10-type KHR_interactivity dataflow graph, and more. Used by `packages/dev/loaders/glTF/` and the Inspector. |

## Three publishing pipelines, one repo

```
                packages/dev/<pkg>/  +  packages/tools/<pkg>/
                                  |
                  +---------------+----------------+
                  |                                |
        packages/public/@babylonjs/<pkg>/     packages/public/umd/babylonjs-<pkg>/
                  |                                |
            (TSC or Rollup-ESM)             (Rollup UMD via rollupUMDHelper.mjs)
                  |                                |
        npm @babylonjs/<pkg>                npm babylonjs-<pkg>
        (ES modules, peer-dep'd)            (single-file UMD, BABYLON globals)
```

The `@babylonjs/*` hosts are what modern bundler users install. The `babylonjs-*` UMD hosts are what `<script src="cdn/babylonjs.js">` users still consume. Both are version-locked by `scripts/updateVersion.js` and tagged together.

## Patterns worth knowing

1. **`config.tasks.json` is a tiny declarative pipeline.** Each `@babylonjs/*` host can declare a sequence of steps that `build-tools -c run-tasks` interprets (`packages/dev/buildTools/src/index.ts:22-107`). Only `core/` uses it meaningfully (5 WASM asset copies from `tools/babylonServer/public/` + tsc); most other hosts skip it and just call `add-js-to-es6` in `postcompile`. See [es6-packages.md](es6-packages.md).
2. **Externalization is the central job, done three ways for three targets.** UMD builds map dev-package roots to globals via `umdGlobals` (`rollupUMDHelper.mjs:120`); ESM-library builds rewrite to `@babylonjs/*` via `rewriteDevImports` + `appendJsToExternalPaths`; Vite dev tools rewrite to `globalThis.BABYLON[...]` chains via `babylonDevExternalsPlugin`. All three paths share the rule that `shared-ui-components` is never externalized. See [build-helpers.md](build-helpers.md).
3. **Three directory-name vs npm-name traps in `@babylonjs/*`:** `inspector/` → `@babylonjs/inspector-legacy`, `inspector-v2/` → `@babylonjs/inspector` (current), `lottiePlayer/` → `@babylonjs/lottie-player`. Mirrored on the UMD side: `umd/babylonjs-inspector/` is `private: true` and publishes as `babylonjs-inspector-legacy`; `babylonjs-inspector-v2/` ships as `babylonjs-inspector`. Easy to get wrong when editing CI.
4. **Sub-path globals are synthesized at resolve time.** `resolveSubPathNamespace` (`rollupUMDHelper.mjs:205`) substring-matches `core/Debug/*`, `loaders/glTF/2.0/Extensions/*`, etc., and emits a synthetic `id::globalPath` external id (`:292`) that `output.globals` later maps back to the real browser global. This is the only way Rollup can attribute different `BABYLON.X.Y.Z` paths to sub-paths of the same dev package.
5. **The "create" templates are TS strings, not on-disk fixtures.** `create-babylonjs` generates 5 files from template-literal modules under `src/generators/` (`packages/public/create-babylonjs/src/index.ts:114-139`). The CDN-only option is appended at runtime only when the user picks UMD — so ES6 projects always require a bundler. The starter scene loads `https://assets.babylonjs.com/meshes/boombox.glb` with the six side-effect imports that new users tend to forget. See [create-babylonjs.md](create-babylonjs.md).
6. **`babylonjs-gltf2interface` is types-only, but its stub IS NOT published.** The package ships exactly one file (`babylon.glTF2Interface.d.ts`) with an ambient `declare module "babylonjs-gltf2interface" { export = BABYLON.GLTF2 }` so consumers can `import` while the package has no JS. The companion `babylonjs-gltf2interface.stub.ts` exists only because Vite's resolver runs before TypeScript can inline const-enum values — tests need a resolvable JS module locally. See [gltf2-interface.md](gltf2-interface.md).

## See also

- [../33-tools-and-editors/](../33-tools-and-editors/) — the tool packages that get published through this pipeline.
- [../99-appendices/package-map.md](../99-appendices/package-map.md) — the `packages/dev/` side of the same map.
