# Camera (base class)

`Camera` extends `Node` and defines: projection mode, viewport, near/far, FOV,
layer mask, render pass id, custom render targets, post-process stack, and the
rig system. Every concrete camera subclasses it and overrides `_getViewMatrix()`
(and sometimes `getProjectionMatrix()` for VR rigs).

Source: `packages/dev/core/src/Cameras/camera.ts` (1599 lines).

## Constructor

```ts
// camera.ts:474
constructor(
    name: string,
    position: Vector3,
    scene?: Scene,
    setActiveOnSceneIfNoneActive = true
)
```

Side effects performed in the constructor (`camera.ts:474-486`):
1. Calls `Node` constructor.
2. Sets `layerMask = scene.defaultCameraLayerMask` (default `0x0fffffff`).
3. Calls `scene.addCamera(this)`.
4. If `setActiveOnSceneIfNoneActive` and `scene.activeCamera == null`, becomes the active camera.
5. Allocates a unique `renderPassId` via `engine.createRenderPassId(...)`.

Because of step 3-4, simply calling `new ArcRotateCamera(...)` is enough to
make the scene render through it.

## Projection mode constants

```ts
// camera.ts:59-64
public static readonly PERSPECTIVE_CAMERA = Constants.PERSPECTIVE_CAMERA;   // 0
public static readonly ORTHOGRAPHIC_CAMERA = Constants.ORTHOGRAPHIC_CAMERA; // 1
```

Switch projection at runtime:

```ts
camera.mode = Camera.ORTHOGRAPHIC_CAMERA;
camera.orthoLeft   = -10;
camera.orthoRight  =  10;
camera.orthoBottom = -10;
camera.orthoTop    =  10;
```

The setter cascades the mode to every rig camera (`camera.ts:309-316`), so a
stereoscopic rig stays consistent.

## FOV mode constants

```ts
// camera.ts:70-74
public static readonly FOVMODE_VERTICAL_FIXED   = Constants.FOVMODE_VERTICAL_FIXED;
public static readonly FOVMODE_HORIZONTAL_FIXED = Constants.FOVMODE_HORIZONTAL_FIXED;

public fov = 0.8;       // radians (~45.84°)   camera.ts:262
public fovMode = Camera.FOVMODE_VERTICAL_FIXED; // camera.ts:346
```

`FOVMODE_VERTICAL_FIXED` keeps the vertical extent constant when the canvas
aspect changes (the default — usually what you want). `FOVMODE_HORIZONTAL_FIXED`
fixes the horizontal extent instead.

`setFocalLength(focalMm, sensorMm = 36)` converts a real-camera focal length
into the radian `fov` (`camera.ts:269-271`).

## Near / far / depth

```ts
public minZ = 1;       // camera.ts:287
public maxZ = 10000.0; // camera.ts:295
public ignoreCameraMaxZ = false; // camera.ts:372
```

In perspective mode `minZ` is force-clamped to `0.1` if you set it to `≤ 0`
(see `camera.ts:965-967`). With `ignoreCameraMaxZ = true` the projection is
built with `zfar = 0`, producing an infinite-depth projection (useful for
skyboxes / huge outdoor scenes).

If `engine.useReverseDepthBuffer` is true, `minZ` and `maxZ` are swapped before
being passed to `Matrix.PerspectiveFovLHToRef`/`RHToRef` (`camera.ts:988-996`).

## Viewport

```ts
public viewport = new Viewport(0, 0, 1.0, 1.0); // camera.ts:333
```

`Viewport(x, y, width, height)` with **normalized** units in `[0, 1]`. The
engine multiplies these against the render-target dimensions during rendering.
This is the primary lever for split-screen — see `multiview-and-multicam.md`.

## Layer mask

```ts
public layerMask: number = 0x0fffffff; // camera.ts:340
```

A mesh is drawn by a camera iff `mesh.layerMask & camera.layerMask !== 0`.
Used to hide debug meshes from the main camera, isolate UI cameras, etc.
Scene-wide default lives in `scene.defaultCameraLayerMask` (`scene.ts:1826`).

## Oblique / orthographic projection

```ts
// camera.ts:155
public oblique: Nullable<IObliqueParams> = null;
//   { angle: number; length: number; offset: number }
```

When `mode === ORTHOGRAPHIC_CAMERA`, you must set the four ortho extents:

```ts
public orthoLeft:   Nullable<number>;  // camera.ts:188
public orthoRight:  Nullable<number>;  // camera.ts:207
public orthoBottom: Nullable<number>;  // camera.ts:226
public orthoTop:    Nullable<number>;  // camera.ts:245
```

If left `null`, the projection falls back to half the engine render size in
pixels (`camera.ts:998-999`):

```ts
const halfWidth  = engine.getRenderWidth()  / 2.0;
const halfHeight = engine.getRenderHeight() / 2.0;
x_left  = orthoLeft  ?? -halfWidth;
x_right = orthoRight ??  halfWidth;
// ...
Matrix.OrthoOffCenterLHToRef(...);
```

The same setters cascade to rig cameras (`camera.ts:191-194`, etc.).

Oblique projection (a sheared frustum used for isometric games / e.g.
SimCity-like top-down) is enabled by setting `camera.oblique = {angle, length,
offset}` together with `ORTHOGRAPHIC_CAMERA`. The code path lives in
`camera.ts:1001-1054` and dispatches to `Matrix.ObliqueOffCenter{LH|RH}ToRef`.

`screenArea` (`camera.ts:160-180`) returns the projected screen extents in
scene units (handy when you need to compute screen-space sizes from a
distance).

## Projection-matrix code path

`getProjectionMatrix(force?)` (`camera.ts:941-1070`) is the heart of the base
class:

1. Returns cached matrix if `_isSynchronizedProjectionMatrix()` (compares
   mode, minZ, maxZ, fov, aspectRatio, etc.) is true.
2. Perspective branch: `Matrix.PerspectiveFovLHToRef` or `RHToRef`, passing
   `fov`, aspect ratio, `minZ`, `maxZ`, the work matrix, the vertical-FOV-fixed
   flag, the engine half-Z-range flag, the `projectionPlaneTilt`, and the
   reverse-depth flag.
3. Orthographic branch: `Matrix.OrthoOffCenter{LH|RH}ToRef` (or
   `Matrix.ObliqueOffCenter{LH|RH}ToRef` when `oblique` is set).
4. Fires `onProjectionMatrixChangedObservable`.

Use `freezeProjectionMatrix(projection?)` / `unfreezeProjectionMatrix()`
(`camera.ts:922-934`) when nothing about your projection ever changes — it
short-circuits the synchronization check.

## View-matrix code path

`getViewMatrix(force?)` (`camera.ts:884-914`) returns the cached
`_computedViewMatrix` unless `_isSynchronizedViewMatrix()` reports a change.
The actual work is delegated to `_getViewMatrix()`, which the base class
implements as the identity (`camera.ts:874-877`) — subclasses always
override. For example `TargetCamera._getViewMatrix` builds a `LookAtLHToRef`
matrix from `position`, `_currentTarget` and `upVector`
(`targetCamera.ts:459-490`).

`getViewMatrix` also:
- inverts the result into `_worldMatrix` (`camera.ts:910`),
- writes the world translation into `_globalPosition` (`camera.ts:911`),
- fires `onViewMatrixChangedObservable`,
- bumps `_hasMoved` (also exposed via `camera.hasMoved`, reset at the start
  of `update()`).

## Rig modes

```ts
// camera.ts:80-110
public static readonly RIG_MODE_NONE                            = ...;
public static readonly RIG_MODE_STEREOSCOPIC_ANAGLYPH            = ...;
public static readonly RIG_MODE_STEREOSCOPIC_SIDEBYSIDE_PARALLEL = ...;
public static readonly RIG_MODE_STEREOSCOPIC_SIDEBYSIDE_CROSSEYED= ...;
public static readonly RIG_MODE_STEREOSCOPIC_OVERUNDER           = ...;
public static readonly RIG_MODE_STEREOSCOPIC_INTERLACED          = ...;
public static readonly RIG_MODE_VR                               = ...;
public static readonly RIG_MODE_CUSTOM                           = ...;
```

`setCameraRigMode(mode, rigParams)` (`camera.ts:1298-1337`):
1. Disposes any current `_rigCameras`.
2. Stores `interaxialDistance` (default `0.0637 m`) and derives
   `stereoHalfAngle` in radians.
3. Calls `createRigCamera(name + "_L", 0)` and `createRigCamera(name + "_R", 1)`
   (subclasses override `createRigCamera`).
4. Calls protected `_setRigMode(rigParams)` which a subclass binds to a
   helper such as `_SetStereoscopicAnaglyphRigMode(this)` — covered in
   `xr-and-stereo-cameras.md`.

`_updateRigCameras` (`camera.ts:1386-1398`) keeps `minZ`/`maxZ`/`fov`/`upVector`
in sync each frame and, for anaglyph specifically, shares the viewport between
both eyes.

`leftCamera`, `rightCamera`, `getLeftTarget()`, `getRightTarget()` give you
typed handles to the rig (`camera.ts:1256-1293`).

## Post processes

```ts
public attachPostProcess(postProcess: PostProcess, insertAt = null): number; // camera.ts:817
public detachPostProcess(postProcess: PostProcess): void;                    // camera.ts:845
```

Each camera owns its `_postProcesses: Array<Nullable<PostProcess>>`
(`camera.ts:447`). When `_cascadePostProcessesToRigCams()` runs
(`camera.ts:783-808`), each rig sub-camera receives the same chain plus its
own `_rigPostProcess` (e.g. the anaglyph composite).

A camera can also render its `customRenderTargets[]` (`camera.ts:381`) and
finally write to `outputRenderTarget` instead of the screen
(`camera.ts:387`) — that is the hook WebXR uses to write into the HMD
framebuffer.

## attachControl / detachControl

The base `Camera` declares (and *no-ops*) `attachControl` and `detachControl`
overloads (`camera.ts:704-734`):

```ts
public attachControl(noPreventDefault?: boolean): void;
public attachControl(ignored: any, noPreventDefault?: boolean): void; // legacy
public attachControl(_ignored?: any, _noPreventDefault?: boolean): void {}

public detachControl(): void;
public detachControl(ignored?: any): void; // legacy
public detachControl(_ignored?: any): void {}
```

Subclasses (`FreeCamera.attachControl` at `freeCamera.ts:318`,
`ArcRotateCamera.attachControl` at `arcRotateCamera.ts:997`, etc.) override
these to forward into `this.inputs.attachElement(noPreventDefault)`. The
legacy two-argument signature is preserved by
`Tools.BackCompatCameraNoPreventDefault(arguments)`.

A flag controls whether `preventDefault()` is forced on regardless of the
caller:

```ts
public static ForceAttachControlToAlwaysPreventDefault = false; // camera.ts:115
```

## State save / restore

`storeState()` / `restoreState()` capture and restore camera-specific
parameters. The base saves `fov` only (`camera.ts:492-497`); subclasses
extend the snapshot (e.g. `TargetCamera.storeState` also saves position +
rotation, `ArcRotateCamera.storeState` adds `alpha`, `beta`, `radius`,
target, screen offset). Restoration fires
`onRestoreStateObservable`.

## Observables

- `onViewMatrixChangedObservable: Observable<Camera>` — `camera.ts:394`
- `onProjectionMatrixChangedObservable: Observable<Camera>` — `camera.ts:398`
- `onAfterCheckInputsObservable: Observable<Camera>` — `camera.ts:402`
- `onRestoreStateObservable: Observable<Camera>` — `camera.ts:406`

`onViewMatrixChangedObservable` is reentrant-unsafe — calling
`getViewMatrix()` inside its observer can recurse, so consumers must guard.

## Frustum culling helpers

```ts
public isInFrustum(target: ICullable, checkRigCameras = false): boolean;  // camera.ts:1111
public isCompletelyInFrustum(target: ICullable): boolean;                 // camera.ts:1132
public getForwardRay(length = 100, transform?, origin?): Ray;             // camera.ts:1147
public getForwardRayToRef(refRay, length = 100, transform?, origin?): Ray;// camera.ts:1161
```

`isInFrustum` rebuilds `_frustumPlanes` from the current transformation
matrix when stale (`camera.ts:1088-1102`). `getForwardRay` is thunked
through `_WarnImport("Ray")` so importing `Ray` is what wires the actual
implementation in.

## Disposal

`dispose(doNotRecurse?, disposeMaterialAndTextures = false)`
(`camera.ts:1170-1233`) clears observables, calls `inputs.clear()`, stops
all animations targeting the camera, removes itself from
`scene.cameras`, disposes every rig sub-camera, releases the render
pass id, and disposes attached post-processes (with special handling so
rig post-processes are not disposed twice).

## Concrete example

```ts
import { Camera, FreeCamera, Vector3 } from "@babylonjs/core";

const cam = new FreeCamera("main", new Vector3(0, 5, -10), scene);
cam.setTarget(Vector3.Zero());

// Switch to orthographic top-down ("blueprint" view)
cam.mode = Camera.ORTHOGRAPHIC_CAMERA;
cam.orthoLeft   = -20;
cam.orthoRight  =  20;
cam.orthoBottom = -15;
cam.orthoTop    =  15;
cam.minZ = 0.1;
cam.maxZ = 1000;

// Restrict to layer 0x02 only:
cam.layerMask = 0x02;

// Half-screen viewport (right side)
cam.viewport = new BABYLON.Viewport(0.5, 0, 0.5, 1.0);

cam.attachControl(true); // noPreventDefault = true → let the page scroll
```
