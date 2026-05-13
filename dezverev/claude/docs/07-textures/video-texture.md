# Video Texture

A `VideoTexture` wraps an `HTMLVideoElement` and continuously uploads each video frame to a GPU texture. Source: `packages/dev/core/src/Materials/Textures/videoTexture.ts:79`.

---

## Construction

```ts
constructor(
    name: Nullable<string>,
    src: string | string[] | HTMLVideoElement,
    scene: Nullable<Scene>,
    generateMipMaps?: boolean,      // default false
    invertY?: boolean,              // default false (video already top-down in browser)
    samplingMode?: number,          // default Texture.TRILINEAR_SAMPLINGMODE
    settings?: Partial<VideoTextureSettings>,
    onError?: Nullable<(message?: string, exception?: any) => void>,
    format?: number                 // default Constants.TEXTUREFORMAT_RGBA
);

interface VideoTextureSettings {
    autoPlay?: boolean;             // default true
    muted?: boolean;
    loop?: boolean;                 // default true
    autoUpdateTexture: boolean;     // default true — push to GPU each render frame
    poster?: string;                // image displayed until video starts
    format?: number;
    independentVideoSource?: boolean;  // skip Babylon's playback control
}
```

`src` can be:

- a string URL → Babylon creates a `<video>` element and sets `video.src = url`.
- an array of strings → multiple `<source>` children for fallback formats.
- an existing `HTMLVideoElement` → Babylon attaches to that element directly.

```ts
const tv = new BABYLON.VideoTexture(
    "tv", ["/clips/promo.webm", "/clips/promo.mp4"], scene,
    /*mip*/ false, /*invertY*/ false,
    BABYLON.Texture.TRILINEAR_SAMPLINGMODE,
    { autoPlay: true, loop: true, muted: true, autoUpdateTexture: true }
);

const screen = BABYLON.MeshBuilder.CreatePlane("screen", { width: 16, height: 9 }, scene);
const mat = new BABYLON.StandardMaterial("screenMat", scene);
mat.diffuseTexture = tv;
mat.emissiveColor = BABYLON.Color3.White();
mat.disableLighting = true;
screen.material = mat;
```

---

## Internal pipeline

`videoTexture.ts:181` onward:

1. Constructor stores `_settings` (`videoTexture.ts:183`) merging defaults `{ autoPlay: true, loop: true, autoUpdateTexture: true }` with the user override.
2. `_getVideo(src)` (`:263`) either uses the supplied element or creates `<video>`. CORS is set via `Tools.SetCorsBehavior`. For array of URLs, `<source>` children are appended.
3. If WebGPU and `engine.createExternalTexture` exists, a `GPUExternalTexture` is created (`:202`) — zero-copy hardware video sampling.
4. `<video>` attributes are wired from settings (`:205-228`):
   - `video.poster = settings.poster`
   - `video.autoplay`, `video.loop`, `video.muted`
   - `playsinline` attribute (required on iOS to avoid full-screen takeover)
5. Event listeners are attached:
   - `paused`, `seeked`, `loadeddata` → `_updateInternalTexture`
   - `emptied` → `_reset` (drops the GPU texture)
   - `canplay` (or `play` if a poster is shown without autoplay) → `_createInternalTexture`
6. If `autoPlay`, `_handlePlay()` calls `video.play()`. If it rejects with `NotAllowedError`, Babylon tries again with `muted = true` and, failing that, fires the `onUserActionRequestedObservable` (`:97`).

---

## Autoplay gotchas

Modern browsers block `video.play()` without a user gesture when the video has audio. Babylon's strategy (`videoTexture.ts:131-153`):

1. Try `video.play()`.
2. If rejected with `NotAllowedError`:
   - If `onUserActionRequestedObservable` has observers, fire it and stop. The app is expected to wait for a click and call `video.play()` manually.
   - Otherwise, force `video.muted = true` and try again.
3. Any other rejection → call user `onError` or `Logger.Error`.

Patterns for handling the "needs user gesture" case:

```ts
const tv = new BABYLON.VideoTexture("tv", "/video.mp4", scene, false, false,
    BABYLON.Texture.TRILINEAR_SAMPLINGMODE,
    { autoPlay: true, muted: false, loop: true, autoUpdateTexture: true });

tv.onUserActionRequestedObservable.add(() => {
    showOverlay("Click to start audio");
    canvas.addEventListener("pointerdown", () => {
        hideOverlay();
        tv.video.play();   // will succeed inside the user-gesture handler
    }, { once: true });
});
```

For **silent** background video (most common 3D-scene use case) keep `muted: true` and `autoPlay: true` — that always works.

---

## Frame upload

`autoUpdateTexture: true` (the default) installs a per-frame hook via `scene.onBeforeRenderObservable` (set up indirectly through the InternalTexture, see `engine.videoTexture` extension). Each frame, if `video.readyState >= HAVE_CURRENT_DATA` and `currentTime` changed, the engine uploads via `engine.updateVideoTexture(...)`.

When `autoUpdateTexture: false` you must call `tv.updateTexture(/*isVisible*/ true)` yourself when you want a new frame on the GPU — handy for paused frames or fixed time stamps:

```ts
const tv = new BABYLON.VideoTexture("tv", url, scene, false, false,
    BABYLON.Texture.TRILINEAR_SAMPLINGMODE,
    { autoPlay: false, autoUpdateTexture: false });
tv.video.currentTime = 5.5;
tv.video.addEventListener("seeked", () => tv.updateTexture(true));
```

When the texture has not yet received any video frames (e.g. before `canplay`), Babylon optionally renders the `poster` image as a temporary InternalTexture (`videoTexture.ts:235`).

---

## WebGPU external textures

When running on WebGPU, the `ExternalTexture` path (`externalTexture.ts`) lets the GPU sample directly from the video decoder's surface — no per-frame copy. Babylon creates it implicitly (`videoTexture.ts:200-203`):

```ts
const createExternalTexture = engineWebGPU?.createExternalTexture;
if (createExternalTexture) {
    this._externalTexture = createExternalTexture.call(engineWebGPU, this.video);
}
```

Materials that bind a `VideoTexture` on WebGPU automatically use the external texture path when available.

---

## Non-POT video sizes and wrap modes

When the video dimensions are not powers of two on WebGL (rare these days but possible on some hardware), Babylon disables mipmaps and forces `CLAMP_ADDRESSMODE` for the wrap modes (`videoTexture.ts:297-304`):

```ts
if (!engine.needPOTTextures || (IsExponentOfTwo(video.videoWidth) && IsExponentOfTwo(video.videoHeight))) {
    this.wrapU = Texture.WRAP_ADDRESSMODE;
    this.wrapV = Texture.WRAP_ADDRESSMODE;
} else {
    this.wrapU = Texture.CLAMP_ADDRESSMODE;
    this.wrapV = Texture.CLAMP_ADDRESSMODE;
    this._generateMipMaps = false;
}
```

For WebGL2 and WebGPU, `needPOTTextures` is false — wrap modes can be whatever you set.

---

## Camera feed (`VideoTexture.CreateFromWebCam`)

Loaded via the `engine.videoTexture` extension. Returns a Promise-style API:

```ts
BABYLON.VideoTexture.CreateFromWebCamAsync(scene, {
    minWidth: 1280, maxWidth: 1920,
    minHeight: 720, maxHeight: 1080,
    deviceId: "...",   // optional, from navigator.mediaDevices.enumerateDevices()
}).then((tex) => {
    mat.diffuseTexture = tex;
}).catch(err => console.error("Webcam denied", err));
```

This uses `navigator.mediaDevices.getUserMedia` and assigns the resulting `MediaStream` to the video element's `srcObject`. Requires HTTPS and explicit user permission.

---

## Troubleshooting checklist

| Symptom | Cause / Fix |
|---------|-------------|
| Video plays but texture stays black | `autoUpdateTexture: false` and you never called `updateTexture()`. Or video is paused. |
| `NotAllowedError` in console, video silent | Browser autoplay policy. Set `muted: true` or trigger play on user gesture. |
| iOS full-screens the video | Missing `playsinline` attribute. Babylon sets this automatically (`videoTexture.ts:219`); ensure you didn't pass an `<video>` element where you stripped it. |
| Black flash on first frame | No `poster` configured. Set `settings.poster: "/preview.jpg"`. |
| Audio out of sync | If you're driving multiple VideoTextures, set `independentVideoSource: true` and manage `play/pause/currentTime` yourself for synchronization. |
| CORS warning, texture remains pink | The video URL is cross-origin without `Access-Control-Allow-Origin`. Either host video same-origin, or use `Tools.SetCorsBehavior` and ensure server sends correct headers. |
| Mipmaps look stale | Video textures usually `generateMipMaps: false` since regenerating every frame is expensive. Use TRILINEAR with a precomputed mip pyramid only for static frames. |

---

## Lifecycle

`dispose()` (inherited) chains through to:

1. Remove the per-frame update hook (engine extension).
2. `RemoveSource(video)` (`videoTexture.ts:16`) — null `srcObject`, blank `src`, remove `<source>` children. Without this the browser may keep the video decoder alive and continue streaming.
3. `releaseInternalTexture()` decrements the GPU texture ref-count.

If you supplied an existing `<video>` element, it stays in the DOM (Babylon doesn't own it). Otherwise the disposal removes the element.

```ts
const tv = new BABYLON.VideoTexture("tv", "/video.mp4", scene);
// ... later
tv.dispose();          // stops upload, frees GPU texture, releases <video>
```

---

Next: `cube-and-ibl-textures.md`.
