# VideoDome

`VideoDome` is the video counterpart of `PhotoDome`. It plays a 360 (or 180) video on the inside of a sphere using a `VideoTexture` and `BackgroundMaterial`. Everything in `photo-dome.md` (projection modes, `halfDome`, `useDirectMapping`, `fovMultiplier`) applies here too — this doc covers the video-specific bits.

Source: `packages/dev/core/src/Helpers/videoDome.ts:15` (extends `TextureDome<VideoTexture>` at `packages/dev/core/src/Helpers/textureDome.ts:20`).

## Constructor

Same shape as `PhotoDome` (inherited from `TextureDome`):

```ts
new VideoDome(
  name: string,
  urlsOrElement: string | string[] | HTMLVideoElement,
  options: {
    resolution?: number;       // default 32
    clickToPlay?: boolean;     // play on pointer-down on the dome
    autoPlay?: boolean;        // default true; passed to VideoTexture
    loop?: boolean;            // default true; passed to VideoTexture
    size?: number;             // sphere diameter
    poster?: string;           // poster image while video loads
    faceForward?: boolean;     // default true
    useDirectMapping?: boolean;
    halfDomeMode?: boolean;
    crossEyeMode?: boolean;
    generateMipMaps?: boolean;
    mesh?: Mesh;
  },
  scene: Scene,
  onError?: (message?: string, exception?: any) => void
)
```
`VideoDome._initTexture` (`videoDome.ts:52-76`) wires the options into a `VideoTextureSettings` object and constructs a `VideoTexture`:

```ts
const tempOptions: VideoTextureSettings = {
  loop: options.loop,
  autoPlay: options.autoPlay,
  autoUpdateTexture: true,   // hardcoded
  poster: options.poster,
};
const texture = new VideoTexture(
  (this.name || "videoDome") + "_texture",
  urlsOrElement,
  scene,
  options.generateMipMaps,
  this._useDirectMapping,    // inverts Y inside VideoTexture when false
  Texture.TRILINEAR_SAMPLINGMODE,
  tempOptions
);
```

## Projection modes

Same as `PhotoDome`: `MODE_MONOSCOPIC` (`0`), `MODE_TOPBOTTOM` (`1`), `MODE_SIDEBYSIDE` (`2`). Set with `dome.videoMode = VideoDome.MODE_TOPBOTTOM` (`videoDome.ts:38-47`).

## Poster, autoplay, clickToPlay

- `options.poster`: a still image URL displayed by the underlying `<video>` element before playback starts. Pass through to `VideoTextureSettings.poster`.
- `options.autoPlay`: defaults to `true` (see `textureDome.ts:227`). Browsers will **silently refuse autoplay with audio** unless the video is muted; if your dome stays black, mute the underlying video (see below) or gate startup on a user gesture.
- `options.clickToPlay`: when `true`, registers a `POINTERDOWN` observer that calls `videoTexture.video.play()` if the click hits the dome mesh (`videoDome.ts:64-71`). Pairs well with autoplay disabled or a non-muted video.
- `options.loop`: defaults to `true`. Forwarded to the `<video>` element via `VideoTextureSettings`.

## Driving the underlying `<video>`

`dome.videoTexture` exposes the `VideoTexture`. Its `.video` field is the actual `HTMLVideoElement`. Everything the DOM Video API supports is available:

```ts
const dome = new VideoDome("vd", "movie.mp4", { autoPlay: false }, scene);

const v = dome.videoTexture.video;
v.muted = true;       // required for autoplay-with-sound restrictions
v.volume = 0.5;
v.currentTime = 30;
await v.play();
v.pause();
v.addEventListener("ended", () => console.log("done"));
```

There is no Babylon-side wrapper for play/pause/mute — go to the element directly. Multiple URLs are supported as fallback sources by `VideoTexture` when you pass `string[]`.

## On-mute / autoplay rule (browser)

Modern browsers (Chrome, Safari, Firefox) block autoplay of media **with audio** unless one of the following is true:

1. The page has user-engagement (a click or key event already happened).
2. The video is muted.

`VideoDome` itself does nothing special. If `autoPlay: true` produces a black dome, set `dome.videoTexture.video.muted = true` either before construction (via a pre-made `HTMLVideoElement` passed as the texture argument) or immediately after. Alternatively use `clickToPlay: true` and let the first pointer-down kick off playback.

## Stereo example (top-bottom 360 video, headset-friendly)

```ts
import { VideoDome } from "@babylonjs/core/Helpers/videoDome";

const dome = new VideoDome(
  "movie",
  ["movie.mp4", "movie.webm"],   // fallback list
  {
    resolution: 32,
    clickToPlay: false,
    autoPlay: true,
    loop: true,
    size: 1000,
    faceForward: true,
    useDirectMapping: true,
  },
  scene
);
dome.videoMode = VideoDome.MODE_TOPBOTTOM;
dome.videoTexture.video.muted = true; // satisfy autoplay policy
dome.videoTexture.video.playsInline = true;

dome.onLoadObservable.add(() => console.log("first frame ready"));
```

## Disposal

`videoDome.ts:83-87` overrides `dispose` to remove the texture-load and pointer observers before delegating to `TextureDome.dispose`. The underlying `VideoTexture` (and its `<video>` element) is disposed because `super.dispose` calls `this._texture.dispose()`.

## Caveats specific to video

- `VideoTexture.autoUpdateTexture` is hardcoded to `true` in the dome init (`videoDome.ts:53`). The texture is reuploaded every frame the video plays — that's the GPU cost of 360 video.
- DRM/encrypted streams: pass a pre-made `HTMLVideoElement` configured with EME instead of a URL.
- iOS Safari often demands `playsInline = true` to avoid full-screen takeover.
