# 3D GUI overview

`packages/dev/gui/src/3D/`

3D GUI controls live as actual meshes in the scene — they have transforms, materials, can be picked, can cast shadows. Distinct from the 2D GUI (`AdvancedDynamicTexture`) which renders into a texture and can be placed in 2D or on a mesh.

Use 3D GUI for:
- XR/AR interfaces where panel UIs need to be in world space
- Holographic / spatial UI styles (Microsoft Mixed Reality, Vision Pro-style aesthetics)
- In-world interactive panels (terminals, control consoles inside the scene)

Use 2D GUI for:
- Standard HUDs (health bars, score)
- Fullscreen menus
- Anything that needs DOM-like text/input handling

## GUI3DManager

`packages/dev/gui/src/3D/gui3DManager.ts`

```ts
import { GUI3DManager } from "@babylonjs/gui/3D/gui3DManager";

const gui3D = new GUI3DManager(scene);

// Add controls:
gui3D.addControl(button1);
gui3D.addControl(panel);

// Remove:
gui3D.removeControl(button1);

// Cleanup:
gui3D.dispose();
```

The manager owns:
- A `UtilityLayerRenderer` for 3D GUI rendering (depth-separated from main scene).
- A root anchor `TransformNode` named `RootContainer` that all controls attach to.
- A pointer-pick pipeline that routes scene picks to GUI controls.

`gui3D.rootContainer` is the root for all 3D controls. Position the root to move the entire UI:

```ts
gui3D.rootContainer.position = new Vector3(0, 1.5, 2);    // 2m in front of origin at chest height
```

## Control hierarchy

```
Control3D                       base (abstract)
  ├── AbstractButton3D
  │   ├── Button3D              standard 3D button
  │   ├── HolographicButton     hologram-style button
  │   ├── TouchButton3D         near-hand touch-interactive
  │   │   ├── TouchHolographicButton
  │   │   └── TouchMeshButton3D
  │   └── MeshButton3D          use an arbitrary mesh as a button
  │
  ├── Container3D
  │   ├── StackPanel3D
  │   ├── VolumeBasedPanel
  │   │   ├── CylinderPanel
  │   │   ├── SpherePanel
  │   │   ├── PlanePanel
  │   │   └── ScatterPanel
  │   ├── HolographicSlate
  │   ├── NearMenu
  │   ├── HandMenu
  │   └── TouchHolographicMenu
  │
  ├── ContentDisplay3D          text content for buttons/slates
  └── Slider3D
```

`HolographicBackplate` (`holographicBackplate.ts`) is a material/mesh helper used by holographic buttons; not a control itself.

## Adding a button

```ts
import { Button3D } from "@babylonjs/gui/3D/controls/button3D";
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";
import { TextBlock } from "@babylonjs/gui/2D/controls/textBlock";

const button = new Button3D("playButton");
gui3D.addControl(button);
button.position = new Vector3(0, 1, 0);

// Content (uses a 2D texture as the button face):
const text = new TextBlock();
text.text = "Play";
text.color = "white";
text.fontSize = 48;
button.content = text;

button.onPointerClickObservable.add(() => startGame());
```

`Button3D.content` accepts any 2D Control. The button's face mesh has an `AdvancedDynamicTexture` automatically created at the right size and binds the content to it.

## Holographic button

```ts
import { HolographicButton } from "@babylonjs/gui/3D/controls/holographicButton";

const hb = new HolographicButton("startButton");
gui3D.addControl(hb);
hb.text = "Start";
hb.imageUrl = "/icons/play.png";
hb.position = new Vector3(0, 1.5, 1);
hb.onPointerClickObservable.add(() => startGame());
```

Renders with a glowing border, frontplate, backplate — the Microsoft Mixed Reality / HoloLens aesthetic. Uses `MRDLBackplateMaterial`, `MRDLFrontplateMaterial`, `MRDLInnerquadMaterial` internally.

## Touch buttons (near interaction)

For VR/AR where the user "touches" buttons with hand or controller tip:

```ts
import { TouchHolographicButton } from "@babylonjs/gui/3D/controls/touchHolographicButton";

const tb = new TouchHolographicButton("interact");
gui3D.addControl(tb);
tb.text = "Open";
tb.imageUrl = "/icons/door.png";
tb.onPointerClickObservable.add(() => openDoor());
```

Adds press-depth animation, audio feedback, and proper near-interaction collision so the button visibly compresses when a finger or controller-tip enters.

For XR pointer-laser interaction, regular `HolographicButton` works — but for hand tracking or near-touch, `TouchHolographicButton` provides the haptic-style press affordance.

## Panels

Containers that arrange child controls in 3D space:

```ts
import { CylinderPanel } from "@babylonjs/gui/3D/controls/cylinderPanel";

const panel = new CylinderPanel();
panel.margin = 0.2;
panel.columns = 4;
gui3D.addControl(panel);

for (const item of items) {
    const btn = new HolographicButton(item.name);
    btn.text = item.label;
    panel.addControl(btn);
}
```

`VolumeBasedPanel` subclasses and their layout:

| Class | Layout |
|---|---|
| `StackPanel3D` | Linear (vertical by default; set `isVertical = false` for horizontal) |
| `CylinderPanel` | Wraps controls around a cylinder (great for VR menus around the user) |
| `SpherePanel` | Wraps onto a sphere segment |
| `PlanePanel` | Flat grid |
| `ScatterPanel` | Random-but-evenly distributed within a volume |

Set `margin` (space between items) and `columns` (per row/column).

## Slider

```ts
import { Slider3D } from "@babylonjs/gui/3D/controls/slider3D";

const slider = new Slider3D("volume");
gui3D.addControl(slider);
slider.position = new Vector3(0, 1, 0);
slider.minimum = 0;
slider.maximum = 100;
slider.value = 75;
slider.onValueChangedObservable.add((v) => setVolume(v));
```

Pinch-and-drag works in XR; click-and-drag works with mouse on desktop.

## HolographicSlate

A floating panel that hosts 2D content (text, images, controls):

```ts
import { HolographicSlate } from "@babylonjs/gui/3D/controls/holographicSlate";

const slate = new HolographicSlate("info");
gui3D.addControl(slate);
slate.dimensions = new Vector2(1.0, 0.6);
slate.titleBarHeight = 0.06;
slate.title = "Inventory";

slate.content = new TextBlock("body", "Hello world");    // or any 2D Control / Container
```

Slates support drag (via title bar), resize, follow-cursor placement. The 2D content is hosted via an internal `AdvancedDynamicTexture` on the slate's content mesh.

## NearMenu

Anchored to a hand or controller:

```ts
import { NearMenu } from "@babylonjs/gui/3D/controls/nearMenu";

const menu = new NearMenu("toolMenu");
gui3D.addControl(menu);
menu.addButton(button1);
menu.addButton(button2);
// Position near a controller or hand
menu.position = new Vector3(/* controller offset */);
```

Designed for XR. Buttons are pre-arranged in a grid, and the menu follows a specified `TransformNode` (usually a hand or controller pose).

## HandMenu

Attaches to one of the user's hands. When you bring that hand into view, the menu appears anchored above the palm.

```ts
import { HandMenu } from "@babylonjs/gui/3D/controls/handMenu";

const menu = new HandMenu(xrExperience, "leftMenu");
gui3D.addControl(menu);
menu.addButton(newButton);
```

Requires a `WebXRExperienceHelper` to know which hand to follow.

## Events

All controls expose:

```ts
control.onPointerEnterObservable.add(() => /* hover */);
control.onPointerOutObservable.add(()   => /* unhover */);
control.onPointerDownObservable.add((pos: Vector3) => /* press */);
control.onPointerUpObservable.add((pos)   => /* release */);
control.onPointerClickObservable.add((pos) => /* tap */);
control.onPointerMoveObservable.add((pos)  => /* drag */);
```

`pos` is the world-space hit position. Use it for spatial reactions (particle effect at the touched point, etc.).

## MRTK3 (Mixed Reality Toolkit) variants

`controls/MRTK3/` contains alternative implementations of holographic buttons that follow Microsoft's MRTK3 design system more precisely. Use when you need MR-app-style consistency with HoloLens or Vision Pro UX guidelines.

## Materials

`packages/dev/gui/src/3D/materials/`:

| Material | Used by |
|---|---|
| `FluentMaterial` | Older Fluent design buttons |
| `FluentButtonMaterial` | Fluent button variant |
| `MRDLBackplateMaterial` | Holographic backplate |
| `MRDLFrontplateMaterial` | Holographic frontplate (glowing border) |
| `MRDLInnerquadMaterial` | Holographic inner button face |
| `MRDLBackglowMaterial` | The glow halo |
| `MRDLSliderBarMaterial` | Slider3D bar |
| `MRDLSliderHandleMaterial` | Slider3D handle |
| `MRDLSliderThumbMaterial` | Slider3D thumb |
| `HandleMaterial` | Resize/move handles on slates |

You generally don't construct these manually — the controls instantiate the right material. Customize via the control's exposed material refs:

```ts
const btn = new HolographicButton("b");
btn.plateMaterial.color = new Color3(0.5, 0.8, 1.0);
```

## Performance

3D GUI is more expensive than 2D GUI per element because each control is a real mesh with materials and possibly RTTs. For dense UI (50+ buttons), pre-instance the meshes or fall back to 2D GUI on a plane (`AdvancedDynamicTexture.CreateForMesh`).

The `UtilityLayerRenderer` used internally adds one extra render pass per frame. For tight perf budgets, you can disable that with `gui3D.useRealisticScaling = false` or by integrating controls directly into the main scene (advanced).
