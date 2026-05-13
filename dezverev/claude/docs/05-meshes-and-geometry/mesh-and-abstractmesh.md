# Mesh vs AbstractMesh

`AbstractMesh` is the layer that adds **renderability without owning buffers**: bounding info, material slot, picking, visibility, sub-meshes, skeleton/morph references. `Mesh` adds the actual geometry handle and the draw call.

| File | Lines | Role |
| --- | --- | --- |
| `packages/dev/core/src/Meshes/abstractMesh.ts` | 2836 | Base for anything renderable/cullable |
| `packages/dev/core/src/Meshes/mesh.ts` | 5988 | Owns a `Geometry`, emits draw calls |
| `packages/dev/core/src/Meshes/subMesh.ts` | - | Range of indices + material slot inside a Mesh |

## AbstractMesh: what it adds over TransformNode

### Material slot

```ts
// abstractMesh.ts:616
public get material(): Nullable<Material>
public set material(value: Nullable<Material>)
```

The setter does more than store the pointer: it removes the mesh from the previous material's `meshMap` and registers it in the new material's map. If `useClonedMeshMap` is on (`scene.useClonedMeshMap`), that mapping is used to fast-iterate which meshes need re-binding when material defines change.

If `material` is null, sub-meshes use `scene.defaultMaterial` at render time.

### Visibility and culling

```ts
// abstractMesh.ts:529
public get visibility(): number              // 0..1, default 1
public set visibility(value: number)

public isVisible: boolean                    // hard on/off
public alwaysSelectAsActiveMesh: boolean     // abstractMesh.ts:814
public isOccluded: boolean                   // computed by occlusion query
public layerMask: number                     // abstractMesh.ts:798, default 0x0FFFFFFF
```

`visibility` is a per-mesh alpha multiplier - crossing the 1.0 boundary triggers `_markSubMeshesAsDirty(misc + prePass)` because alpha-blended draws need re-evaluation. `isVisible = false` skips the mesh in the active mesh selection (still appears in `scene.meshes` but is not rendered or picked).

`alwaysSelectAsActiveMesh = true` skips both frustum clipping and bounding-sphere checks for that mesh - render it every frame. Use when:
- you have an off-screen helper mesh whose bounds are wrong;
- you know your scene is small enough that culling overhead exceeds rendering;
- the mesh is huge (skybox, terrain wrapper) and almost always intersects the frustum.

`layerMask` is bit-ANDed against `camera.layerMask` during active-mesh selection. Use it to render some meshes only with some cameras (e.g. UI camera vs world camera).

### Picking

```ts
public isPickable: boolean                   // abstractMesh.ts:562
public isNearPickable: boolean
public isNearGrabbable: boolean
public pointerOverDisableMeshTesting: boolean  // abstractMesh.ts:595
```

`scene.pick` skips meshes with `isPickable = false`. `pointerOverDisableMeshTesting = true` is needed if you want thin-instance picking to be reported accurately when sliding the pointer across the same mesh - it disables the "still over the same mesh" optimisation.

### Bounding info

```ts
// abstractMesh.ts:1427
public getBoundingInfo(): BoundingInfo
public refreshBoundingInfo(applySkeleton?, applyMorph?): AbstractMesh
public buildBoundingInfo(minimum: DeepImmutable<Vector3>, maximum: DeepImmutable<Vector3>, worldMatrix?: DeepImmutable<Matrix>): BoundingInfo
```

The `BoundingInfo` contains a `BoundingBox` and a `BoundingSphere`, both in local and world space. After mutating positions yourself (e.g. updating an updatable buffer), call `refreshBoundingInfo()` or the mesh will keep getting culled wrong.

For skinned meshes pass `applySkeleton=true` to evaluate the worst-case bone positions; for morphed meshes pass `applyMorph=true`.

### Sub-meshes

```ts
// abstractMesh.ts:917
public subMeshes: SubMesh[]
```

A `SubMesh` is `{ materialIndex, verticesStart, verticesCount, indexStart, indexCount, owner }`. One `Mesh` can render with multiple materials by carrying multiple `SubMesh` entries, each pointing at a different material via `MultiMaterial.subMaterials[materialIndex]`. `Mesh.subdivide(count)` (`mesh.vertexData.subdivide.ts`) is the simplest way to produce N sub-meshes; loaders also create them when a glTF primitive uses multiple materials.

`SubMesh.createBoundingInfo()` builds a tight bounding box for that range - so a huge mesh can occlude its individual chunks separately.

### Skeleton & morph targets

```ts
// abstractMesh.ts:958-977
public get skeleton(): Nullable<Skeleton>
public set skeleton(value: Nullable<Skeleton>)

public morphTargetManager: Nullable<MorphTargetManager>
```

Setting skeleton wires the mesh into `Skeleton._meshes` and into the pose matrix update loop. Setting it to null unregisters. Reading `mesh.skeleton.bones[i]` is the canonical way to manipulate a bone.

## Mesh: what it adds over AbstractMesh

### Geometry handle

```ts
// see geometry.ts:737 and the public setters on Mesh
public get geometry(): Nullable<Geometry>   // exists on Mesh
public setVerticesData(kind, data, updatable?, stride?): AbstractMesh
public setIndices(indices, totalVertices?, updatable?): AbstractMesh
public updateVerticesData(kind, data, updateExtends?, makeItUnique?): AbstractMesh
public markVerticesDataAsUpdatable(kind, updatable?): void  // mesh.ts:1870
public makeGeometryUnique(): Mesh                            // mesh.ts:1963
public getTotalVertices(): number
public getVerticesData(kind, copyWhenShared?, forceCopy?): Nullable<FloatArray>
public getVertexBuffer(kind): Nullable<VertexBuffer>
public getIndices(copyWhenShared?, forceCopy?): Nullable<IndicesArray>
```

A `Geometry` can be shared across multiple `Mesh` instances (you'd see this when two meshes are cloned but with different transforms). If you ever need to mutate vertices for *just one* of the sharing meshes call `makeGeometryUnique()` first - otherwise `updateVerticesData` mutates the shared GPU buffer for all of them.

### `markVerticesDataAsUpdatable` - the common gotcha

```ts
// mesh.ts:1870
public markVerticesDataAsUpdatable(kind: string, updatable = true) {
    const vb = this.getVertexBuffer(kind);
    if (!vb || vb.isUpdatable() === updatable) {
        return;
    }
    this.setVerticesData(kind, <FloatArray>this.getVerticesData(kind), updatable);
}
```

If you created a mesh with `updatable: false` (the default) and later realise you need to animate positions, you must call `markVerticesDataAsUpdatable(VertexBuffer.PositionKind, true)`. This re-reads the current CPU data and re-uploads the buffer with `gl.DYNAMIC_DRAW`. Skipping this means the next `updateVerticesData` will throw "the vertex buffer is not updatable".

### Draw mode and culling flags

```ts
public sideOrientation: number     // Mesh.FRONTSIDE / BACKSIDE / DOUBLESIDE
public material.fillMode: number   // TriangleFillMode | WireFrameFillMode | PointFillMode | LineList...
```

Side orientation is baked into the index buffer when a builder runs. To flip a mesh inside out **at runtime** you have to swap the triangle winding (see `mesh.flipFaces()`).

### Picking helpers

```ts
public intersectsMesh(mesh: AbstractMesh, precise?: boolean, includeDescendants?: boolean): boolean
public intersectsPoint(point: Vector3): boolean
public intersects(ray: Ray, fastCheck?: boolean, trianglePredicate?, onlyBoundingInfo?, worldToUse?, skipBoundingInfo?): PickingInfo
```

`intersects` is what `scene.pick` calls per-mesh. Pass `fastCheck=true` and `onlyBoundingInfo=true` if you only need bounding-box-level precision and want to avoid the per-triangle test.

### Visibility short-circuits

```ts
public isReady(completeCheck?: boolean, forceInstanceSupport?: boolean): boolean
public hasInstances: boolean            // abstractMesh.ts:1563 (default false), overridden in Mesh
public hasThinInstances: boolean        // abstractMesh.ts:1570
```

`isReady` is what the active mesh loop uses to decide if the mesh can be drawn this frame - it walks the material, the skeleton, the morph targets, sub-meshes' effects.

### Static convenience constants

`Mesh` carries the side / cap / draw mode constants (`Mesh.FRONTSIDE`, `Mesh.CAP_ALL`, `Mesh.NO_CAP`, etc.). The numeric values are stable - serialized scenes rely on them.

## Concrete example

```ts
// Create a Mesh by hand without a builder
const m = new Mesh("triangle", scene);

const positions = new Float32Array([
    0,  1, 0,
   -1, -1, 0,
    1, -1, 0,
]);
const normals = new Float32Array([
    0, 0, -1,
    0, 0, -1,
    0, 0, -1,
]);
const indices = [0, 1, 2];

m.setVerticesData(VertexBuffer.PositionKind, positions, /* updatable */ true);
m.setVerticesData(VertexBuffer.NormalKind, normals, false);
m.setIndices(indices);

m.material = new StandardMaterial("mat", scene);
m.refreshBoundingInfo();    // because we built the buffers ourselves

// Later: morph the triangle
m.updateMeshPositions((data) => {
    data[1] = 2.0;          // pull top vertex up
});
```

Notice that `NormalKind` was created with `updatable=false`. That's fine until you decide to animate normals; if you later need to, call `m.markVerticesDataAsUpdatable(VertexBuffer.NormalKind, true)` first.

## When to use which

- **TransformNode** - empty pose, group meshes, no draw call.
- **AbstractMesh** - never instantiated directly; the type you accept in APIs that don't care whether you got a `Mesh` or an `InstancedMesh`.
- **Mesh** - the workhorse. The only type that owns a `Geometry`.
- **InstancedMesh** - many copies of one `Mesh` with different transforms. See [instancing.md](instancing.md).
- **GroundMesh** - `Mesh` subclass with `getHeightAtCoordinates(x, z)` for terrain lookup (`groundMesh.ts`).
- **LinesMesh** / **GreasedLineMesh** / **TrailMesh** - specialised draw types, see [lines-trails-greased-lines.md](lines-trails-greased-lines.md).
