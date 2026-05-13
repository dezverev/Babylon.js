# Sprites

Camera-facing 2D quads rendered from a shared spritesheet. Sprites are cheap,
batched per-manager, and ideal for crowds, particles-with-logic (NPCs, items),
HUD-in-world tags, and 2D tile maps.

The subsystem ships in `packages/dev/core/src/Sprites/`:

| File | Purpose |
| --- | --- |
| `thinSprite.ts` | Engine-agnostic data + animation state |
| `sprite.ts` | Scene-aware `Sprite` (adds Vector3 position, Color4, actions, observables) |
| `spriteRenderer.ts` | Builds the VBO, owns the shader, draws every frame |
| `spriteManager.ts` | Owns one renderer, the texture, the sprite list; handles picking |
| `spritePackedManager.ts` | Subclass that loads a TexturePacker JSON atlas |
| `spriteMap.ts` | Independent tile-map renderer on a plane mesh (different model) |
| `spriteSceneComponent.ts` | Registers picking and pointer dispatch on `Scene` |
| `ISprites.ts` | TexturePacker JSON shapes |

## Three rendering models

There are three distinct rendering paths. Picking the right one matters.

### 1. `SpriteManager` — fixed-cell spritesheet
- File: `packages/dev/core/src/Sprites/spriteManager.ts:133`.
- Texture is divided into a regular grid of `cellWidth x cellHeight` cells.
- Each `Sprite` references a cell by integer `cellIndex` (row-major).
- One draw call per manager (instanced or `drawElements`), `capacity` sprites max.
- Use when: all frames are the same size (character animation strip, tile set,
  particle-like icons).

### 2. `SpritePackedManager` — TexturePacker atlas
- File: `packages/dev/core/src/Sprites/spritePackedManager.ts:10`.
- Same renderer, but cell coordinates come from a JSON atlas of named frames.
- Each `Sprite` references a frame by `cellRef` (filename string) or `cellIndex`
  into the frame array.
- Use when: frames are different sizes or arbitrary regions of a packed atlas.

### 3. `SpriteMap` — shader-driven tile map
- File: `packages/dev/core/src/Sprites/spriteMap.ts:107`.
- Renders a **single plane mesh** with a custom shader that samples the atlas
  per pixel based on tile-map textures. Sprites are not individual objects —
  they are values inside `RawTexture` buffers.
- Supports multiple layers and per-tile animation tables.
- Use when: building a tile-based map (top-down RPG, side-scroller background),
  not for free-moving sprites.

```
                +-----------------------------+
                |          Scene              |
                |  spriteManagers: ISprite[]  |
                +--------+----------+---------+
                         |          |
            +------------+          +-----------------+
            |                                         |
   +--------v---------+                    +----------v---------+
   |  SpriteManager   |                    | SpritePackedManager|
   |  cellWidth/      |                    | (extends           |
   |  cellHeight grid |                    |  SpriteManager,    |
   |                  |                    |  fromPacked=true)  |
   |  sprites: Sprite[] -- many --+        +----------+---------+
   +--------+---------+           |                   |
            |                     |   each Sprite has |
            v                     v                   v
   +------------------+   position, color, angle,  cellIndex |
   |  SpriteRenderer  |   cellRef, invertU/V, animation state
   |  VBO, shaders,   |
   |  blendMode,      |
   |  capacity        |
   +------------------+

   (SpriteMap is a separate path — a plane mesh + custom shader,
    not part of the spriteManagers list.)
```

## Mental model

- A **`Sprite`** is just data: `(position, size, color, angle, cellIndex, cellRef,
  invertU/V, animation state, isVisible, isPickable)`. There is no per-sprite
  GPU resource.
- A **`SpriteManager`** owns the GPU resources: the spritesheet texture, the
  vertex buffer (`capacity * 18` floats, or `16` with instancing), the shader
  effect (in `SpriteRenderer`).
- Every frame, `Scene._renderForCamera` -> `SpriteSceneComponent` -> each
  manager's `render()` (`spriteManager.ts:647`) packs the sprite list into the
  VBO and issues one draw.
- Sprites in the same manager share blend mode, depth settings, fog, layer
  mask, and rendering group. To mix blend modes or depth settings, create
  multiple managers.
- Picking is a CPU operation: `spriteManager.intersects` (line 489) tests an
  AABB in camera space, optionally followed by an alpha-texture test.

## Sub-pages

- [`sprite-manager.md`](./sprite-manager.md) — fixed-grid manager
- [`sprite.md`](./sprite.md) — individual sprite API
- [`sprite-packed-manager.md`](./sprite-packed-manager.md) — JSON atlas manager
- [`sprite-map.md`](./sprite-map.md) — tile-map renderer
- [`sprite-animation.md`](./sprite-animation.md) — cell animation
- [`gotchas.md`](./gotchas.md) — sorting, blend modes, picking, alternatives
