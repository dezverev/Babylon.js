# SpritePackedManager

Source: `packages/dev/core/src/Sprites/spritePackedManager.ts:10`.

A thin subclass of `SpriteManager` configured to read a TexturePacker-style
JSON atlas. Every frame can be a different size and live at an arbitrary
location in the spritesheet — no uniform grid is required.

## Constructor

```ts
new SpritePackedManager(
    name: string,
    imgUrl: string,
    capacity: number,
    scene: Scene,
    spriteJSON: string | null = null,
    epsilon: number = 0.01,
    samplingMode: number = Texture.TRILINEAR_SAMPLINGMODE,
    options?: SpriteManagerOptions
)
```

It just calls the parent constructor with `fromPacked = true` and a placeholder
`cellSize = 64` (used only if the JSON load fails):

```ts
super(name, imgUrl, capacity, 64, scene, epsilon, samplingMode, true, spriteJSON, options);
```

## JSON formats accepted

Atlas parsing happens in `SpriteManager._makePacked` (`spriteManager.ts:385`).
Two shapes are supported:

### A. Inline JSON (passed to the constructor)

Either a hash-of-frames or an array of single-key objects:

```json
{
  "frames": {
    "hero-idle-0.png": { "frame": { "x": 0,  "y": 0,  "w": 64, "h": 96 } },
    "hero-idle-1.png": { "frame": { "x": 64, "y": 0,  "w": 64, "h": 96 } },
    "rock.png":        { "frame": { "x": 0,  "y": 96, "w": 32, "h": 32 } }
  }
}
```

```json
{
  "frames": [
    { "hero-idle-0.png": { "frame": { "x": 0,  "y": 0, "w": 64, "h": 96 } } },
    { "hero-idle-1.png": { "frame": { "x": 64, "y": 0, "w": 64, "h": 96 } } }
  ]
}
```

In the array form, the first key of each entry becomes the frame name; this is
the TexturePacker "JSON-Array" export.

### B. Sibling file by filename

If `spriteJSON` is `null`, the manager will fetch a JSON sibling next to the
image, with the same name and a `.json` extension (`spriteManager.ts:421`):

```
/textures/atlas.png       <- imgUrl
/textures/atlas.json      <- auto-fetched
```

## Examples

### Load with an inline JSON string

```ts
const atlasJson = await fetch("/textures/heroes.json").then(r => r.text());
const manager = new BABYLON.SpritePackedManager(
    "heroes",
    "/textures/heroes.png",
    500,        // capacity
    scene,
    atlasJson   // pass the JSON text directly
);

const hero = new BABYLON.Sprite("hero", manager);
hero.cellRef = "hero-idle-0.png"; // reference by frame name
hero.size = 1.5;
```

### Let the manager fetch the sibling JSON

```ts
// /textures/atlas.png  +  /textures/atlas.json
const manager = new BABYLON.SpritePackedManager(
    "things", "/textures/atlas.png", 1000, scene
);

// JSON loads asynchronously. Until ready, render() is a no-op
// (spriteManager.ts:649). Either wait or just create sprites — they
// will appear once parsing finishes.
const rock = new BABYLON.Sprite("rock", manager);
rock.cellRef = "rock.png";
```

## How frame lookup works

After parsing, the manager stores:

- `_cellData` — a hash of `frame name -> { frame: { x, y, w, h } }`
  (`spriteManager.ts:414`).
- `_spriteMap` — an array of frame names, indexed by the order they appeared
  (`spriteManager.ts:412`).

At render time, `_customUpdate` (`spriteManager.ts:662`) is invoked per sprite:

```ts
if (!sprite.cellRef) {
    sprite.cellIndex = 0;
}
if (typeof sprite.cellIndex === "number" && /* integer */) {
    sprite.cellRef = this._spriteMap[sprite.cellIndex];
}
sprite._xOffset = this._cellData[sprite.cellRef].frame.x / baseSize.width;
sprite._yOffset = this._cellData[sprite.cellRef].frame.y / baseSize.height;
sprite._xSize   = this._cellData[sprite.cellRef].frame.w;
sprite._ySize   = this._cellData[sprite.cellRef].frame.h;
```

So you can address frames two ways:

- by **name**: `sprite.cellRef = "rock.png"`,
- by **index** into the parsed frame list: `sprite.cellIndex = 7`.

Animation (`playAnimation(from, to, …)`) still uses numeric indices — it walks
the `_spriteMap` array. This means **the order of frames in your JSON matters**
for animation: design the atlas so animation frames are contiguous.

## Advantages over fixed-grid `SpriteManager`

- Frames of arbitrary size — no padding to the largest frame.
- Tighter atlas packing (most TexturePacker exports already do this).
- Reference frames by readable names rather than magic indices.
- Same single-draw-call render path and same picking code as `SpriteManager`.

## Limitations

- The renderer still draws each sprite as a textured quad sized by
  `sprite.width / height`; the atlas only changes UVs. Non-square or rotated
  atlas frames will look stretched if you don't set the sprite's `width` and
  `height` to match the source ratio. (`SpriteMap` handles trimming/rotation
  natively via its shader.)
- `rotated` / `trimmed` flags in TexturePacker JSON are read by `SpriteMap`
  but are **not** honoured by `SpritePackedManager`.
- Async load: if the JSON parse fails, `_fromPacked` is set back to `false`
  and the manager logs an error (`spriteManager.ts:415`); on a sibling-file
  miss the same recovery path runs (`spriteManager.ts:428`).
