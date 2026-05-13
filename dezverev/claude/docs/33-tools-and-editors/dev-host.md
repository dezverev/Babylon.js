# Dev Host

## What it is

`@tools/dev-host` is a tiny Vite-based browser harness for running a single Babylon scene against the **source** of every dev workspace (no UMD bundles, no CDN). It's the inner-loop counterpart to `@tools/babylon-server` — where babylonServer serves prebuilt UMD blobs over CDN-shaped URLs so playground / editors / external sites can point at it, devHost imports each `@dev/*` package directly via path aliases that resolve into the source tree. That makes it useful for ES6-first features that bring their own engine (`@dev/lottie-player`), and for "side-effect import smoke test" type work on core. The harness is dispatched by a `?exp=…` URL parameter that picks one of three experiences. The default port is `1338`.

## Package metadata

`packages/tools/devHost/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/dev-host` (private) |
| `scripts.serve` | `vite` |
| `scripts.serve-https` | `vite --https` |
| `scripts.serve-https-public` | `vite --https --host ::` |
| Workspace deps | `@dev/core`, `@dev/gui`, `@dev/loaders`, `@dev/lottie-player`, `@dev/post-processes`, `@dev/procedural-textures`, `@dev/serializers`, `@dev/addons`, `@tools/accessibility`, `@dev/build-tools` (`package.json:17-26`) |

## How it differs from `@tools/babylon-server`

| | babylonServer | devHost |
|---|---|---|
| Aliases resolve to | `packages/dev/<pkg>/dist` (built `.js`) (`packages/tools/babylonServer/vite.config.ts:531-543`) | `packages/dev/<pkg>/src` (raw TS) (`packages/tools/devHost/vite.config.ts:154-173`) |
| What gets served | Pre-built UMD bundles + declarations + WASM assets, under CDN-shaped URLs | Whatever the entry `index.html` imports; everything else is Vite's default static behaviour |
| Audience | Editors, playground, external apps pointing at `http://localhost:1337` as a CDN replacement | A single developer iterating on dev-workspace source |
| Watchers | `chokidar` watcher rebuilds UMD packages and forces a browser reload (`vite.config.ts:267-322` in babylonServer) | Vite's own HMR; no UMD rebuild loop |
| Default port | `1337` (`CDN_PORT`) | `1338` (`TOOLS_PORT`, `packages/tools/devHost/vite.config.ts:176`) |

In other words: babylonServer is the "ship it like the CDN does" runner; devHost is the "I'm editing core and want a real scene running off my changes without rebuilding bundles" runner.

## Experiences

`packages/tools/devHost/src/index.ts:9-27` reads the `exp` QSP and dynamically imports one of three modules. The QSP value is lowercased on parse, and the switch is the only sanitiser — unknown values fall through to `testscene`.

| `?exp=` | Module | Purpose |
|---|---|---|
| `lottie` | `./lottie/main` | Test bench for `@dev/lottie-player`. Accepts `file=<filename>` to load `https://assets.babylonjs.com/lottie/<filename>`, `useWorker=true|false`, `legacyTextPosition=true|false`. (See `packages/tools/devHost/readme.md:20-27`.) |
| `bodytracking` | `./bodyTracking/main` | Loads a recorded body-tracking snapshot (`packages/tools/devHost/src/bodyTracking/snapshotData.ts`) and renders it. |
| `testscene` (default) | `./testScene/main` | Renders a focused scene using ES6 imports. `useTS=false` switches the entry file from `createScene.ts` to `createSceneJS.js` (`packages/tools/devHost/src/testScene/main.ts:18-30`). |

The dispatch is in `index.ts:9-27`; each module exports an async `Main(searchParams: URLSearchParams)` that the dispatcher awaits (`index.ts:29-32`).

## Vite configuration

`packages/tools/devHost/vite.config.ts:154-184` builds on `commonDevViteConfiguration` (in `packages/public/viteToolsHelper.mjs`) and adds two custom plugins:

- **`lottieClassicWorkerPlugin`** (`vite.config.ts:47-123`). Lottie's player constructs its worker with `new URL("./worker.ts", import.meta.url)`. Vite's default worker handling doesn't combine well with this pattern, so the plugin intercepts `packages/dev/lottiePlayer/src/player.ts`, replaces the `new URL(...)` with a stable dev URL (`/__lottie-worker.js`) during `serve` or with an emitted asset URL during `build`, and serves the bundle by calling `esbuild` directly at request time. Source maps are inlined in dev (`vite.config.ts:85`). The lazy build is cached and invalidated on any file change in the project (`vite.config.ts:104`).
- **`stubOptionalPeerDepsPlugin`** (`vite.config.ts:137-152`). Source files in `packages/dev/core/src` reference optional peer dependencies (`draco3dgltf`, `ammo.js`, `cannon`, `oimo`, `recast`, `havok`, `basis_transcoder`) that are not actually installed in the dev workspace. Vite normally refuses to resolve them. The plugin rewrites import statements so each binding becomes `const X = undefined;` (named imports), `const X = {};` (namespace), or `const X = undefined;` (default) — the source-level equivalent of stubbing the module. Type-only imports are deleted entirely; side-effect imports are also dropped (`vite.config.ts:39-44`).

The optional-peer list is enumerated explicitly: `["draco3dgltf", "ammo.js", "cannon", "oimo", "recast", "havok", "basis_transcoder"]` (`vite.config.ts:6`).

## Path aliases

`packages/tools/devHost/vite.config.ts:155-173` maps every dev / tools workspace into its source tree:

| Alias | Resolves to |
|---|---|
| `core` | `packages/dev/core/src` |
| `gui` | `packages/dev/gui/src` |
| `serializers` | `packages/dev/serializers/src` |
| `loaders` | `packages/dev/loaders/src` |
| `materials` | `packages/dev/materials/src` |
| `lottie-player` | `packages/dev/lottiePlayer/src` |
| `inspector` | `packages/dev/inspector/src` |
| `shared-ui-components` | `packages/dev/sharedUiComponents/src` |
| `post-processes` | `packages/dev/postProcesses/src` |
| `procedural-textures` | `packages/dev/proceduralTextures/src` |
| `node-editor` | `packages/tools/nodeEditor/src` |
| `node-geometry-editor` | `packages/tools/nodeGeometryEditor/src` |
| `node-render-graph-editor` | `packages/tools/nodeRenderGraphEditor/src` |
| `node-particle-editor` | `packages/tools/nodeParticleEditor/src` |
| `gui-editor` | `packages/tools/guiEditor/src` |
| `accessibility` | `packages/tools/accessibility/src` |
| `babylonjs-gltf2interface` | `packages/tools/devHost/src/babylon.glTF2Interface.ts` |

## Running

From the repo root (`packages/tools/devHost/readme.md:6-14`):

```
npm run build:dev
npm run serve -w @tools/dev-host
# open http://localhost:1338
```

For the test scene: `http://localhost:1338/?exp=testScene`. For lottie: `http://localhost:1338/?exp=lottie&file=triangles.json`.

The HTTPS variants (`npm run serve-https -w @tools/dev-host`, `serve-https-public`) start Vite with TLS; the latter binds to `::` so the dev server is reachable from other devices on the network (useful for testing XR/AR features that require HTTPS).
