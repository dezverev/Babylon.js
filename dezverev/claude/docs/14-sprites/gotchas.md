# Sprites: gotchas

## Sorting and transparency

Sprites are rendered by `SpriteRenderer.render` (`packages/dev/core/src/Sprites/spriteRenderer.ts:317`) in the order they appear in
`manager.sprites`. There is **no per-sprite depth sort within a manager** — you
get whatever the array order produces. For correct transparency overlaps:

- Keep the sprites in back-to-front order yourself, or
- Split into multiple managers and use `renderingGroupId` to order groups.

`renderingGroupId` (`spriteManager.ts:146`, default `0`) is the same primitive
the rest of Babylon uses to order draws: lower id renders first. Combine it
with `layerMask` (`spriteManager.ts:148`, default `0x0fffffff`) to hide entire
managers from specific cameras (the camera's `layerMask` is bitwise-AND'd).

## Depth-write trick

The renderer does **two** draws per frame when `disableDepthWrite === false`
(`spriteRenderer.ts:411`):

1. First, an alpha-test depth-only pre-pass (color writes disabled) so that
   opaque parts of sprites land in the depth buffer correctly.
2. Then the colored pass with `setAlphaMode(blendMode)`.

Setting `disableDepthWrite = true` skips the pre-pass. This is the right
choice when:

- Your texture has no usable alpha (e.g. fully opaque tiles), or
- You're using an additive blend mode where the depth pre-pass would carve
  holes you don't want.

## Blend modes

`manager.blendMode` (`spriteManager.ts:256`) takes the standard
`Constants.ALPHA_*` codes from `core/Engines/constants.ts`:

- `ALPHA_DISABLE`
- `ALPHA_COMBINE` (default — standard `src.a * src + (1 - src.a) * dst`)
- `ALPHA_ADD` / `ALPHA_ONEONE`
- `ALPHA_SUBTRACT`
- `ALPHA_MULTIPLY`
- `ALPHA_MAXIMIZED`
- `ALPHA_PREMULTIPLIED`, `ALPHA_PREMULTIPLIED_PORTERDUFF`
- `ALPHA_INTERPOLATE`
- `ALPHA_SCREENMODE`

The mode is set via `engine.setAlphaMode(this.blendMode)` right before draw
(`spriteRenderer.ts:425`). After the draw, `engine.setAlphaMode(ALPHA_DISABLE)`
is restored if `autoResetAlpha` is true (default true,
`spriteRenderer.ts:432`).

To mix blend modes in a scene, **create multiple managers** — there is no
per-sprite blend mode.

## Pickability

Picking requires **both** sides to opt in:

- `manager.isPickable = true` — default is `false` (`spriteManager.ts:150`).
  The scene picker (`scene._internalPickSprites`,
  `spriteSceneComponent.ts:158`) skips managers with `isPickable === false`.
- `sprite.isPickable = true` — default is `false` (`sprite.ts:26`). Used by
  the default predicate inside `intersects` (`spriteManager.ts:511`).

If you pass an explicit `predicate` to `pickSprite` / `intersects`, it
**replaces** the `sprite.isPickable` check (manager-level still applies).

The pointer-routing predicate in `SpriteSceneComponent`
(`spriteSceneComponent.ts:323`) also requires the sprite to have an
`actionManager` with pointer triggers — so attaching only `isPickable = true`
will let `scene.pickSprite` find the sprite, but won't fire any pointer
events unless you also attach an `ActionManager`.

## Picking precision

Default picking uses an **axis-aligned box in camera space** built from
`sprite.width / 2` and `sprite.height / 2` (`spriteManager.ts:534`). That is
the full quad, not the visible silhouette.

For pixel-accurate picking:

```ts
sprite.useAlphaForPicking = true;
```

`_checkTextureAlpha` (`spriteManager.ts:450`) reads the entire texture into a
`Uint8Array` on first call (`texture.readPixels(0, 0, this._textureContent)`)
and samples the alpha at the hit point. Caveats:

- One-time CPU readback: it caches `_textureContent` until the texture is
  reassigned (the setter at `spriteManager.ts:212` nulls the cache). Don't
  enable on huge atlases unless needed.
- Threshold is `> 0.5` on the raw byte — feathered edges are non-clickable.
- Animated sprites work: the lookup uses `sprite._xOffset / _yOffset /
  _xSize / _ySize`, which are updated each frame in `_appendSpriteVertex`
  (`spriteRenderer.ts:474`).

## Rotation and picking

Sprites with `angle !== 0` are correctly picked by **`intersects`**
(`spriteManager.ts:517`) — the ray is rotated into the sprite's local frame
before the AABB test. But **`multiIntersects`** (`spriteManager.ts:586`)
does **not** apply this rotation. If you rely on `multiPickSprite` with
rotated sprites, expect false positives near the corners.

## `multiPickSprite` doesn't use rotation

See above — `multiIntersects` skips the rotation correction. Tracked as a
known asymmetry; pick `intersects` (single-hit) when accuracy on rotated
sprites matters.

## Capacity is fixed

`new SpriteManager("…", url, capacity, …)` allocates `capacity *
vertexBufferSize` floats up front (`spriteRenderer.ts:202`). Adding more
sprites than `capacity` silently truncates — `render()` only iterates
`Math.min(capacity, sprites.length)` (`spriteRenderer.ts:343`). Picking
(`spriteManager.ts:490`) and `multiIntersects` (`:587`) honour the same cap.
If you need to grow, dispose and recreate the manager.

## Texture wrap mode

The `texture` setter forces `CLAMP_ADDRESSMODE` on both U and V
(`spriteManager.ts:213`). Don't try to set a wrap mode after assignment —
each new assignment will reclamp. UV inversion (`sprite.invertU/V`) is the
per-sprite mechanism for mirroring.

## Right-handed scenes

`scene.useRightHandedSystem === true` flips the `invertU` semantics inside
the renderer (`spriteRenderer.ts:500`). User-facing `sprite.invertU = true`
behaves the same — you're getting a flip — but the underlying vertex value
is inverted. Mention this if you're directly hand-rolling vertex data.

## Pixel-perfect mode quirk

Setting `manager.pixelPerfect = true` (`spriteManager.ts:282`) will
**override the sampling mode** of the assigned texture to
`TRILINEAR_SAMPLINGMODE` (i.e. NOT `NEAREST`). This is intentional — the
pixel-perfect shader does the snapping itself and expects bilinear filtering
to remain stable when scaled / rotated. Don't fight it by re-setting
NEAREST afterwards.

## `SpriteMap` is not in `spriteManagers`

`SpriteMap` is not registered with `scene.spriteManagers` (it isn't a
`SpriteManager` at all — see `sprite-map.md`). `scene.pickSprite` will
not pick tiles in a `SpriteMap`; use `scene.pick` on the output plane and
the helper `map.getTileID()` / `map.getMousePosition()`
(`spriteMap.ts:367`, `:379`).

## Async readiness gates render

- `SpriteRenderer.render` early-returns until the shader source has finished
  loading (`spriteRenderer.ts:324`).
- `SpriteManager.render` early-returns when a packed manager is still
  waiting for its JSON (`spriteManager.ts:649`).
- `SpriteRenderer.render` also early-returns until the texture `isReady()`.

So a freshly constructed manager may render zero frames before the texture
arrives. Hook `texture.onLoadObservable` if you need a precise "ready" event.

## Sprite vs particle vs billboarded mesh

| Use case | Pick |
| --- | --- |
| Thousands of identical 2D quads with cell animation; cheap pick-targets; full alpha control | **`SpriteManager`** |
| Many camera-facing quads, different sizes, packed atlas | **`SpritePackedManager`** |
| Tile-based map / scrolling background with per-tile animation | **`SpriteMap`** |
| Stateless visual effect (smoke, sparks, rain) with emitter/spawning logic, **not** pickable, motion driven by curves | **`ParticleSystem` / `GPUParticleSystem`** |
| Need actual lighting, shadows, depth interaction with the rest of the scene, or non-trivial geometry | **Billboarded `Mesh`** (`mesh.billboardMode = BILLBOARDMODE_ALL`) |

Concrete trade-offs:

- **Sprites** are cheap (one VBO, one draw call per manager) but unlit,
  unshadowed, share blend mode per manager, and rely on AABB picking.
- **Particles** are even cheaper for huge counts (no JS-per-particle CPU
  cost on `GPUParticleSystem`) but cannot be picked and have no
  per-particle action manager.
- **Billboarded meshes** integrate with materials, lighting, instancing,
  thin instances, picking, and shadows — at much higher draw cost. Use when
  you need fewer than ~hundreds and want them to behave like real objects.

## Snippet loader fallback

`SpriteManager.ParseFromSnippetAsync` (`spriteManager.ts:848`) special-cases
`"_BLANK"`: it synchronously returns a default manager pointing at
`//playground.babylonjs.com/textures/player.png`, capacity 500, cell size 64.
Useful for tests, but a hard dependency on the playground host — avoid it
in production.
