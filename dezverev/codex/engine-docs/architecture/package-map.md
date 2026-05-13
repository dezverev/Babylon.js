# Table Of Contents

- [Scope](#scope)
- [Repository Package Layers](#repository-package-layers)
- [Core Runtime Source Map](#core-runtime-source-map)
- [TypeScript Path Boundaries](#typescript-path-boundaries)
- [Public Package Build Boundaries](#public-package-build-boundaries)
- [Package Families](#package-families)
- [Core Architecture By Package Area](#core-architecture-by-package-area)
- [Dependency Direction](#dependency-direction)
- [Source Reading Guide](#source-reading-guide)

## Scope

This document maps Babylon.js package boundaries as they appear in the local repository. It focuses on the core architecture path: engines, scenes, nodes, meshes, components, observables, render-loop integration, and disposal.

The companion lifecycle document is [engine-scene-lifecycle.md](engine-scene-lifecycle.md). This file explains where the code lives and how the source package layer becomes public packages.

## Repository Package Layers

Babylon.js uses a workspace layout rooted at `package.json`, where `"workspaces": ["packages/**/*"]`.

The local package layers are:

| Layer | Purpose | Important local paths |
| --- | --- | --- |
| Private development packages | Authoritative TypeScript source for engine/runtime libraries. | `packages/dev/core`, `packages/dev/gui`, `packages/dev/materials`, `packages/dev/loaders`, `packages/dev/serializers`, `packages/dev/postProcesses`, `packages/dev/proceduralTextures`, `packages/dev/addons` |
| Public scoped ESM packages | Publishable `@babylonjs/*` package folders generated from private source packages. | `packages/public/@babylonjs/core`, `packages/public/@babylonjs/gui`, `packages/public/@babylonjs/loaders`, `packages/public/@babylonjs/materials`, `packages/public/@babylonjs/serializers` |
| Public UMD packages | Publishable legacy/browser bundle packages, usually with global `BABYLON` behavior. | `packages/public/umd/babylonjs`, `packages/public/umd/babylonjs-loaders`, `packages/public/umd/babylonjs-materials`, `packages/public/umd/babylonjs-gui` |
| Tool packages | Editors, dev servers, build helpers, tests, and package tooling. | `packages/tools/*`, especially `packages/tools/babylonServer`, `packages/tools/devHost`, editor packages, and `packages/tools/tests` |
| Build tooling | Repo-local build commands used by package scripts. | `packages/dev/buildTools` |

The private `packages/dev/*/src` trees are the source of truth for architecture. Public package directories contain package metadata and build configuration that point back to the private source roots.

## Core Runtime Source Map

The core runtime package is `@dev/core` at `packages/dev/core/package.json`. Its source root is `packages/dev/core/src`.

| Runtime concern | Important local source paths |
| --- | --- |
| Core package barrel | `packages/dev/core/src/index.ts` |
| Engine package barrel | `packages/dev/core/src/Engines/index.ts` |
| Engine registry | `packages/dev/core/src/Engines/engineStore.ts` |
| Engine base class | `packages/dev/core/src/Engines/abstractEngine.ts` |
| WebGL thin engine | `packages/dev/core/src/Engines/thinEngine.ts` |
| WebGL browser engine | `packages/dev/core/src/Engines/engine.ts` |
| WebGPU engine | `packages/dev/core/src/Engines/webgpuEngine.ts` |
| Native engine variants | `packages/dev/core/src/Engines/nativeEngine.ts`, `packages/dev/core/src/Engines/thinNativeEngine.ts` |
| Null engine | `packages/dev/core/src/Engines/nullEngine.ts` |
| Scene | `packages/dev/core/src/scene.ts` |
| Scene components and stages | `packages/dev/core/src/sceneComponent.ts` |
| Base node | `packages/dev/core/src/node.ts` |
| Transform node | `packages/dev/core/src/Meshes/transformNode.ts` |
| Abstract mesh | `packages/dev/core/src/Meshes/abstractMesh.ts` |
| Concrete mesh | `packages/dev/core/src/Meshes/mesh.ts` |
| Submesh | `packages/dev/core/src/Meshes/subMesh.ts` |
| Geometry | `packages/dev/core/src/Meshes/geometry.ts` |
| Rendering manager | `packages/dev/core/src/Rendering/renderingManager.ts` |
| Rendering group | `packages/dev/core/src/Rendering/renderingGroup.ts` |
| Camera base | `packages/dev/core/src/Cameras/camera.ts` |
| Light base and constants | `packages/dev/core/src/Lights/light.ts`, `packages/dev/core/src/Lights/lightConstants.ts` |
| Material base | `packages/dev/core/src/Materials/material.ts` |
| Texture base | `packages/dev/core/src/Materials/Textures/baseTexture.ts`, `packages/dev/core/src/Materials/Textures/texture.ts` |
| Observable implementation | `packages/dev/core/src/Misc/observable.ts` |
| Legacy UMD global bridge | `packages/dev/core/src/Legacy/legacy.ts` |

The central inheritance chain for scene graph objects is:

```text
packages/dev/core/src/node.ts
  Node
    -> packages/dev/core/src/Meshes/transformNode.ts
       TransformNode
         -> packages/dev/core/src/Meshes/abstractMesh.ts
            AbstractMesh
              -> packages/dev/core/src/Meshes/mesh.ts
                 Mesh
```

The central engine chain for browser WebGL is:

```text
packages/dev/core/src/Engines/abstractEngine.ts
  AbstractEngine
    -> packages/dev/core/src/Engines/thinEngine.ts
       ThinEngine
         -> packages/dev/core/src/Engines/engine.ts
            Engine
```

Other engines share parts of this surface. `NullEngine` extends `Engine`, `NativeEngine` extends `Engine`, `ThinNativeEngine` extends `ThinEngine`, and `WebGPUEngine` extends the WebGPU-specific thin engine path in `packages/dev/core/src/Engines/webgpuEngine.ts`.

## TypeScript Path Boundaries

The root TypeScript configs distinguish development-time source imports from build-time dist imports.

`tsconfig.json` maps aliases to source:

- `core/*` -> `./packages/dev/core/src/*`
- `gui/*` -> `./packages/dev/gui/src/*`
- `materials/*` -> `./packages/dev/materials/src/*`
- `addons/*` -> `./packages/dev/addons/src/*`
- `post-processes/*` -> `./packages/dev/postProcesses/src/*`
- `procedural-textures/*` -> `./packages/dev/proceduralTextures/src/*`
- `loaders/*` -> `./packages/dev/loaders/src/*`
- `serializers/*` -> `./packages/dev/serializers/src/*`
- `@dev/core` and `@dev/core/*` -> `./packages/dev/core/src` and `./packages/dev/core/src/*`

`tsconfig.build.json` maps the same package aliases to private build output:

- `core/*` -> `./packages/dev/core/dist/*`
- `gui/*` -> `./packages/dev/gui/dist/*`
- `materials/*` -> `./packages/dev/materials/dist/*`
- `loaders/*` -> `./packages/dev/loaders/dist/*`
- `serializers/*` -> `./packages/dev/serializers/dist/*`

Individual private package build configs reinforce dependency direction. For example:

- `packages/dev/core/tsconfig.build.json` has `rootDir: "./src"` and emits to `./dist`.
- `packages/dev/gui/tsconfig.build.json` references `../core/tsconfig.build.json`.
- `packages/dev/materials/tsconfig.build.json` references `../core/tsconfig.build.json`.
- `packages/dev/loaders/tsconfig.build.json` references `../core/tsconfig.build.json`.
- `packages/dev/serializers/tsconfig.build.json` references `../core/tsconfig.build.json`.

That means optional packages build on core, while core remains the shared runtime substrate.

## Public Package Build Boundaries

The public ESM package `@babylonjs/core` is configured at `packages/public/@babylonjs/core/package.json`. Its build config in `packages/public/@babylonjs/core/tsconfig.build.json` uses:

- `rootDir: "../../../dev/core/src"`
- `include: ["../../../dev/core/src/**/*"]`
- `outDir: "./"`
- `paths.core/*: "../../../dev/core/src/*"`

So the public `@babylonjs/core` package is a public packaging layer over `packages/dev/core/src`.

The public UMD `babylonjs` package is configured at `packages/public/umd/babylonjs/package.json`. Its source entry is `packages/public/umd/babylonjs/src/index.ts`, which imports and re-exports `core/Legacy/legacy`. The legacy bridge in `packages/dev/core/src/Legacy/legacy.ts` copies core exports onto the global `BABYLON` object when a global object exists.

Other public packages follow the same general pattern:

| Source package | Public ESM package | Public UMD package | Boundary notes |
| --- | --- | --- | --- |
| `packages/dev/core` | `packages/public/@babylonjs/core` | `packages/public/umd/babylonjs` | Runtime foundation. Public ESM compiles from `dev/core/src`; UMD enters through `core/Legacy/legacy`. |
| `packages/dev/gui` | `packages/public/@babylonjs/gui` | `packages/public/umd/babylonjs-gui` | Depends on core runtime types and scene integration. |
| `packages/dev/materials` | `packages/public/@babylonjs/materials` | `packages/public/umd/babylonjs-materials` | Extra materials package; core still contains base material and built-in material infrastructure. |
| `packages/dev/loaders` | `packages/public/@babylonjs/loaders` | `packages/public/umd/babylonjs-loaders` | Loader plugins build on core loading, scene, mesh, material, and texture APIs. |
| `packages/dev/serializers` | `packages/public/@babylonjs/serializers` | `packages/public/umd/babylonjs-serializers` | Serialization exporters depend on core scene graph and asset types. |
| `packages/dev/postProcesses` | `packages/public/@babylonjs/post-processes` | `packages/public/umd/babylonjs-post-process` | Additional post-process effects around core post-process infrastructure. |
| `packages/dev/proceduralTextures` | `packages/public/@babylonjs/procedural-textures` | `packages/public/umd/babylonjs-procedural-textures` | Additional procedural textures around core texture/material infrastructure. |
| `packages/dev/addons` | `packages/public/@babylonjs/addons` | `packages/public/umd/babylonjs-addons` | Addon features that should remain outside the core runtime package. |
| `packages/dev/inspector-v2` | `packages/public/@babylonjs/inspector` | `packages/public/umd/babylonjs-inspector-v2` | Tooling UI package layered over core and related public packages. |
| `packages/dev/inspector` | `packages/public/@babylonjs/inspector` | `packages/public/umd/babylonjs-inspector` | Legacy inspector package published as `@babylonjs/inspector-legacy`. |
| `packages/dev/sharedUiComponents` | `packages/public/@babylonjs/shared-ui-components` | none in the inspected UMD layer | Shared React/UI implementation used by tools. |
| `packages/dev/smartFilters` | `packages/public/@babylonjs/smart-filters` | none in the inspected UMD layer | Smart filter source package. |
| `packages/dev/smartFilterBlocks` | `packages/public/@babylonjs/smart-filters-blocks` | none in the inspected UMD layer | Smart filter block library. |
| `packages/dev/lottiePlayer` | `packages/public/@babylonjs/lottiePlayer` | none in the inspected UMD layer | Lottie player package. |
| `packages/tools/ktx2Decoder` | `packages/public/@babylonjs/ktx2decoder` | `packages/public/umd/babylonjs-ktx2decoder` | Decoder tool package exposed as public runtime package. |
| `packages/public/glTF2Interface` | `packages/public/glTF2Interface/package.json` | none | Type declaration package published as `babylonjs-gltf2interface`, used by loaders and serializers. |

## Package Families

### Core Runtime

`@dev/core` and `@babylonjs/core` contain the runtime foundation: engine abstractions, scenes, cameras, lights, materials, meshes, textures, render targets, post-process base classes, particles, physics interfaces, XR, observables, and utility types. This is the package to inspect for lifecycle behavior.

Core package metadata:

- Private source package: `packages/dev/core/package.json`
- Public ESM package: `packages/public/@babylonjs/core/package.json`
- Public UMD package: `packages/public/umd/babylonjs/package.json`

### Feature Runtime Packages

Feature packages extend core without owning the engine or scene lifecycle:

- GUI: `packages/dev/gui`
- Extra materials: `packages/dev/materials`
- Loaders: `packages/dev/loaders`
- Serializers: `packages/dev/serializers`
- Post-processes: `packages/dev/postProcesses`
- Procedural textures: `packages/dev/proceduralTextures`
- Addons: `packages/dev/addons`

These packages can add scene components, materials, loaders, controls, or render helpers, but they should use core extension points instead of replacing `Engine`, `Scene`, or the node/mesh lifecycle.

### Tooling And Editors

Tool packages live under `packages/tools`. They include editor frontends, dev host/server packages, test tools, and build support. They are not core runtime boundaries, although public editor packages may bundle tool source for npm distribution.

Examples:

- `packages/tools/nodeEditor`
- `packages/tools/nodeGeometryEditor`
- `packages/tools/nodeRenderGraphEditor`
- `packages/tools/nodeParticleEditor`
- `packages/tools/guiEditor`
- `packages/tools/babylonServer`
- `packages/tools/devHost`
- `packages/tools/tests`

### UMD Legacy Packages

UMD packages live under `packages/public/umd`. They are browser bundle/package targets. For core, `packages/public/umd/babylonjs/src/index.ts` imports `core/Legacy/legacy`, and `packages/dev/core/src/Legacy/legacy.ts` exports core and populates `global.BABYLON`.

UMD packages tend to depend on other UMD package names at package metadata level. For example, `packages/public/umd/babylonjs-loaders/package.json` depends on `babylonjs` and `babylonjs-gltf2interface`.

## Core Architecture By Package Area

### Engine

Engine architecture is entirely in `packages/dev/core/src/Engines`.

The base lifecycle is in `packages/dev/core/src/Engines/abstractEngine.ts`: engine registration, frame scheduling, frame begin/end observables, render-loop callback lists, scene arrays, and engine disposal. `packages/dev/core/src/Engines/thinEngine.ts` adds WebGL resource and API implementation. `packages/dev/core/src/Engines/engine.ts` adds browser-facing `Engine` behavior and custom animation frame requester support. `packages/dev/core/src/Engines/engineStore.ts` holds the global engine list and last-created scene.

The package boundary to preserve is that other packages should call engine APIs and observables; they should not mutate `EngineStore.Instances`, `_activeRenderLoops`, or scene arrays directly.

### Scene

Scene architecture is centered in `packages/dev/core/src/scene.ts`.

The scene owns runtime collections, render traversal, camera processing, active mesh evaluation, component registration, and disposal of scene-owned resources. Optional workloads should enter through observables, scene components, or public scene methods. Direct array manipulation skips observer notifications and root-node bookkeeping.

The scene depends on many core subfolders: `Cameras`, `Lights`, `Meshes`, `Materials`, `Rendering`, `Particles`, `Collisions`, `Actions`, `Animations`, `Inputs`, and `Misc`. That breadth is why `Scene` is a package-level hub inside core rather than an optional feature package.

### Node, TransformNode, AbstractMesh, Mesh

The graph and renderable object boundary lives in these files:

- `packages/dev/core/src/node.ts`
- `packages/dev/core/src/Meshes/transformNode.ts`
- `packages/dev/core/src/Meshes/abstractMesh.ts`
- `packages/dev/core/src/Meshes/mesh.ts`

`Node` handles identity, parent/child hierarchy, root-node membership, behaviors, and base disposal. `TransformNode` adds transform state and world-matrix behavior. `AbstractMesh` registers as a scene mesh and participates in culling, lights, materials, submeshes, collisions, and render grouping. `Mesh` adds geometry and instance rendering implementation.

Feature packages should usually depend on `AbstractMesh`, `Mesh`, or public builder APIs instead of inventing parallel scene graph types.

### Components

Scene component contracts live in `packages/dev/core/src/sceneComponent.ts`. Component implementations are spread through core feature folders. The package boundary is a core-owned extension system: optional features register stage callbacks into a `Scene` instance without making `Scene` import every workload eagerly.

Representative component source paths:

- `packages/dev/core/src/Rendering/prePassRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/geometryBufferRendererSceneComponent.ts`
- `packages/dev/core/src/Rendering/subSurfaceSceneComponent.ts`
- `packages/dev/core/src/Rendering/iblCdfGeneratorSceneComponent.ts`
- `packages/dev/core/src/Lights/Shadows/shadowGeneratorSceneComponent.ts`
- `packages/dev/core/src/Sprites/spriteSceneComponent.ts`
- `packages/dev/core/src/Audio/audioSceneComponent.ts`
- `packages/dev/core/src/Culling/Octrees/octreeSceneComponent.ts`
- `packages/dev/core/src/Gamepads/gamepadSceneComponent.ts`

### Observables

The observable implementation is package-wide infrastructure in `packages/dev/core/src/Misc/observable.ts`. Engine, scene, node, transform, and mesh classes expose observable properties rather than package-specific event systems.

Observable boundaries matter for disposal: objects usually notify disposal observers, then clear observable lists to release retained callbacks. Extension code should remove observers it owns or rely on object disposal only when the observer lifetime is truly tied to the object.

### Render Loop

Render-loop scheduling is engine-owned and lives in `packages/dev/core/src/Engines/abstractEngine.ts` with an override in `packages/dev/core/src/Engines/engine.ts`. Scene rendering is scene-owned and lives in `packages/dev/core/src/scene.ts`.

The package boundary is:

```text
Engine schedules frames.
Application render callback chooses what to render.
Scene.render traverses scene state.
RenderingManager and Mesh render paths issue draw work.
```

Optional packages should not schedule independent global loops for scene rendering unless they are tools or host applications. Runtime features should hook into scene render phases through observables or components.

### Disposal

Disposal is distributed but ownership-based:

- Engine disposal: `packages/dev/core/src/Engines/abstractEngine.ts`
- Scene disposal: `packages/dev/core/src/scene.ts`
- Node disposal: `packages/dev/core/src/node.ts`
- Transform node disposal: `packages/dev/core/src/Meshes/transformNode.ts`
- Abstract mesh disposal: `packages/dev/core/src/Meshes/abstractMesh.ts`
- Mesh disposal: `packages/dev/core/src/Meshes/mesh.ts`
- Observable clearing: `packages/dev/core/src/Misc/observable.ts`

Package-level extensions should provide their own `dispose()` implementations when registered as scene components, render resources, controls, or containers. Scene disposal will call component disposal through the scene component list.

## Dependency Direction

The architecture depends on a simple direction:

```text
tools and public packages
  -> private dev source packages
      -> core runtime
          -> engine, scene, graph, rendering, observable primitives
```

Core can have many internal subpackages, but optional runtime packages should point inward to core rather than core pointing outward to them.

Practical rules when changing source:

- Put engine, scene, node graph, mesh lifecycle, observables, and component contracts in `packages/dev/core/src`.
- Put optional runtime features outside core only when they can depend on public/core extension points.
- Keep public `packages/public/@babylonjs/*` changes focused on package metadata or build configuration; source behavior usually belongs in `packages/dev/*/src`.
- Keep UMD package changes focused on bundle entries, package metadata, and legacy/global behavior.
- Do not duplicate lifecycle state in feature packages; use `Scene`, `Engine`, `Node`, `AbstractMesh`, and `Observable` contracts.

## Source Reading Guide

For engine and scene lifecycle changes, read in this order:

1. `packages/dev/core/src/Engines/engineStore.ts`
2. `packages/dev/core/src/Engines/abstractEngine.ts`
3. `packages/dev/core/src/Engines/thinEngine.ts`
4. `packages/dev/core/src/Engines/engine.ts`
5. `packages/dev/core/src/scene.ts`
6. `packages/dev/core/src/sceneComponent.ts`
7. `packages/dev/core/src/node.ts`
8. `packages/dev/core/src/Meshes/transformNode.ts`
9. `packages/dev/core/src/Meshes/abstractMesh.ts`
10. `packages/dev/core/src/Meshes/mesh.ts`
11. `packages/dev/core/src/Misc/observable.ts`

For package-boundary changes, read:

1. `package.json`
2. `tsconfig.json`
3. `tsconfig.build.json`
4. `tsconfig.devpackages.json`
5. `packages/dev/core/package.json`
6. `packages/dev/core/tsconfig.build.json`
7. `packages/public/@babylonjs/core/package.json`
8. `packages/public/@babylonjs/core/tsconfig.build.json`
9. `packages/public/umd/babylonjs/package.json`
10. `packages/public/umd/babylonjs/src/index.ts`
11. `packages/dev/core/src/Legacy/legacy.ts`
