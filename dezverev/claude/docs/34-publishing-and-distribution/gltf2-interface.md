# babylonjs-gltf2interface

A standalone, types-only npm package that ships the canonical TypeScript
declarations for the glTF 2.0 file format plus all Babylon-supported vendor
extensions. The package contains no runtime JavaScript in its published form —
just a single `.d.ts` file. The glTF loader, the glTF serializer, and the
Inspector all consume it so that they share one source of truth for the JSON
schema shape.

See also `../19-loaders-and-serializers/README.md` for the loader and exporter
pipelines that consume these interfaces.

## Package manifest

`packages/public/glTF2Interface/package.json:1-26`

| Field | Value | Citation |
| --- | --- | --- |
| `name` | `babylonjs-gltf2interface` | `packages/public/glTF2Interface/package.json:2` |
| `description` | "A typescript declaration of babylon's gltf2 interface." | `packages/public/glTF2Interface/package.json:3` |
| `version` | `9.6.2` | `packages/public/glTF2Interface/package.json:4` |
| `files` | `["babylon.glTF2Interface.d.ts", "license.md"]` (no `dist/`, no JS) | `packages/public/glTF2Interface/package.json:9-12` |
| `typings` | `babylon.glTF2Interface.d.ts` | `packages/public/glTF2Interface/package.json:13` |
| `license` | `Apache-2.0` | `packages/public/glTF2Interface/package.json:21` |

There is no `main` field — consumers only import types. The package declares an
ambient module so that `import ... from "babylonjs-gltf2interface"` resolves
into the `BABYLON.GLTF2` namespace
(`packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:3-5`):

```ts
declare module "babylonjs-gltf2interface" {
    export = BABYLON.GLTF2;
}

declare namespace BABYLON.GLTF2 {
    // ...
}
```

This pairing is why a `.d.ts`-only package works: the ambient module re-exports
the `BABYLON.GLTF2` namespace declared in the same file, and TypeScript inlines
the `const enum` values at compile time. There is no JS resolution at runtime.

## babylon.glTF2Interface.d.ts overview

The declaration file is 1655 lines and is organized into three logical bands:

1. Spec enums (`AccessorComponentType` ... `TextureWrapMode`).
2. Spec interfaces (`IProperty` ... `IGLTF`) — the canonical glTF 2.0 root.
3. Extension namespaces (`IEXTLightsImageBased*`, `IKHR*`, `IMSFT*`, etc.) and
   the `IGLTFValidator` helper triplet.

All declarations live inside the `BABYLON.GLTF2` namespace declared at
`packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:10`.

### Spec enums

| Enum | Values | Source |
| --- | --- | --- |
| `AccessorComponentType` | WebGL component type IDs (`BYTE=5120` ... `FLOAT=5126`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:14` |
| `AccessorType` | `SCALAR`, `VEC2`, `VEC3`, `VEC4`, `MAT2`, `MAT3`, `MAT4` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:44` |
| `AnimationChannelTargetPath` | `TRANSLATION`, `ROTATION`, `SCALE`, `WEIGHTS`, `POINTER` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:80` |
| `AnimationSamplerInterpolation` | `LINEAR`, `STEP`, `CUBICSPLINE` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:106` |
| `CameraType` | `PERSPECTIVE`, `ORTHOGRAPHIC` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:124` |
| `ImageMimeType` | `JPEG`, `PNG`, `WEBP`, `AVIF`, `KTX2` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:138` |
| `MaterialAlphaMode` | `OPAQUE`, `MASK`, `BLEND` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:164` |
| `MeshPrimitiveMode` | `POINTS=0` ... `TRIANGLE_FAN=6` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:182` |
| `TextureMagFilter` | `NEAREST=9728`, `LINEAR=9729` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:216` |
| `TextureMinFilter` | linear/nearest + 4 mipmap combinations (WebGL constants) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:230` |
| `TextureWrapMode` | `CLAMP_TO_EDGE=33071`, `MIRRORED_REPEAT=33648`, `REPEAT=10497` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:260` |

All of these are `const enum` declarations — TypeScript inlines their values at
compile time, so consumers do not need any runtime JS to reference them.

### Spec interfaces

The base property hierarchy reflects the glTF 2.0 spec: `IProperty` carries the
`extensions`/`extras` bag, `IChildRootProperty` adds an optional `name`, and
every concrete spec node extends one of those two.

| Interface | Extends | Source |
| --- | --- | --- |
| `IProperty` | (base — `extensions?`, `extras?`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:278` |
| `IChildRootProperty` | `IProperty` (adds `name?`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:294` |
| `IAccessorSparseIndices` | `IProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:304` |
| `IAccessorSparseValues` | `IProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:322` |
| `IAccessorSparse` | `IProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:336` |
| `IAccessor` | `IChildRootProperty` (`bufferView?`, `componentType`, `count`, `type`, `min/max`, `sparse?`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:354` |
| `IAnimationChannel` | `IProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:396` |
| `IAnimationChannelTarget` | `IProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:410` |
| `IAnimationSampler` | `IProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:424` |
| `IAnimation` | `IChildRootProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:442` |
| `IAsset` | `IChildRootProperty` (`version`, `generator?`, `copyright?`, `minVersion?`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:456` |
| `IBuffer` | `IChildRootProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:478` |
| `IBufferView` | `IChildRootProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:492` |
| `ICameraOrthographic` | `IProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:514` |
| `ICameraPerspective` | `IProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:536` |
| `ICamera` | `IChildRootProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:558` |
| `IImage` | `IChildRootProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:576` |
| `IMaterialNormalTextureInfo` | `ITextureInfo` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:594` |
| `IMaterialOcclusionTextureInfo` | `ITextureInfo` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:604` |
| `IMaterialPbrMetallicRoughness` | (standalone object) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:614` |
| `IMaterial` | `IChildRootProperty` (`pbrMetallicRoughness?`, `normalTexture?`, `occlusionTexture?`, `emissiveTexture?`, `alphaMode?`, `doubleSided?`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:640` |
| `IMeshPrimitive` | `IProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:678` |
| `IMesh` | `IChildRootProperty` (`primitives: IMeshPrimitive[]`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:708` |
| `INode` | `IChildRootProperty` (`camera?`, `children?`, `skin?`, `matrix?`, `mesh?`, `rotation?`, `scale?`, `translation?`, `weights?`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:722` |
| `ISampler` | `IChildRootProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:764` |
| `IScene` | `IChildRootProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:786` |
| `ISkin` | `IChildRootProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:796` |
| `ITexture` | `IChildRootProperty` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:814` |
| `ITextureInfo` | `IProperty` (`index`, `texCoord?`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:828` |
| `IGLTF` | `IProperty` — the document root | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:842` |

`IGLTF` is the root document type. Its fields are all optional arrays except
`asset: IAsset` which is required
(`packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:842-911`): it holds
`accessors`, `animations`, `buffers`, `bufferViews`, `cameras`,
`extensionsUsed`/`extensionsRequired`, `images`, `materials`, `meshes`,
`nodes`, `samplers`, `scene` (default scene index), `scenes`, `skins`, and
`textures`. Every loader-side parser and serializer hangs off these typed
arrays.

### Validator helpers

The package also bundles types for the external glTF validator the Inspector
calls into:

| Interface | Source |
| --- | --- |
| `IGLTFValidationResults` (`info`, `issues`, `mimeType`, `uri`, ...) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:917` |
| `IGLTFValidationOptions` (`uri?`, `externalResourceFunction?`, `validateAccessorData?`, ...) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:946` |
| `IGLTFValidator` (`validateBytes`, `validateString`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:965` |

## Extension catalog

All extension interfaces use the prefix-namespacing convention
`I<VENDOR><Extension>_<Subtype>`. Most are flagged `@internal`. Grouped by
vendor:

### EXT_* (multivendor Khronos extensions)

| Interface | Purpose | Source |
| --- | --- | --- |
| `IEXTLightsImageBased_LightReferenceImageBased` | IBL light reference | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:975` |
| `IEXTLightsImageBased_LightImageBased` | IBL light definition (`specularImages`, `irradianceCoefficients`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:980` |
| `IEXTLightsImageBased` | Root array container | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:989` |
| `IEXTMeshGpuInstancing` | GPU instancing attributes | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:999` |
| `IEXTLightsIES_LightReference` / `IEXTLightsIES_Light` | IES light profile reference + URI/bufferView | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1019`, `:1026` |
| `IEXTMaterialsSpecularEdgeColor` | Edge-color refinement | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1207` |
| `IEXTTextureWebP` | WebP texture source override | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1327` |
| `IEXTTextureAVIF` | AVIF texture source override | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1336` |
| `IEXTMeshoptCompression` | Meshopt-compressed bufferView (`mode`, `filter`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1455` |
| `EXTLightsArea_LightType` enum (`RECT`, `DISK`) | Area light shape | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1470` |
| `IEXTLightsArea_LightReference` / `IEXTLightsArea_Light` / `IEXTLightsArea` | Area light triplet | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1476`, `:1481`, `:1492` |

### KHR_* (Khronos extensions)

| Interface | Purpose | Source |
| --- | --- | --- |
| `IKHRDracoMeshCompression` | Draco-compressed primitive | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1009` |
| `KHRLightsPunctual_LightType` enum (`DIRECTIONAL`, `POINT`, `SPOT`) | Punctual light type | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1037` |
| `IKHRLightsPunctual_LightReference` / `IKHRLightsPunctual_Light` / `IKHRLightsPunctual` | Punctual light triplet | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1044`, `:1049`, `:1061` |
| `IKHRMaterialsClearcoat` | Clearcoat factor + roughness/normal | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1069` |
| `IKHRMaterialsCoat` | Coat factor (newer multi-coat variant) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1087` |
| `IKHRMaterialsClearcoatAnisotropy` | Anisotropy on the clearcoat | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1109` |
| `IKHRMaterialsIridescence` | Iridescence factor + IOR + thickness | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1119` |
| `IKHRMaterialsAnisotropy` | Material anisotropy | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1129` |
| `IKHRMaterialsAnisotropyOpenPbr` | OpenPBR anisotropy variant | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1139` |
| `IKHRMaterialsIor` | Index of refraction | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1148` |
| `IKHRMaterialsVolume` | Thickness + attenuation | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1157` |
| `IKHRMaterialsVolumeScatter` | Volume scattering | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1169` |
| `IKHRMaterialsDispersion` | Dispersion | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1180` |
| `IKHRMaterialsSpecular` | Specular factor + color | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1189` |
| `IKHRMaterialsTransmission` | Transmission | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1216` |
| `IKHRMaterialsEmissiveStrength` | HDR emissive multiplier | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1226` |
| `IKHRMaterialsPbrSpecularGlossiness` | Legacy specular/glossiness | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1235` |
| `IKHRMaterialsSheen` | Sheen color + roughness | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1248` |
| `IKHRMaterialsFuzz` | Fuzz layer | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1260` |
| `IKHRMaterialsDiffuseTransmission` | Diffuse transmission | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1275` |
| `IKHRMaterialsDiffuseRoughness` | Diffuse roughness | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1286` |
| `IKHRMaterialVariants_Mapping` / `_Variant` / `_Variants` | Material variant triplet | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1296`, `:1304`, `:1309` |
| `IKHRTextureBasisU` | KTX2/Basis Universal texture source | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1318` |
| `IKHRTextureTransform` | UV offset / rotation / scale / texCoord | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1345` |
| `IKHRXmpJsonLd_Gltf` / `IKHRXmpJsonLd_Node` | XMP metadata packets | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1357`, `:1364` |
| `IKHRAnimationPointer` | JSON-pointer animation targeting | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1374` |

### KHR_interactivity

`KHR_interactivity` gets the most elaborate subtree because it encodes a full
node-based event/dataflow graph as JSON. Each subtype is its own interface:

| Interface | Source |
| --- | --- |
| `IKHRInteractivity` (top-level `graphs[]` + active `graph?`) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1499` |
| `IKHRInteractivity_Graph` (types / variables / events / declarations / nodes) | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1510` |
| `IKHRInteractivity_Event` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1540` |
| `IKHRInteractivity_Type` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1555` |
| `IKHRInteractivity_Variable` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1566` |
| `IKHRInteractivity_Declaration` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1583` |
| `IKHRInteractivity_Node` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1605` |
| `IKHRInteractivity_OutputSocketReference` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1622` |
| `IKHRInteractivity_OutputFlow` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1637` |
| `IKHRInteractivity_Configuration` | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1649` |

Supporting type aliases (`TypeIndex`, `DeclarationIndex`, `NodeIndex`,
`ValueType`, `ValueSignature`, `ConfigurationValueType`) live at
`packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1521-1538`.

### MSFT_* (Microsoft extensions)

| Interface / enum | Purpose | Source |
| --- | --- | --- |
| `IMSFTAudioEmitter_ClipReference` | Per-emitter clip ref | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1383` |
| `IMSFTAudioEmitter_EmittersReference` | Scene-/node-level emitter array | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1389` |
| `IMSFTAudioEmitter_DistanceModel` enum (`linear`, `inverse`, `exponential`) | Falloff curve | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1394` |
| `IMSFTAudioEmitter_Emitter` | Emitter parameters | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1401` |
| `IMSFTAudioEmitter_AudioMimeType` enum (`WAV`) | Allowed audio types | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1415` |
| `IMSFTAudioEmitter_Clip` | Clip resource | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1420` |
| `IMSFTAudioEmitter_AnimationEventAction` enum (`play`, `pause`, `stop`) | Animation hook actions | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1427` |
| `IMSFTAudioEmitter_AnimationEvent` | Animation-driven emitter event | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1434` |
| `IMSFTLOD` | Per-node LOD chain | `packages/public/glTF2Interface/babylon.glTF2Interface.d.ts:1446` |

There are no `BABYLON_*`-prefixed extension interfaces in the file (the
`BABYLON.GLTF2` namespace name reflects the vendor of the type definitions
themselves, not vendor extensions).

## babylonjs-gltf2interface.stub.ts

`packages/public/glTF2Interface/babylonjs-gltf2interface.stub.ts:1-27` is **not
published** to npm — the manifest's `files` array only includes
`babylon.glTF2Interface.d.ts` and `license.md`
(`packages/public/glTF2Interface/package.json:9-12`). The stub exists purely as
a development/test aid. Its header comment explains the problem
(`packages/public/glTF2Interface/babylonjs-gltf2interface.stub.ts:1-8`):

> Runtime stub for babylonjs-gltf2interface.
>
> The real package only ships a .d.ts with const-enum declarations (no JS).
> TypeScript inlines const-enum values at compile time, but Vite's resolver
> runs before TS compilation and needs a resolvable JS module. This file
> re-exports the enum values so the glTF loader can work in vitest.

It re-exports plain object literals for every const enum the loader references
at runtime — `AccessorComponentType`, `AccessorType`,
`AnimationChannelTargetPath`, `AnimationSamplerInterpolation`, `CameraType`,
`MaterialAlphaMode`, `MeshPrimitiveMode`, `TextureMagFilter`,
`TextureMinFilter`, `TextureWrapMode`, `ImageMimeType`,
`KHRLightsPunctual_LightType`, `EXTLightsArea_LightType`, and the three MSFT
audio emitter enums
(`packages/public/glTF2Interface/babylonjs-gltf2interface.stub.ts:11-26`). The
constants here are kept numerically/textually identical to the matching const
enums in the `.d.ts` file.

## Consumers

The glTF loader imports both the enum values and the spec types directly from
`babylonjs-gltf2interface`. Notable load sites:

| Consumer | Imports | Source |
| --- | --- | --- |
| Loader entry point | `IGLTFLoaderData` from `glTFFileLoader.ts` re-exports `import type * as GLTF2 from "babylonjs-gltf2interface"` for plugin authors | `packages/dev/loaders/src/glTF/glTFFileLoader.ts:8` |
| Loader v2 core | Enum + interface imports for `AnimationChannelTargetPath`, `AccessorType`, `CameraType`, `AccessorComponentType`, `MaterialAlphaMode`, `TextureMinFilter`, `TextureWrapMode`, `TextureMagFilter`, `MeshPrimitiveMode`, `IGLTF`, `ISampler`, `INode`, etc. | `packages/dev/loaders/src/glTF/2.0/glTFLoader.ts:29-41` |
| Loader v2 interfaces | `import type * as GLTF2 from "babylonjs-gltf2interface"` (the public interface set surfaced by the loader plugin API) | `packages/dev/loaders/src/glTF/2.0/glTFLoaderInterfaces.ts:11` |
| Validation bridge | `glTFValidation.ts` imports validator helper types | `packages/dev/loaders/src/glTF/glTFValidation.ts` |
| Extension loaders | Each `KHR_*` / `EXT_*` / `MSFT_*` loader extension imports its own interface (e.g. `KHR_materials_clearcoat.ts`, `KHR_materials_specular.ts`, `KHR_lights_punctual.ts`, `KHR_materials_variants.ts`, `MSFT_audio_emitter.ts`, `MSFT_lod.ts`, `KHR_texture_basisu.ts`, `KHR_texture_transform.ts`) | `packages/dev/loaders/src/glTF/2.0/Extensions/*.ts` |

The serializer side mirrors this: `packages/dev/serializers/src/glTF/2.0/`
contains `glTFExporter.ts`, `glTFUtilities.ts`, `glTFMaterialExporter.ts`,
`glTFAnimation.ts`, and `glTFMorphTargetsUtilities.ts`, all of which import
from `babylonjs-gltf2interface` so that the in-memory document they build is
strictly typed against the same schema the loader expects to read.

The Inspector consumes the validator types: `globalState.ts` and
`actionTabs/tabs/tools/gltfComponent.tsx` import from `babylonjs-gltf2interface`
to surface validation results in the GUI
(`packages/dev/inspector/src/components/globalState.ts`,
`packages/dev/inspector/src/components/actionTabs/tabs/tools/gltfComponent.tsx`).

## Cross-references

- glTF loader pipeline, extension loaders, asset container model:
  `../19-loaders-and-serializers/README.md`
- glTF serializer / exporter (uses the same interfaces):
  `../19-loaders-and-serializers/exporters.md`
- Scene loader API that the glTF loader plugs into:
  `../19-loaders-and-serializers/scene-loader.md`
