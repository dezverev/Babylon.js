# create-babylonjs

A standalone CLI scaffolder published as the `create-babylonjs` npm package. The
`create-<name>` naming convention makes the command discoverable through the
`npm create babylonjs` / `npm init babylonjs` indirection, which invokes the
binary declared in the package's `bin` field.

The package lives under `packages/public/create-babylonjs/` and is built and
published independently from the rest of the monorepo.

## Package manifest

`packages/public/create-babylonjs/package.json:1-38`

| Field | Value | Citation |
| --- | --- | --- |
| `name` | `create-babylonjs` | `packages/public/create-babylonjs/package.json:2` |
| `version` | `9.6.2` (tracks Babylon.js fork release) | `packages/public/create-babylonjs/package.json:3` |
| `bin.create-babylonjs` | `./dist/index.js` (built artifact) | `packages/public/create-babylonjs/package.json:5-7` |
| `files` | `["dist"]` — only the compiled output is published | `packages/public/create-babylonjs/package.json:8-10` |
| `scripts.build` | `tsc -p tsconfig.json` | `packages/public/create-babylonjs/package.json:12` |
| `scripts.typecheck` | `tsc -p tsconfig.json --noEmit` | `packages/public/create-babylonjs/package.json:13` |
| `dependencies.prompts` | `^2.4.2` (interactive prompts at runtime) | `packages/public/create-babylonjs/package.json:15-17` |
| `devDependencies` | `@types/prompts ^2.4.9`, `typescript ^5.4.0` | `packages/public/create-babylonjs/package.json:18-21` |
| `license` | `Apache-2.0` | `packages/public/create-babylonjs/package.json:32` |

The TypeScript build emits CommonJS to `./dist` per
`packages/public/create-babylonjs/tsconfig.json:1-16` (`module: commonjs`,
`target: ES2020`, `declaration: true`, `rootDir: ./src`).

## Entry point

`packages/public/create-babylonjs/src/index.ts:1` carries the
`#!/usr/bin/env node` shebang that makes the compiled file executable when
linked through `bin`.

### Option model

The CLI is driven by a typed option record defined in the entry file:

```ts
export type ModuleFormat = "es6" | "umd";
export type Language = "ts" | "js";
export type Bundler = "vite" | "webpack" | "rollup" | "none";
export interface ProjectOptions {
    projectName: string;
    moduleFormat: ModuleFormat;
    language: Language;
    bundler: Bundler;
}
```

`packages/public/create-babylonjs/src/index.ts:12-21`

### Prompt flow

`main()` (`packages/public/create-babylonjs/src/index.ts:23-112`) uses the
`prompts` library to ask four questions in order:

| Order | Prompt | Type | Choices / default | Source |
| --- | --- | --- | --- | --- |
| 1 | `Project name:` | `text` | default `my-babylonjs-app`, non-empty validator | `packages/public/create-babylonjs/src/index.ts:28-34` |
| 2 | `Module format:` | `select` | `es6` (tree-shakeable `@babylonjs/core`), `umd` (global `BABYLON`) | `packages/public/create-babylonjs/src/index.ts:35-43` |
| 3 | `Language:` | `select` | `ts`, `js` | `packages/public/create-babylonjs/src/index.ts:44-52` |
| 4 | `Bundler:` | `select` (dynamic) | always `vite`/`webpack`/`rollup`; appends `none` only when `moduleFormat === "umd"` | `packages/public/create-babylonjs/src/index.ts:53-68` |

The bundler choice list is computed at runtime from prior answers, so the "CDN
only" `none` option is hidden for ES6 projects (which require a bundler to
resolve `@babylonjs/core/...` subpath imports). Cancelling any prompt prints
`Project creation cancelled.` and exits with code 0
(`packages/public/create-babylonjs/src/index.ts:71-75`).

If the target directory already exists, a `confirm` prompt asks whether to
overwrite; declining exits, accepting calls `fs.rmSync(targetDir, { recursive:
true, force: true })`
(`packages/public/create-babylonjs/src/index.ts:87-99`).

### scaffoldProject

`packages/public/create-babylonjs/src/index.ts:114-139` is the file-writing
pipeline. The branching is:

| Branch | Files written | Source |
| --- | --- | --- |
| `bundler === "none"` (CDN only) | just `index.html` (with inline script) | `packages/public/create-babylonjs/src/index.ts:117-121` |
| All bundler-based projects | `package.json`, `index.html`, `src/index.${ext}`; `tsconfig.json` if `language === "ts"`; bundler config if returned | `packages/public/create-babylonjs/src/index.ts:123-138` |

`writeFile` (`packages/public/create-babylonjs/src/index.ts:141-145`) creates
parent directories via `fs.mkdirSync({ recursive: true })` and writes UTF-8
content. Final success output prints `cd <project>`, then either `npm install &&
npm run dev` (bundler) or `Open index.html in your browser` (CDN)
(`packages/public/create-babylonjs/src/index.ts:103-111`).

Fatal errors fall through to `main().catch(...)` which logs and exits with
code 1 (`packages/public/create-babylonjs/src/index.ts:147-150`).

## Template generators

Templates are not stored as separate fixture files — they are generated as
strings by five functions under `src/generators/`. Each generator takes the
`ProjectOptions` record and returns a fully formatted file body.

| Generator | File written | Source |
| --- | --- | --- |
| `generatePackageJson` | `package.json` | `packages/public/create-babylonjs/src/generators/packageJson.ts:3` |
| `generateIndexHtml` | `index.html` | `packages/public/create-babylonjs/src/generators/indexHtml.ts:3` |
| `generateSceneCode` | `src/index.{ts,js}` | `packages/public/create-babylonjs/src/generators/sceneCode.ts:138` |
| `generateTsConfig` | `tsconfig.json` (TS only) | `packages/public/create-babylonjs/src/generators/tsConfig.ts:3` |
| `generateBundlerConfig` | `vite.config.{ts,js}`, `webpack.config.js`, or `rollup.config.mjs` | `packages/public/create-babylonjs/src/generators/bundlerConfig.ts:108` |

### packageJson generator

`packages/public/create-babylonjs/src/generators/packageJson.ts:11-17` injects
runtime dependencies based on `moduleFormat`:

- ES6 -> `@babylonjs/core ^9.0.0` + `@babylonjs/loaders ^9.0.0`
- UMD -> `babylonjs ^9.0.0` + `babylonjs-loaders ^9.0.0`

`typescript ^5.4.0` is added as a devDependency only when `language === "ts"`
(`packages/public/create-babylonjs/src/generators/packageJson.ts:19-22`). Each
bundler branch
(`packages/public/create-babylonjs/src/generators/packageJson.ts:24-64`)
contributes its own devDependencies and `scripts`:

| Bundler | devDependencies (key ones) | scripts |
| --- | --- | --- |
| Vite | `vite ^6.0.0` | `dev: vite`, `build: vite build` (or `tsc && vite build` for TS), `preview: vite preview` |
| Webpack | `webpack ^5.90.0`, `webpack-cli ^6.0.0`, `webpack-dev-server ^5.0.0`, `html-webpack-plugin ^5.6.0`, `ts-loader ^9.5.0` (TS only) | `dev: webpack serve --mode development`, `build: webpack --mode production` |
| Rollup | `rollup ^4.10.0`, `@rollup/plugin-node-resolve`, `@rollup/plugin-commonjs`, `rollup-plugin-serve`, `rollup-plugin-livereload`; `@rollup/plugin-typescript ^12.0.0` + `tslib ^2.6.0` (TS only) | `dev: rollup -c -w`, `build: rollup -c --environment BUILD:production` |

The emitted `package.json` adds `"type": "module"` only for Vite projects
(`packages/public/create-babylonjs/src/generators/packageJson.ts:66-82`); the
`type` field is dropped via the `undefined`-stripping pass for other bundlers.

### indexHtml generator

`packages/public/create-babylonjs/src/generators/indexHtml.ts:3-133` emits a
different HTML per bundler:

| Bundler | HTML shape | Source |
| --- | --- | --- |
| `none` | Two CDN `<script>` tags pointing to `cdn.babylonjs.com/babylon.js` and `cdn.babylonjs.com/loaders/babylonjs.loaders.min.js`, plus an inline `<script>` containing the full scene code | `packages/public/create-babylonjs/src/generators/indexHtml.ts:22-72` |
| `vite` | `<script type="module" src="/src/index.${ext}">` | `packages/public/create-babylonjs/src/generators/indexHtml.ts:76-93` |
| `webpack` | No `<script>` tag — `HtmlWebpackPlugin` injects the bundle | `packages/public/create-babylonjs/src/generators/indexHtml.ts:96-110` |
| `rollup` | `<script src="dist/bundle.js">` | `packages/public/create-babylonjs/src/generators/indexHtml.ts:114-129` |

All variants share a common stylesheet that fills the viewport with a
`#renderCanvas` element
(`packages/public/create-babylonjs/src/generators/indexHtml.ts:6-19`).

### sceneCode generator

`packages/public/create-babylonjs/src/generators/sceneCode.ts:138-144`
dispatches to `es6Scene` or `umdScene`. The generated starter scene always:

1. Creates an `Engine` against `#renderCanvas`
   (`packages/public/create-babylonjs/src/generators/sceneCode.ts:22-23`).
2. Calls `AppendSceneAsync(GLTF_MODEL_URL, scene)` where
   `GLTF_MODEL_URL = "https://assets.babylonjs.com/meshes/boombox.glb"`
   (`packages/public/create-babylonjs/src/generators/sceneCode.ts:3`,
   `:29`).
3. Calls `scene.createDefaultCamera(true, true, true)` (auto-frame the model)
   and rotates `alpha += Math.PI` to face the model's front
   (`packages/public/create-babylonjs/src/generators/sceneCode.ts:32-34`).
4. Calls `scene.createDefaultEnvironment({ createGround: true, createSkybox:
   true })` for environment lighting
   (`packages/public/create-babylonjs/src/generators/sceneCode.ts:37-40`).
5. Runs the render loop and registers a window `resize` handler that calls
   `engine.resize()`
   (`packages/public/create-babylonjs/src/generators/sceneCode.ts:45-53`).

The ES6 template includes the canonical Babylon.js tree-shake side-effect
imports
(`packages/public/create-babylonjs/src/generators/sceneCode.ts:14-20`):

```ts
import "@babylonjs/core/Loading/loadingScreen";
import "@babylonjs/core/Helpers/sceneHelpers";
import "@babylonjs/core/Materials/standardMaterial";
import "@babylonjs/core/Materials/PBR/pbrMaterial";
import "@babylonjs/core/Materials/Textures/Loaders/envTextureLoader";
import "@babylonjs/loaders/glTF";
```

These registrations are required so that `createDefaultEnvironment` finds a
`.env` loader, `AppendSceneAsync` finds the glTF loader, and PBR materials
work. The UMD template uses `import * as BABYLON from "babylonjs"` plus
`import "babylonjs-loaders"` instead
(`packages/public/create-babylonjs/src/generators/sceneCode.ts:60-61`,
`:100-101`). TypeScript variants add type casts: `as HTMLCanvasElement` and
`(scene.activeCamera as ArcRotateCamera)` (or
`BABYLON.ArcRotateCamera`)
(`packages/public/create-babylonjs/src/generators/sceneCode.ts:8-9`,
`:63`, `:75`).

### tsConfig generator

`packages/public/create-babylonjs/src/generators/tsConfig.ts:3-27` emits a
baseline `tsconfig.json`:

- `module` is `ESNext` and `moduleResolution` is `bundler` when bundler is
  Vite; otherwise `ES2020` / `node`
  (`packages/public/create-babylonjs/src/generators/tsConfig.ts:9-10`).
- For UMD projects the `compilerOptions.types` array is set to `["babylonjs"]`
  so the global `BABYLON` namespace is available
  (`packages/public/create-babylonjs/src/generators/tsConfig.ts:22-24`).
- Strict mode, `esModuleInterop`, `skipLibCheck`,
  `forceConsistentCasingInFileNames`, `outDir: ./dist`, and `sourceMap: true`
  are unconditional
  (`packages/public/create-babylonjs/src/generators/tsConfig.ts:7-17`).

### bundlerConfig generator

`packages/public/create-babylonjs/src/generators/bundlerConfig.ts:108-119`
dispatches per bundler; `bundler === "none"` returns `null` and scaffoldProject
skips the write.

| Bundler | Emitted file | Notable contents | Source |
| --- | --- | --- | --- |
| Vite | `vite.config.{ts,js}` | minimal `defineConfig({})` shell | `packages/public/create-babylonjs/src/generators/bundlerConfig.ts:8-17` |
| Webpack | `webpack.config.js` | `entry: ./src/index.${ext}`, `HtmlWebpackPlugin({ template: "./index.html" })`, `devServer.static: "./dist"`, hot reload + auto-open; `ts-loader` rule + `.tsx`/`.ts`/`.js` resolution added only for TS | `packages/public/create-babylonjs/src/generators/bundlerConfig.ts:19-69` |
| Rollup | `rollup.config.mjs` | `@rollup/plugin-node-resolve` + `commonjs`, `iife` bundle to `dist/bundle.js`, `rollup-plugin-serve` (port 3000) + `livereload("dist")` gated on `process.env.BUILD !== "production"`; `@rollup/plugin-typescript` added for TS | `packages/public/create-babylonjs/src/generators/bundlerConfig.ts:71-106` |

## Test suite

`packages/public/create-babylonjs/test/unit/` contains five Jest specs, one per
generator. They run the generators with representative `ProjectOptions`
combinations and assert on substrings or parsed JSON. No filesystem or prompts
are involved.

| Spec | Asserts | Source |
| --- | --- | --- |
| `packageJson.test.ts` | ES6+TS+Vite uses `@babylonjs/core` + `@babylonjs/loaders`; UMD+JS+Webpack uses `babylonjs` + `babylonjs-loaders`, skips `typescript`/`ts-loader`; Rollup+TS includes `@rollup/plugin-typescript` + `tslib`; CDN-only output still parses as valid JSON without bundler deps | `packages/public/create-babylonjs/test/unit/packageJson.test.ts:4-69` |
| `indexHtml.test.ts` | CDN template contains `cdn.babylonjs.com/babylon.js`, `BABYLON.Engine`, `BABYLON.AppendSceneAsync`, `createDefaultCamera(true, true, true)`, `createDefaultEnvironment`; Vite uses `type="module"` and `src="/src/index.ts"`; Webpack omits all `<script>` tags; Rollup references `dist/bundle.js` | `packages/public/create-babylonjs/test/unit/indexHtml.test.ts:4-57` |
| `sceneCode.test.ts` | ES6+TS imports `@babylonjs/core/Engines/engine`, `@babylonjs/core/scene`, `@babylonjs/loaders/glTF`, `@babylonjs/core/Materials/Textures/Loaders/envTextureLoader`, casts `as HTMLCanvasElement`, never references `BABYLON.` or `SceneLoader.AppendAsync`; UMD+TS uses `BABYLON.Engine` and `as BABYLON.ArcRotateCamera`; all combos call `engine.runRenderLoop`, `engine.resize()`, `createDefaultEnvironment`, and load `boombox.glb` | `packages/public/create-babylonjs/test/unit/sceneCode.test.ts:4-86` |
| `bundlerConfig.test.ts` | `none` returns `null`; Vite emits `vite.config.{ts,js}` per language; Webpack emits `ts-loader` only for TS; Rollup emits `@rollup/plugin-typescript` only for TS | `packages/public/create-babylonjs/test/unit/bundlerConfig.test.ts:4-88` |
| `tsConfig.test.ts` | Vite -> `module: ESNext` + `moduleResolution: bundler`; Webpack -> `ES2020` + `node`; UMD adds `types: ["babylonjs"]`; ES6 omits `types` entirely | `packages/public/create-babylonjs/test/unit/tsConfig.test.ts:4-51` |

The tests are configured by the monorepo's shared Jest runner; the package
itself does not declare a `test` script in its `package.json` and relies on the
repo-wide test orchestration documented in `33-tools-and-editors/` (see
`packages/public/create-babylonjs/package.json:11-14`).

## Local invocation

There is no `start` or runtime script in the package. To exercise the CLI
locally:

1. `cd packages/public/create-babylonjs`
2. `npm run build` — compiles `src/` to `dist/` via
   `tsc -p tsconfig.json`
   (`packages/public/create-babylonjs/package.json:12`).
3. `node dist/index.js` — the file is already executable via its shebang
   (`packages/public/create-babylonjs/src/index.ts:1`); alternatively
   `npm link` then `create-babylonjs` from any directory.

The typecheck-only flow uses `npm run typecheck`
(`packages/public/create-babylonjs/package.json:13`).

## Readme highlights

`packages/public/create-babylonjs/readme.md:1-103` is the npm-page documentation. It
documents the published UX (`npm create babylonjs`) rather than the
implementation, and includes the prompt matrix
(`packages/public/create-babylonjs/readme.md:13-18`), the ES6 / UMD / CDN
template contracts
(`packages/public/create-babylonjs/readme.md:29-59`), the bundler-to-config-file
matrix (`packages/public/create-babylonjs/readme.md:63-68`), and the production
build outputs per bundler
(`packages/public/create-babylonjs/readme.md:78-82`).
