# Public Packages And Distribution

## Purpose

This page fills the gap between `packages/tools` source notes and Claude's `34-publishing-and-distribution` docs. It explains how private source packages and tool packages become public npm packages.

## Package Layers

| Layer | Path | Role |
| --- | --- | --- |
| Private dev source | `packages/dev/*` | Authoritative engine/runtime TypeScript source. |
| Tool source | `packages/tools/*` | Editors, hosts, local servers, decoders, snippets, tests, and support tools. |
| Public scoped ESM | `packages/public/@babylonjs/*` | Modern `@babylonjs/<name>` packages for bundlers. |
| Public UMD | `packages/public/umd/*` | Legacy/CDN `babylonjs-*` packages and globals. |
| Standalone public packages | `packages/public/create-babylonjs`, `packages/public/glTF2Interface` | CLI scaffolder and types-only glTF2 interface package. |

The `@tools/*` names in package-tools docs are workspace source package names. Claude often names the published `@babylonjs/*` packages. Both can describe the same feature at different layers.

## Publishing Pipelines

```text
packages/dev/<pkg> or packages/tools/<pkg>
    -> packages/public/@babylonjs/<pkg>
       -> npm @babylonjs/<pkg>

packages/dev/<pkg> or packages/tools/<pkg>
    -> packages/public/umd/babylonjs-<pkg>
       -> npm babylonjs-<pkg> and BABYLON globals
```

Three externalization strategies matter:

| Target | Mechanism | Key behavior |
| --- | --- | --- |
| UMD bundle | `rollupUMDHelper.mjs` and UMD globals | Maps dev package imports to `BABYLON`, `BABYLON.GUI`, editor globals, loader globals, and subpath globals. |
| ESM public library | Rollup/ESM import rewriting | Rewrites dev imports to public `@babylonjs/*` import paths and appends JS extensions where needed. |
| Vite dev tools | `babylonDevExternalsPlugin` | Rewrites `core/*`, `gui/*`, loaders, and related dev imports to `globalThis.BABYLON...` chains for CDN-style dev bootstrap. |

`shared-ui-components` is intentionally bundled rather than externalized in these helper paths.

## Build Helper Notes

- `commonDevViteConfiguration` centralizes Vite app behavior such as `port`, `aliases`, `cdnExternals`, `productionExternals`, and `outDir`.
- The dynamic-import bootstrap used by Playground, Sandbox, and graph editors exists so CDN scripts can populate `window.BABYLON` before Vite-externalized imports evaluate.
- UMD builds are single-bundle oriented. They guard against code splitting, use global extension behavior, and synthesize globals for subpaths such as glTF extensions or debug modules.
- Declaration output normally comes from TypeScript project builds rather than Rollup helper factories.
- `packages/tools/*` scripts that reference a package-local `./config.json` are a separate issue from valid `packages/public/umd/*/config.json` build configs.

## Name Traps

| Directory | Published package | Why it matters |
| --- | --- | --- |
| `packages/dev/inspector` | legacy inspector package | Legacy/current inspector names are easy to mix up. |
| `packages/dev/inspector-v2` | current inspector package | The current Inspector v2 is what most new work expects. |
| `packages/dev/lottiePlayer` | `@babylonjs/lottie-player` | Directory casing/name differs from npm name. |
| `packages/public/umd/babylonjs-inspector` | legacy/private UMD path | Legacy/current UMD inspector paths differ. |
| `packages/public/umd/babylonjs-inspector-v2` | current UMD inspector | Current browser-global inspector bundle path. |

## Standalone Public Packages

`create-babylonjs` is the `npm create babylonjs` CLI scaffolder. It generates starter projects from source templates and supports ES module/bundler and UMD/CDN-style output paths.

`babylonjs-gltf2interface` is a types-only package built around `babylon.glTF2Interface.d.ts`. It is used by glTF loader/serializer code and tooling that needs glTF extension types without shipping runtime JavaScript.

## When To Edit What

| Change | Start in |
| --- | --- |
| Runtime behavior | `packages/dev/<feature>/src` |
| Tool/editor behavior | `packages/tools/<tool>/src` |
| Public package metadata or wrapper build | `packages/public/@babylonjs/*` or `packages/public/umd/*` |
| CDN/global behavior | UMD wrapper plus `Legacy/legacy` bridge where applicable |
| Dev-server externalization | `packages/public/viteToolsHelper.mjs` and tool Vite config |
| Release/version behavior | root release scripts, lerna/version scripts, and package metadata |

## See Also

- `../../claude/docs/34-publishing-and-distribution/README.md`
- `../engine-docs/architecture/package-map.md`
- [Packages Tools Overview](./packages-tools-overview.md)
- [Packages Tools Development And Testing](./packages-tools-development-and-testing.md)
