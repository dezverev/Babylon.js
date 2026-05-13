# Exporters: glTF / STL / USDZ / 3MF / OBJ / BVH

`packages/dev/serializers/src/`

The serializer package provides several format exporters, mirroring the loader package's input formats. Each lives in its own subfolder under `serializers/src/`:

| Format | Subfolder | Class / function |
|---|---|---|
| glTF 2.0 (`.gltf` / `.glb`) | `glTF/` | `GLTF2Export.GLTFAsync` / `.GLBAsync` |
| STL (binary or ASCII) | `stl/` | `STLExport.CreateSTL` |
| USDZ (Apple AR) | `USDZ/` | `USDZExport` |
| 3MF (3D printing) | `3MF/` | `ThreeMFSerializer` |
| OBJ (+ MTL) | `OBJ/` | `OBJExport.OBJ` / `MTL` |
| BVH (motion capture) | `BVH/` | `BVHSerializer` |

Side-import each one to register:

```ts
import "@babylonjs/serializers/glTF";    // for GLTF2Export
import "@babylonjs/serializers/STL";
import "@babylonjs/serializers/USDZ";
// etc.
```

## glTF / GLB

The most commonly used exporter; supports all the modern PBR features.

```ts
import { GLTF2Export } from "@babylonjs/serializers/glTF";

// JSON + .bin files:
const gltf = await GLTF2Export.GLTFAsync(scene, "myScene");
gltf.downloadFiles();                       // triggers browser download

// Single binary:
const glb = await GLTF2Export.GLBAsync(scene, "myScene");
glb.downloadFiles();

// Programmatic access:
const buffer = glb.glTFFiles["myScene.glb"];   // ArrayBuffer
const blob = new Blob([buffer], { type: "model/gltf-binary" });
```

### Options

```ts
const glb = await GLTF2Export.GLBAsync(scene, "myScene", {
    shouldExportNode: (node) => !node.metadata?.skipExport,
    shouldExportAnimation: (anim) => !anim.metadata?.skipExport,
    includeCoordinateSystemConversion: true,   // flip LH→RH per glTF spec
    metadataSelector: (meta) => ({ ...meta, sanitized: true }),
});
```

| Option | Default | Effect |
|---|---|---|
| `shouldExportNode(node)` | `() => true` | Filter nodes; return false to skip |
| `shouldExportAnimation(animation)` | `() => true` | Filter animations |
| `includeCoordinateSystemConversion` | `true` | Insert root rotation to convert LH Babylon to RH glTF |
| `metadataSelector(metadata)` | identity | Transform `mesh.metadata` before embedding |
| `exportWithoutWaitingForScene` | `false` | Don't wait for scene to be ready |
| `exportUnusedUVs` | `false` | Include UV channels even when no material uses them |
| `removeNoopRootNodes` | `true` | Collapse identity-transform empty roots |

### Extension support

The exporter writes these glTF extensions when conditions are met:

- `KHR_lights_punctual` — any directional/point/spot lights
- `KHR_materials_unlit` — PBRMaterial with `unlit = true`
- `KHR_materials_clearcoat` / `_sheen` / `_anisotropy` / `_iridescence` / `_volume` / `_transmission` / `_emissive_strength` / `_ior` — PBRMaterial sub-blocks
- `KHR_texture_transform` — when textures have non-default uOffset/vOffset/uScale/vScale/uAng
- `KHR_animation_pointer` — for animations targeting non-mesh properties

Custom extensions can be added by extending `_Exporter`; see source in `serializers/src/glTF/2.0/glTFExporter.ts`.

## STL

Simple geometry-only export. No materials, no animations.

```ts
import { STLExport } from "@babylonjs/serializers/STL";

const stl = STLExport.CreateSTL(
    [mesh1, mesh2, mesh3],
    /* download */ true,
    /* filename */ "model",
    /* binary */   false,    // false = ASCII; true = binary
    /* littleEndian */ true,
    /* doNotBakeTransform */ false,   // false = bake position/rotation/scale into vertices
    /* supportInstancedMeshes */ false,
    /* exportIndividualMeshes */ false,
);
```

ASCII STL: human-readable, large file. Binary STL: ~5× smaller, only normals + triangle coordinates.

When `doNotBakeTransform` is false (the typical case for 3D printing), the mesh's world matrix is applied to every vertex. The exported file is in world coordinates and ready for slicing.

## USDZ

For Apple's AR Quick Look (iOS Safari, AR mode).

```ts
import { USDZExportAsync } from "@babylonjs/serializers/USDZ";

const usdz = await USDZExportAsync(scene, {
    modelName: "myObject",
    includeAnchoringProperties: true,
    metersPerUnit: 1,
});
// usdz is a Blob; serve as `model/vnd.usdz+zip`
```

USDZ is a ZIP archive of USD files plus textures. Apple devices launch AR Quick Look when a link to `.usdz` is served with the right MIME type and `rel="ar"` on the anchor.

Limitations: USD's material model differs from PBR. Some material features (sheen, anisotropy, clearcoat) lose fidelity in the conversion. For pure visual-correctness, ship glTF and use Babylon Viewer; USDZ is for native iOS AR.

## 3MF

For 3D printing workflows (Microsoft's print format, supports color, multiple materials, lattice structures).

```ts
import { ThreeMFSerializer } from "@babylonjs/serializers/3MF";

const serializer = new ThreeMFSerializer();
const blob = await serializer.serialize(scene, {
    units: "millimeter",          // "micron", "millimeter", "centimeter", "inch", "foot", "meter"
    title: "MyModel",
    designer: "Studio",
    description: "Test print",
});
```

3MF includes color and basic material info, unlike STL. Print services (Bambu Studio, PrusaSlicer, Cura) handle 3MF natively.

## OBJ + MTL

Wavefront OBJ with companion material file.

```ts
import { OBJExport } from "@babylonjs/serializers/OBJ";

const obj = OBJExport.OBJ([mesh1, mesh2], true /* materials */, "model" /* mtlFilename */);
const mtl = OBJExport.MTL(mesh1);

const objBlob = new Blob([obj], { type: "model/obj" });
const mtlBlob = new Blob([mtl], { type: "model/mtl" });
```

OBJ is an older format. Use when interoperating with legacy tools (Blender, Maya import OBJ universally). For modern workflows, prefer glTF.

## BVH

Motion-capture only. Exports `Animation` data on skeletons.

```ts
import { BVHSerializer } from "@babylonjs/serializers/BVH";

const serializer = new BVHSerializer();
const bvh = await serializer.serialize(skeleton, animationGroup);
```

Output is a text BVH file with bone hierarchy and channel-by-channel motion data. Useful for re-targeting in animation tools.

## Common gotchas

- **WebGPU + serialization**: synchronous texture readback isn't available. Use the async variants (`GLTF2Export.GLBAsync` etc.) — sync `Serialize` may produce empty texture data on WebGPU.
- **Embedded textures vs URLs**: glTF/GLB embeds textures by default. To reference external URLs (smaller bundle, shared textures), use the `imageProcessingCallback` option (advanced).
- **Coordinate system flip**: Babylon is LH by default, glTF is RH. The exporter inserts a rotation by default — disable with `includeCoordinateSystemConversion: false` if your target consumer already accepts LH content.
- **Animations**: only `Animatable` and `AnimationGroup` are exported, not `ActionManager` triggers or `FlowGraph` blocks. Author runtime logic separately.
- **Custom materials**: `ShaderMaterial`, `CustomMaterial`, `NodeMaterial` may not export with full fidelity. Standard and PBR are first-class.

## Picking a format for use case

| Need | Format |
|---|---|
| Web 3D viewer interop | glTF (universal) |
| iOS AR Quick Look | USDZ |
| Android AR (Scene Viewer) | glTF |
| 3D printing | 3MF (color) or STL (geometry only) |
| Legacy DCC import | OBJ |
| Motion capture share | BVH |
| Babylon-only round-trip | `.babylon` (SceneSerializer; see `native-babylon-format.md`) |
