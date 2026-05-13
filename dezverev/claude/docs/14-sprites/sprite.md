# Sprite

Source: `packages/dev/core/src/Sprites/sprite.ts:16`.

`Sprite extends ThinSprite implements IAnimatable`. A sprite is pure data — no
GPU resource; the manager's renderer packs sprite fields into the shared VBO
every frame.

## Constructor

```ts
new Sprite(name: string, manager: ISpriteManager)
```

The constructor (`sprite.ts:72`) pushes `this` into `manager.sprites` and
assigns a unique id from the scene.

```ts
const s = new BABYLON.Sprite("npc-1", manager);
s.position = new BABYLON.Vector3(2, 0, 0);
s.size = 1.5;
s.cellIndex = 4;
```

## Fields (instance data)

Inherited from `ThinSprite` (`packages/dev/core/src/Sprites/thinSprite.ts:9`):

| Field | File:line | Default | Meaning |
| --- | --- | --- | --- |
| `position: IVector3Like` | `thinSprite.ts:15` | `{1,1,1}` | World position (overridden to `Vector3` in `Sprite`). |
| `color: IColor4Like` | `thinSprite.ts:17` | `{1,1,1,1}` | Vertex color tint, multiplied with the texture sample. |
| `width: number` | `thinSprite.ts:19` | `1` | World-space width. |
| `height: number` | `thinSprite.ts:21` | `1` | World-space height. |
| `angle: number` | `thinSprite.ts:23` | `0` | Rotation in radians around the view-space Z. |
| `invertU: boolean` | `thinSprite.ts:25` | `false` | Flips the U coordinate (horizontal flip). |
| `invertV: boolean` | `thinSprite.ts:27` | `false` | Flips V (vertical flip). |
| `isVisible: boolean` | `thinSprite.ts:29` | `true` | Renderer skips invisible sprites (`spriteRenderer.ts:350`). |
| `cellIndex: number` | `thinSprite.ts:11` | `0` | Cell index into the spritesheet grid (or atlas array for packed managers). |
| `cellRef: string` | `thinSprite.ts:13` | — | Atlas frame filename (packed managers only). |

Added on `Sprite` (`sprite.ts`):

| Field | File:line | Notes |
| --- | --- | --- |
| `position: Vector3` | `sprite.ts:18` | Overrides the base to be a real `Vector3`. |
| `color: Color4` | `sprite.ts:20` | Overrides to `Color4`. |
| `size: number` | `sprite.ts:46` | Convenience: sets both width and height. |
| `disposeWhenFinishedAnimating: boolean` | `sprite.ts:22` | Auto-dispose when a non-looping animation completes. |
| `animations: Animation[]` | `sprite.ts:24` | For `IAnimatable` integration. |
| `isPickable: boolean` | `sprite.ts:26` | Default `false`. The manager must also have `isPickable = true`. |
| `useAlphaForPicking: boolean` | `sprite.ts:28` | Pixel-accurate picking via `texture.readPixels`. |
| `actionManager: ActionManager` | `sprite.ts:33` | Triggers fire from `SpriteSceneComponent._pointerDown/_pointerUp`. |
| `onDisposeObservable` | `sprite.ts:38` | Fires from `dispose()`. |
| `uniqueId: number` | `sprite.ts:58` | Scene-scoped unique id. |
| `manager` (get) | `sprite.ts:63` | Read-only back-pointer to the host manager. |

## Animation state (from `ThinSprite`)

| Getter/Setter | File:line | Notes |
| --- | --- | --- |
| `animationStarted` (get) | `thinSprite.ts:34` | Read-only: is an animation currently playing. |
| `fromIndex` | `sprite.ts:95` | Setting it **restarts** the animation. |
| `toIndex` | `sprite.ts:103` | Same. |
| `loopAnimation` | `sprite.ts:111` | Same. |
| `delay` | `sprite.ts:119` | Milliseconds between cell advances. Setter restarts. |

See [`sprite-animation.md`](./sprite-animation.md) for `playAnimation` /
`stopAnimation` semantics and the internal `_animate` tick.

## Picking on a single sprite

```ts
// Pick must be enabled at both levels.
manager.isPickable = true;
mySprite.isPickable = true;

// Optional: alpha-mask picking (uses CPU texture readback).
mySprite.useAlphaForPicking = true;
```

When the alpha test is enabled, on first pick the manager reads the entire
texture into a `Uint8Array` (`spriteManager.ts:457`) and samples the pixel
inside the sprite's cell that the ray hits; if alpha is `<= 0.5` the hit is
rejected (`spriteManager.ts:478`).

## Action triggers

Attach an `ActionManager` and the standard pick/over triggers fire — handled
in `SpriteSceneComponent._pointerDown` / `_pointerUp` / `_pointerMove`
(`spriteSceneComponent.ts:402`, `:444`, `:372`):

```ts
sprite.actionManager = new BABYLON.ActionManager(scene);
sprite.actionManager.registerAction(
    new BABYLON.ExecuteCodeAction(
        BABYLON.ActionManager.OnPickTrigger,
        () => console.log("clicked", sprite.name)
    )
);
```

The default predicate used by pointer routing requires the sprite to have
both `isPickable` and an `actionManager` with pointer triggers
(`spriteSceneComponent.ts:323`).

## Serialization

`sprite.serialize()` (`sprite.ts:166`) emits the full state including animation
range, loop, delay, and `animationStarted` so `Sprite.Parse` (`sprite.ts:199`)
can resume the animation on reload.

## Disposal

`sprite.dispose()` (`sprite.ts:150`) splices itself out of `manager.sprites`
and clears `onDisposeObservable`. Setting `disposeWhenFinishedAnimating = true`
makes the sprite self-dispose at the end of a non-looping animation
(`sprite.ts:140`).
