# Audio Gotchas

## 1. Autoplay is blocked everywhere

Chrome, Firefox, Safari (desktop & iOS), and most embedded WebViews start the `AudioContext` in `"suspended"` state until the user has interacted with the page (click, key, touch). Trying to play a sound before this is *silent* — the source node starts but produces no output.

### How v2 handles it

`_WebAudioEngine` registers a single `document` click listener and calls `audioContext.resume()` from inside it (`webAudioEngine.ts:144, 495-498`). It also pops up an unmute button overlay (`_WebAudioUnmuteUI` at `webAudioEngine.ts:134`).

### When to call `unlockAsync` manually

If you pass `resumeOnInteraction: false`, *you* are responsible:

```ts
canvas.addEventListener("pointerdown", async () => {
    await engine.unlockAsync();
    backgroundMusic.play();
}, { once: true });
```

If you call `play()` *before* the context is running, the sound goes into `SoundState.FailedToStart` (`soundState.ts:23-24`). Re-call `play()` after resume.

## 2. `AudioContext` can re-suspend mid-session

OSes suspend audio for power saving (tab backgrounded, headphone unplug, phone call on iOS). The browser fires `statechange` → `"suspended"` or `"interrupted"`. v2 catches this and starts a polling timer on `resumeOnPauseRetryInterval` (`webAudioEngine.ts:481-489`). Tune via:

```ts
CreateAudioEngineAsync({
    resumeOnPause: true,
    resumeOnPauseRetryInterval: 250,   // poll 4× per second
});
```

Set `resumeOnPause: false` to take manual control.

## 3. iOS-specific quirks

### Ringer switch turns off Web Audio

If the iPhone hardware ringer switch is muted, **all Web Audio is silent**, even if the page has user interaction. v2's workaround: on the first gesture it creates an `HTMLAudioElement` playing 0.0001 s of silence in a loop (`webAudioEngine.ts:505-526`). The element is started and immediately paused so it does not trigger iOS' "now playing" detection (which throttles the tab to 30 FPS). The element is resumed only while sounds are actually playing (`webAudioEngine.ts:430-448`).

### `MediaElementAudioSourceNode` and CORS

If you stream audio from a different origin, the `<audio>` element must have `crossOrigin = "anonymous"` set **and** the server must return `Access-Control-Allow-Origin`. Otherwise the spectrum is zeroed by browser security and the analyzer returns silence.

### iOS audio glitches with `OfflineAudioContext`

`OfflineAudioContext` cannot be `close()`d — v2 detects this and skips the close in `dispose()` (`webAudioEngine.ts:317`). Always state-checks first.

## 4. Format fallback

The v2 helper auto-picks among multiple URLs:

```ts
await CreateSoundAsync("music", [
    "/audio/music.opus",   // best, but Safari < 17 lacks it
    "/audio/music.ogg",    // FF/Chrome support, not Safari
    "/audio/music.aac",    // Safari & iOS
    "/audio/music.mp3",    // ubiquitous fallback
]);
```

The engine probes each via `audio.canPlayType(mimeType)` (`webAudioEngine.ts:355-357`). Supported MIME map at `webAudioEngine.ts:61-71`:

| Extension | MIME |
|---|---|
| `aac` | `audio/aac` |
| `ac3` | `audio/ac3` |
| `flac` | `audio/flac` |
| `m4a` | `audio/mp4` |
| `mp3` | `audio/mpeg; codecs="mp3"` |
| `mp4` | `audio/mp4` |
| `ogg` | `audio/ogg; codecs="vorbis"` |
| `wav` | `audio/wav` |
| `webm` | `audio/webm; codecs="vorbis"` |

Anything not in this map (`opus`, `aiff`, …) returns `false` from `isFormatValid` and is skipped — register the URL extension explicitly or pass `skipCodecCheck: true` to bypass.

### Recommended fallback chain for cross-browser music

```ts
["song.mp3"]                  // simplest, works everywhere
["song.aac", "song.ogg"]      // smaller files, Safari prefers AAC
["song.opus", "song.mp3"]     // best quality where supported
```

## 5. Spatial sounds need a listener

If you create a spatial sound but never enable / position the listener (`engine.listener`), the Web Audio `PannerNode` defaults the listener to `(0, 0, 0)` facing `-z`. That is fine for trivial scenes but desync as soon as the camera moves. Always:

```ts
const engine = await CreateAudioEngineAsync({ listenerEnabled: true });
engine.listener.attach(scene.activeCamera);
```

Without `listenerEnabled` (or any listener option), `_listener` stays `null` until the first read of `engine.listener` (`webAudioEngine.ts:172-174`). The lazy init causes one frame of delay where panning may be incorrect.

## 6. Panning model selection

- `"equalpower"` — cheap, but produces only left-right panning. No height/front-back cues.
- `"HRTF"` — ~10× more CPU per source. With dozens of HRTF sounds you can max out the audio thread on mobile.

Recommendation: use `"HRTF"` only for the dominant 1–4 directional sounds; bus the rest to a single `"equalpower"` `AudioBus`.

## 7. `maxDistance` only applies to `"linear"`

The Web Audio spec ignores `maxDistance` for `"inverse"` and `"exponential"` models. A sound 10 km away still produces (a tiny amount of) gain. Either:

- Use `"linear"` for hard cutoffs (`spatialDistanceModel: "linear", spatialMaxDistance: 50`).
- Use `"inverse"` + a manual `sound.stop()` when the listener exits a trigger volume.

## 8. `volume` ramps conflict

`AudioParam.linearRampToValueAtTime` rejects scheduling if another ramp is currently pending. The v2 `setVolume(v, options)` throws if a ramp is in progress (`audioEngineV2.ts:251-258`). Either:

```ts
sound.setVolume(0.5);                                   // immediate, cancels any ramp
sound.setVolume(0.5, { duration: 0.1, shape: "none" }); // immediate, explicit
```

…or wait for the previous ramp to finish (`engine.parameterRampDuration` defaults to 10 ms).

## 9. Streaming sounds and pause

`HTMLMediaElement.pause()` is *not* instant — there is buffer flush time. Calling `play()` again immediately after `pause()` on a `StreamingSound` may produce a click or repeated chunk. Prefer `stop()` + new `play()` if you don't need to resume from the same position.

## 10. Don't keep references to `_WebAudioStaticSound._instances`

The internal instance set (`abstractSound.ts:58`) is recycled — instances are removed when they end (`abstractSound.ts:247-262`). Hold references at your own peril; use `sound.activeInstancesCount` (`abstractSound.ts:73`) instead.

## 11. Disposing the engine kills everything

`engine.dispose()` calls `AudioContext.close()` (`webAudioEngine.ts:318-320`). After this, *no new sounds will ever play in this engine*. There is no `reset()` / `reopen()`. To restart audio create a fresh engine.

## 12. Engine cross-talk

`Instances` (`audioEngineV2.ts:13`) holds *all* live engines. `LastCreatedAudioEngine()` returns the most recent — handy for top-level helpers but a footgun in multi-engine apps. Always pass `engine` explicitly:

```ts
await CreateSoundAsync("a", url, options, myEngine);
```
