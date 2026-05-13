# Dynamic Texture

A `DynamicTexture` is a Texture backed by a **2D canvas** that you can draw on with the regular HTML5 Canvas2D API (`fillRect`, `drawImage`, `fillText`, gradients, paths...). After drawing, call `update()` to upload the canvas pixels to the GPU.

Source: `packages/dev/core/src/Materials/Textures/dynamicTexture.ts:27`.

---

## Class API

```ts
class DynamicTexture extends Texture {
    constructor(name: string,
                canvasOrSize: ICanvas | { width: number; height: number } | number,
                options?: IDynamicTextureOptions);
    // Legacy positional signature also supported:
    constructor(name: string,
                options: ICanvas | { width: number; height: number } | number,
                scene?: Nullable<Scene>,
                generateMipMaps?: boolean,
                samplingMode?: number,
                format?: number,
                invertY?: boolean);

    public canRescale: boolean;                   // always true
    public override scale(ratio: number): void;   // resizes the backing canvas
    public scaleTo(width: number, height: number): void;
    public getContext(): ICanvasRenderingContext; // 2D context
    public clear(clearColor?: string): void;      // clearRect over full size
    public update(invertY?: boolean,
                  premulAlpha?: boolean,
                  allowGPUOptimization?: boolean): void;
    public drawText(text: string,
                    x: number | null | undefined,
                    y: number | null | undefined,
                    font: string,
                    color: string | null,
                    fillColor: string | null,
                    invertY?: boolean,
                    update?: boolean): void;
    public override clone(): DynamicTexture;
    public override dispose(): void;
}

interface IDynamicTextureOptions extends ITextureCreationOptions {
    width?: number;
    height?: number;
    scene?: Nullable<Scene>;
}
```

Wrapping defaults to `CLAMP_ADDRESSMODE` for both U and V (`dynamicTexture.ts:89-90`).

---

## Construction patterns

### From a size

```ts
const dt = new BABYLON.DynamicTexture("hud", { width: 512, height: 256 }, {
    scene,
    generateMipMaps: false,
    samplingMode: BABYLON.Texture.TRILINEAR_SAMPLINGMODE,
});
```

If you pass a plain number, both width and height take that value. The backing canvas is allocated by `engine.createCanvas(1, 1)` then resized internally (`dynamicTexture.ts:104`).

### From an existing canvas

```ts
const myCanvas = document.createElement("canvas");
myCanvas.width = 1024; myCanvas.height = 1024;
// ... draw on myCanvas via your own pipeline ...

const dt = new BABYLON.DynamicTexture("ext", myCanvas, { scene });
// internally _ownCanvas = false, so dispose() will NOT remove this canvas
```

`_ownCanvas` is `true` when DynamicTexture allocated the canvas itself, `false` when you provided one (`dynamicTexture.ts:101`). `dispose()` only removes the DOM canvas if owned (`dynamicTexture.ts:268`).

---

## The 2D context

```ts
const ctx = dt.getContext();    // ICanvasRenderingContext (subset of CanvasRenderingContext2D)
ctx.fillStyle = "rgb(20,30,40)";
ctx.fillRect(0, 0, 512, 256);

ctx.strokeStyle = "#ffd";
ctx.lineWidth = 4;
ctx.beginPath();
ctx.moveTo(20, 20);
ctx.lineTo(492, 236);
ctx.stroke();

ctx.fillStyle = "white";
ctx.font = "bold 32px sans-serif";
ctx.fillText("HP: 42", 24, 64);

dt.update();
```

The `ICanvas`/`ICanvasRenderingContext` abstraction (`Engines/ICanvas.ts`) lets `DynamicTexture` work in headless test environments and with WebGPU's offscreen canvas. In the browser, `getContext("2d")` returns a real `CanvasRenderingContext2D`.

---

## `update(invertY, premulAlpha, allowGPUOptimization)`

`dynamicTexture.ts:203` — uploads canvas pixels to the InternalTexture:

```ts
public update(invertY?: boolean, premulAlpha = false, allowGPUOptimization = false): void {
    if (!this._texture) return;
    this._getEngine()!.updateDynamicTexture(
        this._texture, this._canvas,
        invertY === undefined ? true : invertY,
        premulAlpha, this._format || undefined,
        undefined, allowGPUOptimization
    );
}
```

`invertY` defaults to `true` so that `y=0` is at the top of the canvas (matches CSS / HTML). `premulAlpha=true` is for textures used in UIs where the alpha channel encodes pre-multiplied colors. `allowGPUOptimization=true` enables specific GPU paths (only honored if `engine.getCaps().allowGPUOptimizationsForGUI` is true — used by Babylon GUI).

Call `update()` **after every batch of canvas draw operations**; it is the only thing that pushes pixels to the GPU. Doing it inside a tight loop is expensive (full texture upload) — coalesce updates per frame.

---

## `drawText` convenience

`dynamicTexture.ts:231`. Centers the text horizontally if `x === null`, and at vertical-midpoint if `y === null`:

```ts
const dt = new BABYLON.DynamicTexture("label", { width: 1024, height: 256 }, { scene });
dt.hasAlpha = true;
dt.drawText(
    "Score: 9999",
    /*x*/ null,                  // null = horizontally centered
    /*y*/ 180,
    /*font*/ "bold 96px Arial",
    /*color*/ "white",
    /*fillColor*/ "transparent", // canvas fillRect color; pass null to skip and overlay
    /*invertY*/ true,
    /*update*/ true              // calls update() at the end
);

const billboard = BABYLON.MeshBuilder.CreatePlane("label", { width: 4, height: 1 }, scene);
const mat = new BABYLON.StandardMaterial("labelMat", scene);
mat.diffuseTexture = dt;
mat.diffuseTexture.hasAlpha = true;
mat.useAlphaFromDiffuseTexture = true;
mat.emissiveColor = BABYLON.Color3.White();
mat.disableLighting = true;
billboard.material = mat;
```

Pass `fillColor: null` to keep the existing canvas content (overlay text on a previously drawn image).

For multi-line text, you must implement wrapping yourself by calling `ctx.fillText` line-by-line and adjusting Y. The built-in `drawText` is single-line only.

---

## `clear(clearColor?)`

`dynamicTexture.ts:189`. Fills the entire canvas with `clearColor` (string CSS color), then `clearRect`s the whole thing — useful as a quick reset between frames. Does **not** call `update()` — you still need to push to GPU.

---

## `scale(ratio)` / `scaleTo(width, height)`

`dynamicTexture.ts:154`. Resizes the canvas and **recreates** the InternalTexture (`_recreate` at `:141`). Any prior pixel data is lost — redraw before calling `update()`.

```ts
dt.scale(2);             // 2× width and height
dt.scaleTo(2048, 512);   // exact dimensions
```

Cost: a full GPU texture re-allocation, so don't do this every frame.

---

## `hasAlpha`

Inherited from `BaseTexture`. Set to `true` when your canvas drawings include transparency:

```ts
dt.hasAlpha = true;        // marks the texture for transparent rendering; re-dirties materials
material.diffuseTexture = dt;
material.useAlphaFromDiffuseTexture = true;   // tells StandardMaterial to honor alpha channel
```

For a fully transparent DynamicTexture you typically do:
```ts
ctx.clearRect(0, 0, w, h);   // canvas pixels are fully transparent
// draw partial content...
dt.update();
dt.hasAlpha = true;
```

---

## Common patterns

### Animated procedural text texture

```ts
const dt = new BABYLON.DynamicTexture("hud", { width: 512, height: 128 }, { scene });
dt.hasAlpha = true;

let frame = 0;
scene.onBeforeRenderObservable.add(() => {
    if (frame++ % 5 !== 0) return;   // throttle to every 5 frames
    dt.clear("transparent");
    dt.drawText(`FPS ${engine.getFps().toFixed(0)}`, 16, 96, "bold 96px monospace", "#0f0", null);
});
```

### Render a chart

```ts
const chart = new BABYLON.DynamicTexture("chart", 1024, { scene });
const ctx = chart.getContext();
ctx.fillStyle = "#222";
ctx.fillRect(0, 0, 1024, 1024);
ctx.strokeStyle = "#0ff";
ctx.lineWidth = 3;
ctx.beginPath();
for (let i = 0; i < data.length; i++) {
    const x = i / data.length * 1024;
    const y = 1024 - data[i] * 1024;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
}
ctx.stroke();
chart.update();
```

### Pixel-perfect read-back for hit testing

DynamicTexture's canvas is a regular DOM canvas (when owned). You can `getImageData(x, y, 1, 1)` for fast CPU-side picking against drawn content without going through `readPixels` on the GPU.

---

## Lifecycle and disposal

```ts
dt.dispose();        // dynamicTexture.ts:268
```

If the canvas was created by the DynamicTexture (`_ownCanvas === true`), it is removed from the DOM. If you supplied your own canvas, it stays in the document and you must clean it up yourself.

`_rebuild()` (`dynamicTexture.ts:329`) is called by the engine on context loss — it just re-runs `update()` so the surviving canvas pixels are re-uploaded.

`canRescale === true` for DynamicTexture — Babylon's scene optimizer (if enabled) is allowed to call `scale()` on it. Disable per-texture with `dt.disableRescaling()` (inherited).

---

Next: `video-texture.md`.
