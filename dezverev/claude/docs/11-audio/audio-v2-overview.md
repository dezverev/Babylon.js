# AudioEngineV2

The v2 engine is the root of the audio graph. Every sound, bus, and listener belongs to exactly one engine instance.

## Creating an engine

The only supported way to create an engine is the async factory:

```ts
// packages/dev/core/src/AudioV2/webAudio/webAudioEngine.ts:55
export async function CreateAudioEngineAsync(options: Partial<IWebAudioEngineOptions> = {}): Promise<AudioEngineV2>;
```

The factory `new`s a `_WebAudioEngine` and calls `await engine._initAsync(options)` (`webAudioEngine.ts:56-58`). That `_initAsync` step:

1. Registers a click listener on `document` (`webAudioEngine.ts:144`).
2. Hooks `statechange` on the `AudioContext` (`webAudioEngine.ts:467`).
3. Builds the `_WebAudioMainOut` and a default `MainAudioBus` named `"default"` (`webAudioEngine.ts:469-472`).
4. Lazily wires a `_SpatialAudioListener` if any listener option is set (`webAudioEngine.ts:148-151`).
5. Resolves `isReadyPromise`.

### `IWebAudioEngineOptions`

Defined at `packages/dev/core/src/AudioV2/webAudio/webAudioEngine.ts:23-48`:

| Option | Type | Default | Notes |
|---|---|---|---|
| `audioContext` | `AudioContext` | new `AudioContext()` | Pass `OfflineAudioContext` for offline rendering — engine auto-detects and skips `close()` on dispose. |
| `disableDefaultUI` | `boolean` | `false` | Suppress the unmute button overlay. |
| `defaultUIParentElement` | `HTMLElement` | last engine canvas or `document.body` | Where the unmute button is appended. |
| `resumeOnInteraction` | `boolean` | `true` | Auto-resume on `document` click. |
| `resumeOnPause` | `boolean` | `true` | If the OS or browser suspends the context, poll `resume()` until it works. |
| `resumeOnPauseRetryInterval` | `number` | `1000` (ms) | Polling interval. |
| `volume` | `number` | `1` | Initial master volume. |
| `parameterRampDuration` | `number` | `0.01` (s) | Smoothing time for gain/pan changes. |
| `listenerEnabled`, `listenerPosition`, `listenerRotation`, … | — | — | From `ISpatialAudioListenerOptions` (`abstractSpatialAudioListener.ts:15-41`). |

## The `AudioEngineV2` abstract surface

Defined at `packages/dev/core/src/AudioV2/abstractAudio/audioEngineV2.ts:52`:

```ts
abstract class AudioEngineV2 {
    readonly currentTime: number;                              // line 76
    readonly listener: AbstractSpatialAudioListener;           // line 99
    readonly mainOut: AbstractAudioNode;                       // line 105
    readonly state: AudioEngineV2State;                        // line 116 — "closed"|"interrupted"|"running"|"suspended"
    volume: number;                                            // line 121
    parameterRampDuration: number;                             // line 126
    readonly sounds: ReadonlyArray<AbstractSound>;             // line 137
    get defaultMainBus(): Nullable<MainAudioBus>;              // line 83

    createBusAsync(name, options?): Promise<AudioBus>;
    createMainBusAsync(name, options?): Promise<MainAudioBus>;
    createSoundAsync(name, source, options?): Promise<StaticSound>;
    createStreamingSoundAsync(name, source, options?): Promise<StreamingSound>;
    createSoundBufferAsync(source, options?): Promise<StaticSoundBuffer>;
    createSoundSourceAsync(name, source: AudioNode, options?): Promise<AbstractSoundSource>;
    createMicrophoneSoundSourceAsync(name, options?): Promise<AbstractSoundSource>;

    isFormatValid(format: string): boolean;
    pauseAsync(): Promise<void>;
    resumeAsync(): Promise<void>;
    unlockAsync(): Promise<void>;                              // alias for resumeAsync
    setVolume(value, options?: IAudioParameterRampOptions): void;
    dispose(): void;
}
```

### Engine state

The `state` getter forwards to `AudioContext.state` (`webAudioEngine.ts:179`). For `OfflineAudioContext` it always reports `"running"` so play() calls succeed while the context is technically suspended.

State changes are observable through `_WebAudioEngine.stateChangedObservable: Observable<string>` (`webAudioEngine.ts:107`).

### `LastCreatedAudioEngine`

```ts
// packages/dev/core/src/AudioV2/abstractAudio/audioEngineV2.ts:19
export function LastCreatedAudioEngine(): Nullable<AudioEngineV2>;
```

All top-level `CreateXxxAsync` helpers default to this when the caller does not pass an explicit engine.

## Master volume

Two ways to change it:

```ts
engine.volume = 0.5;                                  // immediate, no ramp
engine.setVolume(0.5, { duration: 0.25, shape: "linear" });   // ramped
```

`setVolume` delegates to the `_WebAudioMainOut.setVolume` (`webAudioEngine.ts:391-397`), which in turn schedules a `linearRampToValueAtTime` / `exponentialRampToValueAtTime` on the underlying `GainNode`.

## The listener

Every engine has exactly one `listener: AbstractSpatialAudioListener` (`audioEngineV2.ts:99`). Defined at `abstractSpatialAudioListener.ts:62-112`:

```ts
abstract class AbstractSpatialAudioListener {
    abstract isAttached: boolean;
    abstract minUpdateTime: number;     // throttle attached-node sync
    abstract position: Vector3;
    abstract rotation: Vector3;
    abstract rotationQuaternion: Quaternion;
    abstract attach(sceneNode, useBoundingBox?, attachmentType?): void;
    abstract detach(): void;
    abstract update(): void;            // manual sync if auto disabled
}
```

The listener is constructed lazily on first access if no listener options were passed at engine creation (`webAudioEngine.ts:173`).

### Attaching the listener to a camera

```ts
const engine = await CreateAudioEngineAsync({ listenerEnabled: true });
engine.listener.attach(scene.activeCamera);
// Auto-update is on by default. To pull manually:
// engine.listener.update();
```

`listenerAutoUpdate: false` lets you take ownership of update timing (`webAudioEngine.ts:116-118`).

## End-to-end example

```ts
import { CreateAudioEngineAsync, CreateSoundAsync } from "@babylonjs/core";

const engine = await CreateAudioEngineAsync({
    volume: 0.8,
    listenerEnabled: true,
});

// Bind the listener to the camera so 3D sounds pan correctly.
engine.listener.attach(scene.activeCamera);

const sound = await CreateSoundAsync("ambient", "/audio/forest.ogg", {
    autoplay: true,
    loop: true,
    spatialEnabled: true,
    spatialPosition: new Vector3(10, 0, 0),
    spatialDistanceModel: "inverse",
});

// Wait for the user to click anywhere; the engine auto-resumes the AudioContext.
// If you disabled `resumeOnInteraction`, call `await engine.unlockAsync()` manually.
```

## Disposal

`engine.dispose()` (`audioEngineV2.ts:213` / `webAudioEngine.ts:310`) disposes every owned node, clears observables, removes the unmute UI, removes the click listener, and calls `AudioContext.close()` — unless the context is an `OfflineAudioContext` (which has no `close`).
