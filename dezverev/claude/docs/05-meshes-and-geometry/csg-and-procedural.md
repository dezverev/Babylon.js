# CSG and Procedural Geometry

## CSG (legacy)

**Source:** `packages/dev/core/src/Meshes/csg.ts` (deprecated, but still used in many existing scenes).

```ts
// csg.ts:433
export class CSG {
    public matrix: Matrix;
    public position: Vector3;
    public rotation: Vector3;
    public rotationQuaternion: Nullable<Quaternion>;
    public scaling: Vector3;

    public static FromVertexData(data: VertexData): CSG          // csg.ts:461
    public static FromMesh(mesh: Mesh, /* ... */): CSG

    public union(csg: CSG): CSG                                   // csg.ts:643
    public unionInPlace(csg: CSG): void                           // csg.ts:659
    public subtract(csg: CSG): CSG                                // csg.ts:678
    public subtractInPlace(csg: CSG): void                        // csg.ts:696
    public intersect(csg: CSG): CSG                               // csg.ts:717
    public intersectInPlace(csg: CSG): void                       // csg.ts:734
    public inverse(): CSG                                         // csg.ts:754
    public inverseInPlace(): void                                 // csg.ts:763

    public toVertexData(onBefore?, onAfter?): VertexData          // csg.ts:793
    public toMesh(name: string, material?, scene?, keepSubMeshes?): Mesh   // csg.ts:997
}
```

The implementation is the classic BSP-based CSG. It is robust on closed manifold meshes but fails (cracks, missing tris, infinite loops) on open meshes, T-junctions, or near-coincident geometry. It is also pure-CPU JS - large meshes will block.

```ts
const a = MeshBuilder.CreateBox("a", { size: 2 }, scene);
const b = MeshBuilder.CreateSphere("b", { diameter: 2.5 }, scene);
b.position.x = 1;

const csgA = CSG.FromMesh(a);
const csgB = CSG.FromMesh(b);

const result = csgA.subtract(csgB).toMesh("a-minus-b", a.material, scene);
a.dispose(); b.dispose();
```

`FromMesh` reads the world matrix and bakes it into the CSG vertices. After the boolean, `toMesh` resets the world matrix to identity and applies the captured `position`/`rotation`/`scaling`.

`keepSubMeshes = true` preserves the source's sub-mesh ranges so you can keep multi-material assignments.

## CSG2 (current)

**Source:** `packages/dev/core/src/Meshes/csg2.ts`. Uses the Manifold library under the hood (`@google/model-viewer` / Manifold v3). Much more robust and significantly faster on large meshes. Async initialisation is required.

```ts
public static FromVertexData(vertexData: VertexData): CSG2       // csg2.ts:400
public static FromMesh(mesh: Mesh, ignoreWorldMatrix?: boolean): CSG2  // csg2.ts:417

public subtract(csg: CSG2): CSG2                                  // csg2.ts:135 - "difference"
public intersect(csg: CSG2): CSG2                                 // csg2.ts:144 - "intersection"
public add(csg: CSG2): CSG2                                       // csg2.ts:153 - "union"
public printDebug(): void                                         // csg2.ts:160

public toVertexData(options?: Partial<IVertexDataRebuildOptions>): VertexData  // csg2.ts:171
public toMesh(name: string, scene?: Scene, options?: Partial<IMeshRebuildOptions>): Mesh  // csg2.ts:216
```

You must call the async initialiser once before any operation (it loads the Manifold WASM):

```ts
import { CSG2, InitializeCSG2Async } from "@babylonjs/core/Meshes/csg2";

await InitializeCSG2Async();    // one-time, scene-independent

const csgA = CSG2.FromMesh(boxMesh);
const csgB = CSG2.FromMesh(sphereMesh);
const cut = csgA.subtract(csgB).toMesh("result", scene);
```

### Vertex structure preservation

`CSG2` tracks which vertex attributes were on the source (`positions`, `normals`, `uvs`, `colors`) and rebuilds them on `toVertexData` / `toMesh`. Options:

```ts
interface IVertexDataRebuildOptions {
    rebuildNormals: boolean;   // recompute normals after the boolean
}
interface IMeshRebuildOptions {
    rebuildNormals: boolean;
    centerMesh: boolean;       // center bounding box at origin in toMesh
}
```

If your source has UVs you want preserved verbatim, leave `rebuildNormals` false; if the boolean made a hard edge that needs smoothing, set `rebuildNormals: true`.

### When to choose which

| | CSG | CSG2 |
| --- | --- | --- |
| Init | sync | async WASM |
| Speed | O(n^2) BSP | order-of-magnitude faster |
| Robustness | breaks on non-manifold | designed for non-manifold tolerance |
| Bundle size | ~20 KB | + ~1 MB WASM |
| Status | deprecated | recommended |

Use CSG2 for any new code. CSG is only kept for compatibility with scenes that already use it.

## PolygonMeshBuilder

**Source:** `packages/dev/core/src/Meshes/polygonMesh.ts`.

Triangulates a 2D outline (with optional holes) using `earcut`, optionally extrudes it to 3D.

```ts
// polygonMesh.ts:178
constructor(name: string, contours: Path2 | Vector2[] | any, scene?: Scene, earcutInjection = earcut)

// polygonMesh.ts:205
addHole(hole: Vector2[]): PolygonMeshBuilder

// polygonMesh.ts:224
build(updatable: boolean = false, depth: number = 0, smoothingThreshold: number = 2): Mesh
```

```ts
import earcut from "earcut";

const outline = [
    new Vector2(-2, -2), new Vector2(2, -2),
    new Vector2(2, 2),   new Vector2(-2, 2),
];
const hole = [
    new Vector2(-0.5, -0.5), new Vector2(0.5, -0.5),
    new Vector2(0.5,  0.5),  new Vector2(-0.5, 0.5),
];

const builder = new PolygonMeshBuilder("square", outline, scene, earcut);
builder.addHole(hole);
const mesh = builder.build(false, /* depth */ 1.5);    // extrude 1.5 along Y
```

The `Y` coordinate is implicit (the polygon lies in the XZ plane). `depth=0` gives a flat polygon; `depth>0` extrudes downward (so the polygon's plane becomes the top face). `smoothingThreshold` is the angle (radians) above which extruded side faces are kept as a hard edge.

You can use the same builder via the higher-level `CreatePolygon` / `ExtrudePolygon` in `polygonBuilder.ts:145 / 206`, which accepts `Vector3[]` (Y is ignored) plus options and is the typical user-facing entry.

## Geometry helpers (small but useful)

- `mesh.flipFaces()` swaps winding (in-place).
- `mesh.forceSharedVertices()` welds duplicate positions (good before CSG).
- `VertexData.merge([a, b, c])` concatenates several VertexDatas into one (then `applyToMesh`).
- `Mesh.MergeMeshes(meshes, disposeSource?, allow32BitsIndices?, meshSubclass?, subdivideWithSubMeshes?, multiMultiMaterials?)` is the canonical batch-merge entry point (`mesh.ts`); it preserves materials by creating a `MultiMaterial` if you pass `multiMultiMaterials=true`.

## Mesh simplification

`packages/dev/core/src/Meshes/meshSimplification.ts` (`QuadraticSimplification`) provides a decimation routine. Usage:

```ts
mesh.simplify([
    { quality: 0.9, distance: 25 },
    { quality: 0.3, distance: 50 },
    { quality: 0.1, distance: 100 },
], false, SimplificationType.QUADRATIC, (simplifiedMesh, level) => {
    mesh.addLODLevel(level.distance, simplifiedMesh);
});
```

This pairs naturally with `addLODLevel` - each simplified output becomes an LOD slot.
