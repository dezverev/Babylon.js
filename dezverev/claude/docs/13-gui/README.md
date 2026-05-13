# GUI subsystem

Babylon.js ships a complete in-engine GUI library in `@babylonjs/gui`. It comes in two flavors that live in different folders of the same package and have different goals:

| Aspect | `gui/2D` | `gui/3D` |
|---|---|---|
| Source root | `packages/dev/gui/src/2D/` | `packages/dev/gui/src/3D/` |
| Render target | A `DynamicTexture` painted with Canvas2D. | Real 3D meshes with PBR-ish / MRTK materials living in an extra `UtilityLayerRenderer`. |
| Coordinate space | 2D pixels / percentages with `top`, `left`, `width`, `height`. | 3D world position (`Vector3`) with `position` and `scaling` on the underlying `TransformNode`. |
| Host | `AdvancedDynamicTexture` (`packages/dev/gui/src/2D/advancedDynamicTexture.ts:48`). | `GUI3DManager` (`packages/dev/gui/src/3D/gui3DManager.ts:21`). |
| Picking | `_doPicking` uses canvas/UV coordinates. | Scene pointer events from the utility layer, plus optional XR near-interaction. |
| Use cases | HUDs, menus, in-game overlays, GUI editor output, in-world signs (on a plane). | XR / WebXR / HoloLens MR UIs, diegetic 3D widgets, hand & near menus. |

## When to use which

Pick **2D GUI**:

- Score, ammo, health, minimap overlays.
- Menus, dialogs, settings screens.
- Reusable layouts authored with the [GUI editor](https://gui.babylonjs.com/) and loaded at runtime.
- "World-space-flat" diegetic UI (a billboard, a TV screen) — use `AdvancedDynamicTexture.CreateForMesh` (`packages/dev/gui/src/2D/advancedDynamicTexture.ts:1602`).

Pick **3D GUI**:

- The user can walk around the widget.
- The user wears a headset and hand-tracks or ray-picks it.
- You want MRTK-style fluent visuals (Holographic buttons / slates).
- Hand-attached or near menus (`HandMenu`, `NearMenu`).

You can freely mix both in the same scene — the GUI editor only writes 2D; the 3D side is built up in code.

## `AdvancedDynamicTexture` (ADT) at a glance

The 2D root is **always** an `AdvancedDynamicTexture`. It extends `DynamicTexture` and owns a single hidden `Container` named `root` (`_rootContainer`, `advancedDynamicTexture.ts:77`).

There are three construction patterns:

```ts
import { AdvancedDynamicTexture } from "@babylonjs/gui";

// 1. Fullscreen overlay (most common).
//    Creates a `Layer` and adds it on top of the rendered scene.
const ui = AdvancedDynamicTexture.CreateFullscreenUI("ui");

// 2. Painted on the surface of an existing mesh (diegetic).
//    Also creates a StandardMaterial and assigns it to the mesh.
const plane = MeshBuilder.CreatePlane("uiPlane", { width: 1, height: 0.5 }, scene);
const ui = AdvancedDynamicTexture.CreateForMesh(plane, 1024, 512, /*supportPointerMove*/ true);

// 3. Painted on a mesh whose material you control yourself.
const ui = AdvancedDynamicTexture.CreateForMeshTexture(plane, 1024, 512, true);
material.diffuseTexture = ui;
```

After construction, the ADT renders only the controls you `addControl(...)` (or the children of those). All sizing is relative to the texture canvas, **not** the engine canvas — that distinction matters when you use ideal-size mode (`idealWidth` / `idealHeight`, `advancedDynamicTexture.ts:226`).

## How rendering works (high level)

1. The ADT subscribes to `scene.onBeforeCameraRenderObservable` (`advancedDynamicTexture.ts:475`). Each frame, if dirty, it walks `_rootContainer._layout` and then `_rootContainer._draw` over the underlying Canvas2D context.
2. `onBeginLayoutObservable` and `onEndLayoutObservable` (`advancedDynamicTexture.ts:141, 145`) bracket the layout pass; `onBeginRenderObservable` / `onEndRenderObservable` (`:149, :153`) bracket the actual drawing.
3. Pointer events go through `_doPicking`. In fullscreen mode the input is screen-space; in `CreateForMesh` mode it converts the pick UV into ADT-space (`advancedDynamicTexture.ts:1272-1287`).
4. For 3D, `GUI3DManager` spins up a `UtilityLayerRenderer` (`gui3DManager.ts:108`) so its meshes do not pollute the main scene's depth buffer.

## Contents of this guide

| File | Topic |
|---|---|
| `2d-fundamentals.md` | `CreateFullscreenUI`, `CreateForMesh`, ideal-size mode, focus, layerMask, GUI-editor loading. |
| `2d-controls.md` | Base `Control` API, every common control (`Rectangle`, `Ellipse`, `TextBlock`, `Image`, `Line`, `MultiLine`, `Button`, ...). |
| `2d-layout-containers.md` | `Container`, `Grid`, `StackPanel`, `Rectangle`, `ScrollViewer`, `DisplayGrid`. |
| `2d-input-controls.md` | `InputText`, `InputTextArea`, `InputPassword`, `Button`, `Checkbox`, `RadioButton`, `Slider`, `ColorPicker`, `VirtualKeyboard`. |
| `3d-overview.md` | `GUI3DManager`, root container, scaling, attaching to the scene. |
| `3d-controls.md` | `TouchHolographicButton`, `HolographicSlate`, `HolographicButton`, `Button3D`, `MeshButton3D`, `Slider3D`, `NearMenu`, `HandMenu`. |
| `3d-panels.md` | `VolumeBasedPanel`, `CylinderPanel`, `SpherePanel`, `PlanePanel`, `ScatterPanel`, `StackPanel3D`. |
| `3d-materials.md` | `FluentMaterial`, `FluentButtonMaterial`, `FluentBackplateMaterial`, MRDL family, `HandleMaterial`. |
| `gui-events.md` | Observables on `Control` / `Control3D`, focus, keyboard. |
| `gui-on-mesh.md` | `CreateForMesh` for diegetic UI, `linkWithMesh` for floating labels. |
