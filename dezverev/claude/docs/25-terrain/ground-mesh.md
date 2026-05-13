# `GroundMesh`

`packages/dev/core/src/Meshes/groundMesh.ts:13`

`GroundMesh extends Mesh`. The ground builders `CreateGround` and `CreateGroundFromHeightMap` both return a `GroundMesh`. `CreateTiledGround` does **not** — it returns a plain `Mesh`.

## State stored on the mesh

```ts
public generateOctree = false;

/** @internal */ public _subdivisionsX: number;
/** @internal */ public _subdivisionsY: number;
/** @internal */ public _width:  number;
/** @internal */ public _height: number;
/** @internal */ public _minX:   number;
/** @internal */ public _maxX:   number;
/** @internal */ public _minZ:   number;
/** @internal */ public _maxZ:   number;
```
`groundMesh.ts:14-34`

Although these have `@internal` markers, they are set by the builder code (e.g. `groundBuilder.ts:323-331`) so the height-query methods below can transform between world and local space.

Public getters:

```ts
public get subdivisions(): number;   // = min(_subdivisionsX, _subdivisionsY)
public get subdivisionsX(): number;
public get subdivisionsY(): number;
```
`groundMesh.ts:52-68`

## `getHeightAtCoordinates(x, z)`

```ts
public getHeightAtCoordinates(x: number, z: number): number
```
`groundMesh.ts:96`

- `x, z` are in **world space**.
- Returns the y of the triangular facet under that point (after running the world transform back through the mesh's inverse world matrix, so the ground may be translated/rotated/scaled and this still works).
- Returns `this.position.y` if `(x, z)` is outside the rectangle `[_minX.._maxX] x [_minZ.._maxZ]` in local space.

Internally it builds a cached array of "height quads" the first time it is called. Each quad stores:
- a 2D **slope** equation `z = c*x + h` that separates the quad's two triangles (`groundMesh.ts:181`),
- two **facet** plane equations `ax + by + cz + d = 0`.

The function picks one of the two triangles by sign of `z - (c*x + h)`, solves the plane for y, then transforms back to world space (`:111-115`).

> If you mutate the ground's vertex positions at runtime (sculpting, water erosion, etc.), call `updateCoordinateHeights()` (`:166`) to force a recompute. Otherwise the cached quads will still report the original heights.

### Place a mesh on the terrain

```ts
function placeOnTerrain(mesh: AbstractMesh, ground: GroundMesh, x: number, z: number) {
    mesh.position.x = x;
    mesh.position.z = z;
    mesh.position.y = ground.getHeightAtCoordinates(x, z);
}
```

### Align orientation to terrain slope

```ts
import { Quaternion, Vector3, Matrix } from "@babylonjs/core";

function placeAndAlign(mesh: AbstractMesh, ground: GroundMesh, x: number, z: number) {
    mesh.position.set(x, ground.getHeightAtCoordinates(x, z), z);
    const n = ground.getNormalAtCoordinates(x, z);          // world-space normal
    // Build a rotation that maps +Y to n
    const axis = Vector3.Cross(Vector3.Up(), n);
    const angle = Math.acos(Math.min(1, Math.max(-1, Vector3.Dot(Vector3.Up(), n))));
    mesh.rotationQuaternion = Quaternion.RotationAxis(axis.length() < 1e-6 ? Vector3.Right() : axis, angle);
}
```

## `getNormalAtCoordinates` / `getNormalAtCoordinatesToRef`

```ts
public getNormalAtCoordinates(x: number, z: number): Vector3
public getNormalAtCoordinatesToRef(x: number, z: number, ref: Vector3): GroundMesh
```
`groundMesh.ts:125`, `:140`

Returns the world-space normal of the triangle under `(x, z)`. Falls back to `Vector3(0, 1, 0)` outside bounds (unset for `…ToRef` variant). Uses the same cached facet planes as `getHeightAtCoordinates`.

## `updateCoordinateHeights()`

```ts
public updateCoordinateHeights(): GroundMesh
```
`groundMesh.ts:166`

Forces re-init + recompute of the internal `_heightQuads`. Call this after any code path that has changed vertex positions (e.g. setting `VertexBuffer.PositionKind` data on the mesh).

## `optimize(chunksCount, octreeBlocksSize = 32)`

```ts
public optimize(chunksCount: number, octreeBlocksSize = 32): void
```
`groundMesh.ts:77`

- Subdivides the mesh into `chunksCount * chunksCount` submeshes via `Mesh.subdivide`.
- Updates `_subdivisionsX/Y` to `chunksCount` (so `getFacetAt` still indexes correctly).
- If the octree system has been imported (loader registers `createOrUpdateSubmeshesOctree` on `AbstractMesh`), it also rebuilds the submeshes octree with `octreeBlocksSize`.

```ts
import "@babylonjs/core/Culling/Octrees/octreeSceneComponent";  // ensure octree
const ground = CreateGround("g", { width: 1000, height: 1000, subdivisions: 256 }, scene);
ground.optimize(16);  // 16 x 16 = 256 submeshes, each ~16^2 quads
```

The 256-quad sub-mesh threshold is a typical sweet spot: small enough to cull cheaply, large enough that draw-call overhead doesn't dominate.

## Bounds

`_minX`, `_maxX`, `_minZ`, `_maxZ` are in **local** space. They are written by the builders as `±width/2` (`groundBuilder.ts:327-330`). `getHeightAtCoordinates` first transforms world `(x, z)` through `world.invert()` (`groundMesh.ts:97-103`) before comparing against these bounds, so the ground can be moved/rotated/scaled and the API still works.

## Serialization

`GroundMesh.serialize` writes `subdivisionsX/Y`, `minX/maxX/minZ/maxZ`, `width`, `height` into the JSON (`:290-303`). `GroundMesh.Parse` reads them back (`:311-327`). Heightmap *data* is not serialized — you re-generate the geometry on load by storing positions like any other mesh.

## Collisions (built-in, non-physics)

Because `GroundMesh extends Mesh`, the standard Babylon collision system works out of the box:

```ts
ground.checkCollisions = true;
camera.checkCollisions = true;        // FreeCamera / WebXR pose
camera.applyGravity = true;
scene.collisionsEnabled = true;
scene.gravity = new Vector3(0, -9.81 / 60, 0);
```

For sliding character controllers this is often enough — no Havok/Cannon needed. See `physics-on-terrain.md` for the V2 plugin path.
