# Legacy Audio (`Audio/` namespace)

The v1 surface in `packages/dev/core/src/Audio/` is the **original** Babylon audio API. As of recent versions it has been re-implemented as a thin facade over AudioV2 — the file `packages/dev/core/src/Audio/sound.ts:217` declares `_soundV2: _WebAudioSoundSource | _WebAudioStaticSound | _WebAudioStreamingSound`, and `audioEngine.ts:119` constructs a `_WebAudioEngine` internally.

Existing code keeps working; new code should prefer `AudioV2`.

## Classes

| Class | File | Equivalent in v2 |
|---|---|---|
| `AudioEngine` | `Audio/audioEngine.ts:23` | `AudioEngineV2` (created internally) |
| `Sound` | `Audio/sound.ts:52` | `StaticSound` / `StreamingSound` |
| `SoundTrack` | `Audio/soundTrack.ts:27` | `AudioBus` |
| `Analyser` | `Audio/analyser.ts:13` | `AbstractAudioAnalyzer` on a bus |
| `WeightedSound` | `Audio/weightedsound.ts` | No direct v2 equivalent (random-pick wrapper) |

## `AudioEngine`

Single engine per `AbstractEngine`; auto-created via `AbstractEngine.AudioEngineFactory` (`audioEngine.ts:10`). Access through `AbstractEngine.audioEngine` or `engine.audioContext`.

Key v1 surface that does *not* map cleanly to v2:

- `canUseWebAudio` — checks Web Audio support.
- `audioContext: Nullable<AudioContext>` — directly exposes the underlying context.
- `masterGain: GainNode` — direct `AudioParam` access. v2 hides this — use `engine.volume` / `engine.setVolume`.
- `unlocked: boolean` — `true` once the context is running.
- `onAudioUnlockedObservable`, `onAudioLockedObservable`.
- `WarnedWebAudioUnsupported`, `isMP3supported`, `isOGGsupported`.
- `useCustomUnlockedButton` — when `true`, the v2 unmute UI is hidden so you can supply your own (`audioEngine.ts:71-78`).

## `Sound`

Constructor signature (`Audio/sound.ts:242`):

```ts
new Sound(
    name: string,
    urlOrArrayBuffer: any,
    scene?: Nullable<Scene>,
    readyToPlayCallback?: Nullable<() => void>,
    options?: ISoundOptions,
)
```

`ISoundOptions` (`Audio/Interfaces/ISoundOptions.ts`) is the v1 option bag — note the different naming from v2:

| v1 option | v2 equivalent |
|---|---|
| `autoplay` | `autoplay` |
| `loop` | `loop` |
| `volume` | `volume` |
| `spatialSound` | `spatialEnabled` |
| `maxDistance` | `spatialMaxDistance` |
| `rolloffFactor` | `spatialRolloffFactor` |
| `refDistance` | `spatialMinDistance` |
| `distanceModel` | `spatialDistanceModel` |
| `playbackRate` | `playbackRate` |
| `streaming` | use `CreateStreamingSoundAsync` |
| `length` | `duration` (in play options) |
| `offset` | `startOffset` |
| `skipCodecCheck` | `skipCodecCheck` |
| `useCustomAttenuation` | *no direct equivalent* — write a custom node, or `setAttenuationFunction` (v1 only) |

### Notable v1 methods (selected — `sound.ts`)

| Method | Line | Behavior |
|---|---|---|
| `play(time?, offset?, length?)` | `714` | Forwards to v2 instance `play({ waitTime, startOffset, duration })`. |
| `stop(time?)` | `763` | `stop({ waitTime })`. |
| `pause()` / `resume` | `780` | Same semantics as v2. |
| `setVolume(v, time?)` | `798` | If `time > 0`, schedules a linear ramp on the v2 sub-node. |
| `setPlaybackRate(rate)` | `815` | Only StaticSound. |
| `setPosition(Vector3)` | `636` | Sets `spatial.position`. |
| `attachToMesh(transformNode)` | `846` | Forwards to `sound.spatial.attach`. |
| `detachFromMesh()` | `868` | `sound.spatial.detach()`. |
| `setDirectionalCone(inner°, outer°, outerGain)` | `557` | Angles are **degrees** in v1, **radians** in v2 (`D2r` conversion at `sound.ts:39-41`). |
| `switchPanningModelToHRTF()` / `switchPanningModelToEqualPower()` | `517,529` | Sets `spatial.panningModel`. |
| `setAttenuationFunction(fn)` | `704` | v1-only — runs the user function each frame and applies a manual gain. v2 has no equivalent. |
| `clone()` | `893` | Returns a new `Sound` sharing the buffer where possible. |
| `serialize()` / `Sound.Parse` | `949, 994` | For `.babylon` scene round-tripping. |

### Default values that differ

- v1 `Sound.refDistance` default: **`1`** (`sound.ts:120`).
- v1 `Sound.rolloffFactor` default: **`1`** (`sound.ts:125`).
- v1 `Sound.maxDistance` getter falls back to **`100`** if not set (`sound.ts:130-132`) — different from the v2 default `10000`.
- v1 directional cone angles are degrees; v2 uses radians.

## `SoundTrack`

```ts
new SoundTrack(scene?, options?: ISoundTrackOptions);
```

`ISoundTrackOptions` (`soundTrack.ts:11`):

```ts
{ volume?: number; mainTrack?: boolean; }
```

Internally creates a `GainNode` from `AbstractEngine.audioEngine.audioContext.createGain()` (`soundTrack.ts:66`) and connects it to `audioEngine.masterGain`. Sounds added via `addSound()` are rewired to feed this gain node.

**Migration to v2**: replace each `SoundTrack` with a `CreateAudioBusAsync` call; set sound `outBus` to that bus.

## `Analyser` (legacy)

`Audio/analyser.ts:13` creates a Web Audio `AnalyserNode` directly off `audioEngine.audioContext`. Independent helpers:

- `getByteFrequencyData()`, `getByteTimeDomainData()`, `getFloatFrequencyData()`.
- `drawDebugCanvas()` (with `DEBUGCANVASPOS` / `DEBUGCANVASSIZE` fields).
- `connectAudioNodes(input, output)` — manual splice into a graph.

Replace with `bus.analyzer` from v2 in new code.

## `WeightedSound`

`Audio/weightedsound.ts` is a thin random-pick wrapper that picks one of N child `Sound` instances per `.play()` using weights. No v2 equivalent — write your own or keep using `WeightedSound`; it composes v1 `Sound` instances which in turn delegate to v2.

## When you *must* use v1

- Loading legacy serialized `.babylon` scenes that contain `sounds` arrays.
- 3rd-party code that imports from `@babylonjs/core` Audio namespace.
- Custom attenuation functions (`setAttenuationFunction`).

Everywhere else, use v2.
