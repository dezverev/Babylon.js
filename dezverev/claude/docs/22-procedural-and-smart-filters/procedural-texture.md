# ProceduralTexture

`ProceduralTexture` is a `Texture` subclass whose pixels come from running a user-supplied **fragment shader** over a full-screen quad into an FBO. Every frame the scene component (`ProceduralTextureSceneComponent`) decides whether each procedural texture should re-render based on its `refreshRate`. Once rendered, it can be plugged into any material slot just like a loaded image.

Source: `packages/dev/core/src/Materials/Textures/Procedurals/proceduralTexture.ts`

## Class summary

```ts
// proceduralTexture.ts:51
export class ProceduralTexture extends Texture {
    public isEnabled: boolean;                                  // ln 56
    public autoClear: boolean;                                  // ln 62
    public onGenerated: () => void;                             // ln 67
    public onGeneratedObservable: Observable<ProceduralTexture>;        // ln 72
    public onBeforeGenerationObservable: Observable<ProceduralTexture>; // ln 77
    public nodeMaterialSource: Nullable<NodeMaterial>;          // ln 82
    public defines: string;                                     // ln 87

    public get shaderLanguage(): ShaderLanguage;                // ln 107

    constructor(
        name: string,
        size: TextureSize,
        fragment: any,
        scene: Nullable<Scene>,
        fallbackTexture?: Nullable<Texture> | IProceduralTextureCreationOptions,
        generateMipMaps?: boolean,
        isCube?: boolean,
        textureType?: number,
    );                                                          // ln 161

    public getEffect(): Effect;                                 // ln 247
    public getContent(): Nullable<Promise<ArrayBufferView>>;    // ln 262
    public reset(): void;                                       // ln 316
    public executeWhenReady(func: (texture: ProceduralTexture) => void): void; // ln 330
    public override isReady(): boolean;                         // ln 348
    public resetRefreshCounter(): void;                         // ln 431
    public setFragment(fragment: any): void;                    // ln 439
    public get refreshRate(): number;                           // ln 448
    public set refreshRate(value: number);                      // ln 452
    public getRenderSize(): TextureSize;                        // ln 491
    public resize(size: TextureSize, generateMipMaps: boolean): void;     // ln 500
    public render(useCameraPostProcess?: boolean): void;        // ln 659
    public override clone(): ProceduralTexture;                 // ln 811
    public override dispose(): void;                            // ln 828

    // Uniform setters (all return `this` for chaining)
    public setTexture(name: string, texture: ThinTexture): ProceduralTexture; // ln 528
    public setFloat(name: string, value: number): ProceduralTexture;          // ln 543
    public setInt(name: string, value: number): ProceduralTexture;            // ln 556
    public setFloats(name: string, value: number[]): ProceduralTexture;       // ln 569
    public setColor3(name: string, value: Color3): ProceduralTexture;         // ln 582
    public setColor4(name: string, value: Color4): ProceduralTexture;         // ln 595
    public setVector2(name: string, value: Vector2): ProceduralTexture;       // ln 608
    public setVector3(name: string, value: Vector3): ProceduralTexture;       // ln 621
    public setVector4(name: string, value: Vector4): ProceduralTexture;       // ln 634
    public setMatrix(name: string, value: Matrix): ProceduralTexture;         // ln 647
}
```

### Construction options

`IProceduralTextureCreationOptions` (`proceduralTexture.ts:31`) extends `RenderTargetTextureOptions` and adds:

- `fallbackTexture?: Nullable<Texture>` — used if the shader fails to compile (e.g. WGSL on unsupported devices). The fallback flag is sticky: `_fallbackTextureUsed` makes the texture short-circuit `_shouldRender()` for the rest of its life.
- `shaderLanguage?: ShaderLanguage` — defaults to `ShaderLanguage.GLSL`; set to `WGSL` for WebGPU shaders. The matching vertex shader is dynamically imported from `Shaders/procedural.vertex` or `ShadersWGSL/procedural.vertex` inside `isReady()` (`proceduralTexture.ts:405–419`).
- `extraInitializationsAsync?: () => Promise<void>` — extra async setup (e.g. importing helper shader includes) that runs in parallel with the vertex shader import.

### `fragment` parameter shapes

`setFragment()` (`proceduralTexture.ts:439`) accepts any of:

- `string` — a key in `Effect.ShadersStore`; resolved as `<key>FragmentShader`.
- `{ fragmentElement: "domId" }` — looked up from a `<script>` tag in the page.
- `{ fragmentSource: "..." }` — the raw fragment source code.

These three forms are picked up by `isReady()` when it calls `engine.createEffect()` (`proceduralTexture.ts:372–421`).

### `RefreshRate`

`refreshRate` is a number of frames between renders:

- `0` — render once (then never again). After the first pass, `_shouldRender()` returns `false` until `resetRefreshCounter()` is called.
- `1` — render every frame (default).
- `N` — render once every `N` frames.

`RenderTargetTexture` exposes named constants reused here (e.g. `RenderTargetTexture.REFRESHRATE_RENDER_ONCE` — see use in `_rebuild()` at `proceduralTexture.ts:307–309`).

### Refresh / render lifecycle

1. `ProceduralTextureSceneComponent` (registered automatically in the constructor at `proceduralTexture.ts:184–189`) iterates `scene.proceduralTextures` each frame.
2. For each texture it calls `_shouldRender()` (`proceduralTexture.ts:458`); only textures whose `_currentRefreshId` has caught up to `refreshRate` return `true`.
3. `render()` (`proceduralTexture.ts:659`) is then invoked: it enables the effect, fires `onBeforeGenerationObservable`, pushes every queued uniform into the `Effect`, binds the FBO, draws the quad, and fires `onGeneratedObservable` / `onGenerated`.

For cube procedurals (`isCube=true`), `render()` loops over the 6 faces and sets a `face` uniform (`proceduralTexture.ts:735–752`). For 3D / 2D-array targets it sets `layer` (normalized 0..1) and `layerNum` (integer) for each slice (`proceduralTexture.ts:761–773`).

## Uniform plumbing

The setters never touch the GPU directly — they record values into per-type dictionaries (`_floats`, `_ints`, `_vectors2/3/4`, `_colors3/4`, `_matrices`, `_textures`). `render()` then bulk-uploads them via `effect.setFloat`, `effect.setColor3`, `effect.setVector2`, `effect.setMatrix`, etc. (`proceduralTexture.ts:680–723`).

Each setter calls `_checkUniform(name)` which auto-registers the uniform name into `_uniforms` (used when the effect is created in `isReady()`). For samplers the same is done in `setTexture()` via `_samplers`.

This means you do **not** have to pre-declare uniforms; the first `setFloat("foo", 1)` call adds `foo` to the uniform list automatically.

## Minimal example — wood-grain on a sphere

```ts
import { Effect } from "@babylonjs/core/Materials/effect";
import { ProceduralTexture } from "@babylonjs/core/Materials/Textures/Procedurals/proceduralTexture";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { MeshBuilder } from "@babylonjs/core/Meshes/meshBuilder";

Effect.ShadersStore["myWoodFragmentShader"] = `
    precision highp float;
    varying vec2 vUV;
    uniform vec3 baseColor;
    uniform float scale;

    float noise(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

    void main(void) {
        float n = noise(floor(vUV * scale));
        gl_FragColor = vec4(baseColor * (0.6 + 0.4 * n), 1.0);
    }
`;

const wood = new ProceduralTexture("wood", 512, "myWood", scene);
wood.setColor3("baseColor", new Color3(0.32, 0.17, 0.09));
wood.setFloat("scale", 80);
wood.refreshRate = 0; // render once

const sphere = MeshBuilder.CreateSphere("s", { diameter: 2 }, scene);
const mat = new StandardMaterial("woodMat", scene);
mat.diffuseTexture = wood;
sphere.material = mat;
```

A few patterns worth knowing:

- **Render once for static textures** — set `refreshRate = 0`. The scene component skips it after the first frame, saving GPU time.
- **Animate uniforms inside `onBeforeGenerationObservable`** — gives a tight render-and-bind loop. `FireProceduralTexture` and `PerlinNoiseProceduralTexture` do this with an override of `render()` that bumps `time` first.
- **Custom `defines`** — assign to the `defines` field (e.g. `"#define OCTAVES 5"`); changing it invalidates the cached effect (`proceduralTexture.ts:368–381`). `NoiseProceduralTexture._getDefines()` overrides this hook to inject `#define OCTAVES N` per instance (`noiseProceduralTexture.ts:57`).

## Cube procedurals

```ts
const env = new ProceduralTexture("envCube", 256, "myCubeShader", scene, null, true, /*isCube*/ true);
```

Internally `_createRtWrapper` (`proceduralTexture.ts:217`) routes to `engine.createRenderTargetCubeTexture()` and registers a `face` uniform with the shader. After all 6 faces are drawn, mipmaps for the cube map are generated (`proceduralTexture.ts:792–794`).

## NoiseProceduralTexture (built-in)

`NoiseProceduralTexture` (`packages/dev/core/src/Materials/Textures/Procedurals/noiseProceduralTexture.ts:13`) is a convenience subclass that ships with core. It uses the engine-wide `noise.fragment` shader and exposes:

```ts
class NoiseProceduralTexture extends ProceduralTexture {
    time: number;                  // ln 15
    brightness: number;            // ln 18
    octaves: number;               // ln 21 — injected as #define OCTAVES N
    persistence: number;           // ln 24
    animationSpeedFactor: number;  // ln 27
}
```

`render()` bumps `time` by `animationRatio * animationSpeedFactor * 0.01` and re-uploads uniforms each call (`noiseProceduralTexture.ts:65`). It overrides `serialize()`/`Parse()` so it round-trips through the scene serializer with `customType: "BABYLON.NoiseProceduralTexture"`.

## Serialization

`ProceduralTexture` itself only serializes a handful of properties (`@serialize()` decorators on `isEnabled`, `autoClear`, `_generateMipMaps`, `_size`, `refreshRate`). Subclasses (`Brick…`, `Fire…`, etc.) decorate their tunable properties and override `serialize()`/`Parse()` using `SerializationHelper`; the bundled types register themselves via `RegisterClass("BABYLON.XxxProceduralTexture", …)` (e.g. `brickProceduralTexture.ts:100`).

