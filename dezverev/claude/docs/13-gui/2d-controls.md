# 2D controls

Every 2D control extends `Control`. Containers extend `Container` (which itself extends `Control`). This file documents:

1. The `Control` base class — sizing, alignment, transforms, font, shadow, events.
2. The non-input visual controls — `Rectangle`, `Ellipse`, `Line`, `MultiLine`, `TextBlock`, `Image`, `DisplayGrid`.

Input/clickable controls are documented in `2d-input-controls.md`; container/layout controls in `2d-layout-containers.md`.

## `Control` base class

`packages/dev/gui/src/2D/controls/control.ts:35`

```ts
export class Control implements IAnimatable, IFocusableControl {
    public static AllowAlphaInheritance: boolean;
    public uniqueId: number;
    public parent: Nullable<Container>;
    public metadata: any;
    public isHitTestVisible: boolean;     // :177
    public isPointerBlocker: boolean;     // :186 (true for Button, Checkbox, Slider, ...)
    public isFocusInvisible: boolean;     // :189
    public clipChildren: boolean;         // :196 (only matters on containers)
    public clipContent: boolean;          // :210
    public useBitmapCache: boolean;       // :223
    public hoverCursor: string;           // :296 e.g. "pointer"
    public tabIndex: number;              // :1334
}
```

### Sizing: width / height / pixels / percents

```ts
// Stringly-typed value+unit
public get width(): string | number;      public set width(value: string | number);   // :658
public get height(): string | number;     public set height(value: string | number);  // :694
// Always-pixel accessors
public get widthInPixels(): number;       public set widthInPixels(value: number);    // :678
public get heightInPixels(): number;      public set heightInPixels(value: number);   // :715
```

`width = "200px"` → 200 pixels at 1x ideal scale. `width = "50%"` or `width = 0.5` → 50% of the parent measure. Internally these are stored as `ValueAndUnit` (`packages/dev/gui/src/2D/valueAndUnit.ts:7`):

```ts
export class ValueAndUnit {
    public static UNITMODE_PERCENTAGE: number;  // 0
    public static UNITMODE_PIXEL: number;       // 1
    public get isPercentage(): boolean;
    public get isPixel(): boolean;
    public get value(): number;
    public get unit(): number;
    public getValueInPixel(host: AdvancedDynamicTexture, refValue: number): number;
    public fromString(source: string | number): boolean;
    public toString(host: AdvancedDynamicTexture, decimals?: number): string;
}
```

`fixedRatio` (`control.ts:631`) locks one dimension to a multiple of the other. With `fixedRatioMasterIsWidth = true` (default), setting `width` re-derives `height`.

### Positioning: top / left

```ts
public get left(): string | number;    public set left(value: string | number);   // :1107
public get top(): string | number;     public set top(value: string | number);    // :1137
public get leftInPixels(): number;     public get topInPixels(): number;
```

`top` and `left` are offsets **from the position implied by `verticalAlignment`/`horizontalAlignment`**. So a centered control with `left = "20px"` ends up 20 px right of center.

### Padding

```ts
public get paddingLeft|paddingRight|paddingTop|paddingBottom(): string | number; // :951, :990, :1029, :1068
public setPadding(top, right?, bottom?, left?): void;       // :1601
public setPaddingInPixels(top, right?, bottom?, left?): void;
public descendantsOnlyPadding: boolean;
```

CSS-style shorthand: `control.setPadding("10px", "20px")` → top/bottom 10, left/right 20.

### Alignment

```ts
public horizontalAlignment: number;    // Control.HORIZONTAL_ALIGNMENT_*
public verticalAlignment: number;      // Control.VERTICAL_ALIGNMENT_*
```

Constants (`control.ts:2780-2786, static getters at :2788+`):

| Constant | Value |
|---|---|
| `Control.HORIZONTAL_ALIGNMENT_LEFT` | 0 |
| `Control.HORIZONTAL_ALIGNMENT_RIGHT` | 1 |
| `Control.HORIZONTAL_ALIGNMENT_CENTER` | 2 (default) |
| `Control.VERTICAL_ALIGNMENT_TOP` | 0 |
| `Control.VERTICAL_ALIGNMENT_BOTTOM` | 1 |
| `Control.VERTICAL_ALIGNMENT_CENTER` | 2 (default) |

### Transform: rotation, scale, transformCenter

```ts
public get rotation(): number;          public set rotation(v: number);         // radians, :528
public get scaleX|scaleY(): number;     public set scaleX|scaleY(v: number);    // :492, :510
public get transformCenterX(): number;  public set transformCenterX(v: number); // 0..1, :564
public get transformCenterY(): number;  public set transformCenterY(v: number); // 0..1, :546
```

`transformCenterX/Y = 0.5` (default) rotates around the control's own center. `0,0` rotates around the top-left corner.

### Visibility / hit-test

```ts
public get isVisible(): boolean;      public set isVisible(v: boolean);  // :901
public get isEnabled(): boolean;      public set isEnabled(v: boolean);  // :1234
public get alpha(): number;           public set alpha(v: number);       // :421
public get zIndex(): number;          public set zIndex(v: number);      // :868
public notRenderable: boolean;
public isHitTestVisible: boolean;
public isPointerBlocker: boolean;
public isReadOnly: boolean;
```

Disabling fires `onEnabledStateChangedObservable` (`:131`) and triggers `pointerOut` on any pointer currently over the control or its descendants.

### Color, font, gradient

```ts
public get color(): string;           public set color(v: string);             // :838  (foreground)
public get fontFamily(): string;      public set fontFamily(v: string);        // :728
public get fontSize(): string|number; public set fontSize(v: string|number);   // :821
public get fontSizeInPixels(): number;
public get fontWeight(): string;      public set fontWeight(v: string);        // :756
public get fontStyle(): string;       public set fontStyle(v: string);
public style: Nullable<Style>;        // shared style object
public gradient: Nullable<BaseGradient>;
```

`Style` (`packages/dev/gui/src/2D/style.ts`) lets multiple controls share font settings; any property assigned on the control overrides the style.

### Shadow

```ts
public get shadowOffsetX|shadowOffsetY(): number;   // :230, :246
public get shadowBlur(): number;                    // :263
public get shadowColor(): string;                   // :281
```

### Pointer events (per-control)

```ts
public onPointerMoveObservable: Observable<Vector2>;          // :345
public onPointerOutObservable: Observable<Control>;           // :350
public onPointerDownObservable: Observable<Vector2WithInfo>;  // :355
public onPointerUpObservable: Observable<Vector2WithInfo>;    // :360
public onPointerClickObservable: Observable<Vector2WithInfo>; // :365
public onPointerEnterObservable: Observable<Control>;         // :375
public onEnterPressedObservable: Observable<Control>;         // :370 (Enter key)
public onWheelObservable: Observable<Vector2>;                // :341
public onDirtyObservable: Observable<Control>;                // :380
public onBeforeDrawObservable: Observable<Control>;           // :385
public onAfterDrawObservable: Observable<Control>;            // :390
public onDisposeObservable: Observable<Control>;              // :395
public onIsVisibleChangedObservable: Observable<boolean>;     // :400
public onAccessibilityTagChangedObservable;                   // :336
```

### Linking to a 3D mesh (floating labels)

```ts
public linkWithMesh(mesh: Nullable<TransformNode>): void;   // :1568
public get linkedMesh(): Nullable<TransformNode>;           // :924
public get linkOffsetX|linkOffsetY(): string | number;      // :1167, :1197
public get linkOffsetXInPixels|YInPixels(): number;         // :1181, :1211
public moveToVector3(position: Vector3, scene: Scene): void; // :1518
```

When linked, the ADT projects the mesh world position to screen each frame and re-positions the control with `linkOffsetX`/`linkOffsetY` added. The control **must** be added to the root container directly (the implementation enforces this).

```ts
// "Floating label that follows a torus":
const torus = MeshBuilder.CreateTorus("t", { thickness: 0.2 }, scene);

const ui = AdvancedDynamicTexture.CreateFullscreenUI("ui");
const label = new TextBlock();
label.text = "torus";
label.color = "white";
label.fontSize = 22;
label.resizeToFit = true;
ui.addControl(label);
label.linkWithMesh(torus);
label.linkOffsetY = -90;     // 90 px above the torus on screen
```

### Statics

```ts
public static AllowAlphaInheritance: boolean;
public static parseFromSnippet... // see AdvancedDynamicTexture-level helpers
```

---

## `Rectangle`

`packages/dev/gui/src/2D/controls/rectangle.ts`

```ts
export class Rectangle extends Container {
    public get thickness(): number;        public set thickness(v: number);
    public get cornerRadius(): number;     public set cornerRadius(v: number);     // sets all 4
    public get cornerRadiusX|Y|Z|W(): number;  // individual corners (TL, TR, BR, BL)
    constructor(name?: string);
}
```

Acts as both a styled box and a container.

```ts
const rect = new Rectangle("dialog");
rect.width = "400px";
rect.height = "200px";
rect.cornerRadius = 20;
rect.thickness = 2;
rect.color = "white";        // border color
rect.background = "#1B1B1Baa";
ui.addControl(rect);
```

## `Ellipse`

`packages/dev/gui/src/2D/controls/ellipse.ts`

```ts
export class Ellipse extends Container {
    public get thickness(): number; public set thickness(v: number);
    constructor(name?: string);
}
```

Same idea as `Rectangle` but renders as an ellipse, with hit-test confined to the ellipse shape.

## `TextBlock`

`packages/dev/gui/src/2D/controls/textBlock.ts`

```ts
export class TextBlock extends Control {
    public onTextChangedObservable: Observable<TextBlock>;             // :64
    public onLinesReadyObservable: Observable<TextBlock>;              // :69
    public get text(): string;              public set text(v: string);            // :145
    public get textWrapping(): TextWrapping|boolean;                                // :126
    public get textHorizontalAlignment(): number;                                   // :166
    public get textVerticalAlignment(): number;                                     // :186
    public get resizeToFit(): boolean;                                              // :100
    public get lineSpacing(): string|number;                                        // :215
    public get outlineWidth|outlineColor;                                           // :223, :296
    public get underline|lineThrough;                                               // :242, :261
    public get wordDivider: string;                                                 // :315
    public lines: any[];                                                            // :91
    public wordSplittingFunction: Nullable<(line: string) => string[]>;             // :74
    public computeExpectedHeight(): number;
    constructor(name?: string, text?: string);
}
```

`TextWrapping` enum (in same file): `Clip`, `WordWrap`, `Ellipsis`.

```ts
const t = new TextBlock("hint", "Press [E] to interact");
t.color = "white";
t.fontSize = 28;
t.fontFamily = "system-ui";
t.textWrapping = TextWrapping.WordWrap;
t.outlineColor = "black";
t.outlineWidth = 4;
t.resizeToFit = true;
t.textHorizontalAlignment = Control.HORIZONTAL_ALIGNMENT_LEFT;
ui.addControl(t);
```

## `Image`

`packages/dev/gui/src/2D/controls/image.ts`

```ts
export class Image extends Control {
    public static readonly STRETCH_NONE = 0;     // :1098
    public static readonly STRETCH_FILL = 1;     // :1100
    public static readonly STRETCH_UNIFORM = 2;  // :1102
    public static readonly STRETCH_EXTEND = 3;   // :1104
    public static readonly STRETCH_NINE_PATCH = 4; // :1106

    public onImageLoadedObservable: Observable<Image>;  // :64
    public get source(): Nullable<string>;          public set source(v: Nullable<string>);
    public get stretch(): number;                    public set stretch(v: number);   // :316
    public get autoScale(): boolean;                 public set autoScale(v: boolean); // :298
    public get isLoaded(): boolean;                                                    // :80
    public get detectPointerOnOpaqueOnly(): boolean; public set ...                    // :93
    // 9-patch
    public get sliceLeft|sliceRight|sliceTop|sliceBottom(): number;                    // :109, :127, :145, :163
    public get populateNinePatchSlicesFromImage(): boolean;                            // :267
    // Atlas sub-rect
    public get sourceLeft|sourceTop|sourceWidth|sourceHeight(): number;                // :181, :199, :217, :235
    public get imageWidth|imageHeight(): number;
    public get isSVG(): boolean;
    public alt?: string;
    constructor(name?: string, url?: Nullable<string>);
}
```

```ts
const icon = new Image("avatar", "assets/avatar.png");
icon.width = "64px";
icon.height = "64px";
icon.stretch = Image.STRETCH_UNIFORM;
ui.addControl(icon);
icon.onImageLoadedObservable.addOnce(() => icon.autoScale = true);
```

Nine-patch:

```ts
const frame = new Image("frame", "assets/frame.png");
frame.populateNinePatchSlicesFromImage = false;
frame.sliceLeft = 20; frame.sliceRight = 220;
frame.sliceTop = 20;  frame.sliceBottom = 100;
frame.stretch = Image.STRETCH_NINE_PATCH;
```

## `Line`

`packages/dev/gui/src/2D/controls/line.ts`

```ts
export class Line extends Control {
    public get x1|y1|x2|y2(): string|number; public set ...        // :70, :86, :102, :118
    public get lineWidth(): number;          public set ...        // :134
    public get dash(): number[];             public set ...        // :31
    public get connectedControl(): Control;  public set ...        // :45
    public moveToVector3(position, scene, end?: boolean): void;    // :234
    constructor(name?: string);
}
```

```ts
const line = new Line();
line.x1 = 100; line.y1 = 100;
line.x2 = 400; line.y2 = 300;
line.lineWidth = 2;
line.color = "red";
line.dash = [5, 10];
ui.addControl(line);

// Or anchor an end to a 3D position:
line.moveToVector3(targetMesh.position, scene, /*end*/ true);
```

`connectedControl` makes the line follow another control as its endpoint — used for callout labels.

## `MultiLine`

`packages/dev/gui/src/2D/controls/multiLine.ts`

```ts
export class MultiLine extends Control {
    public get dash(): number[];           public set ...
    public get lineWidth(): number;
    public add(...items: (AbstractMesh|Control|{x: string|number; y: string|number})[]): MultiLinePoint[];
    public push(item?): MultiLinePoint;
    public getAt(index: number): MultiLinePoint;
    public remove(value: number|MultiLinePoint): void;
    public reset(): void;
    public resetLinks(): void;
    public onPointUpdate: () => void;
    constructor(name?: string);
}
```

A poly-line whose vertices are mixed mesh positions, control anchors, and absolute points.

```ts
const ml = new MultiLine();
ml.color = "yellow"; ml.lineWidth = 3;
ml.add(meshA, meshB, { x: "20%", y: "80%" }, label);
ui.addControl(ml);
```

## `DisplayGrid`

`packages/dev/gui/src/2D/controls/displayGrid.ts`

A purely visual grid (graph paper). Not to be confused with `Grid` (layout container).

```ts
export class DisplayGrid extends Control {
    public get displayMinorLines(): boolean;
    public get displayMajorLines(): boolean;
    public get cellWidth|cellHeight(): number;
    public get minorLineTickness|majorLineTickness(): number;
    public get minorLineColor|majorLineColor(): string;
    public get majorLineFrequency(): number;
    public get background(): string;
    constructor(name?: string);
}
```

```ts
const dg = new DisplayGrid("grid");
dg.width = "100%"; dg.height = "100%";
dg.cellWidth = 40; dg.cellHeight = 40;
dg.minorLineColor = "#333"; dg.majorLineColor = "#888";
dg.majorLineFrequency = 5;
ui.addControl(dg);
```

## `FocusableButton`

`packages/dev/gui/src/2D/controls/focusableButton.ts:14` — extends `Button` and implements `IFocusableControl` so it can receive keyboard input via tab navigation. Use it for keyboard-driven UIs (e.g. controller-only menus). API is identical to `Button` with `onFocusObservable` / `onBlurObservable` from `Control`.

```ts
import { FocusableButton } from "@babylonjs/gui";

const f = FocusableButton.CreateSimpleButton("ok", "OK") as FocusableButton; // factory inherits
// keyboard
f.onKeyboardEventProcessedObservable.add((e) => {
    if (e.key === "Enter") doThing();
});
f.tabIndex = 1;
```

## Common patterns

Center a control, then nudge:

```ts
control.horizontalAlignment = Control.HORIZONTAL_ALIGNMENT_CENTER;
control.verticalAlignment = Control.VERTICAL_ALIGNMENT_TOP;
control.top = "20px";
```

Stretch to fill parent:

```ts
control.width = "100%";
control.height = "100%";
```

Rotate around the corner:

```ts
control.transformCenterX = 0;
control.transformCenterY = 0;
control.rotation = Math.PI / 4;
```

Animate alpha with the engine's `Animation` system (controls implement `IAnimatable`):

```ts
control.animations = [Animation.CreateAndStartAnimation(
    "fadein", control, "alpha", 60, 30, 0, 1, 0)!];
```
