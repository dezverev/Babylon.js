# Sounds (Static vs Streaming)

Two concrete sound types descend from `AbstractSound` (`packages/dev/core/src/AudioV2/abstractAudio/abstractSound.ts:53`).

| | `StaticSound` | `StreamingSound` |
|---|---|---|
| Loading | Whole buffer downloaded **and decoded** before play | Decoded on-the-fly through an `HTMLMediaElement` |
| Memory | Holds the full PCM `AudioBuffer` | Streams in chunks |
| Loop points | Yes (`loopStart`, `loopEnd`) | No |
| Playback rate change | Yes | No |
| Pitch (cents) change | Yes | No |
| First-play latency | Decode time | Significant — preload to mitigate |
| Best for | SFX, short music, anything looped or pitched | Long music, podcasts, voice-over |

## `StaticSound`

Defined at `packages/dev/core/src/AudioV2/abstractAudio/staticSound.ts:105`.

### Creation

```ts
// packages/dev/core/src/AudioV2/abstractAudio/audioEngineV2.ts:386
export function CreateSoundAsync(
    name: string,
    source: ArrayBuffer | AudioBuffer | StaticSoundBuffer | string | string[],
    options?: Partial<IStaticSoundOptions>,
    engine?: Nullable<AudioEngineV2>
): Promise<StaticSound>;
```

`source` can be:
- A URL string — fetched and decoded.
- A `string[]` of fallback URLs — first format the browser supports is used (`isFormatValid` check in `webAudioEngine.ts:342-365`).
- A raw `ArrayBuffer` of file bytes — decoded via `AudioContext.decodeAudioData`.
- A pre-decoded `AudioBuffer`.
- A shared `StaticSoundBuffer` (see below).

### `IStaticSoundOptions` highlights

Composed from `IAbstractSoundOptions` + `IStaticSoundBufferOptions` + `IStaticSoundStoredOptions` (`staticSound.ts:51`):

| Option | Default | Effect |
|---|---|---|
| `autoplay` | `false` | Play on creation |
| `loop` | `false` | Repeat after end |
| `loopStart` / `loopEnd` | `0` / `0` | If both > 0 and `loop` is true, loops inside the range |
| `startOffset` | `0` | Where in the buffer to start (seconds) |
| `duration` | `0` (whole buffer) | Stop after N seconds |
| `playbackRate` | `1` | Speed factor; combines with `pitch` |
| `pitch` | `0` (cents) | Pitch shift in cents |
| `maxInstances` | `Infinity` | Cap concurrent plays — `_stopExcessInstances` (`abstractSound.ts:236`) kills oldest |
| `volume` | `1` | Initial gain |
| `outBus` | engine `defaultMainBus` | Where to route the output |
| `skipCodecCheck` | `false` | Skip MIME pre-check when `source` is a string array |
| All `spatial*` and `stereo*` options | — | See [spatial doc](./audio-v2-spatial.md) |

### Sharing a buffer across sounds

```ts
const buffer = await CreateSoundBufferAsync("/audio/footstep.wav");
const a = await CreateSoundAsync("footA", buffer);
const b = await CreateSoundAsync("footB", buffer, { pitch: -200 });
```

The buffer is reference-shared until `b.cloneAsync({ cloneBuffer: true })` is called (`staticSound.ts:77-91, 194`).

### Play / pause / stop

```ts
// staticSound.ts:201
public play(options: Partial<IStaticSoundPlayOptions> = {}): void;
// staticSound.ts:228
public stop(options: Partial<IStaticSoundStopOptions> = {}): void;
// abstractSound.ts:165
public pause(): void;
// abstractSound.ts:178
public resume(): void;
```

Per-call options override the stored defaults — `play({ volume: 0.3, startOffset: 2.0, waitTime: 0.5 })` schedules a play 0.5 s in the future at half-volume starting 2 s into the clip.

`stop({ waitTime: 0.25 })` enters `SoundState.Stopping` for 250 ms (lets envelopes finish) before becoming `Stopped` (`staticSound.ts:228-242`).

### State machine

```ts
// packages/dev/core/src/AudioV2/soundState.ts
const enum SoundState {
    Stopping, Stopped, Starting, Started, FailedToStart, Paused,
}
```

`sound.onEndedObservable` fires after the last live instance ends naturally or is stopped (`abstractSound.ts:64, 255-258`).

### `FailedToStart`

If `play()` is called while the `AudioContext` is suspended *and* the user has not yet interacted, the underlying `AudioBufferSourceNode` cannot start; the instance reports `SoundState.FailedToStart`. Always trigger first playback inside a user-gesture handler, or after awaiting `engine.unlockAsync()`.

## `StreamingSound`

Defined at `packages/dev/core/src/AudioV2/abstractAudio/streamingSound.ts:43`.

### Creation

```ts
// packages/dev/core/src/AudioV2/abstractAudio/audioEngineV2.ts:440
export function CreateStreamingSoundAsync(
    name: string,
    source: HTMLMediaElement | string | string[],
    options?: Partial<IStreamingSoundOptions>,
    engine?: Nullable<AudioEngineV2>
): Promise<StreamingSound>;
```

- Pass a URL/URLs to have the engine build a `<audio>` element for you.
- Pass an existing `HTMLMediaElement` to keep media-session integration, casting, etc.

### `IStreamingSoundOptionsBase`

```ts
// streamingSound.ts:7
interface IStreamingSoundOptionsBase {
    preloadCount: number;   // default 1
}
```

`preloadInstanceAsync()` / `preloadInstancesAsync(n)` (`streamingSound.ts:71, 84`) eagerly create `<audio>` elements so the first `play()` does not stall. Each call returns when the element's `canplaythrough`-equivalent promise resolves.

### Streaming sound limitations

The Web Audio API's `MediaElementAudioSourceNode` does **not** expose `loopStart` / `loopEnd` (these live only on `AudioBufferSourceNode`), and `playbackRate` changes on a streaming element retune both pitch and time. That is why `StreamingSound` does not inherit `loopStart`, `loopEnd`, `pitch`, or `playbackRate` properties — only `loop` (`IAbstractSoundPlayOptionsBase` in `abstractSound.ts:23`).

## Concrete example — three patterns

```ts
import { CreateAudioEngineAsync, CreateSoundAsync, CreateStreamingSoundAsync, CreateSoundBufferAsync } from "@babylonjs/core";

const engine = await CreateAudioEngineAsync();

// 1. One-shot SFX from a URL.
const click = await CreateSoundAsync("click", "/audio/ui-click.wav", { volume: 0.6 });
button.onPointerObservable.add(() => click.play());

// 2. Looped ambient music with looping start/end markers.
const loopMusic = await CreateSoundAsync("ambient", "/audio/ambient.ogg", {
    autoplay: true,
    loop: true,
    loopStart: 4.0,
    loopEnd: 28.0,
});

// 3. Long voice-over via streaming.
const dialog = await CreateStreamingSoundAsync("dialog1", "/audio/cutscene-1.mp3", {
    preloadCount: 2,
});
await dialog.preloadInstancesAsync(1);   // ensure first .play() is instant
dialog.play();
```

## Multiple simultaneous instances

Calling `play()` on a `StaticSound` while it is already playing spawns *another* `_StaticSoundInstance` (overlap). To cap, set `maxInstances`; to force a single voice, set `maxInstances: 1` — the prior instance is stopped before the new one starts (`abstractSound.ts:236-245`).
