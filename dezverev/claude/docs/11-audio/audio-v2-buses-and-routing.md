# Buses and Routing

The v2 audio graph is hierarchical:

```
[sound] ──┐
[sound] ──┤ outBus
[sound] ──┴──►  AudioBus (gain + spatial + stereo + analyzer)
                  │
                  └── outBus ──►  MainAudioBus  ──►  MainAudioOut  ──►  AudioContext.destination
```

There are **two** kinds of bus, one per use-case:

| Type | File | Role |
|---|---|---|
| `AudioBus` | `packages/dev/core/src/AudioV2/abstractAudio/audioBus.ts:29` | A mixer/sub-mix. Has `spatial`, `stereo`, `analyzer`, `volume`, an `outBus`, and can be chained into another `AudioBus` or a `MainAudioBus`. |
| `MainAudioBus` | `packages/dev/core/src/AudioV2/abstractAudio/mainAudioBus.ts:20` | The final mix bus before the engine output. **No** spatial/stereo, **no** `outBus` (it always connects to `engine.mainOut`). |

The `PrimaryAudioBus` type alias is `MainAudioBus | AudioBus` (`audioBus.ts:9`) — anything you can assign to `outBus`.

## Default routing

When you create a sound *without* specifying `outBus`, it auto-connects to `engine.defaultMainBus` if `outBusAutoDefault: true` (the default for all sources except `Microphone`) — see `abstractSoundSource.ts:21-24` and the bus-walk in `audioEngineV2.ts:83-93`. The default main bus is the *first* main bus that was created — `createMainBusAsync("default")` is called automatically inside `_initAudioContextAsync` (`webAudioEngine.ts:472`).

## Creating buses

```ts
// packages/dev/core/src/AudioV2/abstractAudio/audioEngineV2.ts:346
export function CreateAudioBusAsync(name: string, options?: Partial<IAudioBusOptions>, engine?): Promise<AudioBus>;

// packages/dev/core/src/AudioV2/abstractAudio/audioEngineV2.ts:359
export function CreateMainAudioBusAsync(name: string, options?: Partial<IMainAudioBusOptions>, engine?): Promise<MainAudioBus>;
```

### `IAudioBusOptions`

From `audioBus.ts:14-20`, composing `IAbstractAudioBusOptions` + `ISpatialAudioOptions` + `IStereoAudioOptions`:

```ts
interface IAudioBusOptions extends IAbstractAudioBusOptions, ISpatialAudioOptions, IStereoAudioOptions {
    outBus: PrimaryAudioBus;  // defaults to engine.defaultMainBus
}
```

`IAbstractAudioBusOptions` itself extends `IAbstractAudioOutNodeOptions` (`abstractAudioBus.ts:6`), which gives every bus an analyzer and a volume control (`abstractAudioOutNode.ts:11`).

## Sub-buses (fan-in / sub-mix)

```ts
const master = engine.defaultMainBus!;
const musicBus = await CreateAudioBusAsync("music", { outBus: master });
const sfxBus   = await CreateAudioBusAsync("sfx",   { outBus: master });
const ambient  = await CreateAudioBusAsync("ambient", { outBus: musicBus });   // music ← ambient ← sounds

const trackA = await CreateStreamingSoundAsync("trackA", "/audio/a.ogg", { outBus: musicBus });
const splash = await CreateSoundAsync("splash", "/audio/splash.wav",     { outBus: sfxBus });
const breeze = await CreateSoundAsync("breeze", "/audio/breeze.ogg",     { outBus: ambient });

// Fade music independently of SFX.
musicBus.setVolume(0.4, { duration: 1.0, shape: "linear" });
```

## Switching `outBus` at runtime

Both `AudioBus.outBus` and `AbstractSoundSource.outBus` are mutable. The setter disposes the prior connection and rewires (`audioBus.ts:54-76`, `abstractSoundSource.ts:55-81`). If the previous bus is disposed externally, the setter is auto-fired through an `onDisposeObservable` hook that reassigns to `engine.defaultMainBus` (`audioBus.ts:114-116`).

```ts
splash.outBus = sfxBus;        // route to SFX
splash.outBus = engine.defaultMainBus;   // back to default
splash.outBus = null;          // disconnect entirely (no audio)
```

## Bus-level features

Because `AudioBus` extends `AbstractAudioOutNode`, every bus has:

- `bus.volume` and `bus.setVolume(v, ramp?)` (`abstractAudioOutNode.ts:35-47, 68`).
- `bus.analyzer: AbstractAudioAnalyzer` — see [analyzer doc](./audio-v2-analyzer.md).
- `bus.spatial: AbstractSpatialAudio` — *yes, you can spatialize an entire submix*; useful for environmental reverb sends.
- `bus.stereo: AbstractStereoAudio` — pan an entire sub-mix.

`MainAudioBus` only inherits the volume + analyzer pieces; it does **not** expose `spatial`, `stereo`, or `outBus`.

## "Sends" and fan-out

The v2 API currently models routing as a strict tree (one `outBus` per source). If you need an aux-send architecture (one sound feeding both a "dry" bus and a "wet/reverb" bus), the workaround is to create a second `StaticSound` from the same `StaticSoundBuffer`:

```ts
const buf = await CreateSoundBufferAsync("/audio/impact.wav");
const dry = await CreateSoundAsync("impactDry", buf, { outBus: dryBus });
const wet = await CreateSoundAsync("impactWet", buf, { outBus: reverbBus, volume: 0.3 });

// Trigger together; the buffer is shared so memory is fine.
dry.play(); wet.play();
```

The codebase comment at `audioBus.ts:8` ("Secondary audio buses will be added later") indicates true send/return is planned but not implemented.

## Multiple main buses

You can create as many `MainAudioBus` instances as you want; the engine still routes them all to its `mainOut` (`webAudioEngine.ts:467-473`, `mainAudioBus.ts:20`). The `defaultMainBus` getter returns the first one created (`audioEngineV2.ts:83-93`) — call `createMainBusAsync` early if you want to control which becomes default.

## Disposal cascade

`bus.dispose()` clears the sub-graph and any `_spatial` instance (`audioBus.ts:96-106`). Sounds whose `outBus` was that bus are *not* re-parented — their `_outBus` is set to `null` via the `_onOutBusDisposed` callback (`abstractSoundSource.ts:73-76`). Reassign manually:

```ts
bus.dispose();
sound.outBus = engine.defaultMainBus;
```
