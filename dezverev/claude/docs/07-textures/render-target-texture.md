# Render Target Texture (RTT)

A render target texture is a `Texture` you can **render into**. Almost every advanced effect in Babylon (shadows, post-processing, mirrors, refraction, depth pre-passes, MRT GBuffers, reflection probes) is built on top of `RenderTargetTexture`.

Source: `packages/dev/core/src/Materials/Textures/renderTargetTexture.ts`.

---

## Construction

`RenderTargetTexture` supports two constructor signatures (renderTargetTexture.ts:564 and :587). Modern code should use the options object:

```ts
interface RenderTargetTextureOptions {
    generateMipMaps?: boolean;
    doNotChangeAspectRatio?: boolean;
    type?: number;                 // TEXTURETYPE_UNSIGNED_BYTE | _HALF_FLOAT | _FLOAT
    isCube?: boolean;
    samplingMode?: number;
    generateDepthBuffer?: boolean; // default true
    generateStencilBuffer?: boolean;
    isMulti?: boolean;             // MRT (use MultiRenderTarget subclass instead)
    format?: number;               // TEXTUREFORMAT_RGBA, _RG, _R, ...
    delayAllocation?: boolean;
    samples?: number;              // MSAA samples
    creationFlags?: number;        // Constants.TEXTURE_CREATIONFLAG_STORAGE for WebGPU storage
    noColorAttachment?: boolean;   // depth-only RTT
    colorAttachment?: InternalTexture;
    useSRGBBuffer?: boolean;
    gammaSpace?: boolean;
    existingObjectRenderer?: ObjectRenderer;
    enableClusteredLights?: boolean;
}

constructor(name: string, size: TextureSize | { ratio: number },
            scene?: Nullable<Scene>, options?: RenderTargetTextureOptions);
```

`size` can be:

- a number `512` → square 512x512
- `{ width: 1024, height: 512 }`
- `{ ratio: 0.5 }` → half the engine's render size, recomputed via `_bestReflectionRenderTargetDimension` (`renderTargetTexture.ts:1159`) which snaps to a POT for filtering

```ts
const rtt = new BABYLON.RenderTargetTexture("offscreen", 1024, scene, {
    generateMipMaps: false,
    samplingMode: BABYLON.Texture.BILINEAR_SAMPLINGMODE,
    type: BABYLON.Constants.TEXTURETYPE_HALF_FLOAT,
    generateDepthBuffer: true,
    samples: 4,                    // 4x MSAA
});
```

After construction, `rtt._coordinatesMode = Texture.PROJECTION_MODE` (`renderTargetTexture.ts:663`); when assigned as a material's `reflectionTexture` it samples using the projector matrix of the active camera.

---

## The `renderList`

What gets rendered into the RTT each frame:

```ts
public get renderList(): Nullable<Array<AbstractMesh>>;
public set renderList(value: Nullable<Array<AbstractMesh>>): void;
```

`renderList` is **forwarded to the underlying `ObjectRenderer`** (`renderTargetTexture.ts:142`). Three behaviors:

1. **`renderList = null`** — every mesh in `scene.meshes` is rendered (filtered by camera layer mask and `mesh.isEnabled()`).
2. **`renderList = [meshA, meshB]`** — only these meshes are rendered (still subject to `layerMask`; flip `forceLayerMaskCheck=false` to ignore it).
3. **`renderListPredicate = (m) => boolean`** — a function evaluated each render call to dynamically pick meshes (`renderTargetTexture.ts:131`). Setting this overrides any explicit array.

Plus an even more flexible escape hatch (`renderTargetTexture.ts:171`):

```ts
rtt.getCustomRenderList = (layerOrFace, renderList, length) => {
    if (layerOrFace === 0) return [meshA, meshB];
    return null;     // fall back to renderList
};
```

`layerOrFace` is the face index (0..5) for cube RTTs or the layer index for 2D-array / 3D RTTs.

```ts
rtt.particleSystemList = [];          // disable particles for this RTT
rtt.renderParticles = false;          // alternate shortcut (defaults to true)
rtt.renderSprites = false;            // (default false)
rtt.enableBoundingBoxRendering = false;
rtt.enableOutlineRendering = true;    // honor mesh.renderOutline (default true)
```

Once configured, **register the RTT with the scene**:

```ts
scene.customRenderTargets.push(rtt);
```

This is the line that makes Babylon actually invoke `rtt.render()` once per frame in its render loop. Without it, the texture is allocated but never drawn into.

---

## Refresh rate

```ts
rtt.refreshRate = BABYLON.RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME;       // 1, default
rtt.refreshRate = BABYLON.RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYTWOFRAMES;   // 2
rtt.refreshRate = BABYLON.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;               // 0
rtt.refreshRate = 4;                                                                  // every 4 frames
rtt.resetRefreshCounter();   // re-trigger a one-shot RTT
```

Constants live at `renderTargetTexture.ts:116-125`. The actual counter is on `ObjectRenderer.currentRefreshId`. Useful for:

- **Reflection probes for mostly-static scenes** → 30 or 60 (every 30/60 frames).
- **Skybox reflection capture** → `REFRESHRATE_RENDER_ONCE` then keep around.

`resetRefreshCounter()` lets you re-fire a one-shot RTT after e.g. a level change.

---

## `render(useCameraPostProcess?, dumpForDebug?)`

The scene's render loop calls `rtt._shouldRender()` then `rtt.render(...)` (`renderTargetTexture.ts:1077`). What happens inside `_render(...)` (`renderTargetTexture.ts:1111`):

1. `_objectRenderer.prepareRenderList()` — assemble the mesh list.
2. `onBeforeBindObservable.notifyObservers(this)`.
3. `_objectRenderer.initRender(width, height)` — push state.
4. **For cube RTT**: 6 passes over `_renderToTarget(face, ...)`.
   **For 2D array / 3D RTT**: loop over layers.
   **Otherwise**: single `_renderToTarget(0, ...)`.
5. `onAfterUnbindObservable.notifyObservers(this)`.
6. `_objectRenderer.finishRender()` — pop state.

`_renderToTarget` invokes the engine scene clear (or `onClearObservable`), runs all `_beforeRenderTargetClearStage` and `_beforeRenderTargetDrawStage` steps, then either `customRenderFunction` if set or the default `_objectRenderer.render()`.

### `useCameraPostProcesses`

```ts
public useCameraPostProcesses: boolean;   // renderTargetTexture.ts:312
```

When `true`, the active camera's post-process chain is applied to the RTT output. Useful for reflection probes that should mirror the player's color grading. Off by default — RTTs intended as material inputs (normal maps, mirrors) should stay raw.

### `ignoreCameraViewport`

```ts
public ignoreCameraViewport: boolean = false;   // :316
```

When `false`, RTT respects the camera's viewport `(x, y, w, h)` — for split-screen rendering. Mirror textures force this to `true` (`mirrorTexture.ts:184`).

### Custom render function

For per-RTT rendering with totally custom material/shader passes (e.g. a depth-pass into a depth target with all meshes drawn using a single shader):

```ts
rtt.customRenderFunction = (opaqueSub, alphaTestSub, transparentSub, depthOnlySub, beforeTransparents) => {
    const engine = scene.getEngine();
    for (let i = 0; i < opaqueSub.length; i++) {
        renderSubMeshWithCustomMaterial(opaqueSub.data[i]);
    }
    // Skip transparents on purpose, etc.
};
```

`SmartArray<SubMesh>` lets you iterate via `.data[i]` up to `.length`.

To force a specific material for *all* meshes in this RTT instead of their default material:

```ts
rtt.setMaterialForRendering(scene.meshes, depthShaderMaterial);   // :481
// or per-mesh:
rtt.setMaterialForRendering(myMesh, depthShaderMaterial);
```

A different material can be supplied per face for cubes (pass an array of length 6).

### `customIsReadyFunction`

```ts
rtt.customIsReadyFunction = (mesh, refreshRate, preWarm) => {
    return mesh.material?.isReadyForSubMesh(mesh, mesh.subMeshes[0]) ?? false;
};
```

Lets the engine know when async resources for a mesh are ready in this RTT. Defaults work for typical materials.

---

## Depth-only RTT

To write only depth (e.g. shadow maps, depth-of-field):

```ts
const depthRtt = new BABYLON.RenderTargetTexture("depth", 1024, scene, {
    generateMipMaps: false,
    noColorAttachment: true,                       // skip color buffer entirely
    generateDepthBuffer: true,
    type: BABYLON.Constants.TEXTURETYPE_UNSIGNED_BYTE,
});
depthRtt.createDepthStencilTexture(
    /*comparisonFunction*/ 0,
    /*bilinearFiltering*/ true,
    /*generateStencil*/ false,
    /*samples*/ 1,
    /*format*/ BABYLON.Constants.TEXTUREFORMAT_DEPTH32_FLOAT,
    /*label*/ "shadow-depth"
);
// access:
const internalDepth: InternalTexture | null = depthRtt.depthStencilTexture;
```

`createDepthStencilTexture(...)` is defined at `renderTargetTexture.ts:828`. The resulting `InternalTexture` is bound as a depth/stencil attachment on the wrapper.

The `setDepthStencilTexture(channel, texture)` augmentation (`renderTargetTexture.ts:26-45`) lets shaders sample the depth from a separate RTT:

```ts
shaderMaterial.getEffect().setDepthStencilTexture("depthSampler", depthRtt);
```

---

## Mirror texture

`packages/dev/core/src/Materials/Textures/mirrorTexture.ts:22`.

```ts
class MirrorTexture extends RenderTargetTexture {
    public mirrorPlane: Plane;
    public set blurRatio(value: number);   // downscales before blur for cheaper bloom-like blur
    public set adaptiveBlurKernel(value: number);   // auto-computes XY kernel
    public set blurKernel(value: number);
    public set blurKernelX(value: number);
    public set blurKernelY(value: number);
}
```

Reflection plane setup:

```ts
const mirror = new BABYLON.MirrorTexture("mirror", { ratio: 0.5 }, scene, true);
mirror.mirrorPlane = new BABYLON.Plane(0, -1, 0, 0);    // ground plane (y = 0, looking down)
mirror.renderList = [...sceneMeshes];                   // what reflects
mirror.adaptiveBlurKernel = 32;                         // soft

const groundMat = new BABYLON.StandardMaterial("groundMat", scene);
groundMat.reflectionTexture = mirror;
groundMat.reflectionTexture.coordinatesMode = BABYLON.Texture.PLANAR_MODE;
groundMat.reflectionTexture.level = 0.5;
ground.material = groundMat;
```

Internally the mirror clips against `mirrorPlane` and reflects the camera across the plane (`mirrorTexture.ts:199` onward — `onBeforeRenderObservable` toggles the scene clip plane and applies the mirror transform matrix). On `onAfterRender` the clip is restored.

`ignoreCameraViewport` defaults to true on `MirrorTexture` (`:184`).

For `Plane(a, b, c, d)`, `(a,b,c)` is the plane normal and `d` the signed distance from origin. Typically you assign `mirror.mirrorPlane = Plane.FromPositionAndNormal(positionOnPlane, normal)`.

---

## Refraction texture

`packages/dev/core/src/Materials/Textures/refractionTexture.ts:9`.

```ts
const refr = new BABYLON.RefractionTexture("refr", 1024, scene);
refr.refractionPlane = new BABYLON.Plane(0, 1, 0, 0);   // water surface
refr.depth = 2.0;
refr.renderList = [seafloor, fishes];
glassMaterial.refractionTexture = refr;
```

Internally same idea as MirrorTexture — sets `scene.clipPlane` before each render and clears it after (`refractionTexture.ts:34-40`). The plane clips out everything *above* the refraction surface so the under-water portion can be sampled.

---

## Multi Render Target (MRT)

`packages/dev/core/src/Materials/Textures/multiRenderTarget.ts:120`. Renders to N color attachments + optional depth attachment in a single draw call.

```ts
interface IMultiRenderTargetOptions {
    createMipMaps?: boolean;
    generateMipMaps?: boolean;
    types?: number[];              // per-attachment
    samplingModes?: number[];
    useSRGBBuffers?: boolean[];
    generateDepthBuffer?: boolean;
    generateStencilBuffer?: boolean;
    generateDepthTexture?: boolean;
    formats?: number[];
    depthTextureFormat?: number;
    textureCount?: number;
    doNotChangeAspectRatio?: boolean;
    defaultType?: number;
    samples?: number;
    drawOnlyOnFirstAttachmentByDefault?: boolean;
    targetTypes?: number[];        // 2D, 2D_ARRAY, CUBE, 3D
    faceIndex?: number[];
    layerIndex?: number[];
    layerCounts?: number[];
    creationFlags?: number[];
    labels?: string[];
    label?: string;
    dontCreateTextures?: boolean;
}
```

```ts
const gbuffer = new BABYLON.MultiRenderTarget("gbuffer", { width: 1920, height: 1080 }, 3, scene, {
    generateMipMaps: false,
    generateDepthBuffer: true,
    generateDepthTexture: true,
    types: [
        BABYLON.Constants.TEXTURETYPE_HALF_FLOAT, // 0: position
        BABYLON.Constants.TEXTURETYPE_HALF_FLOAT, // 1: normal
        BABYLON.Constants.TEXTURETYPE_UNSIGNED_BYTE, // 2: albedo
    ],
    formats: [
        BABYLON.Constants.TEXTUREFORMAT_RGBA,
        BABYLON.Constants.TEXTUREFORMAT_RGBA,
        BABYLON.Constants.TEXTUREFORMAT_RGBA,
    ],
    samples: 1,
}, ["position", "normal", "albedo"]);

scene.customRenderTargets.push(gbuffer);

// later, in your lighting pass shader:
shader.setTexture("uPosition", gbuffer.textures[0]);
shader.setTexture("uNormal",   gbuffer.textures[1]);
shader.setTexture("uAlbedo",   gbuffer.textures[2]);
shader.setTexture("uDepth",    gbuffer.depthTexture);   // last entry — :151
```

A shader writing to MRT declares multiple gl_FragData (WebGL2) or multiple `[[location(N)]]` outputs (WebGPU). Babylon's `ShaderMaterial` accepts a custom fragment shader; `MaterialPluginBase` can also append multiple outputs.

Note: `MultiRenderTarget.wrapU`/`wrapV` setters (`multiRenderTarget.ts:159, :171`) cascade to **all** attached textures.

---

## Resize, samples (MSAA), dispose

```ts
rtt.resize({ width: 2048, height: 1024 });   // recreates with same options
rtt.samples = 4;                              // attempts MSAA — returns clamped value
rtt.disableRescaling();                       // ignore scene optimizer rescales
rtt.skipInitialClear = true;                  // don't auto-clear at frame start
rtt.clearColor = new BABYLON.Color4(0,0,0,0); // override (default is scene.clearColor)
```

Dispose releases the wrapper, the post-process chain, and unsubscribes from the engine's resize observable:

```ts
rtt.dispose();
scene.customRenderTargets.splice(scene.customRenderTargets.indexOf(rtt), 1);
```

`rtt.renderTarget` (`renderTargetTexture.ts:502`) exposes the underlying `RenderTargetWrapper` for advanced engine-level work (custom framebuffer binds, attachment swaps).

---

## Worked example: capture once, use forever

```ts
const probe = new BABYLON.RenderTargetTexture("probe", { ratio: 0.25 }, scene, {
    isCube: true,
    generateMipMaps: true,
    samplingMode: BABYLON.Texture.TRILINEAR_SAMPLINGMODE,
});
probe.refreshRate = BABYLON.RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
probe.renderList = [...scene.meshes].filter(m => m !== probeOwner);
probe.activeCamera = probeCamera;        // optional dedicated camera
scene.customRenderTargets.push(probe);

probeMaterial.reflectionTexture = probe;  // automatic INVCUBIC_MODE
```

To re-capture (e.g. lights changed): `probe.resetRefreshCounter()`.

---

Next: `dynamic-texture.md`.
