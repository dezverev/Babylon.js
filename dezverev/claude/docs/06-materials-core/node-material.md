# `NodeMaterial`

> `packages/dev/core/src/Materials/Node/nodeMaterial.ts` — `export class NodeMaterial extends NodeMaterialBase` (`nodeMaterial.ts:243`)
>
> `NodeMaterialBase extends ImageProcessingMixin(PushMaterial)` (line 239)

A `NodeMaterial` is a **shader graph**: a directed acyclic graph of
`NodeMaterialBlock` instances that the engine compiles into vertex and
fragment shaders (GLSL or WGSL). It is the recommended way to author custom
materials without writing shader strings.

The same machinery also drives:

- Node Material Editor (NME) snippets at `https://nme.babylonjs.com`.
- Custom **post-processes** (mode `PostProcess`).
- Custom **procedural textures** (`ProceduralTexture`).
- Custom **particle shaders** and **Gaussian splatting**.

## Construction and modes

```ts
constructor(name: string, scene?: Scene, options: Partial<INodeMaterialOptions> = {});
// nodeMaterial.ts:445

export interface INodeMaterialOptions {
    emitComments: boolean;
    shaderLanguage: ShaderLanguage;  // ShaderLanguage.GLSL or .WGSL
}                                     // nodeMaterial.ts:216

public static DefaultShaderLanguage = ShaderLanguage.GLSL;       // line 270
public static UseNativeShaderLanguageOfEngine = false;            // line 273 — pick GLSL or WGSL per engine
```

The constructor throws if you ask for WGSL on a non-WebGPU engine
(`nodeMaterial.ts:448`).

Modes (`Enums/nodeMaterialModes.ts:4`):

```ts
export enum NodeMaterialModes {
    Material = 0,           // mesh material (default)
    PostProcess = 1,
    Particle = 2,
    ProceduralTexture = 3,
    GaussianSplatting = 4,
    SFE = 5,                // Smart Filters Engine
}
```

Mode is set by the corresponding `setToDefaultXxx()` helper or by the
`@serialize("mode") public _mode` field (read/written through
`get mode()` / `set mode(value)` at lines 416 / 420).

## Block model

Every node is a `NodeMaterialBlock` (`nodeMaterialBlock.ts:24`). Each block
exposes:

- `name: string` / `uniqueId: number`
- `target: NodeMaterialBlockTargets` — one of `Vertex` (1), `Fragment` (2),
  `Neutral` (4), or `VertexAndFragment` (3) (`Enums/nodeMaterialBlockTargets.ts:4`).
- `inputs: NodeMaterialConnectionPoint[]` and `outputs: NodeMaterialConnectionPoint[]`.
- `isInput`, `isUnique`, `isFinalMerger`, `isTeleportIn/Out`, `isLoop` flags.
- `onCodeIsReadyObservable: Observable<NodeMaterialBlock>` — async block
  code readiness.

Built-in block categories (subfolders of `Node/Blocks/`):

| Folder | Examples |
| --- | --- |
| `Input/` | `InputBlock` (constants, attributes, uniforms), `PrePassTextureBlock` |
| `Vertex/` | `VertexOutputBlock`, morph/skinning blocks |
| `Fragment/` | `FragmentOutputBlock`, `PrePassOutputBlock`, `SmartFilterFragmentOutputBlock` |
| `Dual/` | `TextureBlock`, `LightBlock`, `ImageSourceBlock`, `ReflectionTextureBlock`, `FogBlock`, `ClipPlanesBlock`, `CurrentScreenBlock`, `SceneDepthBlock` |
| `PBR/` | `PBRMetallicRoughnessBlock`, `ClearCoatBlock`, `SheenBlock`, `AnisotropyBlock`, `RefractionBlock`, `ReflectionBlock`, `IridescenceBlock`, `SubSurfaceBlock` |
| `Particle/` | `ParticleTextureBlock`, `ParticleRampGradientBlock`, `ParticleBlendMultiplyBlock` |
| `Teleport/` | `NodeMaterialTeleportInBlock` / `OutBlock` — long-distance wires without spaghetti |
| `Loop` | `LoopBlock` (with `loopID` connection) |
| Top-level math | `AddBlock`, `MultiplyBlock`, `LerpBlock`, `TransformBlock`, `RemapBlock`, `FresnelBlock`, `ColorMergerBlock`, `VectorSplitterBlock`, `TrigonometryBlock`, `SimplexPerlin3DBlock`, `VoronoiNoiseBlock`, … (≈ 50 blocks) |

### `InputBlock` cheat sheet (`Blocks/Input/inputBlock.ts:60`)

```ts
const pos = new InputBlock("Position");
pos.setAsAttribute("position");          // vertex attribute

const world = new InputBlock("World");
world.setAsSystemValue(NodeMaterialSystemValues.World); // built-in: world matrix

const color = new InputBlock("color");
color.value = new Color4(1, 0, 0, 1);     // constant
color.isConstant = true;                   // inline as a literal

const time = new InputBlock("Time");
time.animationType = AnimatedInputBlockTypes.Time;  // auto-updated each frame
```

`NodeMaterialSystemValues` (the values you can `setAsSystemValue`) covers
view/projection matrices, camera position, fog color, time, screen size,
etc. (`Enums/nodeMaterialSystemValues.ts`).

## Wiring blocks

Each `NodeMaterialBlock` exposes `connectTo(target, options)`:

```ts
positionInput.connectTo(transformBlock);                      // pick the first matching input
texBlock.connectTo(fragmentOutput, { output: "rgba" });        // disambiguate output
colorInput.connectTo(blockA, { input: "color", output: "rgb" });
```

`connectTo` is a thin wrapper that calls
`connectionPoint.connectTo(otherConnectionPoint)`. The connection point
class is `NodeMaterialConnectionPoint`
(`nodeMaterialBlockConnectionPoint.ts`).

## The default vertex+fragment graph

`NodeMaterial.setToDefault()` (`nodeMaterial.ts:2003`) builds the smallest
useful graph: world-space position transformed by `viewProjection`, and a
flat gray color.

```ts
public setToDefault() {
    this.clear();
    this.editorData = null;

    const positionInput = new InputBlock("Position");
    positionInput.setAsAttribute("position");

    const worldInput = new InputBlock("World");
    worldInput.setAsSystemValue(NodeMaterialSystemValues.World);

    const worldPos = new TransformBlock("WorldPos");
    positionInput.connectTo(worldPos);
    worldInput.connectTo(worldPos);

    const viewProjectionInput = new InputBlock("ViewProjection");
    viewProjectionInput.setAsSystemValue(NodeMaterialSystemValues.ViewProjection);

    const worldPosdMultipliedByViewProjection = new TransformBlock("WorldPos * ViewProjectionTransform");
    worldPos.connectTo(worldPosdMultipliedByViewProjection);
    viewProjectionInput.connectTo(worldPosdMultipliedByViewProjection);

    const vertexOutput = new VertexOutputBlock("VertexOutput");
    worldPosdMultipliedByViewProjection.connectTo(vertexOutput);

    // Pixel
    const pixelColor = new InputBlock("color");
    pixelColor.value = new Color4(0.8, 0.8, 0.8, 1);

    const fragmentOutput = new FragmentOutputBlock("FragmentOutput");
    pixelColor.connectTo(fragmentOutput);

    this.addOutputNode(vertexOutput);
    this.addOutputNode(fragmentOutput);
    this._mode = NodeMaterialModes.Material;
}
```

`addOutputNode(node)` (`nodeMaterial.ts:579`) routes the node based on its
`target` mask into either `_vertexOutputNodes` (line 385) or
`_fragmentOutputNodes` (line 390). `VertexOutputBlock` and
`FragmentOutputBlock` are the conventional roots.

`NodeMaterial.CreateDefault(name, scene)` (`nodeMaterial.ts:2687`) does
`setToDefault()` followed by `build()`.

## Building the graph

```ts
public build(verbose: boolean = false, updateBuildId = true, autoConfigure = false): void;
// nodeMaterial.ts:831
```

`build()` runs three passes:

1. **Initialize** — `_initializeBlock` walks the graph from every output
   node, attaches blocks to `attachedBlocks` (line 404), and assigns
   variable names.
2. **Process** — emits code for every block. The `NodeMaterialBuildState`
   instances `_vertexCompilationState` and `_fragmentCompilationState` hold
   the generated `compilationString`, attribute list, uniform list, sampler
   list, and `#define`s.
3. **Compile** — feeds those strings to `engine.createEffect(...)`.

The result is exposed through `onBuildObservable` (line 375) when the
effect is ready and `onBuildErrorObservable` (line 380) on failure.

`buildIsInProgress` (line 300) is true while compilation is running.

## Programmatic graph example

```ts
import {
    NodeMaterial, InputBlock, TransformBlock, VertexOutputBlock,
    FragmentOutputBlock, AddBlock, TextureBlock,
} from "@babylonjs/core";

const nm = new NodeMaterial("checker", scene);
nm._mode = BABYLON.NodeMaterialModes.Material;

// --- vertex ---
const position = new InputBlock("position");
position.setAsAttribute("position");

const world = new InputBlock("world");
world.setAsSystemValue(BABYLON.NodeMaterialSystemValues.World);

const worldPos = new TransformBlock("worldPos");
position.connectTo(worldPos);
world.connectTo(worldPos);

const viewProj = new InputBlock("viewProjection");
viewProj.setAsSystemValue(BABYLON.NodeMaterialSystemValues.ViewProjection);

const screenPos = new TransformBlock("screenPos");
worldPos.connectTo(screenPos);
viewProj.connectTo(screenPos);

const vOut = new VertexOutputBlock("vOut");
screenPos.connectTo(vOut);
nm.addOutputNode(vOut);

// --- fragment ---
const uv = new InputBlock("uv");
uv.setAsAttribute("uv");

const tex = new TextureBlock("albedo");
tex.texture = new BABYLON.Texture("/wood.png", scene);
uv.connectTo(tex, { input: "uv" });

const tint = new InputBlock("tint");
tint.value = new BABYLON.Color4(1, 0.4, 0.4, 1);

const mix = new AddBlock("mix");
tex.connectTo(mix, { output: "rgba" });
tint.connectTo(mix);

const fOut = new FragmentOutputBlock("fOut");
mix.connectTo(fOut);
nm.addOutputNode(fOut);

nm.build();      // synchronous; fires onBuildObservable
mesh.material = nm;
```

After `build()` you can still:

- `nm.getBlockByName("tint")` (line 479) — locate a block.
- `(nm.getBlockByName("tint") as InputBlock).value = newColor;` — animate at
  runtime; `InputBlock.onValueChangedObservable` (line 91) fires.
- `nm.getInputBlocks()` (line 529) — all `InputBlock`s, the surface of the
  material for runtime tweaks / inspector binding.

## Persistence

```ts
public serialize(): any;                                // SerializationHelper-driven
public parseSerializedObject(source: any, rootUrl?: string, merge?: boolean,
                             urlRewriter?: (url: string) => string): void;
public loadFromSerialization(source: any, rootUrl = "", merge = false): void; // deprecated alias  (line 2492)

public static Parse(source: any, scene: Scene, rootUrl = "", shaderLanguage = ShaderLanguage.GLSL): NodeMaterial;
// line 2555 — calls parseSerializedObject + build()

public static ParseFromFileAsync(name, url, scene, rootUrl, skipBuild?, targetMaterial?, urlRewriter?, options?): Promise<NodeMaterial>;
// line 2576

public static ParseFromSnippetAsync(snippetId, scene?, rootUrl?, nodeMaterial?, skipBuild?, waitForTextureReadyness?, urlRewriter?, options?): Promise<NodeMaterial>;
// line 2612 — loads from the NME snippet server (Constants.SnippetUrl)
```

The serialized format is documented at <https://doc.babylonjs.com/toolsAndResources/glb_extensions/KHR_materials_variants_>
implicitly — it's just `{ tags, blocks, inputs, outputs, mode, comment }`
with relations encoded by `uniqueId`. NME exports the same JSON. The
`editorData` property (line 358) stores the visual editor's
coordinates/zoom so the layout survives round-tripping.

### Loading a snippet

```ts
const nm = await BABYLON.NodeMaterial.ParseFromSnippetAsync("#YDGZCJ", scene);
mesh.material = nm;
```

`"_BLANK"` is reserved — it resolves to `NodeMaterial.CreateDefault`.

## Cloning

```ts
public override clone(name: string, shareEffect = false): NodeMaterial; // line 2502
```

Internally `clone()` serializes self, instantiates a fresh `NodeMaterial`,
parses the JSON, and calls `build(false, !shareEffect)`. `shareEffect`
reuses the compiled effect across the clone — useful for spawning many
meshes with the same graph.

## Useful runtime knobs

```ts
public ignoreAlpha = false;          // disable alpha-blend even if the graph emits non-1 alpha (line 364)
public forceAlphaBlending = false;   // force alpha blending regardless (line 664)
public maxSimultaneousLights = 4;    // affects LightBlock (line 370)
public editorData: any = null;       // NME-specific layout data (line 358)
public snippetId: string;            // set by ParseFromSnippetAsync (line 352)
```

`needAlphaBlending` (line 686):

```ts
public override needAlphaBlending(): boolean {
    if (this.ignoreAlpha) return false;
    return this.forceAlphaBlending
        || this.alpha < 1.0
        || (this._sharedData && this._sharedData.hints.needAlphaBlending);
}
```

The graph itself can signal "I need alpha blending" through
`_sharedData.hints.needAlphaBlending`, set by individual blocks during
build.

## Optimizers

```ts
public registerOptimizer(optimizer: NodeMaterialOptimizer);    // line 545
public unregisterOptimizer(optimizer: NodeMaterialOptimizer);  // line 562
```

`NodeMaterialOptimizer` (in `Node/Optimizers/`) is a hook that runs after
build to rewrite the graph (e.g. fold constants, dead-strip unused
branches). Most projects do not need to register custom ones — the default
optimizer is registered automatically.

## Editing in the visual editor

```ts
nm.edit({ editorURL: NodeMaterial.EditorURL, nodeEditorConfig: { backgroundColor: new Color4(0.1, 0.1, 0.1, 1) } });
```

This loads the NME UMD bundle (URL controlled by
`NodeMaterial.EditorURL`, line 258), wraps the current graph in an editor
window, and lets you visualize and reconnect blocks live.

## Performance & defines

Node materials still pass through the standard define-driven recompilation
flow. Major triggers:

- attribute changes (`AttributesDirtyFlag`),
- light count changes (`LightDirtyFlag`),
- texture/sampler reassignments,
- runtime block additions or removals (`removeBlock`, line 814).

Pre-compile after `build()` with `nm.forceCompilationAsync(mesh)` to avoid
first-frame stalls.
