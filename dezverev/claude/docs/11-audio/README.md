# Audio Subsystem

Babylon.js ships two audio APIs side-by-side:

| API | Module | Status |
|---|---|---|
| Legacy "v1" | `packages/dev/core/src/Audio/` | Backward-compat shim; **internally delegates to v2** (`sound.ts` imports `_WebAudioStaticSound`, `_WebAudioStreamingSound`, `_WebAudioSoundSource` from `AudioV2`). See `packages/dev/core/src/Audio/sound.ts:1-22`. |
| Modern "v2" | `packages/dev/core/src/AudioV2/` | Recommended for new code. Sub-graph based, async creation, spatial audio, sound buses, analyzers. |

Both sit on top of the browser's **Web Audio API** (`AudioContext`, `AudioBufferSourceNode`, `MediaElementAudioSourceNode`, `PannerNode`, `GainNode`, `AnalyserNode`).

## Which one to use

- **New projects**: always use `AudioV2`. The legacy `Sound` class is a thin wrapper that ultimately constructs v2 nodes (`packages/dev/core/src/Audio/audioEngine.ts:114` constructs a `_WebAudioEngine`).
- **Loading legacy `.babylon` scenes / serialized sounds**: the v1 `Sound.Parse` API is still used by the serializer. The v1 surface remains stable.
- **Strict offline rendering** (`OfflineAudioContext`): v2 supports it via `IWebAudioEngineOptions.audioContext` (`packages/dev/core/src/AudioV2/webAudio/webAudioEngine.ts:27,127`).

## Browser autoplay restrictions

All browsers block audio until the user has interacted with the page. The v2 engine handles this automatically:

1. On construction it registers a `document.addEventListener("click", ...)` (`webAudioEngine.ts:144`).
2. On the first user click it calls `this._audioContext.resume()` (`webAudioEngine.ts:497`).
3. It also installs an unmute UI button overlay (`_WebAudioUnmuteUI` in `webAudioUnmuteUI.ts`) unless `disableDefaultUI: true` is passed.
4. The engine listens for `statechange` on the `AudioContext`; if the browser later suspends the context, it polls `resumeAsync` every `resumeOnPauseRetryInterval` ms (default `1000`) until it is running again (`webAudioEngine.ts:481-489`).
5. An iOS-specific silent `HTMLAudioElement` workaround is created on the first gesture so that audio plays even with the iOS ringer switch off (`webAudioEngine.ts:505-526`).

You can opt out of these conveniences with:

```ts
const engine = await CreateAudioEngineAsync({
    disableDefaultUI: true,
    resumeOnInteraction: false,
    resumeOnPause: false,
});
```

If you disable `resumeOnInteraction`, you must call `engine.unlockAsync()` yourself from inside a user-gesture event handler.

## Web Audio API in one paragraph

The Web Audio API is a directed acyclic graph (DAG) of audio nodes. Each Babylon.js sound becomes one or more `AudioBufferSourceNode` (`StaticSound`) or `MediaElementAudioSourceNode` (`StreamingSound`); these feed into per-sound *sub-nodes* (`VolumeAudioSubNode`, `StereoAudioSubNode`, `SpatialAudioSubNode`, `AudioAnalyzerSubNode` — see `packages/dev/core/src/AudioV2/abstractAudio/subNodes/`), then into a chain of `AudioBus` (`GainNode`) → `MainAudioBus` → `MainAudioOut` (`AudioContext.destination`). All gain ramps go through `AudioParam.linearRampToValueAtTime` or `exponentialRampToValueAtTime`; see `audioParameter.ts:4-21` for the supported `AudioParameterRampShape` enum.

## Files in this section

- [`audio-v2-overview.md`](./audio-v2-overview.md) — engine lifecycle, listener, async init
- [`audio-v2-sounds.md`](./audio-v2-sounds.md) — `StaticSound` vs `StreamingSound`
- [`audio-v2-spatial.md`](./audio-v2-spatial.md) — 3D spatialization
- [`audio-v2-buses-and-routing.md`](./audio-v2-buses-and-routing.md) — `SoundBus`, sub-buses, fan-out
- [`audio-v2-analyzer.md`](./audio-v2-analyzer.md) — FFT spectrum analysis
- [`audio-v1-legacy.md`](./audio-v1-legacy.md) — `Sound`, `SoundTrack`, `AudioEngine`
- [`gotchas.md`](./gotchas.md) — autoplay, mobile, codec fallback
