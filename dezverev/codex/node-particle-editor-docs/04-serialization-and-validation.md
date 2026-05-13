# Serialization And Validation

## Serialized Shape

`NodeParticleSystemSet.serialize()` emits a JSON object with:

- Set metadata from `SerializationHelper.Serialize(this)`.
- `customType: "BABYLON.NodeParticleSystemSet"` for full-set serialization.
- `editorData`.
- `blocks[]`.

Each block serialization contains:

- `customType`, for example `BABYLON.SystemBlock`.
- `id`, the block unique id.
- `name`.
- `visibleOnFrame`.
- `comments`.
- `inputs[]`.
- `outputs[]`.
- Block-specific properties, such as `SystemBlock.capacity` or `ParticleRandomBlock.lockMode`.

Input connection serialization stores:

- `inputName`: the target input name.
- `targetBlockId`: the source block id.
- `targetConnectionName`: the source output name.
- Optional direct value metadata.
- Optional frame exposure metadata.

This means connections are stored on input ports, pointing back to source output ports.

## Parsing Flow

`NodeParticleSystemSet.parseSerializedObject(source, merge = false)` works in phases:

1. Clear the current set unless `merge` is true.
2. Create all blocks by looking up `parsedBlock.customType` through the Babylon type store.
3. Deserialize block-specific values.
4. Store created blocks in an old-id-to-new-block map.
5. Reconnect teleport blocks.
6. Restore port connections.
7. Re-map editor layout ids to new runtime unique ids.
8. Store `editorData`.
9. Restore set comments.

Generation implication: raw JSON generation must get class names, block ids, connection names, and dynamic input counts exactly right. Programmatic block construction is safer.

## EditorData

`editorData` is UI metadata. It does not define particle behavior.

Important fields:

- `locations[]`: `{ blockId, x, y, isCollapsed }`.
- `frames[]`: frame metadata when graph frames are used.
- `map`: old serialized ids to new runtime ids after parse.

`SerializationTools.UpdateLocations(...)` rewrites `nodeParticleSet.editorData.locations` from current graph node positions. It then asks the shared graph state manager to store frame/editor data.

For Codex generation:

- It is valid to omit `editorData` if the graph is only meant to run.
- It is better to include `editorData.locations` if the graph will be opened in the editor.
- Layout does not need to be perfect, but related fragments should be grouped to help a user inspect the graph.

## Attached Blocks And Build Timing

`serialize()` writes `attachedBlocks`. If code constructs only `systemBlocks` and connections, `attachedBlocks` may not be complete yet.

Options:

- Manually push every created block into `attachedBlocks`.
- Or call `await nodeParticleSet.buildAsync(scene)` first, because build initialization recursively adds blocks connected to each root `SystemBlock`.

For generation, the safest sequence is:

```ts
const set = new NodeParticleSystemSet("Effect");
// construct blocks and connections
set.systemBlocks.push(system);
await set.buildAsync(scene);
const json = set.serialize();
```

## Type Compatibility

Connections are checked by `NodeParticleConnectionPoint.connectTo(...)` unless `ignoreConstraints` is true.

Compatibility checks include:

- Exact type match unless target accepts the source type.
- Excluded type checks.
- Hierarchy checks to avoid cycles.
- Type inference for `AutoDetect`.
- Output typing through `BasedOnInput`.

Generation implication: prefer real block construction plus `connectTo`. This gives immediate type errors instead of silently writing invalid serialized JSON.

## Build Validation

`NodeParticleSystemSet.buildAsync(scene)` is the main validator.

It catches:

- Missing non-optional inputs.
- Invalid graph roots.
- Texture build/readiness problems that throw through block build promises.
- Runtime block errors during build.

`NodeParticleBuildState.emitErrors()` throws a message listing non-connected mandatory inputs.

Validation strategy:

1. Build in an isolated preview or test scene.
2. Catch and report build errors with block names and input names.
3. Dispose any returned `ParticleSystemSet` after inspection.
4. Only serialize or hand off after a successful build.

## Texture Serialization

`ParticleTextureSourceBlock` supports URL, data URL, and direct texture object.

Important details:

- Direct `sourceTexture` is not serialized.
- URL is serialized.
- Data URL is serialized only when `serializedCachedData` is true.
- `invertY` is serialized.
- Build handles cross-engine source textures by recreating from URL where possible.
- `extractTextureContentAsync()` is used by noise and flow-map style features that need texture pixel data.

Generation implication:

- Prefer URL textures for portable generated examples.
- Use embedded data URLs only for small generated textures or flow maps.
- Avoid relying on `sourceTexture` unless the generated graph stays in the same runtime process.

## Snippet Server

The editor wraps serialized data in a snippet payload:

```json
{
  "nodeParticle": "<serialized NodeParticleSystemSet JSON string>"
}
```

Snippet save/load is UI integration, not core graph behavior.

## Custom Frames

The editor supports saved graph frames:

- A frame JSON can be loaded from disk.
- The frame is stored in local storage as a custom palette item.
- Importing a frame merges its serialized blocks into the current set.

Generation implication: reusable fragments could be stored and inserted as frame-like snippets. For Codex, this suggests a library of graph fragments: "age gradient color", "gravity motion", "spark trigger", "smoke expansion", and so on.

## Validation Checklist

Before considering a generated graph usable:

- It has at least one `SystemBlock`.
- Every `SystemBlock` is in `systemBlocks`.
- Every root `SystemBlock.particle` is connected.
- Every root `SystemBlock.texture` is connected or there is an explicit reason not to render textured particles.
- No required input is missing.
- Shape block follows `CreateParticleBlock`.
- Update blocks are ordered intentionally.
- Random lock modes are deliberate.
- Gradients have enough stops and sorted references.
- Build succeeds against a real scene.
- The built `ParticleSystemSet` starts and can be disposed.
- Serialization round-trips through `NodeParticleSystemSet.Parse(...)`.

