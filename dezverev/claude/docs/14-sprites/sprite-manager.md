# SpriteManager

Source: `packages/dev/core/src/Sprites/spriteManager.ts:133`.

`SpriteManager` is the standard fixed-grid sprite manager. It owns:

- a spritesheet `Texture`,
- a `SpriteRenderer` (one effect, one VBO, one draw call per render),
- a `sprites: Sprite[]` array (`spriteManager.ts:144`).

## Constructor

```ts
new SpriteManager(
    name: string,
    imgUrl: string,
    capacity: number,
    cellSize: number | { width: number; height: number },
    scene: Scene,
    epsilon: number = 0.01,
    samplingMode: number = Texture.TRILINEAR_SAMPLINGMODE,
    fromPacked: boolean = false,           // leave false — used by SpritePackedManager
    spriteJSON: null | string = null,      // ditto
    options?: SpriteManagerOptions
)
```

Defined at `spriteManager.ts:325`. `cellSize` accepts a number (square cells)
or a `{ width, height }` object. `capacity` is the fixed maximum number of
sprites; the VBO is allocated up front (`spriteManager.ts:350`).

### Minimal example

```ts
const manager = new BABYLON.SpriteManager(
    "treesManager",
    "/textures/palm.png",
    2000,            // capacity
    { width: 512, height: 1024 }, // cellWidth, cellHeight
    scene
);

for (let i = 0; i < 500; i++) {
    const tree = new BABYLON.Sprite("tree", manager);
    tree.position.x = (Math.random() - 0.5) * 100;
    tree.position.z = (Math.random() - 0.5) * 100;
    tree.size = 2;
}
```

## Key properties

| Property | Defined at | Notes |
| --- | --- | --- |
| `cellWidth: number` | `spriteManager.ts:220` | Width (pixels) of one cell in the spritesheet. |
| `cellHeight: number` | `spriteManager.ts:228` | Height of one cell. |
| `capacity: number` (get) | `spriteManager.ts:202` | Max sprite count; from `SpriteRenderer.capacity`. |
| `texture: Texture` | `spriteManager.ts:209` | Setter forces `CLAMP_ADDRESSMODE` on U/V. |
| `blendMode: number` | `spriteManager.ts:256` | One of `Constants.ALPHA_*`. Default `ALPHA_COMBINE`. |
| `fogEnabled: boolean` | `spriteManager.ts:236` | Toggles the `#define FOG` shader path; rebuilds effect. |
| `useLogarithmicDepth: boolean` | `spriteManager.ts:244` | For very large scenes; warns if GPU lacks `fragmentDepthSupported`. |
| `disableDepthWrite: boolean` | `spriteManager.ts:268` | Useful with non-`ALPHA_COMBINE` blend modes / non-alpha textures. |
| `pixelPerfect: boolean` | `spriteManager.ts:282` | Pixel-art mode. Texture must use `TRILINEAR` sampling — the setter forces it. |
| `renderingGroupId: number` | `spriteManager.ts:146` | Default `0`. Sorts sprite rendering across groups. |
| `layerMask: number` | `spriteManager.ts:148` | Default `0x0fffffff`; masked against `camera.layerMask`. |
| `isPickable: boolean` | `spriteManager.ts:150` | Default `false`. Must be `true` for scene pick to consider this manager. |
| `sprites: Sprite[]` | `spriteManager.ts:144` | The live list. Sprite constructor pushes itself; `Sprite.dispose` splices. |
| `metadata: any` | `spriteManager.ts:155` | User-defined slot. |
| `onDisposeObservable` | `spriteManager.ts:163` | Triggered from `dispose()`. |

`blendMode` constants live in `Constants.ts` and include `ALPHA_DISABLE`,
`ALPHA_ADD`, `ALPHA_COMBINE`, `ALPHA_SUBTRACT`, `ALPHA_MULTIPLY`,
`ALPHA_MAXIMIZED`, `ALPHA_ONEONE`, `ALPHA_PREMULTIPLIED`, `ALPHA_INTERPOLATE`,
`ALPHA_SCREENMODE`, etc.

## Rendering

`render()` (`spriteManager.ts:647`) is invoked by the scene component. It:

1. Pulls `engine.getDeltaTime()`.
2. Calls `SpriteRenderer.render(this.sprites, dt, view, projection)`.
3. For packed managers, passes a `_customUpdate` callback that resolves
   `sprite.cellRef` against the atlas (`spriteManager.ts:662`).

The renderer animates each sprite (`sprite._animate(deltaTime)` in
`spriteRenderer.ts:355`), packs vertices, and issues one draw — `drawArraysType`
with instancing or `drawElementsType` without.

## Picking

### Per-manager `intersects`
`spriteManager.ts:489`:
```ts
intersects(ray: Ray, camera: Camera, predicate?: (s: Sprite) => boolean, fastCheck?: boolean): Nullable<PickingInfo>
```

- Builds an axis-aligned box in camera space around each sprite's centre
  using `sprite.width / 2`, `sprite.height / 2`.
- If `sprite.angle !== 0`, rotates the ray into the sprite's local frame
  before the AABB test (`spriteManager.ts:517`).
- `predicate` overrides the default `sprite.isPickable` filter.
- `fastCheck` returns the first hit (not the nearest).
- If `sprite.useAlphaForPicking`, reads the spritesheet's pixel alpha at the
  hit point (`_checkTextureAlpha`, `spriteManager.ts:450`). Pixels are read
  lazily into a `Uint8Array` via `texture.readPixels` on first picking.

Returns a `PickingInfo` with `hit`, `pickedSprite`, `distance`, `pickedPoint`,
or `null`.

### `multiIntersects`
`spriteManager.ts:586` — same algorithm but returns every hit, never breaks
early, and never applies the angle correction (it doesn't try to pick the
nearest, only collect).

### Scene-level entry points

Added by `SpriteSceneComponent` (`spriteSceneComponent.ts`):

| Method | File:line | Use |
| --- | --- | --- |
| `scene.pickSprite(x, y, predicate?, fastCheck?, camera?)` | `spriteSceneComponent.ts:215` | Pointer-space pick; returns closest (or first if `fastCheck`). |
| `scene.pickSpriteWithRay(ray, predicate?, fastCheck?, camera?)` | `spriteSceneComponent.ts:230` | Pick using an existing world-space ray. |
| `scene.multiPickSprite(x, y, predicate?, camera?)` | `spriteSceneComponent.ts:252` | All hits. |
| `scene.multiPickSpriteWithRay(ray, predicate?, camera?)` | `spriteSceneComponent.ts:258` | All hits using a custom ray. |
| `scene.setPointerOverSprite(sprite)` / `getPointerOverSprite()` | `spriteSceneComponent.ts:275` / `:290` | Manual hover state. |

`scene._internalPickSprites` (`spriteSceneComponent.ts:140`) iterates every
manager in `scene.spriteManagers`, **skipping any with `isPickable === false`**,
and keeps the nearest hit. Pointer triggers (`OnPickTrigger`,
`OnLeftPickTrigger`, etc.) are dispatched from `_pointerDown` / `_pointerUp`.

### Picking example

```ts
manager.isPickable = true;
mySprite.isPickable = true;
mySprite.useAlphaForPicking = true; // optional, pixel-accurate

scene.onPointerDown = (evt, pickInfo) => {
    const spriteHit = scene.pickSprite(scene.pointerX, scene.pointerY);
    if (spriteHit?.hit) {
        console.log("Picked sprite:", spriteHit.pickedSprite?.name);
    }
};
```

## Serialization

- `serialize(serializeTexture = false)` (`spriteManager.ts:721`) — writes name,
  capacity, cell size, blend mode, fog flag, sprites, optionally texture.
- `SpriteManager.Parse(parsed, scene, rootUrl)` (`spriteManager.ts:761`).
- Snippet loaders: `ParseFromFileAsync` (`:814`), `ParseFromSnippetAsync`
  (`:848`, alias `CreateFromSnippetAsync`).

## Lifecycle

- Constructor auto-registers the `SpriteSceneComponent` if absent
  (`spriteManager.ts:343`) and pushes `this` into `scene.spriteManagers`.
- `dispose()` (`spriteManager.ts:686`) disposes the renderer (which disposes
  the texture), removes from `scene.spriteManagers`, fires `onDisposeObservable`.
- `rebuild()` (`spriteManager.ts:679`) rebuilds GPU buffers after context loss.
