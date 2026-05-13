# `SolidParticleSystem` Deep Dive

```ts
// packages/dev/core/src/Particles/solidParticleSystem.ts:32
export class SolidParticleSystem implements IDisposable { ... }
```

The SPS is **one updatable Mesh** whose vertices are partitioned into
N "particles" (= sub-shapes). Each particle has its own `position`,
`rotation`, `scaling`, `color`, `uvs`, and so on; calling
`setParticles()` re-bakes all of them into the underlying mesh's vertex
buffer.

**It is not** a particle system in the classical sense: there is no
emitter, no automatic recycler, no lifetime, no physics. You drive
everything from `updateParticle()`.

## Constructor

```ts
// solidParticleSystem.ts:198
constructor(
    name: string,
    scene: Scene,
    options?: {
        updatable?: boolean;          // default true
        isPickable?: boolean;         // default false
        enableDepthSort?: boolean;    // default false
        particleIntersection?: boolean; // default false
        boundingSphereOnly?: boolean; // default false (intersection)
        bSphereRadiusFactor?: number; // default 1.0
        expandable?: boolean;         // default false; allows addShape/removeParticles after buildMesh
        useModelMaterial?: boolean;   // default false; assigns model.material into multi-material
        enableMultiMaterial?: boolean;// default false
        computeBoundingBox?: boolean; // default false; recompute bb each setParticles
        autoFixFaceOrientation?: boolean; // flip backwards-wound facets after setParticles
        camera?: TargetCamera;        // for billboard / depth sort
    },
)
```

```ts
const sps = new BABYLON.SolidParticleSystem("debris", scene, {
    isPickable: true,
    enableDepthSort: true,
});

// load a model
const box   = BABYLON.MeshBuilder.CreateBox("b", {size: 0.5}, scene);
const tetra = BABYLON.MeshBuilder.CreatePolyhedron("t", {type: 0, size: 0.3}, scene);

sps.addShape(box, 1000);
sps.addShape(tetra, 500);

box.dispose();
tetra.dispose();

sps.buildMesh();  // creates sps.mesh

// Per-particle init - called once after buildMesh()
sps.initParticles = function () {
    for (let p = 0; p < this.nbParticles; p++) {
        const part = this.particles[p];
        part.position.set(rand(-50, 50), rand(0, 50), rand(-50, 50));
        part.velocity.set(rand(-1, 1), rand(0, 4), rand(-1, 1));
        part.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, 0);
        part.color = new BABYLON.Color4(Math.random(), Math.random(), Math.random(), 1);
    }
};

// Per-frame update - called by setParticles() inside the registered loop
sps.updateParticle = function (part) {
    part.velocity.y -= 0.05;
    part.position.addInPlace(part.velocity.scale(0.016));
    part.rotation.addInPlace(part.velocity.scale(0.01));
    if (part.position.y < 0) part.velocity.y = Math.abs(part.velocity.y);
    return part;
};

sps.initParticles();
sps.start();  // registers onBeforeRender + calls setParticles each frame
```

## Building the mesh

```ts
// solidParticleSystem.ts:255
public buildMesh(): Mesh;

// solidParticleSystem.ts:813
public addShape(mesh: AbstractMesh, nb: number,
                options?: { positionFunction?: any; vertexFunction?: any; storage?: [] }): number;

// solidParticleSystem.ts:371
public digest(mesh: Mesh,
              options?: { facetNb?: number; number?: number; delta?: number; storage?: []; uvKind?: number }): SolidParticleSystem;
```

- **`addShape(mesh, nb)`** copies the mesh's vertices/indices/uvs/colors
  `nb` times into the SPS - each copy becomes one `SolidParticle`. The
  source mesh can then be disposed.
- **`digest(mesh, opts)`** takes an existing mesh and chops it into
  particles - each particle gets a few facets of the original. Useful
  for "shatter the wall into chunks". `facetNb` = facets per particle,
  `number` = target particle count (overrides `facetNb`).
- `options.positionFunction(particle, idx, idxInShape)` is called for
  each particle at construction (gives initial pos/rot/scale).
- `options.vertexFunction(particle, vertex, pt)` is called for each
  vertex of each particle at construction (lets you displace vertices
  per particle).
- **`buildMesh()`** must be called after all `addShape` calls; it
  allocates `Float32Array` buffers and creates `sps.mesh`. After this,
  `addShape` is only allowed if `expandable: true` was set.

## The render loop

```ts
// solidParticleSystem.ts:1129
public setParticles(start = 0, end = this.nbParticles - 1, update = true): SolidParticleSystem;

// solidParticleSystem.ts:2124
public start(delay = 0): void;
// solidParticleSystem.ts:2156
public stop(): void;
```

`start()` (`solidParticleSystem.ts:2124`):

```ts
this.buildMesh();
this.initParticles();
this.setParticles();
this._started = true;
this._onBeforeRenderObserver = this._scene.onBeforeRenderObservable.add(() => {
    if (this._started && !this._stopped) this.setParticles();
});
```

You may also call `setParticles()` manually from your own loop instead
of using `start()` - common pattern. `update = false` skips the
`mesh.updateVerticesData` flush, useful if you're going to call
`setParticles()` again immediately.

### Hooks called by `setParticles()`

All five are no-ops by default and intended to be overwritten
(`solidParticleSystem.ts:2059-2117`):

```ts
public initParticles(): void {}                                  // :2059, NOT called automatically
public recycleParticle(particle: SolidParticle): SolidParticle   // :2068, NOT called automatically
public updateParticle(particle: SolidParticle): SolidParticle    // :2080, called per particle inside setParticles()
public updateParticleVertex(particle, vertex, pt): SolidParticleSystem // :2095, only if computeParticleVertex = true
public beforeUpdateParticles(start?, stop?, update?): void       // :2107
public afterUpdateParticles(start?, stop?, update?): void        // :2117
```

`initParticles()` and `recycleParticle()` are **not** called by the SPS
itself; you call them when you want them. `start()` does call
`initParticles()` once though.

## Per-particle properties (`SolidParticle`)

```ts
// solidParticle.ts:14
class SolidParticle {
    idx: number;                       // global index
    id: number;                        // identifier
    color: Color4 | null;              // :26
    position: Vector3;                 // :30
    rotation: Vector3;                 // :34 (or rotationQuaternion)
    rotationQuaternion: Quaternion | null;
    scaling: Vector3;                  // :42
    uvs: Vector4;                      // :46 - sub-rect of texture
    velocity: Vector3;                 // :50 - your bookkeeping; SPS doesn't touch
    pivot: Vector3;                    // :54
    translateFromPivot: boolean;       // :60
    alive: boolean;                    // :64
    isVisible: boolean;                // :68
    lifeTime: number;                  // :73 - Infinity by default; SPS doesn't enforce
    age: number;                       // :77
    shapeId: number;                   // :94
    idxInShape: number;                // :98
    parentId: number | null;           // :120
    materialIndex?: number;
    props?: any;                       // user-defined free-form
}
```

`isVisible = false` is a fast cull (the particle's vertices are
collapsed to a single point). Use it to "delete" without re-baking.

`parentId` makes a particle follow another particle's transform - a
poor-man's scene graph inside the SPS. The parent's transform is
applied before the child's.

## Picking

When `isPickable: true` is set:

```ts
public pickedParticles: { idx: number; faceId: number }[];          // :78
public pickedBySubMesh: { idx: number; faceId: number }[][];        // :90
```

Babylon's pickResult exposes `faceId` (the picked triangle index);
look it up in `sps.pickedBySubMesh[subMeshIndex][faceId]` (or
`sps.pickedParticles[faceId]` for the single-submesh case) to recover
the particle. With multi-material enabled, prefer
`sps.pickedParticle(pickInfo)`.

## Multi-material

```ts
// solidParticleSystem.ts:2019
public setMultiMaterial(materials: Material[]);
```

When `enableMultiMaterial: true` or `useModelMaterial: true` was set,
each particle has a `materialIndex` field. `setMultiMaterial` builds a
`MultiMaterial` and sorts indices so particles sharing a material are
contiguous. With `useModelMaterial: true`, materials are inherited from
each source mesh passed to `addShape`.

## Billboards

```ts
// solidParticleSystem.ts:45
public billboard: boolean = false;
```

When `billboard: true`, every particle's rotation is overridden each
`setParticles()` so the **+Z face** of each particle faces the camera.
This is a planar-billboard mode (different concept from sprite
`billboardMode` in CPU/GPU sprite systems). Combine with planar shapes
(disc, plane) for sprite-like results that still get scene lighting.

## Depth sort

```ts
// :220
this._depthSort = options ? <boolean>options.enableDepthSort : false;
// :148
protected _depthSortFunction = (p1, p2) => p2.sqDistance - p1.sqDistance;
```

When `enableDepthSort: true`, particles are sorted back-to-front each
frame by their distance to the SPS's `camera`. This costs an O(n log n)
sort but is **necessary for transparent particles** to blend correctly.
Set `sps.depthSortParticles = false` to pause the sort temporarily.

## Particle-particle intersection

`particleIntersection: true` builds a bounding box (or sphere only, if
`boundingSphereOnly: true`) per particle. Then:

```ts
const a = sps.particles[0];
const b = sps.particles[1];
if (a.intersectsMesh(b)) { /* collide */ }
```

Coarse but cheap; for serious physics use a real engine.

## Expandable SPS

```ts
// :929
public removeParticles(start: number, end: number): SolidParticle[];
// :1001
public insertParticlesFromArray(solidParticleArray: SolidParticle[]): SolidParticleSystem;
```

Only available when `expandable: true`. You may call `addShape` after
`buildMesh`, then call `buildMesh` again to refresh the VBO. Each
expand/remove rebuilds the entire vertex/index buffers (O(n) cost).

## Update toggles

```ts
public computeParticleColor: boolean = true;    // skip recoloring if you never change colors
public computeParticleTexture: boolean = true;  // skip UV updates
public computeParticleRotation: boolean = true; // skip rotation updates
public computeParticleVertex: boolean = false;  // enable updateParticleVertex callback
public computeBoundingBox: boolean = false;     // recompute mesh bbox each frame (expensive)
```

(`solidParticleSystem.ts:130-135`.) Disable any of these when the
corresponding attribute is static to save work in `setParticles()`.

## Visibility box

```ts
// :1838
public refreshVisibleSize(): SolidParticleSystem;
// :1851
public setVisibilityBox(size: number): void;
// :150-ish
public set isAlwaysVisible(value: boolean): void;
public set isVisibilityBoxLocked(value: boolean): void;
```

Each frame the SPS recomputes the mesh bounding box from particle
positions - this can be wasteful if particles move around but stay
roughly in one volume. `setVisibilityBox(size)` locks the bbox to a
cube of that size centred on origin; `isAlwaysVisible = true` skips
culling entirely.
