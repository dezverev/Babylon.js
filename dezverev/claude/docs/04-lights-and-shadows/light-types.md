# Light types

All concrete lights extend `Light` (`packages/dev/core/src/Lights/light.ts:20`). Shadow-capable lights additionally extend `ShadowLight` (`packages/dev/core/src/Lights/shadowLight.ts:125`), which adds `position`, `direction`, `shadowMinZ`, `shadowMaxZ`, `computeTransformedInformation()`, `setShadowProjectionMatrix()`, and `getViewMatrix(faceIndex?)`.

This page documents the public API and binding semantics of every concrete light class.

---

## `HemisphericLight` (`packages/dev/core/src/Lights/hemisphericLight.ts:20`)

Ambient-style fill. Does **not** cast shadows — its `getShadowGenerator()` override returns `null` (line 82).

```ts
class HemisphericLight extends Light {
    direction: Vector3;                 // reflection direction (up = sky)
    groundColor: Color3;                // color from the opposite hemisphere (defaults to black)

    constructor(name: string, direction: Vector3, scene?: Scene, dontAddToScene?: boolean);
    setDirectionToTarget(target: Vector3): Vector3;
    getShadowGenerator(): null;         // always null
    getTypeID(): 3;
}
```

Uniform layout (`hemisphericLight.ts:49`): `vLightData` (direction), `vLightDiffuse`, `vLightSpecular`, `vLightGround`. Defines: `HEMILIGHT<n>` (line 131).

```ts
const hemi = new BABYLON.HemisphericLight("hemi", new BABYLON.Vector3(0, 1, 0), scene);
hemi.diffuse = new BABYLON.Color3(1, 1, 1);
hemi.groundColor = new BABYLON.Color3(0.3, 0.25, 0.2); // warm bounce from the floor
hemi.intensity = 0.6;
```

---

## `DirectionalLight` (`packages/dev/core/src/Lights/directionalLight.ts:24`)

Parallel rays — sun light. Uses an orthographic projection for shadow mapping.

```ts
class DirectionalLight extends ShadowLight {
    shadowFrustumSize: number;          // fixed ortho extent (disabled if 0; default 0)
    shadowOrthoScale: number;           // 0.1 = +10% expansion when auto-computed
    autoUpdateExtends: boolean;         // default true; recompute orthoLeft/Right/Top/Bottom each frame
    autoCalcShadowZBounds: boolean;     // default false; also recompute shadowMinZ/MaxZ from casters

    orthoLeft: number;
    orthoRight: number;
    orthoTop: number;
    orthoBottom: number;

    constructor(name: string, direction: Vector3, scene?: Scene, dontAddToScene?: boolean);
    getTypeID(): 1;
}
```

The constructor seeds `position = -direction` (`directionalLight.ts:141`) — the position then acts as the *origin* of the shadow camera. Move the light away from the scene to avoid clipping casters behind the shadow frustum.

Projection matrix construction:

- If `shadowFrustumSize > 0` → `_setDefaultFixedFrustumShadowProjectionMatrix` (`directionalLight.ts:182`) builds a fixed `OrthoLH` of that size.
- Otherwise → `_setDefaultAutoExtendShadowProjectionMatrix` (`directionalLight.ts:202`) walks the shadow-map `renderList`, transforms each caster's world-space bounding box into light view space, and tightens an `OrthoOffCenterLH` around the union. The `shadowOrthoScale` factor pads the bounds by 10% on each side by default.

Sun example with cascaded shadows:

```ts
const sun = new BABYLON.DirectionalLight("sun", new BABYLON.Vector3(-1, -2, -1), scene);
sun.position = new BABYLON.Vector3(50, 100, 50);
sun.intensity = 3;
sun.intensityMode = BABYLON.Light.INTENSITYMODE_ILLUMINANCE; // lux for sunlight

// Pin a large ortho frustum if shadows feel jittery
sun.shadowFrustumSize = 60;
sun.shadowMinZ = -50;
sun.shadowMaxZ = 100;
```

`getDepthMinZ` / `getDepthMaxZ` (`directionalLight.ts:324, 339`) are fixed (0 or 1) because the ortho projection already produces NDC depth.

---

## `PointLight` (`packages/dev/core/src/Lights/pointLight.ts:21`)

Omnidirectional emitter at a single point.

```ts
class PointLight extends ShadowLight {
    shadowAngle: number;                // default Math.PI/2; used when direction is set (2D fallback)
    direction: Vector3 | undefined;     // setting it switches shadows from cube to 2D

    constructor(name: string, position: Vector3, scene?: Scene, dontAddToScene?: boolean);
    needCube(): boolean;                // true when no direction is set
    getShadowDirection(faceIndex?: number): Vector3;
    getTypeID(): 0;
}
```

`needCube()` (`pointLight.ts:107`) returns `!this.direction`. When a direction is set, the point light uses a single perspective shadow map (with `shadowAngle` as the FOV) — useful when you only care about a narrow lit area and want to avoid the cost of a cube map. Setting/unsetting `direction` automatically calls `recreateShadowMap()` on every attached generator (`pointLight.ts:55-65`).

`getShadowDirection(faceIndex)` returns the canonical cubemap face axis (+X, -X, -Y, +Y, +Z, -Z) when in cube mode (`pointLight.ts:120-133`).

```ts
const lamp = new BABYLON.PointLight("lamp", new BABYLON.Vector3(0, 3, 0), scene);
lamp.diffuse = new BABYLON.Color3(1, 0.9, 0.7);
lamp.intensity = 50;
lamp.intensityMode = BABYLON.Light.INTENSITYMODE_LUMINOUSPOWER; // lumens
lamp.range = 15;                                                // hard cutoff (StandardMaterial only)

// 6-face cube shadows
const sg = new BABYLON.ShadowGenerator(512, lamp);
sg.usePoissonSampling = true;
```

---

## `SpotLight` (`packages/dev/core/src/Lights/spotLight.ts:28`)

Cone of light defined by position, direction, cone angle, and exponent.

```ts
class SpotLight extends ShadowLight {
    angle: number;                              // outer cone angle (radians)
    innerAngle: number;                         // inner cone angle for gltf falloff
    shadowAngleScale: number;                   // multiplies angle for shadow projection
    exponent: number;                           // legacy distance falloff exponent

    projectionTexture: Nullable<BaseTexture>;   // gobo / cookie
    projectionTextureMatrix: Matrix;            // (readonly)
    projectionTextureLightNear: number;         // default 1e-6
    projectionTextureLightFar: number;          // default 1000
    projectionTextureUpDirection: Vector3;
    projectionTextureProjectionLightMatrix: Matrix; // user-settable; overrides auto-computed

    iesProfileTexture: Nullable<BaseTexture>;   // IES photometric profile (see area-and-ies-lights.md)

    constructor(name: string, position: Vector3, direction: Vector3, angle: number, exponent: number, scene?: Scene, dontAddToScene?: boolean);
    getTypeID(): 2;
}
```

- `angle` drives both the shading cone and (modulated by `shadowAngleScale`) the perspective FOV of the shadow map (`spotLight.ts:316-342`).
- `innerAngle` is only consulted when the material's falloff is `Light.FALLOFF_GLTF`.
- `projectionTexture` enables a textured cookie/gobo. The auto-built matrix is `view * projection * scaling` (line 370), where the scaling matrix re-maps clip-space `[-1,1]` to UV `[0,1]` and additionally accounts for `texture.uScale/vScale` (line 374) when the texture is a `Texture`. If you set `projectionTextureProjectionLightMatrix` manually it short-circuits the auto recompute (line 240-248).
- `iesProfileTexture` modulates the cone with a measured photometric profile (see `area-and-ies-lights.md`).

```ts
const flashlight = new BABYLON.SpotLight(
    "flashlight",
    new BABYLON.Vector3(0, 2, 0),
    new BABYLON.Vector3(0, -1, 0),
    Math.PI / 4,   // 45 deg outer
    2,             // exponent
    scene
);
flashlight.intensity = 1500;
flashlight.intensityMode = BABYLON.Light.INTENSITYMODE_LUMINOUSPOWER;

// Cookie
flashlight.projectionTexture = new BABYLON.Texture("cookie.png", scene);

// Shadow map slightly wider than the lit cone to avoid hard edges
flashlight.shadowAngleScale = 1.1;
const sg = new BABYLON.ShadowGenerator(1024, flashlight);
sg.useContactHardeningShadow = true;  // PCSS
```

Defines emitted (`spotLight.ts:530`): `SPOTLIGHT<n>`, `PROJECTEDLIGHTTEXTURE<n>`, `IESLIGHTTEXTURE<n>`.

---

## `RectAreaLight` (`packages/dev/core/src/Lights/rectAreaLight.ts:22`)

A rectangle that emits in its `-Z` direction. Uses linearly-transformed cosines (LTC) tables for analytic shading.

```ts
class RectAreaLight extends AreaLight {
    width: number;                              // serialized via _width.x
    height: number;                             // serialized via _height.y
    position: Vector3;
    emissionTexture: Nullable<BaseTexture>;     // pre-processed via AreaLightTextureTools

    constructor(name: string, position: Vector3, width: number, height: number, scene?: Scene, dontAddToScene?: boolean);
    getTypeID(): 4;
}
```

Construction triggers `CreateSceneLTCTextures` (`areaLight.ts:21`) once per scene, allocating `LTC1` and `LTC2` 64×64 half-float RGBA tables (the tables are decoded asynchronously by `DecodeLTCTextureDataAsync`).

`_isReady()` (`areaLight.ts:110`) won't return true until the LTC textures are decoded — relevant when measuring scene readiness with `scene.isReady(true)`.

Does **not** cast shadows.

See `area-and-ies-lights.md` for the rest.

---

## `AreaLight` (abstract) (`packages/dev/core/src/Lights/areaLight.ts:69`)

Provides the LTC bootstrap (`LTC1`, `LTC2` samplers) and emits the `AREALIGHT<n>` + `AREALIGHTUSED` defines (`areaLight.ts:105`). Subclasses currently: `RectAreaLight`.

---

## `ShadowLight` interface (`packages/dev/core/src/Lights/shadowLight.ts:15`)

Defines what the `ShadowGenerator` requires from a light. The key contract:

```ts
interface IShadowLight extends Light {
    position: Vector3;
    direction: Vector3;
    transformedPosition: Vector3;
    transformedDirection: Vector3;
    shadowMinZ: number;
    shadowMaxZ: number;

    computeTransformedInformation(): boolean;
    customProjectionMatrixBuilder: (vm: Matrix, list: AbstractMesh[], out: Matrix) => void;
    setShadowProjectionMatrix(matrix: Matrix, viewMatrix: Matrix, renderList: AbstractMesh[]): IShadowLight;
    getDepthScale(): number;            // ESM exponent denominator; defaults 50
    needCube(): boolean;                // true for omnidirectional point shadows
    needProjectionMatrixCompute(): boolean;
    forceProjectionMatrixCompute(): void;
    getShadowDirection(faceIndex?: number): Vector3;
    getDepthMinZ(activeCamera: Nullable<Camera>): number;
    getDepthMaxZ(activeCamera: Nullable<Camera>): number;
}
```

You can plug a `customProjectionMatrixBuilder` (`shadowLight.ts:204`) to override the projection — used in tight-fit / custom CSM implementations.

---

## "IES light" — there is no `IESLight` class

Babylon does **not** ship a dedicated `IESLight` class. IES (Illuminating Engineering Society) photometric profiles are integrated at the **spotlight** level:

- The loader `LoadIESData(uint8Array)` (`packages/dev/core/src/Lights/IES/iesLoader.ts:110`) parses an IES file into a cylindrical Float32 texture you can hand to a `Texture`/`RawTexture`.
- Assign it via `SpotLight.iesProfileTexture` (`packages/dev/core/src/Lights/spotLight.ts:58`).

See `area-and-ies-lights.md` for a complete example.
