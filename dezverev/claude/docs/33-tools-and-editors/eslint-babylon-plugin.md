# ESLint Babylon Plugin

## What it is

`eslint-plugin-babylonjs` is the repo's custom ESLint plugin. It bundles seven rules that enforce repo-specific conventions ranging from TSDoc validity, public-API doc coverage, and path-mapping discipline to ES5-emit safety (`--downlevelIteration` traps) and a single canvas-state correctness rule. The plugin exports a CommonJS object with a `rules` record (`packages/tools/eslintBabylonPlugin/src/index.ts:223-852`) and is consumed by the root ESLint config under the `babylonjs/` prefix (its npm name is `eslint-plugin-babylonjs`, so the prefix in `.eslintrc` configs is `babylonjs`). The TSDoc-related rules wrap `@microsoft/tsdoc` directly.

## Package metadata

`packages/tools/eslintBabylonPlugin/package.json:1`

| Field | Value |
|---|---|
| `name` | `eslint-plugin-babylonjs` (private) |
| `description` | "An ESLint plugin that validates TypeScript doc comments for the babylon repository" |
| `main` / `typings` | `dist/index.js` / `dist/index.d.ts` |
| `scripts.build` | `tsc -b tsconfig.build.json` |
| Dependencies | `@microsoft/tsdoc ~0.16.0`, `@microsoft/tsdoc-config ~0.18.1` |
| `peerDependencies.eslint` | `^9.0.0 || ^10.0.0` |

## Rule catalogue

All rules live in one file: `packages/tools/eslintBabylonPlugin/src/index.ts:223-852`. Names below are the keys on the exported `rules` object; the full ESLint rule id is `babylonjs/<key>`.

| Rule | What it enforces | Why | Source |
|---|---|---|---|
| `syntax` | Every block comment that looks like a TSDoc comment (starts with `/**`, length ≥ 5) is parsed with `@microsoft/tsdoc` and every parser diagnostic is reported as an ESLint problem. `tsdoc-param-tag-missing-hyphen` is silenced; `tsdoc-undefined-tag` is silenced for the project-specific custom tags `@internal` and `@since` (`index.ts:25`). | The repo's TSDoc tooling (declaration emit, API docs) requires valid TSDoc; this rule turns "doc bug" into "lint error". | `index.ts:227-336` |
| `available` | Every `MethodDefinition` and `PropertyDefinition` that is not `private`, `protected`, or `public _…` must have at least one leading comment. Getters/setters can share a comment — if a token earlier in the file with the same name has a comment, the rule does not fire. | Forces public APIs to be documented at the source level. | `index.ts:338-414` |
| `existing` | Walks the TypeScript AST with `ts.createProgram(...)` and reports every declaration node (class / interface / enum / function / method / property / arrow / accessor — full list at `index.ts:37-73`) that has no JSDoc-style `/** */` leading comment. Skips members under `@internal` blocks (`index.ts:130-136`). | More aggressive variant of `available`: enforces docs on every declaration form, including standalone functions and arrow callbacks. | `index.ts:416-477` |
| `no-cross-package-relative-imports` | Loads `tsconfig.json` once per project (`projectRoot = filename.split("packages")[0]`, `index.ts:491-496`). For every `ImportDeclaration` with a `../`-prefixed specifier, checks whether the resolved file belongs to a different `paths` mapping than the importing file; if so, reports a fix to replace the import with the path-mapped form (e.g. `../../inspector/src/foo` → `inspector/foo`). | Prevents accidental cross-package relative imports that bypass the tsconfig path map and break the build's `.js` extension appending. The rule is `fixable: "code"` (`index.ts:485`). | `index.ts:479-521`. Helper: `shouldUsePathMapping` (`index.ts:172-221`). |
| `no-directory-barrel-imports` | For both relative and path-mapped imports, walks to the target on disk. If it's a directory containing `index.ts` but no sibling file of the same name (e.g. `AbstractEngine/` next to no `AbstractEngine.ts`), the rule fires. Type-only imports (whole import or every specifier) are ignored (`index.ts:567-579`). | When the UMD build appends `.js` to bare paths, importing a directory's barrel breaks the resolved path. Importing the specific file avoids the breakage. | `index.ts:522-617`. Core check: `reportIfBarrel` (`index.ts:539-560`). |
| `no-downlevel-iteration` | Uses `typescript-eslint`'s `parserServices` to type-check the iterable in every `for...of` and every `SpreadElement` (inside array literals, calls, or `new` expressions). Reports when the type isn't "safe for downlevel iteration" — definition at `index.ts:640-679`: `any`/`unknown`/strings/arrays/tuples/numeric-indexed length-bearing types are safe; everything else (Maps, Sets, iterators, `NodeList` from older lib, etc.) requires `Array.from(...)`. | The repo's UMD build targets ES5 without `--downlevelIteration`. Spreading or iterating a non-array iterable silently breaks in that build. The error messages explicitly recommend `Array.from(iterable)`. | `index.ts:618-715` |
| `require-context-save-before-apply-states` | Finds every call expression matching `this._applyStates(<ctx>)`. Walks up to the enclosing function, then forward through its statements looking for a `<ctx>.save()` call that appears before the `_applyStates` site. If none is found, reports `missingSave`. | `_applyStates` mutates canvas2d state; failing to wrap it in `save()`/`restore()` corrupts the surrounding context. The diagnostic explicitly nags about `restore()` too. | `index.ts:716-851` |

The `messages` map for the TSDoc rules is built dynamically: `defaultTSDocConfiguration.allTsdocMessageIds.forEach(id => tsdocMessageIds[id] = "${id}: {{unformattedText}}")` (`index.ts:14-19`). This means every TSDoc parser diagnostic id becomes an ESLint message id automatically — no hand maintenance.

## Project config plumbing

`ConfigCache.GetForSourceFile(sourceFilePath)` (`packages/tools/eslintBabylonPlugin/src/ConfigCache.ts`) is invoked by `syntax` for each file. It walks up from the source file looking for a `tsdoc.json` config and caches parsed instances per directory, so the plugin can pick up per-project TSDoc tag definitions without re-reading the file on every lint.

`loadTsConfig(projectRoot)` (`src/index.ts:152-170`) is a one-shot loader for the `tsconfig.json` at the project root (taken as `filename.split("packages")[0]`). It strips line/block comments and parses the JSON manually — no compiler API involvement — because all the rules need is `compilerOptions.baseUrl` and `compilerOptions.paths`. The result is cached in the module-level `tsConfig` variable.

## Debug.ts

`packages/tools/eslintBabylonPlugin/src/Debug.ts` exists but is not imported by `src/index.ts` (the import is commented out at `src/index.ts:11`). It's left in place as a scratchpad for ad-hoc plugin debugging.
