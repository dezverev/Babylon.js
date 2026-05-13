# Spatial Audio (3D positional)

Every `AudioBus` and `AbstractSoundSource` (including `StaticSound` and `StreamingSound`) exposes a `spatial: AbstractSpatialAudio` property. The first read of `sound.spatial` lazily creates a `_SpatialAudioSubNode` and inserts it into the sub-graph (`packages/dev/core/src/AudioV2/abstractAudio/subProperties/spatialAudio.ts:30-44`).

To pay the wiring cost up front (avoiding a frame skip the first time you move a sound), pass `spatialEnabled: true` at creation, or any other `spatial*` option.

## `AbstractSpatialAudio` surface

Defined at `packages/dev/core/src/AudioV2/abstractAudio/subProperties/abstractSpatialAudio.ts:145`.

```ts
abstract class AbstractSpatialAudio {
    abstract coneInnerAngle: number;       // radians
    abstract coneOuterAngle: number;       // radians
    abstract coneOuterVolume: number;      // 0..1
    abstract distanceModel: "linear" | "inverse" | "exponential";
    abstract isAttached: boolean;
    abstract maxDistance: number;
    abstract minDistance: number;          // == "refDistance" in Web Audio terms
    abstract minUpdateTime: number;
    abstract orientation: Vector3;
    abstract panningModel: "equalpower" | "HRTF";
    abstract position: Vector3;
    abstract rolloffFactor: number;
    abstract rotation: Vector3;
    abstract rotationQuaternion: Quaternion;
    abstract attach(sceneNode, useBoundingBox?, attachmentType?): void;
    abstract detach(): void;
    abstract update(): void;
    abstract dispose(): void;
}
```

## Defaults

From `_SpatialAudioDefaults` (`abstractSpatialAudio.ts:6-19`):

| Property | Default |
|---|---|
| `coneInnerAngle` | `2π` (6.28318530718) — omni-directional |
| `coneOuterAngle` | `2π` — omni-directional |
| `coneOuterVolume` | `0` |
| `distanceModel` | `"linear"` |
| `maxDistance` | `10000` |
| `minDistance` | `1` |
| `panningModel` | `"equalpower"` |
| `position` | `(0, 0, 0)` |
| `orientation` | `Vector3.Right()` i.e. `(1, 0, 0)` |
| `rolloffFactor` | `1` |
| `rotation` / `rotationQuaternion` | identity |

Note: the *option-level* doc at `abstractSpatialAudio.ts:45-56` claims the default `spatialDistanceModel` is `"inverse"`, but the actual runtime default in `_SpatialAudioDefaults` is `"linear"`. The runtime default wins.

## Distance models

These are exactly the formulas defined by the Web Audio API spec for `PannerNode.distanceModel`. Let `d` be the listener-to-source distance, `dRef = minDistance`, `dMax = maxDistance`, `f = rolloffFactor`.

### Linear (`"linear"`)
```
gain = 1 - f · (clamp(d, dRef, dMax) - dRef) / (dMax - dRef)
```

Example with `minDistance=1, maxDistance=20, rolloffFactor=1`:

| d | gain |
|---|---|
| 0..1 | 1.00 |
| 5 | 0.79 |
| 10 | 0.53 |
| 15 | 0.26 |
| 20+ | 0.00 |

`maxDistance` is a hard cutoff for the linear model — past it the gain is zero.

### Inverse (`"inverse"`) — physically realistic
```
gain = dRef / (dRef + f · (max(d, dRef) - dRef))
```

Example with `minDistance=1, rolloffFactor=1`:

| d | gain |
|---|---|
| 1 | 1.00 |
| 2 | 0.50 |
| 5 | 0.20 |
| 10 | 0.10 |
| 100 | 0.01 |

`maxDistance` is **ignored** by the inverse model. The volume never reaches zero, so cull manually if needed.

### Exponential (`"exponential"`)
```
gain = (max(d, dRef) / dRef) ^ (-f)
```

Example with `minDistance=1, rolloffFactor=2`:

| d | gain |
|---|---|
| 1 | 1.000 |
| 2 | 0.250 |
| 4 | 0.063 |
| 10 | 0.010 |

Heavily falls off, useful for whispers / point sources you want to disappear quickly.

## `panningModel`

- `"equalpower"` (default): a cheap stereo cosine pan. Adequate for most scenes.
- `"HRTF"`: convolution with a measured head-related transfer function. Higher CPU cost (~10× a panner node) but much more convincing with headphones.

## Directional cones

When `coneOuterAngle < 2π`, the source is treated like a flashlight pointed along `orientation`:

```
listener angle θ from orientation:
  θ ≤ coneInnerAngle/2          → full gain
  θ ≥ coneOuterAngle/2          → coneOuterVolume
  in between                    → linear interpolation
```

Common setup for a megaphone-style source:

```ts
sound.spatial.coneInnerAngle = Math.PI / 6;   // 30° cone of clarity
sound.spatial.coneOuterAngle = Math.PI / 2;   // 90° outer falloff
sound.spatial.coneOuterVolume = 0.1;          // 10% behind the cone
```

## Attaching to a mesh / transform node

`attach(sceneNode, useBoundingBox?, attachmentType?)` (`abstractSpatialAudio.ts:194-196`) hooks the sound to a `Node`. The `SpatialAudioAttacherComponent` (`packages/dev/core/src/AudioV2/abstractAudio/components/spatialAudioAttacherComponent.ts:14`) reads the node's world matrix each frame (or each `minUpdateTime` seconds) and copies it into the underlying `PannerNode`.

```ts
// packages/dev/core/src/AudioV2/spatialAudioAttachmentType.ts
const enum SpatialAudioAttachmentType {
    Position = 1,
    Rotation = 2,
    PositionAndRotation = 3,    // default
}
```

`useBoundingBox: true` uses the mesh's `boundingInfo.boundingBox.centerWorld` instead of `position` — useful for big meshes where the pivot is off-center.

## End-to-end example

```ts
import {
    CreateAudioEngineAsync,
    CreateSoundAsync,
    SpatialAudioAttachmentType,
} from "@babylonjs/core";

const engine = await CreateAudioEngineAsync({ listenerEnabled: true });

// 1. Bind listener to the camera so panning follows the player.
engine.listener.attach(scene.activeCamera);

// 2. Create a spatial sound. Setting any `spatial*` option pre-builds the sub-node.
const drone = await CreateSoundAsync("drone", "/audio/drone.ogg", {
    autoplay: true,
    loop: true,
    spatialEnabled: true,
    spatialDistanceModel: "inverse",
    spatialMinDistance: 2,         // full volume inside 2 m
    spatialRolloffFactor: 1.5,
    spatialPanningModel: "HRTF",   // headphones-friendly
});

// 3. Glue it to a moving mesh — position auto-updates each frame.
drone.spatial.attach(robotMesh, /* useBoundingBox */ false, SpatialAudioAttachmentType.PositionAndRotation);

// 4. Turn it into a directional source pointing along robot's forward.
drone.spatial.coneInnerAngle = Math.PI / 4;
drone.spatial.coneOuterAngle = Math.PI;
drone.spatial.coneOuterVolume = 0.2;

// 5. Detach later if the source becomes free-floating again.
// drone.spatial.detach();
```

## Throttling updates

For dozens of moving sources, `minUpdateTime` lets you throttle each one independently:

```ts
sound.spatial.minUpdateTime = 0.05;   // sync at ≤ 20 Hz, regardless of frame rate
```

If you prefer full manual control:

```ts
const sound = await CreateSoundAsync("...", "...", { spatialAutoUpdate: false });
sound.spatial.attach(mesh);
// In your render loop:
sound.spatial.update();
```

## Stereo as the cheap alternative

Non-3D stereo positioning (left/right pan only, no distance) is available through `sound.stereo.pan` from `-1` to `1` (`abstractStereoAudio.ts:38-43`). Cheaper than `PannerNode`; great for UI sounds and 2D games.
