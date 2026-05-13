# Snippet Loader

## What it is

`@tools/snippet-loader` is a self-contained client for the public Babylon.js snippet server (`https://snippet.babylonjs.com`). It fetches the envelope by ID, detects what kind of snippet it is (playground code, NME / NGE / NRG / NPE graph, GUI, animation, sprite manager, shader material, particle system), decodes Base64-encoded Unicode payloads, transpiles TypeScript on demand using Monaco's bundled TS compiler, resolves V2 multi-file manifests, and exposes ready-to-call `createEngine` / `createScene` for playground snippets — replicating the playground's full execution pipeline outside the playground itself. Engine-side classes that point at the same server use `Constants.SnippetUrl` (`packages/dev/core/src/Engines/constants.ts:987`); the loader package mirrors that default in `DEFAULT_SNIPPET_URL`.

See:

- [`../06-materials-core/node-material.md`](../06-materials-core/node-material.md) — NME snippet load (`NodeMaterial.ParseFromSnippetAsync`).
- [`../09-particles/node-particle-system.md`](../09-particles/node-particle-system.md) — Node Particle snippet wiring.
- [`./node-material-editor.md`](./node-material-editor.md) — the editor side that posts snippets.

## Package metadata

`packages/tools/snippetLoader/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/snippet-loader` |
| `main` / `module` / `types` | `dist/index.js` / `dist/index.d.ts` |
| `devDependencies` | `monaco-editor` (only loaded on demand for built-in TS transpilation) |
| `sideEffects` | `false` |

## Engine-side server URL

`packages/dev/core/src/Engines/constants.ts:987`

```ts
public static SnippetUrl = "https://snippet.babylonjs.com";
```

Re-exported as `static SnippetUrl` on every type that supports snippet I/O (single source of truth — change the constant and every consumer picks it up):

| Class | File:line |
|---|---|
| `Animation.SnippetUrl` | `packages/dev/core/src/Animations/animation.ts:127` |
| `NodeRenderGraph.SnippetUrl` | `packages/dev/core/src/FrameGraph/Node/nodeRenderGraph.ts:51` |
| `NodeGeometry.SnippetUrl` | `packages/dev/core/src/Meshes/Node/nodeGeometry.ts:56` |
| `SpriteManager.SnippetUrl` | `packages/dev/core/src/Sprites/spriteManager.ts:138` |
| `NodeMaterial.SnippetUrl` | `packages/dev/core/src/Materials/Node/nodeMaterial.ts:261` |
| `ShaderMaterial.SnippetUrl` | `packages/dev/core/src/Materials/shaderMaterial.ts:160` |
| `ParticleHelper.SnippetUrl` | `packages/dev/core/src/Particles/particleHelper.ts:25` |
| `NodeParticleSystemSet.SnippetUrl` | `packages/dev/core/src/Particles/Node/nodeParticleSystemSet.ts:57` |

`@tools/snippet-loader` is the inverse of the `ParseFromSnippetAsync` family — it doesn't depend on `core` at all and can be embedded in tooling that doesn't ship the whole engine.

## Public API surface

All exports from `packages/tools/snippetLoader/src/index.ts:1`:

| Export | Source | Purpose |
|---|---|---|
| `LoadSnippet(id, opts?)` | `src/snippetLoader.ts` | High-level fetch + parse + decode + transpile. |
| `ParseSnippetResponse(response, snippetId, opts?)` | `src/snippetLoader.ts` | Same parse pipeline starting from an already-fetched `ISnippetServerResponse`. |
| `CreateTypeScriptTranspiler(tsInstance)` | `src/snippetLoader.ts:123` | Build a `TranspileFn` from any user-supplied `typescript` namespace. |
| `FetchSnippet(snippetId, snippetUrl?)` | `src/fetchSnippet.ts:15` | Low-level GET that returns raw `ISnippetServerResponse`. |
| `SaveSnippet(input, opts?)` | `src/saveSnippet.ts:170` | POST a snippet to the snippet server; supports both new snippets and new revisions (when `options.snippetId` is provided, the POST target becomes `{baseUrl}/{baseSnippetId}`, `src/saveSnippet.ts:182-185`). |
| `DEFAULT_SNIPPET_URL` | `src/fetchSnippet.ts:5` | `"https://snippet.babylonjs.com"`. |
| `DefaultRuntimeBaseUrl`, `RuntimeScriptPaths` | `src/types.ts:330-339` | CDN paths for `havok`, `ammo`, `recast` script injection. |

Type-only re-exports (all from `src/types.ts`): `SnippetContentType`, `ISnippetServerResponse`, `IV2Manifest`, `IPlaygroundPayload`, `TranspileFn`, `ModuleFormat`, `ICreateEngineOptions`, `CreateEngineSource`, `ISnippetMetadata`, `IRuntimeFeatures`, `IInitializeRuntimeOptions`, `SnippetResult`, `IPlaygroundSnippetResult`, `IDataSnippetResult`, `IUnknownSnippetResult`, save inputs / options / results.

## Server URL pattern

`packages/tools/snippetLoader/src/fetchSnippet.ts:15-29`

```
GET  {snippetUrl}/{ID}/{revision}        // revision defaults to /0 if absent
POST {snippetUrl}                        // create new
POST {snippetUrl}/{baseID}               // create new revision (strips #N)
```

The snippet identifier accepts both `"ABC123#2"` and `"ABC123/2"` — the `#` separator is normalised to `/` for the HTTP request (`fetchSnippet.ts:17`). When no revision is present, `/0` is appended automatically.

## Snippet content types

The loader classifies an unknown JSON payload by looking up the first key it recognises in `PayloadKeyToType` (`packages/tools/snippetLoader/src/snippetLoader.ts:184-196`):

| Payload key | `SnippetContentType` |
|---|---|
| `nodeMaterial` | `"nodeMaterial"` |
| `nodeGeometry` | `"nodeGeometry"` |
| `nodeRenderGraph` | `"nodeRenderGraph"` |
| `nodeParticle` | `"nodeParticle"` |
| `gui` or `encodedGui` | `"gui"` |
| `animations` or `animation` | `"animation"` |
| `particleSystem` | `"particleSystem"` |
| `spriteManager` | `"spriteManager"` |
| `shaderMaterial` | `"shaderMaterial"` |
| (none match) | `"unknown"` |

Playground snippets follow the older `{ code, unicode?, engine?, version? }` shape (`src/types.ts:78-87`) and are detected separately — non-playground keys take priority.

## Playground V2 multi-file manifest

`IV2Manifest` (`packages/tools/snippetLoader/src/types.ts:60-73`):

```ts
{
  v: number;                           // manifest version
  language: "JS" | "TS";
  entry: string;                       // relative path of entry file
  imports: Record<string, string>;     // bare specifier → CDN URL
  files: Record<string, string>;       // path → source
  cdnBase?: string;
}
```

When `IPlaygroundPayload.version === 2`, `payload.code` is itself the stringified manifest. The loader's ESM execution path then builds blob URLs for every file, resolves bare `@babylonjs/*` specifiers to a synthetic proxy module re-exporting `globalThis.BABYLON`, applies the `imports` mapping for everything else, and dynamic-`import()`s the entry file (see "Module Formats" in `packages/tools/snippetLoader/README.md:118-132`).

## Save semantics

`SaveSnippet` (`packages/tools/snippetLoader/src/saveSnippet.ts:170-208`) discriminates on the input `type`:

- `"playground"` with `code` → `{ code, unicode?, engine?, language? }` envelope (`saveSnippet.ts:59-68`).
- `"playground"` with `manifest` → `{ code: JSON.stringify(manifest), unicode?, engine?, version: manifest.v }` (`saveSnippet.ts:76-85`).
- Anything else → `{ [keyForType]: data | JSON.stringify(data) }`. The animation type key is rewritten from `"animation"` to `"animations"` to match the legacy server schema (`saveSnippet.ts:98-101`).

Outer envelope: `{ payload, name, description, tags }` (`saveSnippet.ts:44-51`). The Base64 `unicode` field is only populated when the original `code` contains non-Latin-1 characters; if the UTF-8 round-trip is lossless `EncodeUnicode` returns `undefined` to skip the field (`saveSnippet.ts:23-34`).

## TypeScript transpilation

Built-in transpiler (`packages/tools/snippetLoader/src/snippetLoader.ts:91-114`) lazy-loads `monaco-editor/esm/vs/language/typescript/lib/typescriptServices` only when a `.ts`/`.tsx` file actually appears in the snippet. Compiler options mirror the playground's `TsPipeline`: `target: ESNext`, `module: ESNext`, `experimentalDecorators: true`, `isolatedModules: true`, `allowUmdGlobalAccess: true`. The cached promise lives at `CachedTsPromise` (`snippetLoader.ts:30`).

`CreateTypeScriptTranspiler(tsInstance)` (`snippetLoader.ts:123-145`) lets callers wire their own already-loaded `typescript` namespace, avoiding the Monaco bundle. The function's signature matches the consumer-facing `TranspileFn` type so it slots into `ILoadSnippetOptions.transpile`.

## Module formats

`ModuleFormat = "esm" | "script"` (`packages/tools/snippetLoader/src/types.ts:39`):

- `"esm"` (default): code executed via blob URL + dynamic `import()`. `@babylonjs/*` bare specifiers are resolved to a synthetic module that re-exports `globalThis.BABYLON`. V2 manifest `imports` and relative imports are honoured.
- `"script"`: all module syntax is stripped and the code is run via `new Function()` — suitable for legacy `<script>`-tag environments where Babylon is a global. The TS transpiler still emits ESM; a downstream pass converts it.

## Legacy snippet quirks the loader hides

From `packages/tools/snippetLoader/README.md:228-237` and `snippetLoader.ts`:

- Language guessing via heuristics (`JsEntryFunctions` list at `snippetLoader.ts:203` plus a `class Playground` check at `:213`).
- Auto-injection of `export default Playground` / `export default createScene` so legacy code works as ES modules.
- Stripping of boilerplate `var canvas = document.getElementById(...)` / `var engine = new BABYLON.Engine(...)`.
- A `this` proxy so old snippets that reference `this.scene` / `this.engine` / `this.canvas` keep working.
- Function-name autodetect: `createScene`, `CreateScene`, `Playground.CreateScene`, `delayCreateScene`, `delayLoadScene`, etc.

## Runtime feature probes

`IRuntimeFeatures = { havok, ammo, recast }` (`packages/tools/snippetLoader/src/types.ts:320-327`). The loader greps the snippet source for `HavokPlugin`, `AmmoJSPlugin`, `RecastJSPlugin` and exposes the flags. `IPlaygroundSnippetResult.initializeRuntimeAsync(opts?)` (`types.ts:276`) then either:

1. Calls factory functions already on `window` (e.g. `window.HK = await HavokPhysics()`), or
2. When `opts.loadScripts === true`, injects `<script>` tags from `DefaultRuntimeBaseUrl` (`types.ts:330`) using `RuntimeScriptPaths` (`types.ts:335-339`):
   - `havok: "havok/HavokPhysics_umd.js"`
   - `ammo: "ammo/ammo.js"`
   - `recast: "recast.js"`

Individual URLs can be overridden via `opts.scriptUrls`.

## Quick example

Reproduced from `packages/tools/snippetLoader/README.md:9-21`:

```ts
import { LoadSnippet } from "@tools/snippet-loader";

const result = await LoadSnippet("ABC123#2");
if (result.type === "playground") {
    const canvas = document.getElementById("renderCanvas") as HTMLCanvasElement;
    const engine = await result.createEngine(canvas);
    const scene = await result.createScene(engine, canvas);
    engine.runRenderLoop(() => scene.render());
}
```
