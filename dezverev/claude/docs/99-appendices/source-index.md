# Source index

A lookup table from "what concept am I looking for" to the in-tree file you should open. Sorted by area, then alphabetically.

## Engine & scene

| Concept | File |
|---|---|
| `AbstractEngine` (base) | `packages/dev/core/src/Engines/abstractEngine.ts` |
| `Engine` (WebGL2) | `packages/dev/core/src/Engines/engine.ts` |
| `WebGPUEngine` | `packages/dev/core/src/Engines/webgpuEngine.ts` |
| `NullEngine` (headless) | `packages/dev/core/src/Engines/nullEngine.ts` |
| `NativeEngine` | `packages/dev/core/src/Engines/nativeEngine.ts` |
| `ThinEngine` | `packages/dev/core/src/Engines/thinEngine.ts` |
| `EngineStore` (global registry) | `packages/dev/core/src/Engines/engineStore.ts` |
| `Scene` | `packages/dev/core/src/scene.ts` |
| `ISceneComponent` contract | `packages/dev/core/src/sceneComponent.ts` |
| `Node` | `packages/dev/core/src/node.ts` |
| `AssetContainer` | `packages/dev/core/src/assetContainer.ts` |
| `Observable` | `packages/dev/core/src/Misc/observable.ts` |
| `ShaderStore` | `packages/dev/core/src/Engines/shaderStore.ts` |

## Math

| Concept | File |
|---|---|
| `Vector2/3/4` | `packages/dev/core/src/Maths/math.vector.ts` |
| `Matrix` | `packages/dev/core/src/Maths/math.vector.ts` (same file) |
| `Quaternion` | `packages/dev/core/src/Maths/math.vector.ts` |
| `Color3/4` | `packages/dev/core/src/Maths/math.color.ts` |
| `Plane` | `packages/dev/core/src/Maths/math.plane.ts` |
| `Frustum` | `packages/dev/core/src/Maths/math.frustum.ts` |
| `Curve3` | `packages/dev/core/src/Maths/math.path.ts` |
| `Path3D` / `Path2` / `Arc2` | `packages/dev/core/src/Maths/math.path.ts` |
| `Scalar` helpers | `packages/dev/core/src/Maths/math.scalar.ts` |
| Math constants (`Epsilon` etc.) | `packages/dev/core/src/Maths/math.constants.ts` |
| `Axis` / `Space` enums | `packages/dev/core/src/Maths/math.axis.ts` |
| `TmpVectors` pool | `packages/dev/core/src/Maths/math.vector.ts` |
| `extractMinAndMax` | `packages/dev/core/src/Maths/math.functions.ts` |

## Meshes

| Concept | File |
|---|---|
| `Mesh` | `packages/dev/core/src/Meshes/mesh.ts` |
| `AbstractMesh` | `packages/dev/core/src/Meshes/abstractMesh.ts` |
| `TransformNode` | `packages/dev/core/src/Meshes/transformNode.ts` |
| `InstancedMesh` | `packages/dev/core/src/Meshes/instancedMesh.ts` |
| Thin instances | `packages/dev/core/src/Meshes/thinInstanceMesh.ts` |
| `GroundMesh` | `packages/dev/core/src/Meshes/groundMesh.ts` |
| `LinesMesh` | `packages/dev/core/src/Meshes/linesMesh.ts` |
| `TrailMesh` | `packages/dev/core/src/Meshes/trailMesh.ts` |
| `GreasedLineMesh` | `packages/dev/core/src/Meshes/GreasedLine/` |
| `GoldbergMesh` | `packages/dev/core/src/Meshes/goldbergMesh.ts` |
| `CSG` / `CSG2` | `packages/dev/core/src/Meshes/csg.ts`, `csg2.ts` |
| `Geometry` | `packages/dev/core/src/Meshes/geometry.ts` |
| `VertexData` | `packages/dev/core/src/Meshes/mesh.vertexData.ts` |
| `SubMesh` | `packages/dev/core/src/Meshes/subMesh.ts` |
| `MeshBuilder.CreateX` | `packages/dev/core/src/Meshes/Builders/*` |
| LOD selection | `packages/dev/core/src/Meshes/mesh.ts` (`getLOD`), `meshLODLevel.ts` |
| Mesh simplification | `packages/dev/core/src/Meshes/meshSimplification.ts` |
| `BakedVertexAnimationManager` | `packages/dev/core/src/BakedVertexAnimation/` |

## Materials & shaders

| Concept | File |
|---|---|
| `Material` base | `packages/dev/core/src/Materials/material.ts` |
| `PushMaterial` | `packages/dev/core/src/Materials/pushMaterial.ts` |
| `StandardMaterial` | `packages/dev/core/src/Materials/standardMaterial.ts` |
| `PBRMaterial` | `packages/dev/core/src/Materials/PBR/pbrMaterial.ts` |
| `PBRBaseMaterial` | `packages/dev/core/src/Materials/PBR/pbrBaseMaterial.ts` |
| PBR sub-configs (clearcoat / sheen / etc.) | `packages/dev/core/src/Materials/PBR/pbr*Configuration.ts` |
| `NodeMaterial` | `packages/dev/core/src/Materials/Node/nodeMaterial.ts` |
| `NodeMaterialBlock` base | `packages/dev/core/src/Materials/Node/nodeMaterialBlock.ts` |
| `ShaderMaterial` | `packages/dev/core/src/Materials/shaderMaterial.ts` |
| `MultiMaterial` | `packages/dev/core/src/Materials/multiMaterial.ts` |
| `MaterialPluginBase` | `packages/dev/core/src/Materials/materialPluginBase.ts` |
| `MaterialPluginManager` | `packages/dev/core/src/Materials/materialPluginManager.ts` |
| `Effect` | `packages/dev/core/src/Materials/effect.ts` |
| Shader processors | `packages/dev/core/src/Engines/Processors/` |
| GLSL shader sources | `packages/dev/core/src/Shaders/*.fx` |
| WGSL shader sources | `packages/dev/core/src/ShadersWGSL/*.fx` |
| Background material | `packages/dev/core/src/Materials/Background/backgroundMaterial.ts` |
| GreasedLine material | `packages/dev/core/src/Materials/GreasedLine/greasedLineMaterial.ts` |

## Textures

| Concept | File |
|---|---|
| `ThinTexture` | `packages/dev/core/src/Materials/Textures/thinTexture.ts` |
| `BaseTexture` | `packages/dev/core/src/Materials/Textures/baseTexture.ts` |
| `Texture` | `packages/dev/core/src/Materials/Textures/texture.ts` |
| `RenderTargetTexture` | `packages/dev/core/src/Materials/Textures/renderTargetTexture.ts` |
| `MultiRenderTarget` | `packages/dev/core/src/Materials/Textures/multiRenderTarget.ts` |
| `MirrorTexture` | `packages/dev/core/src/Materials/Textures/mirrorTexture.ts` |
| `RefractionTexture` | `packages/dev/core/src/Materials/Textures/refractionTexture.ts` |
| `DynamicTexture` | `packages/dev/core/src/Materials/Textures/dynamicTexture.ts` |
| `VideoTexture` | `packages/dev/core/src/Materials/Textures/videoTexture.ts` |
| `RawTexture` / `RawTexture2DArray` / `RawCubeTexture` | `packages/dev/core/src/Materials/Textures/rawTexture*.ts` |
| `CubeTexture` | `packages/dev/core/src/Materials/Textures/cubeTexture.ts` |
| `HDRCubeTexture` | `packages/dev/core/src/Materials/Textures/hdrCubeTexture.ts` |
| `EquiRectangularCubeTexture` | `packages/dev/core/src/Materials/Textures/equiRectangularCubeTexture.ts` |
| `ProceduralTexture` | `packages/dev/core/src/Materials/Textures/Procedurals/proceduralTexture.ts` |
| `ColorGradingTexture` | `packages/dev/core/src/Materials/Textures/colorGradingTexture.ts` |
| Texture loaders (DDS/KTX/KTX2/HDR/TGA/Basis) | `packages/dev/core/src/Materials/Textures/Loaders/` |
| TexturePacker | `packages/dev/core/src/Materials/Textures/Packer/` |
| IBL prefiltering tools | `packages/dev/core/src/Materials/Textures/Filtering/` |

## Cameras

| Concept | File |
|---|---|
| `Camera` base | `packages/dev/core/src/Cameras/camera.ts` |
| `TargetCamera` | `packages/dev/core/src/Cameras/targetCamera.ts` |
| `ArcRotateCamera` | `packages/dev/core/src/Cameras/arcRotateCamera.ts` |
| `FreeCamera` | `packages/dev/core/src/Cameras/freeCamera.ts` |
| `UniversalCamera` | `packages/dev/core/src/Cameras/universalCamera.ts` |
| `FollowCamera` / `ArcFollowCamera` | `packages/dev/core/src/Cameras/followCamera.ts` |
| `FlyCamera` | `packages/dev/core/src/Cameras/flyCamera.ts` |
| `cameraInputsManager` | `packages/dev/core/src/Cameras/cameraInputsManager.ts` |
| Input plugins (mouse wheel, pointer, keyboard, gamepad) | `packages/dev/core/src/Cameras/Inputs/` |
| Rig modes (anaglyph, stereoscopic, etc.) | `packages/dev/core/src/Cameras/RigModes/` |

## Lights, shadows

| Concept | File |
|---|---|
| `Light` base | `packages/dev/core/src/Lights/light.ts` |
| `DirectionalLight` | `packages/dev/core/src/Lights/directionalLight.ts` |
| `PointLight` | `packages/dev/core/src/Lights/pointLight.ts` |
| `SpotLight` | `packages/dev/core/src/Lights/spotLight.ts` |
| `HemisphericLight` | `packages/dev/core/src/Lights/hemisphericLight.ts` |
| `RectAreaLight` | `packages/dev/core/src/Lights/rectAreaLight.ts` |
| `ShadowLight` | `packages/dev/core/src/Lights/shadowLight.ts` |
| `ShadowGenerator` | `packages/dev/core/src/Lights/Shadows/shadowGenerator.ts` |
| `CascadedShadowGenerator` | `packages/dev/core/src/Lights/Shadows/cascadedShadowGenerator.ts` |

## Particles, sprites, layers

| Concept | File |
|---|---|
| `ParticleSystem` | `packages/dev/core/src/Particles/particleSystem.ts` |
| `GPUParticleSystem` | `packages/dev/core/src/Particles/gpuParticleSystem.ts` |
| `SolidParticleSystem` | `packages/dev/core/src/Particles/solidParticleSystem.ts` |
| `PointsCloudSystem` | `packages/dev/core/src/Particles/pointsCloudSystem.ts` |
| Emitter types | `packages/dev/core/src/Particles/EmitterTypes/` |
| `Sprite` / `SpriteManager` | `packages/dev/core/src/Sprites/sprite.ts`, `spriteManager.ts` |
| `SpritePackedManager` | `packages/dev/core/src/Sprites/spritePackedManager.ts` |
| `SpriteMap` | `packages/dev/core/src/Sprites/spriteMap.ts` |
| `EffectLayer` | `packages/dev/core/src/Layers/effectLayer.ts` |
| `HighlightLayer` | `packages/dev/core/src/Layers/highlightLayer.ts` |
| `GlowLayer` | `packages/dev/core/src/Layers/glowLayer.ts` |
| `UtilityLayerRenderer` | `packages/dev/core/src/Rendering/utilityLayerRenderer.ts` |
| `LensFlareSystem` | `packages/dev/core/src/LensFlares/lensFlareSystem.ts` |

## Animation, rigging

| Concept | File |
|---|---|
| `Animation` | `packages/dev/core/src/Animations/animation.ts` |
| `AnimationGroup` | `packages/dev/core/src/Animations/animationGroup.ts` |
| `Animatable` | `packages/dev/core/src/Animations/animatable.core.ts` |
| Easing functions | `packages/dev/core/src/Animations/easing.ts` |
| `Skeleton` | `packages/dev/core/src/Bones/skeleton.ts` |
| `Bone` | `packages/dev/core/src/Bones/bone.ts` |
| `BoneIKController` | `packages/dev/core/src/Bones/boneIKController.ts` |
| `BoneLookController` | `packages/dev/core/src/Bones/boneLookController.ts` |
| `MorphTargetManager` | `packages/dev/core/src/Morph/morphTargetManager.ts` |
| `MorphTarget` | `packages/dev/core/src/Morph/morphTarget.ts` |

## Physics, navigation

| Concept | File |
|---|---|
| V1 `PhysicsEngine` | `packages/dev/core/src/Physics/v1/physicsEngine.ts` |
| V1 `PhysicsImpostor` | `packages/dev/core/src/Physics/v1/physicsImpostor.ts` |
| V2 `PhysicsEngine` | `packages/dev/core/src/Physics/v2/physicsEngine.ts` |
| V2 `PhysicsBody` | `packages/dev/core/src/Physics/v2/physicsBody.ts` |
| V2 shape classes | `packages/dev/core/src/Physics/v2/physicsShape.ts` |
| V2 constraint classes | `packages/dev/core/src/Physics/v2/physicsConstraint.ts` |
| Havok plugin | `packages/dev/core/src/Physics/v2/Plugins/havokPlugin.ts` |
| Navigation plugin (Recast) | `packages/dev/core/src/Navigation/` |

## Loading, serialization, IO

| Concept | File |
|---|---|
| `SceneLoader` | `packages/dev/core/src/Loading/sceneLoader.ts` |
| `.babylon` plugin | `packages/dev/core/src/Loading/Plugins/babylonFileLoader.ts` |
| glTF loader entry | `packages/dev/loaders/src/glTF/glTFFileLoader.ts` |
| glTF 2.0 implementation | `packages/dev/loaders/src/glTF/2.0/` |
| OBJ loader | `packages/dev/loaders/src/OBJ/objFileLoader.ts` |
| STL loader | `packages/dev/loaders/src/STL/stlFileLoader.ts` |
| SPLAT loader | `packages/dev/loaders/src/SPLAT/splatFileLoader.ts` |
| BVH loader | `packages/dev/loaders/src/BVH/bvhFileLoader.ts` |
| `AssetsManager` | `packages/dev/core/src/Misc/assetsManager.ts` |
| `WebRequest` | `packages/dev/core/src/Misc/webRequest.ts` |
| `fileTools` | `packages/dev/core/src/Misc/fileTools.ts` |
| `Database` (offline cache) | `packages/dev/core/src/Offline/database.ts` |
| `IOfflineProvider` | `packages/dev/core/src/Offline/IOfflineProvider.ts` |
| `SceneSerializer` | `packages/dev/core/src/Misc/sceneSerializer.ts` |
| glTF exporter | `packages/dev/serializers/src/glTF/2.0/glTFExporter.ts` |
| STL exporter | `packages/dev/serializers/src/stl/stlSerializer.ts` |
| USDZ exporter | `packages/dev/serializers/src/USDZ/` |
| 3MF exporter | `packages/dev/serializers/src/3MF/` |
| OBJ exporter | `packages/dev/serializers/src/OBJ/objExporter.ts` |
| BVH exporter | `packages/dev/serializers/src/BVH/` |
| `SmartAssetManager` | `packages/dev/core/src/SmartAssets/smartAssetManager.ts` |
| Smart Asset serializer | `packages/dev/core/src/SmartAssets/smartAssetSerializer.ts` |

## Input, XR, GUI, audio

| Concept | File |
|---|---|
| `DeviceSourceManager` | `packages/dev/core/src/DeviceInput/InputDevices/deviceSourceManager.ts` |
| `webDeviceInputSystem` | `packages/dev/core/src/DeviceInput/webDeviceInputSystem.ts` |
| `nativeDeviceInputSystem` | `packages/dev/core/src/DeviceInput/nativeDeviceInputSystem.ts` |
| `internalDeviceSourceManager` | `packages/dev/core/src/DeviceInput/internalDeviceSourceManager.ts` |
| `GamepadManager` | `packages/dev/core/src/Gamepads/gamepadManager.ts` |
| `Xbox360Pad` / `DualShockPad` | `packages/dev/core/src/Gamepads/xboxGamepad.ts`, `dualShockGamepad.ts` |
| Keyboard events | `packages/dev/core/src/Events/keyboardEvents.ts` |
| Pointer events | `packages/dev/core/src/Events/pointerEvents.ts` |
| `WebXRDefaultExperience` | `packages/dev/core/src/XR/webXRDefaultExperience.ts` |
| `WebXRExperienceHelper` | `packages/dev/core/src/XR/webXRExperienceHelper.ts` |
| `WebXRSessionManager` | `packages/dev/core/src/XR/webXRSessionManager.ts` |
| `WebXRFeaturesManager` | `packages/dev/core/src/XR/webXRFeaturesManager.ts` |
| `WebXRCamera` | `packages/dev/core/src/XR/webXRCamera.ts` |
| `WebXRInput` / `WebXRInputSource` | `packages/dev/core/src/XR/webXRInput.ts`, `webXRInputSource.ts` |
| XR features | `packages/dev/core/src/XR/features/` |
| Motion controllers | `packages/dev/core/src/XR/motionController/` |
| `AdvancedDynamicTexture` | `packages/dev/gui/src/2D/advancedDynamicTexture.ts` |
| 2D controls | `packages/dev/gui/src/2D/controls/` |
| `GUI3DManager` | `packages/dev/gui/src/3D/gui3DManager.ts` |
| 3D controls | `packages/dev/gui/src/3D/controls/` |
| 3D materials (Fluent, MRDL) | `packages/dev/gui/src/3D/materials/` |
| `AudioEngine` (V1) | `packages/dev/core/src/Audio/audioEngine.ts` |
| `Sound` (V1) | `packages/dev/core/src/Audio/sound.ts` |
| `AudioEngineV2` | `packages/dev/core/src/AudioV2/audioEngineV2.ts` |
| `WebAudioEngine` | `packages/dev/core/src/AudioV2/webAudio/webAudioEngine.ts` |

## Behaviors, gizmos, actions, FlowGraph

| Concept | File |
|---|---|
| `Behavior<T>` interface | `packages/dev/core/src/Behaviors/behavior.ts` |
| `PointerDragBehavior` | `packages/dev/core/src/Behaviors/Meshes/pointerDragBehavior.ts` |
| `FramingBehavior` | `packages/dev/core/src/Behaviors/Cameras/framingBehavior.ts` |
| All other behaviors | `packages/dev/core/src/Behaviors/(Meshes|Cameras)/` |
| `GizmoManager` | `packages/dev/core/src/Gizmos/gizmoManager.ts` |
| `PositionGizmo` / `RotationGizmo` / `ScaleGizmo` / `BoundingBoxGizmo` | `packages/dev/core/src/Gizmos/` |
| `ActionManager` | `packages/dev/core/src/Actions/actionManager.ts` |
| Action classes | `packages/dev/core/src/Actions/directActions.ts` |
| `FlowGraph` | `packages/dev/core/src/FlowGraph/flowGraph.ts` |
| `FlowGraphCoordinator` | `packages/dev/core/src/FlowGraph/flowGraphCoordinator.ts` |
| `FlowGraphBlock` base | `packages/dev/core/src/FlowGraph/flowGraphBlock.ts` |
| Flow Graph blocks | `packages/dev/core/src/FlowGraph/Blocks/` |

## Culling, picking, collisions

| Concept | File |
|---|---|
| `BoundingInfo` | `packages/dev/core/src/Culling/boundingInfo.ts` |
| `BoundingBox` / `BoundingSphere` | `packages/dev/core/src/Culling/boundingBox.ts`, `boundingSphere.ts` |
| `Octree` | `packages/dev/core/src/Culling/Octrees/octree.ts` |
| `OctreeBlock` | `packages/dev/core/src/Culling/Octrees/octreeBlock.ts` |
| `Ray` | `packages/dev/core/src/Culling/ray.core.ts` |
| `Collider` (ellipsoid) | `packages/dev/core/src/Collisions/collider.ts` |
| `CollisionCoordinator` | `packages/dev/core/src/Collisions/collisionCoordinator.ts` |
| `PickingInfo` | `packages/dev/core/src/Collisions/pickingInfo.ts` |
| `GPUPicker` | `packages/dev/core/src/Collisions/gpuPicker.ts` |

## Post-processing, frame graph, rendering

| Concept | File |
|---|---|
| `PostProcess` | `packages/dev/core/src/PostProcesses/postProcess.ts` |
| `DefaultRenderingPipeline` | `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.ts` |
| SSAO / SSAO2 / SSR / TAA pipelines | `packages/dev/core/src/PostProcesses/RenderPipeline/Pipelines/` |
| `PostProcessRenderPipelineManager` | `packages/dev/core/src/PostProcesses/RenderPipeline/postProcessRenderPipelineManager.ts` |
| `FrameGraph` | `packages/dev/core/src/FrameGraph/frameGraph.ts` |
| Frame graph tasks | `packages/dev/core/src/FrameGraph/Tasks/` |
| `RenderingManager` | `packages/dev/core/src/Rendering/renderingManager.ts` |
| `EdgesRenderer` | `packages/dev/core/src/Rendering/edgesRenderer.ts` |
| `OutlineRenderer` | `packages/dev/core/src/Rendering/outlineRenderer.ts` |
| `DepthRenderer` | `packages/dev/core/src/Rendering/depthRenderer.ts` |
| `GeometryBufferRenderer` | `packages/dev/core/src/Rendering/geometryBufferRenderer.ts` |
| `PrePassRenderer` | `packages/dev/core/src/Rendering/prePassRenderer.ts` |

## Compute & shaders (WebGPU)

| Concept | File |
|---|---|
| `ComputeShader` | `packages/dev/core/src/Compute/computeShader.ts` |
| `ComputeEffect` | `packages/dev/core/src/Compute/computeEffect.ts` |
| `StorageBuffer` | `packages/dev/core/src/Buffers/storageBuffer.ts` |
| `IShaderProcessor` | `packages/dev/core/src/Engines/Processors/iShaderProcessor.ts` |
| WebGPU shader processor | `packages/dev/core/src/Engines/WebGPU/webgpuShaderProcessor*.ts` |

## Instrumentation, performance

| Concept | File |
|---|---|
| `EngineInstrumentation` | `packages/dev/core/src/Instrumentation/engineInstrumentation.ts` |
| `SceneInstrumentation` | `packages/dev/core/src/Instrumentation/sceneInstrumentation.ts` |
| `PerformanceViewerCollector` | `packages/dev/core/src/Misc/PerformanceViewer/performanceViewerCollector.ts` |
| `PerfCollectionStrategy` factories | `packages/dev/core/src/Misc/PerformanceViewer/performanceViewerCollectionStrategies.ts` |
| `PerfCounter` | `packages/dev/core/src/Misc/perfCounter.ts` |

## Inspector & debug

| Concept | File |
|---|---|
| Inspector v2 (modern) | `packages/dev/inspector-v2/src/` |
| Inspector v1 (legacy) | `packages/dev/inspector/src/` |
| `DebugLayer` (core bridge) | `packages/dev/core/src/Debug/debugLayer.ts` |
| `AxesViewer` | `packages/dev/core/src/Debug/axesViewer.ts` |
| `BoneAxesViewer` | `packages/dev/core/src/Debug/boneAxesViewer.ts` |
| `SkeletonViewer` | `packages/dev/core/src/Debug/skeletonViewer.ts` |
| `PhysicsViewer` | `packages/dev/core/src/Debug/physicsViewer.ts` |
| `DirectionalLightFrustumViewer` | `packages/dev/core/src/Debug/directionalLightFrustumViewer.ts` |
| `RayHelper` | `packages/dev/core/src/Debug/rayHelper.ts` |

## Helpers, probes, terrain

| Concept | File |
|---|---|
| `EnvironmentHelper` | `packages/dev/core/src/Helpers/environmentHelper.ts` |
| `PhotoDome` / `VideoDome` / `TextureDome` | `packages/dev/core/src/Helpers/` |
| `ReflectionProbe` | `packages/dev/core/src/Probes/reflectionProbe.ts` |
| Ground builders | `packages/dev/core/src/Meshes/Builders/groundBuilder.ts` |
| `GroundMesh` (heightmap) | `packages/dev/core/src/Meshes/groundMesh.ts` |
| `TerrainMaterial` (splatting) | `packages/dev/materials/src/terrain/terrainMaterial.ts` |

## Materials library (`packages/dev/materials/`)

| Material | File |
|---|---|
| `WaterMaterial` | `packages/dev/materials/src/water/waterMaterial.ts` |
| `FireMaterial` | `packages/dev/materials/src/fire/fireMaterial.ts` |
| `GridMaterial` | `packages/dev/materials/src/grid/gridMaterial.ts` |
| `SkyMaterial` | `packages/dev/materials/src/sky/skyMaterial.ts` |
| `TerrainMaterial` | `packages/dev/materials/src/terrain/terrainMaterial.ts` |
| `FurMaterial` | `packages/dev/materials/src/fur/furMaterial.ts` |
| `GradientMaterial` | `packages/dev/materials/src/gradient/gradientMaterial.ts` |
| `CellMaterial` | `packages/dev/materials/src/cell/cellMaterial.ts` |
| `LavaMaterial` | `packages/dev/materials/src/lava/lavaMaterial.ts` |
| `MixMaterial` | `packages/dev/materials/src/mix/mixMaterial.ts` |
| `NormalMaterial` | `packages/dev/materials/src/normal/normalMaterial.ts` |
| `ShadowOnlyMaterial` | `packages/dev/materials/src/shadowOnly/shadowOnlyMaterial.ts` |
| `SimpleMaterial` | `packages/dev/materials/src/simple/simpleMaterial.ts` |
| `TriPlanarMaterial` | `packages/dev/materials/src/triPlanar/triPlanarMaterial.ts` |
| `CustomMaterial` (StandardMaterial + injection) | `packages/dev/materials/src/custom/customMaterial.ts` |
| `PBRCustomMaterial` (PBRMaterial + injection) | `packages/dev/materials/src/custom/pbrCustomMaterial.ts` |
