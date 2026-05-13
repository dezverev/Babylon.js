# 2D fundamentals: `AdvancedDynamicTexture`

`AdvancedDynamicTexture` (ADT) is the root host for every 2D GUI control. It extends `DynamicTexture` so it behaves like any other texture in the engine but it also runs a Canvas2D pass each frame to draw the GUI hierarchy.

`packages/dev/gui/src/2D/advancedDynamicTexture.ts:48`

```ts
export class AdvancedDynamicTexture extends DynamicTexture {
    public static SnippetUrl = Constants.SnippetUrl;
    public _rootContainer = new Container("root");
    public onGuiReadyObservable: Observable<AdvancedDynamicTexture>;
    public onBeginLayoutObservable: Observable<AdvancedDynamicTexture>;
    public onEndLayoutObservable: Observable<AdvancedDynamicTexture>;
    public onBeginRenderObservable: Observable<AdvancedDynamicTexture>;
    public onEndRenderObservable: Observable<AdvancedDynamicTexture>;
    public onControlPickedObservable: Observable<Control>;
}
```

## Construction modes

### Fullscreen overlay

`AdvancedDynamicTexture.CreateFullscreenUI(name, foreground?, sceneOrOptions?, sampling?, adaptiveScaling?)` (`advancedDynamicTexture.ts:1679`)

```ts
public static CreateFullscreenUI(
    name: string,
    foreground: boolean = true,
    sceneOrOptions: Nullable<Scene> | IAdvancedDynamicTextureOptions = null,
    sampling = Texture.BILINEAR_SAMPLINGMODE,
    adaptiveScaling: boolean = false
): AdvancedDynamicTexture
```

It creates a `Layer` (the engine's full-screen image layer) and binds the ADT as its texture (`advancedDynamicTexture.ts:1692`). That layer is rendered every frame on top of (or behind) the scene.

```ts
import { AdvancedDynamicTexture, Button, Control } from "@babylonjs/gui";

const ui = AdvancedDynamicTexture.CreateFullscreenUI("ui", true, scene);
ui.idealWidth = 1920; // design at 1920x1080
ui.idealHeight = 1080;
ui.renderAtIdealSize = true;

const btn = Button.CreateSimpleButton("ok", "OK");
btn.width = "180px";
btn.height = "60px";
btn.color = "white";
btn.background = "#0070D1";
btn.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
btn.verticalAlignment = Control.VERTICAL_ALIGNMENT_BOTTOM;
btn.top = "-40px";
btn.onPointerClickObservable.add(() => console.log("clicked"));
ui.addControl(btn);
```

When `foreground` is `false` the layer is treated as background — useful behind transparent canvases.

### Projected on a mesh (diegetic / billboards)

`AdvancedDynamicTexture.CreateForMesh(mesh, width?, height?, supportPointerMove?, onlyAlphaTesting?, invertY?, materialSetupCallback?, sampling?)` (`advancedDynamicTexture.ts:1602`)

```ts
public static CreateForMesh(
    mesh: AbstractMesh,
    width = 1024,
    height = 1024,
    supportPointerMove = true,
    onlyAlphaTesting = false,
    invertY?: boolean,
    materialSetupCallback?: (mesh, uniqueId, texture, onlyAlphaTesting) => void,
    sampling = Texture.TRILINEAR_SAMPLINGMODE
): AdvancedDynamicTexture
```

Internally it: (1) builds a `StandardMaterial` with `emissive`/`opacity` set to the ADT, (2) calls `attachToMesh(mesh, supportPointerMove)` which wires `scene.onPointerObservable` so picks on the mesh convert UV → ADT pixels (`advancedDynamicTexture.ts:1247`).

```ts
const sign = MeshBuilder.CreatePlane("sign", { width: 2, height: 1 }, scene);
sign.position.set(0, 1.5, -3);
const ui = AdvancedDynamicTexture.CreateForMesh(sign, 1024, 512, true);

const text = new TextBlock();
text.text = "PRESS START";
text.color = "white";
text.fontSize = 200;
ui.addControl(text);
```

If you want full control over the receiving material (e.g. a `PBRMaterial`), use `CreateForMeshTexture` (`advancedDynamicTexture.ts:1654`) which skips the material setup and just calls `attachToMesh`.

## Ideal-size / adaptive scaling

If your design is "made for 1920×1080" but should look identical at 1024×768 or 4K, set `idealWidth` and/or `idealHeight` (`advancedDynamicTexture.ts:226`). With `renderAtIdealSize = true` the underlying texture is resized to the ideal dimensions; otherwise the engine just scales pixel-valued units by `idealRatio` (`advancedDynamicTexture.ts:287`).

```ts
ui.idealWidth = 1920;
ui.idealHeight = 1080;
ui.useSmallestIdeal = true; // use min(ratioX, ratioY); good for letterboxing
ui.renderAtIdealSize = true;
```

Notes:

- Percentage-valued units (`"50%"`) are **never** scaled — they are relative to the parent already.
- Pixel values are multiplied by `idealRatio` inside `ValueAndUnit.getValue` (`valueAndUnit.ts:121`).
- `adjustToEngineHardwareScalingLevel` (`advancedDynamicTexture.ts:185`) auto-matches the GUI to `engine.getHardwareScalingLevel()`; it overrides `renderScale`.

## Focus, blur & keyboard

Focusable controls (`InputText`, `InputTextArea`, `FocusableButton`, anything implementing `IFocusableControl`) are tracked through `focusedControl` on the ADT (`advancedDynamicTexture.ts:371`):

```ts
public get focusedControl(): Nullable<Control>;
public set focusedControl(control: Nullable<Control>);
public moveFocusToControl(control: Control): void;  // :1350
public disableTabNavigation: boolean;               // :168
public skipBlockEvents: number;                     // PointerEventTypes mask, :419
public disablePicking: boolean;                     // :173
```

Tab navigation is on by default (`disableTabNavigation = false`); the order is decided by each `Control.tabIndex` (`control.ts:1334`). A `-1` opts the control out.

When the focused control's `keepsFocusWith()` returns a non-null array, those controls do **not** steal focus on click — used by `ColorPicker`'s sub-dialogs.

```ts
input.focus();   // calls host.moveFocusToControl(this)
input.blur();    // sets host.focusedControl = null
```

`Control.onFocusObservable` and `onBlurObservable` (`control.ts:1339, 1341`) notify on focus changes; `onKeyboardEventProcessedObservable` (`control.ts:1343`) lets you observe every key event the control sees.

`isFocusInvisible` (`control.ts:189`) skips a control during automatic focus management — set to `true` on controls that should not steal focus.

## Looking up controls

```ts
public getControlByName(name: string): Nullable<Control>; // :360
public getControlsByType(typeName: string): Control[];    // :351
public getDescendants(directDescendantsOnly?, predicate?): Control[]; // :342
```

Internally these all walk `_rootContainer.getDescendants()`. `typeName` matches the result of `Control.getClassName()`, e.g. `"Button"`, `"TextBlock"`.

```ts
const score = ui.getControlByName("scoreText") as TextBlock;
score.text = "Score: " + score;

for (const tb of ui.getControlsByType("TextBlock")) (tb as TextBlock).color = "yellow";
```

## Adding / removing

```ts
public addControl(control: Control): AdvancedDynamicTexture;       // :605
public removeControl(control: Control): AdvancedDynamicTexture;    // :614
public moveToNonOverlappedPosition(group?, deltaStep?, repel?);    // :625
```

`addControl(child)` actually delegates to `_rootContainer.addControl(child)`. Containers (`Grid`, `StackPanel`, ...) expose their own `addControl` returning the container itself, so you chain naturally:

```ts
ui.addControl(panel);
panel.addControl(btn1).addControl(btn2);
```

## Layer mask & multi-camera

In fullscreen mode the layer object is `ui.layer` (`advancedDynamicTexture.ts:319`). When several cameras render the same scene (split-screen, mini-map cameras), set the layer mask so that only some cameras display the GUI:

```ts
const ui = AdvancedDynamicTexture.CreateFullscreenUI("ui");
ui.layer!.layerMask = 0x10000000;     // pick a free bit
mainCamera.layerMask = 0xFFFFFFFF;    // includes 0x10000000
miniMapCamera.layerMask = 0x0FFFFFFF; // excludes 0x10000000 → no GUI on minimap
```

## Loading content from the GUI editor

The Babylon GUI editor exports JSON. The ADT can rebuild itself from this JSON:

```ts
// (1) From a "snippet" hosted on the Babylon snippet server.
const ui = AdvancedDynamicTexture.CreateFullscreenUI("ui");
await ui.parseFromSnippetAsync("#9MUNQX#3", /*scaleToSize*/ true);

// or load into a brand-new fullscreen ADT in one shot
const ui2 = await AdvancedDynamicTexture.ParseFromSnippetAsync("#9MUNQX#3", true);

// (2) From an arbitrary URL serving the editor's JSON.
const ui3 = await AdvancedDynamicTexture.ParseFromFileAsync("./assets/menu.json", true);
await ui.parseFromURLAsync("./assets/menu.json", true);

// (3) From an already-parsed object (e.g. inline import).
ui.parseSerializedObject(serializedObject, /*scaleToSize*/ true);
```

API:

```ts
public static ParseFromSnippetAsync(
    snippetId: string,
    scaleToSize?: boolean,
    appendToAdt?: AdvancedDynamicTexture,
    urlRewriter?: (url: string) => string
): Promise<AdvancedDynamicTexture>;                          // :1486

public async parseFromSnippetAsync(
    snippetId: string,
    scaleToSize?: boolean,
    urlRewriter?: (url: string) => string
): Promise<AdvancedDynamicTexture>;                          // :1509

public static ParseFromFileAsync(url, scaleToSize?, appendToAdt?, urlRewriter?); // :1521
public async parseFromURLAsync(url, scaleToSize?, urlRewriter?);                  // :1540

public parseSerializedObject(serializedObject, scaleToSize?, urlRewriter?);       // :1426
public serializeContent(): any;                                                   // :1407
```

`urlRewriter` is handy when image URLs in the snippet point to assets you host elsewhere:

```ts
await ui.parseFromSnippetAsync("#9MUNQX#3", true, (url) => url.replace("/old/", "/cdn/"));
```

After loading, find controls the same way as code-built UIs:

```ts
const playBtn = ui.getControlByName("playButton") as Button;
playBtn.onPointerClickObservable.add(() => startGame());
```

## Other useful properties

| Property | Where | Description |
|---|---|---|
| `background: string` | `:211` | Solid color drawn before the root container. |
| `premulAlpha: boolean` | `:157` | Treat colors as premultiplied. |
| `useInvalidateRectOptimization` | (search source) | Dirty-rect redraw; turn off if you use `clipChildren = false`. |
| `checkPointerEveryFrame` | `:427` | Force a pick each scene render (needed for moving meshes that have linked controls). |
| `skipBlockEvents` | `:419` | A `PointerEventTypes` bitmask that bypasses pointer-blocker behaviour. |
| `disablePicking` | `:173` | Globally disables interaction. |
| `usePointerTapForClickEvent` | `:178` | Use `POINTERTAP` (touch) instead of `POINTERUP` for click. |
| `renderScale` | `:200` | Multiplies the underlying texture size. |
| `applyYInversionOnUpdate` | `:162` | Match Y flipping with the dynamic texture. |
