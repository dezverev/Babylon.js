# MeshBuilder

`MeshBuilder` is a namespace of `Create*` factory functions. Each lives in its own file under `packages/dev/core/src/Meshes/Builders/`. Internally they build a `VertexData`, then `applyToMesh()` it to a new `Mesh`. Most of them accept `updatable: boolean` so you can mutate positions later.

```ts
import { MeshBuilder } from "@babylonjs/core";

const box = MeshBuilder.CreateBox("b", { size: 2, updatable: false }, scene);
```

The functions are also exported individually (tree-shakeable):

```ts
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
const box = CreateBox("b", { size: 2 }, scene);
```

Every builder takes `(name, options, scene?)`. The third arg is nullable and defaults to "current scene".

## Index of builders

| Function | File | Returns | Source line |
| --- | --- | --- | --- |
| `CreateBox` | `boxBuilder.ts` | `Mesh` | 235 |
| `CreateTiledBox` | `tiledBoxBuilder.ts` | `Mesh` | 242 |
| `CreateSphere` | `sphereBuilder.ts` | `Mesh` | 134 |
| `CreateHemisphere` | `hemisphereBuilder.ts` | `Mesh` | 13 |
| `CreateIcoSphere` | `icoSphereBuilder.ts` | `Mesh` | 393 |
| `CreatePlane` | `planeBuilder.ts` | `Mesh` | 87 |
| `CreateTiledPlane` | `tiledPlaneBuilder.ts` | `Mesh` | 444 |
| `CreateDisc` | `discBuilder.ts` | `Mesh` | 92 |
| `CreateGround` | `groundBuilder.ts` | `GroundMesh` | 316 |
| `CreateTiledGround` | `groundBuilder.ts` | `Mesh` | 360 |
| `CreateGroundFromHeightMap` | `groundBuilder.ts` | `GroundMesh` | 397 |
| `CreateCylinder` | `cylinderBuilder.ts` | `Mesh` (cone if diameterTop=0) | 329 |
| `CreateTorus` | `torusBuilder.ts` | `Mesh` | 99 |
| `CreateTorusKnot` | `torusKnotBuilder.ts` | `Mesh` | 141 |
| `CreateCapsule` | `capsuleBuilder.ts` | `Mesh` | 262 |
| `CreateRibbon` | `ribbonBuilder.ts` | `Mesh` | 297 |
| `CreateTube` | `tubeBuilder.ts` | `Mesh` | 30 |
| `CreateLathe` | `latheBuilder.ts` | `Mesh` | 27 |
| `ExtrudeShape` | `shapeBuilder.ts` | `Mesh` | 32 |
| `ExtrudeShapeCustom` | `shapeBuilder.ts` | `Mesh` | 123 |
| `CreatePolygon` | `polygonBuilder.ts` | `Mesh` | 145 |
| `ExtrudePolygon` | `polygonBuilder.ts` | `Mesh` | 206 |
| `CreatePolyhedron` | `polyhedronBuilder.ts` | `Mesh` | 582 |
| `CreateGeodesic` | `geodesicBuilder.ts` | `Mesh` | 32 |
| `CreateGoldberg` | `goldbergBuilder.ts` | `GoldbergMesh` | 127 |
| `CreateText` | `textBuilder.ts` | `Nullable<Mesh>` | 258 |
| `CreateDecal` | `decalBuilder.ts` | `Mesh` | 66 |
| `CreateLines` | `linesBuilder.ts` | `LinesMesh` | 193 |
| `CreateLineSystem` | `linesBuilder.ts` | `LinesMesh` | 124 |
| `CreateDashedLines` | `linesBuilder.ts` | `LinesMesh` | 226 |
| `CreateGreasedLine` | `greasedLineBuilder.ts` | `GreasedLineMesh` | 148 |

## Option cheat-sheet

### CreateBox  (`boxBuilder.ts:235`)
```ts
{
  size?: number;                        // shared dimension
  width?: number; height?: number; depth?: number;   // override size
  faceUV?: Vector4[];                   // 6 entries, per-face UV (u1,v1,u2,v2)
  faceColors?: Color4[];                // 6 entries
  sideOrientation?: number;             // FRONTSIDE | BACKSIDE | DOUBLESIDE
  frontUVs?: Vector4; backUVs?: Vector4;
  wrap?: boolean;                       // wraps a single image around all faces
  topBaseAt?: number; bottomBaseAt?: number;
  updatable?: boolean;
}
```

### CreateSphere  (`sphereBuilder.ts:134`)
```ts
{
  segments?: number;                    // default 32, horizontal stripes
  diameter?: number;                    // default 1
  diameterX?, diameterY?, diameterZ?: number;   // ellipsoid
  arc?: number;                         // 0..1, circumference ratio
  slice?: number;                       // 0..1, height ratio
  sideOrientation?: number;
  frontUVs?: Vector4; backUVs?: Vector4;
  updatable?: boolean;
}
```

### CreateGround  (`groundBuilder.ts:316`)
```ts
{ width?, height?, subdivisions?, subdivisionsX?, subdivisionsY?, updatable? }
// returns GroundMesh - has getHeightAtCoordinates(x, z)
```

### CreateGroundFromHeightMap  (`groundBuilder.ts:397`)
```ts
{
  width?, height?, subdivisions?,
  minHeight?, maxHeight?,
  colorFilter?: Color3,                 // default (0.3, 0.59, 0.11) - perceptual luminance
  alphaFilter?: number,
  updatable?,
  onReady?: (mesh: GroundMesh, heightBuffer?: Float32Array) => void,
  onError?,
  passHeightBufferInCallback?: boolean,
}
```
The `url` is the second positional argument (or `{data, width, height}`). The mesh is returned synchronously but is not ready - listen on `onReady` for the actual built geometry.

### CreateCylinder  (`cylinderBuilder.ts:329`)
```ts
{
  height?: number;                      // default 2
  diameter?: number;                    // default 1
  diameterTop?: number; diameterBottom?: number;
  tessellation?: number;                // default 24 - set to 3 for a prism
  subdivisions?: number;                // rings along height
  arc?: number;                         // 0..1 slice
  faceColors?: Color4[]; faceUV?: Vector4[];
  hasRings?: boolean; enclose?: boolean;
  cap?: number;                         // NO_CAP | CAP_START | CAP_END | CAP_ALL
  sideOrientation?, frontUVs?, backUVs?, updatable?
}
```
Setting `diameterTop = 0` produces a cone.

### CreatePlane  (`planeBuilder.ts:87`)
```ts
{ size?, width?, height?, sideOrientation?, sourcePlane?: Plane, frontUVs?, backUVs?, updatable? }
```
`sourcePlane` re-orients the plane to a given normal+distance.

### CreateTorus / CreateTorusKnot
```ts
// torusBuilder.ts:99
{ diameter?, thickness?, tessellation?, sideOrientation?, frontUVs?, backUVs?, updatable? }
// torusKnotBuilder.ts:141
{ radius?, tube?, radialSegments?, tubularSegments?, p?, q?, sideOrientation?, frontUVs?, backUVs?, updatable? }
```

### CreateRibbon  (`ribbonBuilder.ts:297`)
```ts
{
  pathArray: Vector3[][];               // required - each inner array is a "rib"
  closeArray?: boolean;                 // first rib joins last
  closePath?: boolean;                  // each rib closes on itself
  offset?: number;
  updatable?, sideOrientation?, frontUVs?, backUVs?, invertUV?,
  uvs?: Vector2[]; colors?: Color4[];
  instance?: Mesh;                      // update existing ribbon (same point count!)
}
```
Pass `instance` to morph an existing ribbon in place - `pathArray` point count must match the original.

### CreateTube  (`tubeBuilder.ts:30`)
```ts
{
  path: Vector3[];                      // required
  radius?: number;                      // default 1
  tessellation?: number;                // default 64
  radiusFunction?: (i, distance) => number;
  cap?: number;                         // Mesh.NO_CAP default
  arc?: number;                         // 0..1
  updatable?, sideOrientation?, frontUVs?, backUVs?, invertUV?,
  instance?: Mesh;                      // update existing tube (same point count!)
}
```

### CreateLathe  (`latheBuilder.ts:27`)
Rotates a 2D profile around the Y axis.
```ts
{ shape: Vector3[]; radius?, tessellation?, clip?, arc?, closed?, cap?, sideOrientation?, frontUVs?, backUVs?, updatable?, invertUV? }
```

### ExtrudeShape / ExtrudeShapeCustom  (`shapeBuilder.ts`)
Sweeps a 2D shape along a 3D path.
```ts
// shapeBuilder.ts:32
{
  shape: Vector3[]; path: Vector3[];
  scale?: number; rotation?: number;
  closeShape?, closePath?,
  cap?, sideOrientation?, frontUVs?, backUVs?, instance?, updatable?, invertUV?
}
```
`ExtrudeShapeCustom` accepts `scaleFunction`/`rotationFunction` to vary scale and rotation along the path.

### CreatePolygon / ExtrudePolygon  (`polygonBuilder.ts`)
Uses earcut for triangulation. Needs `earcut` available (passed via `earcutInjection` parameter on `CreatePolygon`).
```ts
{
  shape: Vector3[];                     // 2D outline (Y is ignored when not extruding)
  holes?: Vector3[][];                  // holes inside the shape
  smoothingThreshold?: number;          // ExtrudePolygon only
  faceColors?: Color4[]; faceUV?: Vector4[];
  updatable?, sideOrientation?, frontUVs?, backUVs?, wrap?
}
```

### CreatePolyhedron  (`polyhedronBuilder.ts:582`)
```ts
{
  type?: number;                        // 0..14 indexes Mesh.PolyhedronTypes
  size?, sizeX?, sizeY?, sizeZ?,
  custom?: { vertex: number[][], face: number[][] },
  flat?: boolean,                       // flat-shaded
  faceUV?: Vector4[]; faceColors?: Color4[];
  updatable?, sideOrientation?, frontUVs?, backUVs?
}
```

### CreateDecal  (`decalBuilder.ts:66`)
```ts
CreateDecal(name, sourceMesh: AbstractMesh, options: {
  position?: Vector3, normal?: Vector3, size?: Vector3,
  angle?: number, captureUVS?: boolean, cullBackFaces?: boolean,
  localMode?: boolean, ...
}): Mesh
```
Stamps geometry against an existing mesh - the result is a separate `Mesh` that you can attach as a child of the source.

### CreateText  (`textBuilder.ts:258`)
3D extruded text. Requires earcut + a parsed font JSON. Returns `Nullable<Mesh>` because empty strings yield no geometry.

### CreateCapsule  (`capsuleBuilder.ts:262`)
```ts
{
  orientation?: Vector3, subdivisions?, tessellation?, height?, radius?,
  capSubdivisions?, radiusTop?, radiusBottom?, topCapSubdivisions?, bottomCapSubdivisions?,
  updatable?
}
```

### CreateLines / CreateDashedLines / CreateLineSystem
See [lines-trails-greased-lines.md](lines-trails-greased-lines.md). All three return `LinesMesh`.

### CreateGreasedLine  (`greasedLineBuilder.ts:148`)
`(name, options, materialOptions?, scene?)`. See [lines-trails-greased-lines.md](lines-trails-greased-lines.md).

## Updatable meshes recipe

```ts
// Build with updatable
const sphere = MeshBuilder.CreateSphere("s", { diameter: 2, segments: 32, updatable: true }, scene);

// Animate positions on every frame
scene.onBeforeRenderObservable.add(() => {
    sphere.updateMeshPositions((data) => {
        for (let i = 0; i < data.length; i += 3) {
            data[i + 1] += 0.01 * Math.sin(performance.now() * 0.001 + data[i]);
        }
    }, /* recomputeNormals */ true);   // recomputed every frame is expensive
});

// Don't forget bounds if you changed positions a lot
sphere.refreshBoundingInfo();
```

Setting `updatable: true` allocates the underlying `Buffer` with `gl.DYNAMIC_DRAW` and keeps the CPU-side typed array on `Geometry._vertexBuffers[kind]` so subsequent updates don't have to recreate the buffer. If you forget `updatable`, calling `updateMeshPositions` later will silently fail (no GPU buffer accepts the update). Fix it after the fact with `mesh.markVerticesDataAsUpdatable(VertexBuffer.PositionKind, true)`.

## Side orientation

All builders accept `sideOrientation` with values from `Mesh`:
- `Mesh.FRONTSIDE = 0` (default)
- `Mesh.BACKSIDE = 1`
- `Mesh.DOUBLESIDE = 2`

For double-sided meshes the back face uses `backUVs` (a `Vector4(u1, v1, u2, v2)` mapping). This lets you e.g. put a different texture on the back of a plane.
