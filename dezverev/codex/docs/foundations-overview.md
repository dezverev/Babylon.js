# Foundations Overview

## Purpose

This is the compact Codex bridge for Claude topics `00` through `08`: getting started, engine/scene, math, cameras, lights, meshes, materials, textures, and animation. For source-level internals, jump to `../engine-docs`. For class-by-class detail, use the matching Claude topic folder.

## Five-Minute Starter

Install the modular runtime first, then add optional side-effect packages only when the feature needs registration:

```sh
npm install @babylonjs/core
npm install @babylonjs/loaders @babylonjs/materials @babylonjs/gui @babylonjs/inspector-v2 @babylonjs/havok
```

Minimal WebGL scene:

```ts
import { Engine } from "@babylonjs/core/Engines/engine";
import { Scene } from "@babylonjs/core/scene";
import { ArcRotateCamera } from "@babylonjs/core/Cameras/arcRotateCamera";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

const canvas = document.getElementById("renderCanvas") as HTMLCanvasElement;
const engine = new Engine(canvas, true);
const scene = new Scene(engine);

const camera = new ArcRotateCamera("camera", -Math.PI / 2, Math.PI / 3, 6, Vector3.Zero(), scene);
camera.attachControl(canvas, true);

new HemisphericLight("light", new Vector3(0, 1, 0), scene);
MeshBuilder.CreateBox("box", { size: 1 }, scene);

engine.runRenderLoop(() => scene.render());
window.addEventListener("resize", () => engine.resize());
```

WebGPU setup is async:

```ts
import { WebGPUEngine } from "@babylonjs/core/Engines/webgpuEngine";

const engine = new WebGPUEngine(canvas);
await engine.initAsync();
```

Load glTF with a loader side-effect import:

```ts
import "@babylonjs/loaders/glTF";
import { SceneLoader } from "@babylonjs/core/Loading/sceneLoader";

const result = await SceneLoader.ImportMeshAsync("", "/models/", "asset.glb", scene);
result.animationGroups[0]?.start(true);
```

Inspector, PBR environment, and Havok follow the same pattern: import the feature, await async bootstraps, and dispose GPU-backed resources when finished.

## Core Mental Model

| Concept | Owns | Source-oriented Codex doc |
| --- | --- | --- |
| `Engine` / `ThinEngine` / `WebGPUEngine` | Backend, frame scheduling, GPU resources, render loop callbacks | `../engine-docs/architecture/engine-scene-lifecycle.md` |
| `Scene` | Runtime graph, active camera, render traversal, components, scene-owned resources | `../engine-docs/architecture/engine-scene-lifecycle.md` |
| `Node -> TransformNode -> AbstractMesh -> Mesh` | Identity, transform hierarchy, render participation, geometry | `../engine-docs/worlds/terrain-meshes-geometry.md` |
| `Material` / `Effect` | Shader compilation and per-submesh binding | `../engine-docs/materials/materials-textures-shaders.md` |
| `Texture` / `BaseTexture` / `InternalTexture` | CPU-facing texture state and GPU texture allocation | `../engine-docs/materials/materials-textures-shaders.md` |
| `Animation` / `Animatable` / `AnimationGroup` | Reusable keyframe definition, runtime playback, target coordination | `../engine-docs/simulation/animation-physics-navigation.md` |

## Practical Idioms

- Side-effect imports register feature plugins, loader plugins, and inspector/editor globals. If a glTF import or inspector call cannot find its plugin, check imports before debugging deeper.
- WebGPU, Havok, Draco, KTX2, meshopt, and some media paths are async setup boundaries. Keep initialization explicit instead of hiding it in render-loop code.
- Observables return observers. Remove observers you own when their lifetime is shorter than the scene/object lifetime.
- `*ToRef` math APIs write to a caller-provided target and should be used in hot loops to avoid allocations.
- `.dispose()` releases engine-owned GPU and event resources. Garbage collection alone is not a resource-management strategy.
- Do not mix legacy `babylonjs` globals with modular `@babylonjs/*` imports in the same app path unless the host was explicitly designed for both.

## Math Primer

| Area | Keep in mind |
| --- | --- |
| Coordinate system | Babylon defaults to left-handed scenes. Check handedness before importing assets or writing camera/forward-vector math. |
| Vectors | Prefer `Vector3` static helpers for clarity, but use `TmpVectors` or `*ToRef` in render-loop paths. |
| Matrices | Compose/decompose are convenient but not free. Cache stable world matrices and dirty them only when transforms change. |
| Quaternions | Prefer quaternions over Euler angles for interpolated rotations, camera rigs, and bone/controller paths. |
| Colors | Know whether a value is gamma or linear, especially when moving between textures, PBR, post-processes, and UI colors. |
| Epsilon | Use tolerance comparisons for floating-point geometry, picking, and animation thresholds. |

## Camera Choices

| Camera | Use when |
| --- | --- |
| `ArcRotateCamera` | Model viewers, editors, turntable inspection, product configurators. |
| `UniversalCamera` | General first-person navigation with keyboard, pointer, touch, and gamepad inputs. |
| `FreeCamera` | Simple free-look or WASD scenarios with a smaller input surface. |
| `FlyCamera` | Roll-enabled flight or CAD-like movement. |
| `FollowCamera` / `ArcFollowCamera` | Chase cameras, cinematic follow rigs, vehicle/player tracking. |
| WebXR helpers | Modern VR/AR session setup; prefer helper/session manager APIs over hand-built stereo cameras. |

For multiple cameras, treat viewports, active camera lists, layer masks, and post-process chains as part of the same design. Bugs often come from a camera seeing the wrong layer or a post-process attached to only one camera.

## Lights And Shadows

- Standard material paths usually cap active simultaneous lights per material at four unless configured otherwise.
- Shadow generators attach to lights, not meshes. Meshes opt in through caster lists and receiver flags.
- Tune `bias` and `normalBias` together; acne, peter-panning, and contact loss are different failure modes.
- Use inclusion/exclusion lists and layer masks deliberately when scenes have editor overlays, helpers, or multi-camera rendering.
- PBR and StandardMaterial respond differently to falloff, image-based lighting, and environment setup. PBR scenes usually need a deliberate environment texture.
- Cascaded shadows, area lights, IES profiles, and high-resolution shadow maps are quality/performance tradeoffs, not default choices.

## Meshes And Geometry

- `TransformNode` is a transform-only graph node.
- `AbstractMesh` participates in scene mesh systems: culling, picking, collisions, materials, render groups, and lights.
- `Mesh` adds geometry buffers and concrete rendering.
- Builder APIs are convenient but still produce normal meshes. Mark geometry updatable only when you really plan to mutate buffers.
- Side orientation, normals, UVs, bounding info, and submeshes often matter more than the builder call itself.
- After manual vertex changes, update buffers, normals, bounding info, and any terrain/collision caches that depend on the data.

## Materials And Textures

| Feature | Quick rule |
| --- | --- |
| `StandardMaterial` | Cheap Blinn-Phong style material for simple or legacy scenes. |
| `PBRMaterial` | Preferred path for glTF, IBL, metallic/roughness workflows, and physically based lighting. |
| `NodeMaterial` | Graph-authored shader generation; useful when custom shader logic should stay editable. |
| `Texture` | Adds UV transforms, sampling, wrapping, and load state over lower-level GPU texture ownership. |
| Render targets | Participate in scene render-target collection and can introduce extra render passes. |
| Dynamic/video textures | Have media/update lifecycles; readiness and browser autoplay restrictions can affect behavior. |

## Animation Rules

- `Animation` is a reusable keyframe definition.
- `Animatable` is the runtime playback instance returned by scene animation APIs.
- `AnimationGroup` coordinates many target animations, common in glTF.
- Easing and events are per-animation; group playback is not a substitute for per-track timing design.
- Weighted and additive blending is late-bound at runtime, so review active weights and masks when debugging unexpected motion.
- Retargeting and avatar-style mappings depend on stable bone names and transform assumptions. Validate imported skeletons before blaming playback.

## Where To Go Next

| Need | Read |
| --- | --- |
| Lifecycle internals | `../engine-docs/architecture/engine-scene-lifecycle.md` |
| Package boundaries | `../engine-docs/architecture/package-map.md` |
| Rendering backend/frame graph | `../engine-docs/rendering/webgl-webgpu-framegraph.md` |
| Materials/textures/shaders | `../engine-docs/materials/materials-textures-shaders.md` |
| Cameras/input/XR/audio | `../engine-docs/interaction/input-cameras-gui-xr-audio.md` |
| Geometry/terrain/culling | `../engine-docs/worlds/terrain-meshes-geometry.md` |
| Animation/physics/navigation | `../engine-docs/simulation/animation-physics-navigation.md` |
| Claude class-level detail | `../../claude/docs/README.md` |
