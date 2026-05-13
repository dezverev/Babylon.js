# SpriteMap

Source: `packages/dev/core/src/Sprites/spriteMap.ts:107`.

`SpriteMap` is a **fundamentally different** rendering path from
`SpriteManager`. Instead of one camera-facing quad per sprite, it renders a
**single output plane mesh** whose fragment shader samples an atlas based on
tile-map textures uploaded as `RawTexture`s. The result is a tile-based map
(GameBoy-style background, top-down RPG floor, etc.) with optional layers and
per-tile animation tables — all computed on the GPU.

`SpriteMap` is not registered with `scene.spriteManagers`. It owns its own
mesh, its own `ShaderMaterial`, and is not picked by `scene.pickSprite`.

## Constructor

```ts
new SpriteMap(
    name: string,
    atlasJSON: ISpriteJSONAtlas,
    spriteSheet: Texture,
    options: ISpriteMapOptions,
    scene: Scene
)
```

Defined at `spriteMap.ts:209`. The `atlasJSON` shape comes from
`packages/dev/core/src/Sprites/ISprites.ts:79`:

```ts
interface ISpriteJSONAtlas {
    frames: ISpriteJSONSprite[];
    meta?: object;
}

interface ISpriteJSONSprite {
    filename: string;
    frame:            { x, y, w, h };
    rotated:          boolean;
    trimmed:          boolean;
    spriteSourceSize: { x, y, w, h };
    sourceSize:       { w, h };
}
```

This is **TexturePacker's "JSON-Array"** export — note the array form (not the
keyed form `SpritePackedManager` also accepts).

## Options

```ts
interface ISpriteMapOptions {
    stageSize?: Vector2;          // number of cells in the grid (default 1x1)
    outputSize?: Vector2;         // size of the output plane in world units (default = stageSize)
    outputPosition?: Vector3;     // default 0,0,0
    outputRotation?: Vector3;     // default 0,0,0
    layerCount?: number;          // number of stacked tile layers (default 1)
    maxAnimationFrames?: number;  // animation-table depth per tile (default 0)
    baseTile?: number;            // default tile index for layer 0 (default 0)
    flipU?: boolean;              // flip after framing (default false) — adds #define FLIPU
    colorMultiply?: Vector3;      // global RGB tint (default 1,1,1)
    frameRotationDirection?: SpriteMapFrameRotationDirection; // CW or CCW (CCW default)
}
```

Definitions at `spriteMap.ts:25`.

`SpriteMapFrameRotationDirection` (`spriteMap.ts:17`): `CCW = 0`, `CW = 1`. Used
when the atlas frame's `rotated` flag is true, to decide which way the shader
unrotates it.

## How it works

The constructor (`spriteMap.ts:209`) builds three `RawTexture`s and binds them
as samplers on a custom shader:

| Texture | Built by | Contents |
| --- | --- | --- |
| `frameMap` | `_createFrameBuffer` (`:412`) | Per-frame data: `frame`, `spriteSourceSize`, `sourceSize`, `rotated`, `trimmed`. One column per sprite. |
| `tileMaps[]` | `_createTileBuffer` (`:458`) | One per layer; each cell stores the frame index for that grid position. |
| `animationMap` | `_createTileAnimationBuffer` (`:524`) | Optional per-tile animation table (`toCell, time, speed`). |

The shaders `spriteMap.vertex` / `spriteMap.fragment` are registered via
imports at the top of the file. The fragment shader is patched at construction
to inline a `switch` over `layerCount` (`spriteMap.ts:262`); WebGL 1 (no
`switch`) gets a chain of `if (i == 0) … if (i == 1) …` instead.

`scene.onBeforeRenderObservable` is hooked to advance a uniform `time` every
frame (`spriteMap.ts:343`).

## Basic example

```ts
// Atlas exported from TexturePacker (JSON-Array)
const atlas: BABYLON.ISpriteJSONAtlas = await (await fetch("/maps/tileset.json")).json();
const sheet = new BABYLON.Texture("/maps/tileset.png", scene, true, false,
    BABYLON.Texture.NEAREST_SAMPLINGMODE);

const map = new BABYLON.SpriteMap("ground", atlas, sheet, {
    stageSize: new BABYLON.Vector2(16, 12),      // 16x12 tile grid
    outputSize: new BABYLON.Vector2(16, 12),     // 16x12 world units
    outputPosition: new BABYLON.Vector3(0, 0, 0),
    outputRotation: new BABYLON.Vector3(Math.PI / 2, 0, 0), // lay flat
    layerCount: 2,
    maxAnimationFrames: 4,
    baseTile: 0,
    colorMultiply: new BABYLON.Vector3(1, 1, 1),
    frameRotationDirection: BABYLON.SpriteMapFrameRotationDirection.CCW,
}, scene);
```

## Editing tiles

```ts
// Paint a single tile on layer 0:
map.changeTiles(0, new BABYLON.Vector2(3, 5), 12);   // tile index 12

// Paint a batch:
map.changeTiles(0, [
    new BABYLON.Vector2(0, 0),
    new BABYLON.Vector2(1, 0),
    new BABYLON.Vector2(2, 0),
], 7);
```

`changeTiles(_layer, pos, tile)` (`spriteMap.ts:490`) rewrites the layer's
backing `Float32Array`, recreates the `RawTexture`, and reassigns the sampler.

Look up tile indices by name:

```ts
const idx = map.getTileIdxByName("grass.png");
map.changeTiles(0, new BABYLON.Vector2(0, 0), idx);
```

`getTileIdxByName` (`spriteMap.ts:357`) scans `atlasJSON.frames` for a
`filename` match.

## Animation tables

Per-tile animation is described by a small frame table: at time `time`, the
tile flips to `toCell`, scaled by `speed`.

```ts
// Tile 5 animates through 6, 7, 8 across one full cycle.
map.addAnimationToTile(5, 0, 6, 0.0,  1);
map.addAnimationToTile(5, 1, 7, 0.33, 1);
map.addAnimationToTile(5, 2, 8, 0.66, 1);
```

`addAnimationToTile(cellID, _frame, toCell, time, speed)` (`spriteMap.ts:563`)
writes into the animation-map buffer at offset
`cellID * 4 + spriteCount * 4 * _frame`. `time` is `0..1` of the global cycle.

## Mouse helpers

- `getMousePosition()` (`spriteMap.ts:379`) — `Vector2` UV on the map under the
  pointer (`-1, -1` if no hit). Internally does `scene.pick` filtering for the
  internal output plane.
- `getTileID()` (`spriteMap.ts:367`) — `Vector2` integer tile coordinates
  under the pointer.

## Persistence

- `saveTileMaps()` (`spriteMap.ts:581`) — opens a download of a `.tilemaps`
  text dump (one comma-separated buffer per layer, separated by `\n\r`).
- `loadTileMaps(url)` (`spriteMap.ts:602`) — fetches the same format and
  rebinds each layer.

## Sort / depth / rendering group

`SpriteMap` is just a mesh, so all the standard mesh knobs apply on
`map._output` (private; consider exposing if you need to set
`renderingGroupId`, `layerMask`, or `material.alphaMode`). The default
`ShaderMaterial` declares `needAlphaBlending: true` (`spriteMap.ts:299`).

## Disposal

`map.dispose()` (`spriteMap.ts:624`) disposes the output mesh, material, and
all three `RawTexture`s. The `onBeforeRenderObservable` hook is not removed
explicitly — if you dispose mid-frame, the closure simply becomes a no-op
because the references are nulled.
