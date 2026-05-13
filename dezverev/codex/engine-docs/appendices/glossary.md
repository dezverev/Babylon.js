# Glossary

## Table of Contents

1. [Runtime Objects](#runtime-objects)
2. [Rendering Objects](#rendering-objects)
3. [Asset and IO Terms](#asset-and-io-terms)
4. [Simulation Terms](#simulation-terms)
5. [Interaction Terms](#interaction-terms)
6. [Tooling Terms](#tooling-terms)

## Runtime Objects

**Engine**: The platform/runtime object that owns the rendering backend, canvas/native surface integration, frame loop entry points, GPU resources, and engine-level capabilities. Source: `packages/dev/core/src/Engines`.

**AbstractEngine**: Shared engine base used by concrete engine implementations. Source: `packages/dev/core/src/Engines/abstractEngine.ts`.

**Scene**: The main runtime container for cameras, lights, meshes, materials, textures, animations, physics, particles, observables, and render orchestration. Source: `packages/dev/core/src/scene.ts`.

**Observable**: Babylon's event fan-out primitive. Observables are used widely for lifecycle, input, loading, rendering, XR, inspector, and property changes. Source: `packages/dev/core/src/Misc/observable.ts`.

**Node**: Base scene graph object with identity, parent/child concepts, enabled state, and lifecycle behavior. Source: `packages/dev/core/src/node.ts`.

**TransformNode**: Node with position, rotation, scaling, matrices, and hierarchy transform behavior but no own geometry. Source: `packages/dev/core/src/Meshes/transformNode.ts`.

**Mesh**: Renderable scene graph object with geometry/submeshes/material binding and interaction hooks. Source: `packages/dev/core/src/Meshes/mesh.ts`.

**AbstractMesh**: Base mesh class for renderable/pickable/collidable mesh-like objects. Source: `packages/dev/core/src/Meshes/abstractMesh.ts`.

**SceneComponent**: Internal component pattern that lets subsystems attach work into scene lifecycle phases without placing every implementation directly in `scene.ts`.

## Rendering Objects

**Geometry**: Vertex/index data container that can be shared by meshes. Source: `packages/dev/core/src/Meshes/geometry.ts`.

**VertexData**: CPU-side vertex/index data shape used by mesh builders and geometry creation. Source: `packages/dev/core/src/Meshes/mesh.vertexData.ts`.

**SubMesh**: A slice of mesh geometry associated with material/rendering data. Source: `packages/dev/core/src/Meshes/subMesh.ts`.

**Material**: Object that describes how a mesh surface is rendered. Source: `packages/dev/core/src/Materials/material.ts`.

**StandardMaterial**: Classic lighting material with diffuse/specular/emissive/ambient texture model. Source: `packages/dev/core/src/Materials/standardMaterial.ts`.

**PBRMaterial**: Physically based material with metallic/roughness, environment lighting, clear coat, sheen, subsurface, anisotropy, and related plugins. Source: `packages/dev/core/src/Materials/PBR`.

**Texture**: GPU-backed image/data source for materials, render targets, GUI, environment lighting, and effects. Source: `packages/dev/core/src/Materials/Textures`.

**RenderTargetTexture**: Texture rendered by the engine rather than loaded from an image. Source: `packages/dev/core/src/Materials/Textures/renderTargetTexture.ts`.

**Effect**: Compiled shader program plus defines/attributes/uniform binding metadata. Source: `packages/dev/core/src/Materials/effect.ts`.

**UniformBuffer**: GPU uniform buffer abstraction used to send structured data to shaders. Source: `packages/dev/core/src/Materials/uniformBuffer.ts`.

**RenderingGroup**: Render ordering bucket used by the rendering manager. Source: `packages/dev/core/src/Rendering/renderingGroup.ts`.

**FrameGraph**: Explicit graph-oriented rendering task system for advanced render pipeline orchestration. Source: `packages/dev/core/src/FrameGraph`.

## Asset and IO Terms

**SceneLoader**: Facade for loading and importing scene/model data through registered plugins. Source: `packages/dev/core/src/Loading/sceneLoader.ts`.

**Loader Plugin**: Format-specific implementation that tells `SceneLoader` how to parse a file type.

**AssetContainer**: Detached holder for loaded scene resources before adding them to a scene. Source: `packages/dev/core/src/assetContainer.ts`.

**AssetsManager**: Task-based batch asset loading helper. Source: `packages/dev/core/src/Misc/assetsManager.ts`.

**WebRequest**: Babylon request wrapper around browser/native XHR and fetch customization. Source: `packages/dev/core/src/Misc/webRequest.ts`.

**Offline Provider**: Interface for cached/offline asset retrieval. Source: `packages/dev/core/src/Offline/IOfflineProvider.ts`.

## Simulation Terms

**Animation**: Keyframe data and interpolation behavior for properties. Source: `packages/dev/core/src/Animations/animation.ts`.

**Animatable**: Runtime playback instance for animations. Source: `packages/dev/core/src/Animations/animatable.core.ts`.

**AnimationGroup**: Grouped animation playback across one or more targets. Source: `packages/dev/core/src/Animations/animationGroup.ts`.

**Skeleton**: Bone hierarchy and matrices for skeletal animation. Source: `packages/dev/core/src/Bones/skeleton.ts`.

**MorphTarget**: Alternative vertex state blended into a mesh for shape animation. Source: `packages/dev/core/src/Morph`.

**PhysicsEngine**: Scene physics coordinator and plugin bridge. Source: `packages/dev/core/src/Physics`.

**Physics Plugin**: Backend-specific implementation for physics behavior.

**Navigation Plugin**: Pathfinding/navigation backend bridge. Source: `packages/dev/core/src/Navigation`.

**Behavior**: Reusable component attached to a target object to add interaction or runtime behavior. Source: `packages/dev/core/src/Behaviors`.

**ActionManager**: Trigger/action system for scene events. Source: `packages/dev/core/src/Actions`.

**FlowGraph**: Node/data/event graph system for runtime logic. Source: `packages/dev/core/src/FlowGraph`.

## Interaction Terms

**Camera Input**: Plugin object that converts device input into camera behavior. Source: `packages/dev/core/src/Cameras/Inputs`.

**DeviceSourceManager**: Manager for connected input devices and device observables. Source: `packages/dev/core/src/DeviceInput/InputDevices/deviceSourceManager.ts`.

**AdvancedDynamicTexture**: GUI dynamic texture that hosts 2D controls. Source: `packages/dev/gui/src/2D/advancedDynamicTexture.ts`.

**WebXR Feature**: Optional XR behavior module managed by `WebXRFeaturesManager`, such as hit test, hand tracking, teleportation, anchors, or depth sensing. Source: `packages/dev/core/src/XR/features`.

**DebugLayer**: Core bridge to the inspector UI. Source: `packages/dev/core/src/Debug/debugLayer.ts`.

**Inspector**: Optional React-based scene inspection/editing UI. Source: `packages/dev/inspector/src`.

## Tooling Terms

**Nx target**: Build/test/package operation managed through Nx project configuration.

**ES6 build**: Package build path for tree-shakeable module output.

**UMD build**: Bundle build path for classic script-style distribution.

**Shader build**: Build-tools process that turns shader sources/includes into runtime-consumable artifacts.

**Visualization test**: Playwright-backed browser rendering validation.

**Performance test**: Playwright-backed performance validation project.
