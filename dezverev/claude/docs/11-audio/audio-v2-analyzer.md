# Audio Analyzer

Every `AbstractAudioOutNode` (so every `AudioBus`, `MainAudioBus`, `StaticSound`, `StreamingSound`, and `AudioBus`-like node) exposes an `.analyzer: AbstractAudioAnalyzer` (`packages/dev/core/src/AudioV2/abstractAudio/abstractAudioOutNode.ts:28`). The analyzer wraps a Web Audio `AnalyserNode` and performs FFT spectrum / waveform extraction on the bus's signal in real time.

## Public surface

Defined at `packages/dev/core/src/AudioV2/abstractAudio/subProperties/abstractAudioAnalyzer.ts:57`:

```ts
abstract class AbstractAudioAnalyzer {
    abstract fftSize: 32|64|128|256|512|1024|2048|4096|8192|16384|32768;
    get frequencyBinCount(): number;        // always fftSize / 2
    abstract isEnabled: boolean;
    abstract minDecibels: number;           // default -100
    abstract maxDecibels: number;           // default  -30
    abstract smoothing: number;             // 0..1, default 0.8
    abstract enableAsync(): Promise<void>;
    abstract getByteFrequencyData(): Uint8Array;     // values 0..255
    abstract getFloatFrequencyData(): Float32Array;  // dB values
    abstract dispose(): void;
}
```

Implementation: `packages/dev/core/src/AudioV2/abstractAudio/subProperties/audioAnalyzer.ts:28`.

## Enabling

The analyzer is **off** by default. The first call to `enableAsync()` inserts an `_AudioAnalyzerSubNode` into the bus's sub-graph (`audioAnalyzer.ts:97-102`).

```ts
await sound.analyzer.enableAsync();
```

Two shortcuts:

1. Set `analyzerEnabled: true` in the creation options (any of `IStaticSoundOptions`, `IStreamingSoundOptions`, `IAudioBusOptions`).
2. Call `getByteFrequencyData()` / `getFloatFrequencyData()` before enabling — the analyzer auto-fires `enableAsync()` and returns an empty array for that one frame (`audioAnalyzer.ts:106-113`).

## Defaults

From `_AudioAnalyzerDefaults` (`abstractAudioAnalyzer.ts:4-9`):

| Property | Default |
|---|---|
| `fftSize` | `2048` → 1024 frequency bins |
| `minDecibels` | `-100` |
| `maxDecibels` | `-30` |
| `smoothing` | `0.8` |

## Reading data

```ts
const bins = sound.analyzer.frequencyBinCount;     // 1024 with default fftSize
const data = sound.analyzer.getByteFrequencyData(); // length === bins
// data[i] is 0..255, where 0 corresponds to minDecibels and 255 to maxDecibels.
```

The frequency for bin `i` is `i · sampleRate / fftSize`. With a 48 kHz context and `fftSize: 2048`, each bin covers ~23.4 Hz.

Float variant returns dB values directly (`audioAnalyzer.ts:117`), suitable for log-scale displays.

## Visualization example

```ts
const bus = await CreateAudioBusAsync("music", { analyzerEnabled: true, analyzerFFTSize: 1024 });
const track = await CreateStreamingSoundAsync("song", "/audio/song.mp3", { outBus: bus, autoplay: true });

const ctx = canvas.getContext("2d")!;
const bins = bus.analyzer.frequencyBinCount;     // 512
const data = new Uint8Array(bins);

scene.onBeforeRenderObservable.add(() => {
    const arr = bus.analyzer.getByteFrequencyData();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const barW = canvas.width / bins;
    for (let i = 0; i < bins; i++) {
        const h = (arr[i] / 255) * canvas.height;
        ctx.fillRect(i * barW, canvas.height - h, barW, h);
    }
});
```

## Per-node, not global

Each call to `.analyzer` on a different node spins up an *independent* `AnalyserNode`. Want to analyze the master mix? Read from `engine.defaultMainBus.analyzer` rather than per-sound:

```ts
const main = engine.defaultMainBus!;
await main.analyzer.enableAsync();
const masterFFT = () => main.analyzer.getByteFrequencyData();
```

## Legacy `Analyser` class

The v1 `packages/dev/core/src/Audio/analyser.ts:13` (`class Analyser`) provides the same Web Audio `AnalyserNode` but constructs it directly off `audioEngine.audioContext` and exposes a debug-canvas helper (`drawDebugCanvas`). Internally it has no connection to v2 sub-graphs — connect it manually via `connectAudioNodes(input, output)`. New code should prefer the v2 `bus.analyzer` API.
