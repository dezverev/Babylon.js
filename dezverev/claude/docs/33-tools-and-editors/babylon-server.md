# Babylon Server (Local CDN dev server)

## What it is

`@tools/babylon-server` is the in-repo replacement for `https://cdn.babylonjs.com` during development. It is a Vite server that serves every UMD bundle (`babylon.js`, `babylon.gui.js`, all the editors, KTX2 decoder, accessibility, materials/post-process/procedural-texture libraries, loaders, serializers, addons, inspector v1 and v2…) under their CDN-shaped URLs (e.g. `/babylon.js`, `/gui/babylon.gui.min.js`, `/nodeEditor/babylon.nodeEditor.js`, `/inspector/babylon.inspector-v2.bundle.js`). It also serves their corresponding `.d.ts` declaration files, sourcemaps, and a `public/` directory full of WASM / glsl / texture-codec assets (Havok, Ammo, Draco, basis transcoder, ktx2 transcoders, gltf-validator, etc.). It watches the relevant source trees and rebuilds the affected UMD package via `npm run build:dev:fast -w <pkg>` when a file changes, optionally triggering a full browser reload over Vite's HMR socket. The default port is `1337`.

## Package metadata

`packages/tools/babylonServer/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/babylon-server` (private) |
| `scripts.serve` | `node scripts/ensureDeclarationBuilds.mjs && node scripts/ensureUmdBuilds.mjs && vite` (`package.json:8`) |
| `scripts.serve:live` | same plus `ENABLE_LIVE_RELOAD=true` (`package.json:9`) |
| `scripts.serve:no-watch` | same plus `NO_WATCH=true` (`package.json:10`) |
| `scripts.build:snapshot` | `npm run clean && npm run build:declaration && vite build --mode production` (`package.json:15`) |
| Workspace deps | every `@dev/*` plus `@tools/snippet-loader`, `@tools/node-editor`, `@tools/gui-editor`, `@tools/ktx2decoder` (`package.json:21-34`) |

## How it's invoked

The canonical command is `npm run serve -w @tools/babylon-server` from the repo root, usually as a sibling of editor dev servers (the editors expect the CDN port to be reachable). The serve script first invokes:

- `packages/tools/babylonServer/scripts/ensureDeclarationBuilds.mjs` — generates the `.d.ts` aggregates served at `/babylon.d.ts`, `/gui/babylon.gui.d.ts`, etc.
- `packages/tools/babylonServer/scripts/ensureUmdBuilds.mjs` — verifies the UMD output in `packages/public/umd/` is fresh against a per-package "dev stamp" (`packages/tools/babylonServer/scripts/ensureUmdBuilds.mjs:1-40`). Because plain `build:umd` and `build:dev:fast` can write to the same paths, the stamp is the only way to know the served binaries belong to the dev pipeline.

## URL routing

All routing logic is in a single Vite plugin: `babylonServerPlugin()` in `packages/tools/babylonServer/vite.config.ts:156-478`. There are five lookup phases for an incoming request:

| Phase | URL pattern | Maps to | Code |
|---|---|---|---|
| **UMD bundle** | `umdUrlMap` keys, e.g. `babylon.js`, `gui/babylon.gui.min.js`, `inspector/babylon.inspector-v2.bundle.max.js`, `nodeEditor/babylon.nodeEditor.min.js`, `accessibility/babylon.accessibility.js`, `babylon.ktx2Decoder.js` | files in `packages/public/umd/<pkg>/<file>` | `vite.config.ts:38-105`, lookup at `:135-144`, serve at `:350-364` |
| **Sourcemap** | `<umdUrl>.map`, with multiple candidate filenames (`babylon.max.js.map`, `babylon.js.map`, `babylon.min.js.map`) | sibling map in the same UMD directory | `vite.config.ts:367-401`. Returns `404 {}` (JSON) instead of HTML when not found, to avoid DevTools `Unexpected token <` warnings. |
| **UMD css** | `<umdUrl>.css` derived from `<jsUrl>.js` | sibling CSS produced by rollup postcss | `vite.config.ts:404-418` |
| **Declarations** | `declarationRewrites` keys, e.g. `babylon.d.ts`, `gui/babylon.gui.d.ts`, `nodeEditor/babylon.nodeEditor.d.ts` | files in `declarations/` next to the package | `vite.config.ts:111-129`, serve at `:421-431`. Falls back to a static `glTF2Interface` rewrite at `:131-133`. |
| **Playground public** | anything else | `packages/tools/playground/public/<url>` if the file exists and stays within that root | `vite.config.ts:452-470`. Sets a correct `Content-Type` for `.js`, `.css`, `.html`, `.json`, `.wasm`, `.svg`, `.png`. |

The `umdUrlMap` covers (with full path: `packages/tools/babylonServer/vite.config.ts:38-105`):

- Core: `babylon.js`, `babylon.max.js`
- GUI: `gui/babylon.gui.{min.js, js}`
- Inspector v1 (legacy): `inspector/babylon.inspector.{min.js, bundle.js}`
- Inspector v2: `inspector/babylon.inspector-v2.bundle.{js, max.js}`
- Serializers / Loaders: `serializers/babylonjs.serializers.{min.js, js}`, `loaders/babylonjs.loaders.{min.js, js}`
- Material / Post-process / Procedural-texture libraries
- Editors: `nodeEditor`, `nodeGeometryEditor`, `nodeRenderGraphEditor`, `nodeParticleEditor`, `guiEditor`
- Accessibility: `accessibility/babylon.accessibility.{min.js, js}`
- Addons: `addons/babylonjs.addons.{min.js, js}`
- KTX2 decoder: `babylon.ktx2Decoder.js`

A second lookup mode in `getUmdEntry` (`vite.config.ts:135-144`) accepts any URL inside a mapped directory by matching `posix.dirname(url)` and a known file name — so `/gui/babylon.gui.foo.js` resolves to whichever entry in `umdUrlMap` shares the directory and file.

CORS: `Access-Control-Allow-Origin: *` is set on every served response (`vite.config.ts:354-473` and `server.headers` at `:501-503`).

## Source watcher / rebuild loop

`sourceToPackage` (`vite.config.ts:167-198`) maps every source root to the UMD workspace(s) it affects:

| Source root | Rebuilds |
|---|---|
| `packages/dev/core/src` | `babylonjs` |
| `packages/dev/core/src/Materials/Textures/ktx2decoderTypes.ts` | `babylonjs-ktx2decoder` (shared types are part of the ktx2 build too) |
| `packages/dev/gui/src` | `babylonjs-gui` |
| `packages/dev/loaders/src` | `babylonjs-loaders` |
| `packages/dev/serializers/src` | `babylonjs-serializers` |
| `packages/dev/materials/src` | `babylonjs-materials` |
| `packages/dev/postProcesses/src` | `babylonjs-post-process` |
| `packages/dev/proceduralTextures/src` | `babylonjs-procedural-textures` |
| `packages/dev/inspector/src` | `babylonjs-inspector-legacy` |
| `packages/dev/inspector-v2/src` | `babylonjs-inspector` |
| `packages/dev/addons/src` | `babylonjs-addons` |
| `packages/dev/sharedUiComponents/src` | all editors + both inspectors (`vite.config.ts:179-190`) |
| `packages/tools/nodeEditor/src`, `nodeGeometryEditor/src`, `nodeRenderGraphEditor/src`, `nodeParticleEditor/src`, `guiEditor/src` | the matching editor UMD |
| `packages/tools/accessibility/src` | `babylonjs-accessibility` |
| `packages/tools/ktx2Decoder/src` | `babylonjs-ktx2decoder` |

The watcher is a dedicated `chokidar` instance (not the Vite one) because Vite's watcher is scoped to the server root and won't reliably pick up changes outside it (`vite.config.ts:274-281`). Changes are debounced 300 ms per package (`vite.config.ts:271, 297`).

When a package needs rebuilding, `rebuildPackage(pkg, server)` (`vite.config.ts:226-260`) spawns `npm run build:dev:fast -w <pkg>` from the repo root, then runs `node packages/tools/babylonServer/scripts/ensureUmdBuilds.mjs --stamp <pkg>` to refresh the dev stamp, and finally — when `ENABLE_LIVE_RELOAD=true` — fires `server.ws.send({ type: "full-reload" })` to refresh the browser.

Environment knobs (read at `vite.config.ts:158-162`):

| Variable | Effect |
|---|---|
| `NO_LOG=true` | Disable per-request access log |
| `NO_WATCH=true` | Disable the source watcher entirely |
| `ENABLE_LIVE_RELOAD=true` | Emit `full-reload` to connected browsers after a rebuild |
| `ENABLE_HTTPS=true` | Vite serves over HTTPS with default certificates (`vite.config.ts:498`) |
| `CDN_PORT` | Override the listening port (default `1337`, validated as integer 1–65535, `vite.config.ts:16-25`) |

## Static assets in `public/`

Vite is configured with `publicDir: "public"` (`packages/tools/babylonServer/vite.config.ts:493`), exposing the entire `packages/tools/babylonServer/public/` directory at the URL root. Contents are runtime asset blobs that engine code expects to fetch from the CDN:

- Physics: `ammo.js`, `ammo.wasm.js/.wasm`, `cannon.js`, `Oimo.js`, `havok/` (Havok physics).
- Mesh codecs: `draco_decoder.js/.wasm`, `draco_encoder.js/.wasm`, `draco_decoder_gltf.*`, `meshopt_decoder.js`.
- Texture codecs: `basis_encoder.js/.wasm`, `basisTranscoder/`, `ktx2Transcoders/`, `libktx.js/.wasm`, `zstddec.wasm`.
- Shader tooling: `glslang/`, `twgsl/`.
- glTF tooling: `gltf_validator.js`.
- Navigation: `recast.js`, `recast.d.ts`.
- Misc: `earcut.min.js`, `split.js`, `audiov2-test.js`.

These are served by Vite directly with the standard public-dir behaviour — no plugin involvement.

## Aliases

`packages/tools/babylonServer/vite.config.ts:531-543` defines a path alias map identical to what the editors use, pointing module-style imports (`core`, `gui`, `inspector`, etc.) at the `dist/` outputs of each `packages/dev/<pkg>` workspace.

## index.html bootstrap

The default landing page (`packages/tools/babylonServer/index.html:1-63`) loads every bundle as `<script>` tags in order — `babylon.js`, `gui`, addons, inspector, all editors, materials library, procedural textures, post-processes, loaders, serializers, accessibility, plus two external `BabylonJS/Extensions` cloner / compound-shader scripts — then sets `BABYLON.Tools.ScriptBaseUrl = window.location.origin` so the engine resolves WASM and shader fetches back to the same dev server. The actual scene under test is loaded as a module from `./src/sceneJs.js` (or `index-ts.html` loads `sceneTs.ts`).
