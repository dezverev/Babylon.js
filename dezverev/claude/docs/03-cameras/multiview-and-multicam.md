# Multiple cameras: viewports, layerMask, split-screen, per-camera post-processes

A `Scene` can render through either a single `activeCamera` *or* a list of
`activeCameras`. The latter is the engine's mechanism for split-screen,
picture-in-picture, mini-maps, security-camera composites, and anything else
that needs more than one POV per frame.

## The two scene properties

```ts
// scene.ts:1473
private _activeCameras: Nullable<Camera[]>;

// scene.ts:1477
public get activeCameras(): Nullable<Camera[]>;
public set activeCameras(cameras: Nullable<Camera[]>);

// scene.ts:1497
public _activeCamera: Nullable<Camera>;
public get activeCamera(): Nullable<Camera>;
public set activeCamera(value: Nullable<Camera>);
```

Setting `activeCameras` also installs an internal `_ObserveArray` proxy that
fires `onActiveCamerasChanged` whenever the array contents change
(`scene.ts:1487-1491`).

The render loop checks `activeCameras` first (`scene.ts:5587-5598`):

```ts
if (this.activeCameras && this.activeCameras.length > 0) {
    for (let cameraIndex = 0; cameraIndex < this.activeCameras.length; cameraIndex++) {
        const camera = this.activeCameras[cameraIndex];
        camera.update();
        if (camera.cameraRigMode !== Constants.RIG_MODE_NONE) {
            for (let index = 0; index < camera._rigCameras.length; index++) {
                camera._rigCameras[index].update();
            }
        }
    }
} else if (this.activeCamera) {
    this.activeCamera.update();
    // ...rig sub-cameras
}
```

The actual render dispatch likewise iterates the multi-cam list and calls
`_processSubCameras` per camera (`scene.ts:5657-5666`):

```ts
if (this.activeCameras && this.activeCameras.length > 0) {
    for (let cameraIndex = 0; cameraIndex < this.activeCameras.length; cameraIndex++) {
        this._processSubCameras(this.activeCameras[cameraIndex], cameraIndex > 0);
    }
} else {
    if (!this.activeCamera) { throw new Error("No camera defined"); }
    this._processSubCameras(this.activeCamera, !!this.activeCamera.outputRenderTarget);
}
```

The second argument (`cameraIndex > 0`) tells `_processSubCameras` whether
to clear the framebuffer — only the **first** camera in `activeCameras`
clears; subsequent ones composite on top.

Side-effect: if you populate `activeCameras` but also set `activeCamera`, the
scene uses `activeCameras` for rendering, but `activeCamera` is still treated
as the "currently focused" camera for things like custom render targets
(`scene.ts:5627`) and pre-pass setup. A common pattern is to keep
`activeCamera = activeCameras[0]` for consistency.

## Viewports — split-screen

`Viewport(x, y, width, height)` is **normalized** in `[0, 1]` of the render
target. `camera.viewport` (`camera.ts:333`) is consumed by the engine when
the render pass binds the framebuffer.

### Horizontal split (left half + right half)

```ts
import { ArcRotateCamera, FreeCamera, Vector3, Viewport } from "@babylonjs/core";

const camA = new ArcRotateCamera("A", -Math.PI/2, Math.PI/3, 8, Vector3.Zero(), scene);
const camB = new FreeCamera("B", new Vector3(0, 5, -10), scene);
camB.setTarget(Vector3.Zero());

// Left half of canvas
camA.viewport = new Viewport(0,   0, 0.5, 1.0);
// Right half of canvas
camB.viewport = new Viewport(0.5, 0, 0.5, 1.0);

// Tell the scene to render BOTH every frame:
scene.activeCameras = [camA, camB];
scene.activeCamera = camA;

camA.attachControl(false);
// camB controlled by AI / another player — don't attachControl,
// or attach to a different element via a custom input.
```

### Vertical split

```ts
camA.viewport = new Viewport(0, 0.5, 1.0, 0.5);  // top
camB.viewport = new Viewport(0, 0,   1.0, 0.5);  // bottom
```

### Picture-in-picture (minimap)

```ts
mainCam.viewport = new Viewport(0, 0, 1, 1);              // full screen
miniCam.viewport = new Viewport(0.8, 0.8, 0.18, 0.18);    // top-right 18%
miniCam.mode = Camera.ORTHOGRAPHIC_CAMERA;
miniCam.orthoLeft = -50; miniCam.orthoRight = 50;
miniCam.orthoBottom = -50; miniCam.orthoTop = 50;
miniCam.setTarget(Vector3.Zero());
miniCam.position = new Vector3(0, 100, 0); // top-down

scene.activeCameras = [mainCam, miniCam];
```

Because `miniCam` is *not* the first camera, the framebuffer is **not**
cleared before its render — so it composites on top of the main view.

### 2x2 quad-split

```ts
const cams: Camera[] = [];
const quads = [
    [0,   0.5, 0.5, 0.5], // TL
    [0.5, 0.5, 0.5, 0.5], // TR
    [0,   0,   0.5, 0.5], // BL
    [0.5, 0,   0.5, 0.5], // BR
];
quads.forEach(([x, y, w, h], i) => {
    const c = new FreeCamera("p" + i, somePos(i), scene);
    c.viewport = new Viewport(x, y, w, h);
    cams.push(c);
});
scene.activeCameras = cams;
```

## layerMask — hide things per camera

```ts
public layerMask: number = 0x0fffffff; // camera.ts:340
```

A mesh is drawn only if `mesh.layerMask & camera.layerMask !== 0`. Use this to:

- Hide GUI / debug meshes from screenshot-grabbing render-target cameras.
- Give each split-screen player a different "personal HUD" mesh layer.
- Render volumetric / outline passes only on certain cameras.

```ts
const HUD_LAYER  = 0x10000000;
const WORLD_LAYER= 0x00000001;

worldMesh.layerMask = WORLD_LAYER;
playerHUDMesh.layerMask = HUD_LAYER;

camA.layerMask = WORLD_LAYER | HUD_LAYER;   // sees both
camRecording.layerMask = WORLD_LAYER;       // never sees the HUD
```

`scene.defaultCameraLayerMask` (`scene.ts:1826`, default `0x0fffffff`) is the
mask new cameras inherit. Override before instantiating cameras to set a
project-wide convention.

## Per-camera post-processes

Each camera owns its own post-process chain (`camera.ts:447`,
`camera.attachPostProcess` / `detachPostProcess` at `camera.ts:817` / `:845`).
With multi-cam rendering, this means:

```ts
import { BlurPostProcess, Vector2 } from "@babylonjs/core";

const blur = new BlurPostProcess("dofBlur", new Vector2(1, 0), 4, 1.0, camA);
// blur is attached to camA only — camB renders untouched.
```

For shared post-processes use `scene.postProcessManager` / a
`DefaultRenderingPipeline` and explicitly assign cameras:

```ts
const pipeline = new DefaultRenderingPipeline("default", true, scene, [camA]);
pipeline.bloomEnabled = true;
// camB is unaffected — only camA sees bloom.
```

## Per-camera render targets

`camera.customRenderTargets: RenderTargetTexture[]` (`camera.ts:381`) lists
auxiliary render targets that should be rendered *before* the camera's own
pass. These are rendered for every camera that lists them. A common pattern:

```ts
const mirrorRT = new MirrorTexture(...);
camMirror.customRenderTargets.push(mirrorRT);
// mirrorRT.activeCamera = camMirror;  // optional override
```

Inside `_renderRenderTarget` the scene picks `renderTarget.activeCamera ||
this.activeCamera` as the POV used to render that texture
(`scene.ts:5627`).

`camera.outputRenderTarget` (`camera.ts:387`) is the inverse — the camera
renders **into** that target instead of the canvas. This is how WebXR writes
to the HMD framebuffer.

## Picking with multiple cameras

`scene.pick` uses `scene.activeCamera` by default — pass an explicit camera
when you have a split-screen and want to pick relative to the camera under
the mouse:

```ts
const cameraUnderMouse = scene.cameraToUseForPointers
    ? scene.cameraToUseForPointers
    : (pointerX < canvasW / 2 ? camA : camB);
const pick = scene.pick(pointerX, pointerY, undefined, undefined, cameraUnderMouse);
```

`scene.cameraToUseForPointers` is the official "pin pointer math to this
camera regardless of which is active" lever for split-screen UIs.

## attachControl with multiple cameras

Only one camera should receive a given input device or you'll get
duplicated events. Two strategies:

- **Per-player input device** — e.g. `camA.attachControl()` for keyboard +
  mouse, and `camB.inputs.addGamepad()` only (and don't `attachControl` to
  keyboard/mouse for `camB`).
- **Custom inputs that filter by region** — write an input that ignores
  pointer events outside its camera's `viewport`. The camera's
  `viewport` extents combined with `engine.getRenderWidth/Height` are all
  you need.

## Constraints / gotchas

- The render loop iterates `activeCameras` from index `0` upward. The
  framebuffer is cleared only for index `0`, so put the "background" camera
  first.
- `activeCameras = []` is *not* the same as `activeCameras = null`. An
  empty array still passes the `length > 0` check (false), so the loop
  falls through to `activeCamera`. The scene defaults to
  `activeCameras = []` in its constructor (`scene.ts:2035`).
- Disposing a camera removes it from `activeCameras` automatically
  (`scene.ts:3129-3134`).
- Custom-render-target cameras (`camera.customRenderTargets`) **must** be
  fully ready for `scene.isReady(true)` to return true
  (`scene.ts:2508-2518`).
- Each camera has its own `_activeMeshes: SmartArray<AbstractMesh>` for
  per-frame culled mesh tracking (`camera.ts:450`). The scene clears them
  via `freeActiveMeshes` (`scene.ts:4516-4533`) over both `activeCamera`
  and every `activeCameras` entry — so you can rely on
  `camera.getActiveMeshes()` per camera being correct in split-screen.
- Each camera also has its own unique `renderPassId` (`camera.ts:485`).
  Multi-camera scenes therefore safely interleave render passes without
  clobbering pass-id-keyed state.

## Concrete two-player split-screen example

```ts
import {
    Engine, Scene, ArcRotateCamera, FreeCamera, Vector3, Viewport
} from "@babylonjs/core";

const engine = new Engine(canvas, true);
const scene  = new Scene(engine);

// Player 1: orbital, mouse/keyboard on canvas, top half
const cam1 = new ArcRotateCamera("p1", -Math.PI/2, Math.PI/3, 10,
                                 Vector3.Zero(), scene);
cam1.viewport = new Viewport(0, 0.5, 1, 0.5);
cam1.attachControl(false);

// Player 2: free, controlled by gamepad only, bottom half
const cam2 = new FreeCamera("p2", new Vector3(0, 2, -10), scene);
cam2.setTarget(Vector3.Zero());
cam2.viewport = new Viewport(0, 0, 1, 0.5);
cam2.inputs.clear();   // remove default keyboard/mouse
cam2.inputs.addGamepad?.(); // if you've installed the gamepad input
cam2.attachControl(false);

// Each player sees a different HUD layer
cam1.layerMask = 0x0fffffff & ~0x40000000;
cam2.layerMask = 0x0fffffff & ~0x20000000;
p1HudMesh.layerMask = 0x40000000;
p2HudMesh.layerMask = 0x20000000;

scene.activeCameras = [cam1, cam2];
scene.activeCamera  = cam1;       // keep pointer math anchored to cam1

scene.cameraToUseForPointers = cam1;

engine.runRenderLoop(() => scene.render());
```

Both viewports render into the same WebGL canvas each frame; the engine
clears once (before cam1), draws cam1's view into the top half, then draws
cam2's view into the bottom half without clearing — so both halves coexist
on screen.

## Multi-cam + rig cameras

The render loop at `scene.ts:5587-5606` explicitly recurses into
`camera._rigCameras` for each entry of `activeCameras`. So you can put a
`AnaglyphArcRotateCamera` (two-eye rig) into `activeCameras` alongside a
regular camera and get a mini "preview" of one inside the other — the rig
sub-cameras' viewports compose with the parent's. Be careful: rig modes
also assign viewports automatically (see `xr-and-stereo-cameras.md`), so
you usually want one or the other, not both.
