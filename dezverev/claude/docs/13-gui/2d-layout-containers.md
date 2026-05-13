# 2D layout containers

The 2D side has five layout containers: the base `Container`, plus `Rectangle`, `Grid`, `StackPanel`, and `ScrollViewer`. All of them extend `Container`.

## `Container`

`packages/dev/gui/src/2D/controls/container.ts:23`

```ts
export class Container extends Control {
    public get children(): Control[];                          // :143
    public get background(): string;                           // :115
    public set background(value: string);                      // :119
    public get backgroundGradient(): Nullable<BaseGradient>;   // :130
    public get adaptWidthToChildren(): boolean;                // :94
    public get adaptHeightToChildren(): boolean;               // :73
    public get renderToIntermediateTexture(): boolean;         // :49
    public delegatePickingToChildren: boolean;                 // :45
    public maxLayoutCycle: number;                             // :69
    public logLayoutCycleErrors: boolean;                      // :63

    public onControlAddedObservable: Observable<Nullable<Control>>;   // :289
    public onControlRemovedObservable: Observable<Nullable<Control>>; // :294

    public addControl(control: Nullable<Control>): Container;  // :223
    public removeControl(control: Control): Container;         // :265
    public clearControls(): Container;                         // :250
    public containsControl(control: Control): boolean;         // :214
    public getChildByName(name: string): Nullable<Control>;    // :183
    public getChildByType(name: string, type: string): Nullable<Control>; // :199
    public isReady(): boolean;
    constructor(name?: string);
}
```

Key points:

- A `Container` has no border or background drawing by default — but it does have `background`. Set it for a solid rectangle, or assign `backgroundGradient` (a `BaseGradient` subclass from `controls/gradient/`).
- `adaptWidthToChildren` / `adaptHeightToChildren` causes layout to size the container to wrap its children. Setting one to `true` automatically forces the dimension to `"100%"` first so the resize pass has freedom.
- `renderToIntermediateTexture = true` enables alpha blending against children (the container draws into an off-screen `DynamicTexture` first). Useful when stacking semi-transparent controls.
- `delegatePickingToChildren = true` makes the container itself transparent to picking unless a child is hit (so the container doesn't block clicks on the canvas behind it when there are gaps).

```ts
const root = new Container("hud");
root.width = "100%"; root.height = "100%";
ui.addControl(root);
root.addControl(scoreText);
root.addControl(timerText);
```

## `Rectangle` (as container)

Detailed under `2d-controls.md`, but mentioned here because it's the most common visible container. Use `Rectangle` when you want background + border + rounded corners; use plain `Container` when you don't.

```ts
const panel = new Rectangle("modal");
panel.cornerRadius = 12;
panel.thickness = 2;
panel.background = "#222";
panel.color = "white";
panel.width = 0.5;     // 50%
panel.height = 0.4;
ui.addControl(panel);
panel.addControl(title);
panel.addControl(message);
```

## `Grid`

`packages/dev/gui/src/2D/controls/grid.ts`

```ts
export class Grid extends Container {
    public get columnCount(): number;                           // :63
    public get rowCount(): number;                              // :70
    public get cells(): { [key: string]: Container };           // :80
    public getRowDefinition(index: number): Nullable<ValueAndUnit>;    // :89
    public getColumnDefinition(index: number): Nullable<ValueAndUnit>; // :102
    public addRowDefinition(height: number, isPixel?: boolean): Grid;       // :116
    public addColumnDefinition(width: number, isPixel?: boolean): Grid;     // :130
    public setRowDefinition(index, height, isPixel?: boolean): Grid;        // :145
    public setColumnDefinition(index, width, isPixel?: boolean): Grid;      // :171
    public removeColumnDefinition(index: number): Grid;                     // :252
    public removeRowDefinition(index: number): Grid;                        // :287
    public getChildrenAt(row: number, column: number): Nullable<Control[]>; // :196
    public getChildCellInfo(child: Control): string;                        // :211
    public addControl(control, row?: number, column?: number): Grid;
    constructor(name?: string);
}
```

Row/column "weights":

- `addColumnDefinition(0.25)` → 25% of the grid width.
- `addColumnDefinition(80, true)` → 80 fixed pixels.
- Mix freely. Weights are normalized against the remaining width after fixed columns are subtracted.

```ts
const grid = new Grid("settings");
grid.background = "#10101080";
grid.width = "500px";
grid.height = "300px";
grid.addRowDefinition(0.2);          // 20% header
grid.addRowDefinition(0.6);          // 60% body
grid.addRowDefinition(40, true);     // 40 px footer
grid.addColumnDefinition(120, true);
grid.addColumnDefinition(0.7);

grid.addControl(titleText, 0, 0);    // row 0, col 0
grid.addControl(titleText2, 0, 1);
grid.addControl(bodyPanel, 1, 0);
grid.addControl(saveBtn, 2, 1);
ui.addControl(grid);
```

A child can span multiple cells by adding it to several cells (each cell is just a `Container` and the same control can be referenced) or by sizing the child to overflow — but the safest, lossless pattern is **one cell per control**.

## `StackPanel`

`packages/dev/gui/src/2D/controls/stackPanel.ts`

```ts
export class StackPanel extends Container {
    public get isVertical(): boolean;     public set isVertical(v: boolean);    // :28
    public get spacing(): number;         public set spacing(v: number);        // :45
    public ignoreLayoutWarnings: boolean;                                       // :24
    constructor(name?: string);
}
```

`isVertical = true` (default): children flow top-to-bottom; the panel's height auto-fits. `isVertical = false`: children flow left-to-right and width auto-fits. Children should typically have only one dimension set — the panel will warn unless `ignoreLayoutWarnings = true`.

```ts
const sp = new StackPanel("toolbar");
sp.isVertical = false;
sp.spacing = 8;
sp.height = "50px";
sp.adaptWidthToChildren = true;
[btnNew, btnOpen, btnSave].forEach((b) => {
    b.width = "120px";
    b.height = "40px";
    sp.addControl(b);
});
ui.addControl(sp);
```

Notes:

- `spacing` is in **pixels at ideal scale** (multiplied by `host.idealRatio`).
- For a horizontal panel children should set `width`, not `height`. The panel sets the other dimension itself.

## `ScrollViewer`

`packages/dev/gui/src/2D/controls/scrollViewers/scrollViewer.ts`

```ts
export class ScrollViewer extends Rectangle {
    public get horizontalBar(): ScrollBar | ImageScrollBar;     // :55
    public get verticalBar():   ScrollBar | ImageScrollBar;     // :62
    public addControl(control: Nullable<Control>): Container;   // :71
    public removeControl(control: Control): Container;          // :86
    public get freezeControls(): boolean;                       // :107  bake on first layout
    public setBucketSizes(width: number, height: number): void; // :136
    public get forceHorizontalBar|forceVerticalBar: boolean;    // :146, :159
    public get wheelPrecision(): number;                        // :280
    public get scrollBackground(): string;                      // :302
    public get barColor(): string;                              // :316
    public get barSize(): number;                               // :379
    public get thumbLength(): number;                           // :400
    public get thumbHeight(): number;                           // :423
    public get barBackground(): string;                         // :512
    // Image-based variant
    public get thumbImage|horizontalThumbImage|verticalThumbImage: Image;
    public get barImage|horizontalBarImage|verticalBarImage: Image;
    public get barImageHeight|horizontalBarImageHeight|verticalBarImageHeight: number;
    public resetWindow(): void;                                 // :242
    constructor(name?: string, isImageBased?: boolean);
}
```

A scroll container with two scrollbars and a `Container` window (`ScrollViewerWindow`).

```ts
const sv = new ScrollViewer("log");
sv.width = "400px"; sv.height = "300px";
sv.thickness = 1;
sv.barColor = "#888";
sv.barSize = 16;
sv.wheelPrecision = 0.05;
sv.background = "black";
ui.addControl(sv);

const stack = new StackPanel("logLines");
stack.adaptHeightToChildren = true;
sv.addControl(stack);
for (let i = 0; i < 100; i++) {
    const t = new TextBlock("ln" + i, `Line #${i}`);
    t.color = "white"; t.fontSize = 16; t.height = "20px";
    stack.addControl(t);
}
```

Performance tip: for very large static lists set `sv.freezeControls = true` after populating to bake an internal raster — subsequent scrolling is far cheaper. Call `setBucketSizes(w, h)` first to choose the bucket granularity.

## `DisplayGrid`

`DisplayGrid` is **not** a layout container — it's a visual control that draws graph paper. See `2d-controls.md`. Mentioned here only because the name is similar to `Grid`.

## Layout cycles

When a container's layout depends on its children (e.g. `adaptHeightToChildren`) and a child's layout depends on the parent (`height = "50%"`), Babylon allows up to `maxLayoutCycle` (default 3, `container.ts:69`) re-passes per frame. Set `logLayoutCycleErrors = true` when designing layouts to surface cycle warnings.

## Hierarchy & ordering

- `addControl` appends to the children array. Children later in the array are drawn on top.
- `zIndex` (`control.ts:868`) overrides ordering — higher draws on top. The container will re-sort whenever a child's `zIndex` changes.
- `_reOrderControl(control)` (`container.ts:299`) re-inserts a control to apply new `zIndex` rules.

## Removing all children

```ts
const old = panel.children.slice();
old.forEach((c) => panel.removeControl(c));
// or
panel.clearControls();
```
