# `PointsCloudSystem` Deep Dive

```ts
// packages/dev/core/src/Particles/pointsCloudSystem.ts:39
export class PointsCloudSystem implements IDisposable { ... }
```

The PCS is the points-mesh sibling of [SPS](./solid-particle-system.md):
one updatable Mesh with `gl.POINTS` topology, where each vertex is one
"particle" (a `CloudPoint`). Use it for visualising scanned point
clouds, generating point dust over a mesh's surface or volume, or any
"thousands of dots" rendering need.

## Constructor

```ts
// pointsCloudSystem.ts:122
constructor(
    name: string,
    pointSize: number,
    scene: Scene,
    options?: { updatable?: boolean },
)
```

- `pointSize` (px) is forwarded to the default
  `StandardMaterial.pointSize`. **No effect on WebGPU** -
  `pointsCloudSystem.ts:117`. Provide your own material via
  `buildMeshAsync(myMaterial)` if you need shader-driven point sizes.

```ts
const pcs = new BABYLON.PointsCloudSystem("dust", 2, scene);

pcs.addPoints(10000, (cp) => {
    cp.position.set(rand(-50, 50), rand(0, 30), rand(-50, 50));
    cp.color = new BABYLON.Color4(1, 1, 1, Math.random());
});

await pcs.buildMeshAsync();  // returns the Mesh; required
```

## Populating the cloud

All three calls are non-async by themselves but may queue work onto
`_promises` (image decoding for `addSurfacePoints` with `PointColor.Color`),
which is awaited inside `buildMeshAsync`.

```ts
// pointsCloudSystem.ts:618
public addPoints(nb: number, pointFunction: any = this._randomUnitVector): number;

// pointsCloudSystem.ts:652
public addSurfacePoints(mesh: Mesh, nb: number,
                        colorWith?: PointColor, color?: Color4 | number, range?: number): number;

// pointsCloudSystem.ts:698
public addVolumePoints(mesh: Mesh, nb: number,
                       colorWith?: PointColor, color?: Color4 | number, range?: number): number;
```

Each adder returns the **new group index**. Points are grouped so you
can update a subset cheaply.

### `addPoints(nb, fn)`

Pure constructor-style adder. `fn(cloudPoint, idx, idxInGroup)` is
called for each point - set `cp.position`, `cp.color`, `cp.uv`. Default
`pointFunction` is `_randomUnitVector` which scatters points in a unit
cube.

### `addSurfacePoints(mesh, nb, ...)`

Distributes `nb` points across the **surface** of `mesh` (random points
inside each triangle, weighted by triangle area through
`_calculateDensity` - `pointsCloudSystem.ts:543-609`). The `colorWith`
parameter (`PointColor` enum, `pointsCloudSystem.ts:19-28`):

```ts
const enum PointColor {
    Random = 0,  // each point random color
    UV     = 1,  // store UV in cp.uv from mesh's UVs
    Color  = 2,  // sample mesh's diffuse/albedo texture at the point's UV
    Stated = 3,  // use the `color` argument (with `range` for variation)
}
```

When `colorWith === PointColor.Color`, the texture is read off-thread
and added to `pcs._promises` - this is why you need `buildMeshAsync`.

### `addVolumePoints(mesh, nb, ...)`

Same parameters but points are scattered **inside** the mesh volume
(uses a ray-cast test).

## Building

```ts
// pointsCloudSystem.ts:139
public async buildMeshAsync(material?: Material): Promise<Mesh>;
```

If no points have been added it auto-adds one to avoid an empty mesh.
The default material is a `StandardMaterial` with
`pointsCloud = true`, `disableLighting = true`,
`emissiveColor = (1,1,1)` if colors were set, else `(0,0,0)`. Override
by passing your own material - typically a `ShaderMaterial` to support
distance-based sizing.

After `buildMeshAsync`, the raw arrays (`_positions`, `_uvs`,
`_colors`) are nulled (`pointsCloudSystem.ts:170-172`). Position updates
go through the typed-array views (`positions`, `colors`, `uvs`
getters).

## Per-point class

```ts
// cloudPoint.ts
class CloudPoint {
    idx: number;
    position: Vector3;
    color: Color4 | null;
    rotation: Vector3;
    rotationQuaternion: Quaternion | null;
    uv: Vector2 | null;
    velocity: Vector3;
    pivot: Vector3;
    translateFromPivot: boolean;
    groupId: number;
    idxInGroup: number;
    parentId: number | null;
    // ...
}
```

`rotation` and `pivot` are accepted but largely cosmetic for a point
sprite. You can use them if you carry the data forward to a custom
shader.

## Update loop

```ts
// pointsCloudSystem.ts:744
public setParticles(start = 0, end = this.nbParticles - 1, update = true): PointsCloudSystem;

public initParticles(): void {}                   // :1058, override
public recycleParticle(particle: CloudPoint): CloudPoint;  // :1067
public updateParticle(particle: CloudPoint): CloudPoint;   // :1079
public beforeUpdateParticles(start?, stop?, update?): void;
public afterUpdateParticles(start?, stop?, update?): void;
```

No `start()` / `stop()` helpers are provided - drive `setParticles`
yourself:

```ts
scene.onBeforeRenderObservable.add(() => pcs.setParticles());
```

## Toggles

```ts
public computeParticleColor: boolean = true;
public computeParticleTexture: boolean = true;
public computeParticleRotation: boolean = true;
public computeBoundingBox: boolean = false;
```

Same idea as SPS: disable the ones you never change so the per-frame
loop skips re-baking those attributes into the VBO.

## Picking

```ts
// pointsCloudSystem.ts (search for intersectsMesh / pickedPoint)
```

PCS exposes `intersectsMesh` per point and a custom raycast helper that
returns the nearest cloud point to the ray. Point picking is inherently
imprecise; use a bigger `pointSize` or click-tolerance.

## Disposal

```ts
// pointsCloudSystem.ts:935
public dispose(): void;
```

Disposes the underlying mesh; the PCS object itself becomes unusable.

## Limitations

- WebGPU ignores `pointSize` (the standard material path) - use a
  custom shader if you need sized points there.
- No depth sort; transparent points render in vertex order. For dust
  with alpha, use `ALPHA_ADD` blending on the material to avoid sorting
  artefacts.
- Like SPS, there is **no emitter** and no automatic lifecycle. Recycle
  particles yourself by overwriting `cp.position` from `updateParticle`.
