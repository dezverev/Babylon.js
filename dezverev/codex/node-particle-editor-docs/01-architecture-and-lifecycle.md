# Architecture And Lifecycle

## Package Shape

`packages/tools/nodeParticleEditor` is a React/Vite tool. It does not define a separate particle engine. It wraps the node particle runtime classes in `packages/dev/core/src/Particles/Node`.

Important editor files:

- `src/nodeParticleEditor.ts`: public `NodeParticleEditor.Show(...)` entry point.
- `src/graphEditor.tsx`: graph canvas orchestration, node creation, loading, undo/redo, rebuild events.
- `src/globalState.ts`: shared editor state and observables.
- `src/blockTools.ts`: palette-name-to-block factory.
- `src/serializationTools.ts`: save/load helpers around `NodeParticleSystemSet`.
- `src/components/nodeList/nodeListComponent.tsx`: block menu categories and tooltips.
- `src/components/propertyTab/propertyTabComponent.tsx`: save/load/snippet/reset/selection properties.
- `src/components/preview/previewManager.ts`: builds and runs the graph in a preview scene.
- `src/graphSystem/*`: adapters from core particle blocks to the shared node graph UI.

Important runtime files:

- `nodeParticleSystemSet.ts`: graph container, build, parse, serialize, snippets, default graph.
- `nodeParticleBlock.ts`: base node block, inputs, outputs, build recursion, serialize/deserialize.
- `nodeParticleBlockConnectionPoint.ts`: typed port compatibility, connections, direct values.
- `nodeParticleBuildState.ts`: scene/system/particle context for evaluating values during build and update.
- `Blocks/*`: the actual authoring vocabulary.
- `nodeParticleSystemSet.helper.ts`: conversion cookbook from classic `ParticleSystem` to node graphs.

## Editor Startup

`NodeParticleEditor.Show(options)` performs three key registrations before rendering:

- `RegisterToDisplayManagers()` maps particle block class names to visual node display managers.
- `RegisterToPropertyTabManagers()` maps particle block class names to property panels.
- `RegisterTypeLedger()` tells the shared graph UI how to wrap particle blocks and connection points.

It then creates `GlobalState`, stores the supplied `NodeParticleSystemSet`, host scene/document/window, optional custom save/load hooks, and mounts `GraphEditor`.

The editor has two loading modes:

- Direct use: import or load `babylon.nodeParticleEditor.js`, then call `BABYLON.NodeParticleEditor.Show(...)`.
- Runtime convenience: `NodeParticleSystemSet.editAsync(...)` loads the editor bundle if needed and opens it for the current set.

## GraphEditor Responsibilities

`GraphEditor` is the bridge between UI graph operations and the runtime graph.

Core behaviors:

- `appendBlock(dataToAppend, recursion)`: creates a graph UI node from a `NodeParticleBlock` and ensures the block is in `nodeParticleSet.attachedBlocks`. If the block is a system block, it is also placed in `nodeParticleSet.systemBlocks`.
- `emitNewBlock(blockType, x, y)`: creates a block from a palette string using `BlockTools`, drops it into the graph, and connects it when using smart-add flows.
- `loadGraph()`: loads all root system blocks and attached blocks, then reconnects visual links from runtime block connections.
- `buildParticleSystemSet()`: sends a build event and stores node locations into `nodeParticleSet.editorData`.
- `prepareHistoryStack()`: serializes the current `NodeParticleSystemSet` for undo/redo.

The editor does not invent a separate graph schema. The graph UI is a view over actual runtime block instances.

## Runtime Build Lifecycle

Runtime build starts at `NodeParticleSystemSet.buildAsync(scene)`.

Build flow:

1. Create a `ParticleSystemSet`.
2. For each `SystemBlock`, recursively initialize connected ancestor blocks into `attachedBlocks`.
3. Create a fresh `NodeParticleBuildState`.
4. Ask each `SystemBlock` to `createSystem(state)`.
5. Recursively build upstream blocks from connected inputs.
6. Emit missing-input errors.
7. Wait for async build promises, mostly texture-related.
8. Return the built `ParticleSystemSet`.

`SystemBlock.createSystem(state)` is where the graph becomes a Babylon `ParticleSystem`. It applies system-level values such as capacity, emit rate, texture, blend mode, update speed, billboard mode, local/global space, target stop duration, emitter, custom shader, and sub-emitter hooks.

## Preview Lifecycle

`PreviewManager` owns an isolated Babylon `Engine`, `Scene`, camera, grid, axis viewer, and the currently built `ParticleSystemSet`.

On editor build/rebuild events it:

1. Disposes the previous preview particle set.
2. Calls `nodeParticleSystemSet.buildAsync(previewScene)`.
3. Starts the returned `ParticleSystemSet`.
4. Logs success or build errors.
5. Updates simple preview stats.
6. Rebuilds matching systems in other scenes if the same source set is already running there.

This preview manager is a useful pattern for Codex validation: build in an isolated scene, report errors, and dispose failed or superseded builds cleanly.

## UI Adapters

The editor uses the shared `nodeGraphSystem`, so particle graph classes are wrapped in adapter objects:

- `BlockNodeData`: wraps `NodeParticleBlock` for graph nodes.
- `ConnectionPointPortData`: wraps `NodeParticleConnectionPoint` for graph ports.
- Display managers: customize node visuals by block family.
- Property managers: customize right-panel controls for input, texture, debug, teleport, mesh shape, and generic block properties.

The adapters are UI infrastructure only. Codex can generate particles without them.

## Save/Load Surfaces

The editor can:

- Save a set to a local JSON file.
- Load a set from JSON.
- Save/load through the snippet server.
- Load custom frames from JSON and store them in local storage.
- Import frame graphs into the current set.

All of those paths flow through `NodeParticleSystemSet.serialize()`, `parseSerializedObject(...)`, or editor wrappers in `SerializationTools`.

