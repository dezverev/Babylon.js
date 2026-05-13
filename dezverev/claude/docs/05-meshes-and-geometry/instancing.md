# Instancing

Babylon has three strategies for "render the same mesh many times":

1. **Clone** - duplicate the `Mesh`, its `Geometry` is shared by reference. Each clone has its own pose, material, sub-meshes. Cheap CPU-wise, but every clone is still a full draw call (unless something else batches them).
2. **InstancedMesh** - GPU-instanced copy of a source `Mesh`. One draw call covers all instances. Each instance has its own transform and (optionally) overrides for color and custom per-instance attributes.
3. **Thin instances** - low-level instance buffer attached to the source `Mesh`. No `AbstractMesh` per instance, so CPU memory is minimal but you give up per-instance picking by default and per-instance properties.

| Strategy | Per-instance cost (CPU) | Per-instance cost (GPU) | When |
| --- | --- | --- | --- |
| Clone | full `Mesh` object | full draw call | < 50, different materials |
| `InstancedMesh` | full `AbstractMesh` | shares draw call | 50 - 10 000, same material |
| Thin instance | ~64 bytes (matrix) | shares draw call | 10 000+ |

## Cloning

```ts
// mesh.ts:3299
public override clone(name?: string, newParent?: Nullable<Node> | MeshCloneOptions, doNotCloneChildren?: boolean, clonePhysicsImpostor?: boolean): Mesh
```

Calls `new Mesh(name, scene, newParent, source=this, ...)`. The constructor copies properties, references the same `Geometry` (no GPU duplication), and registers itself with the geometry's `meshes` array. If you later call `setVerticesData` on the clone, `Geometry` is shared so all clones see the change unless you call `makeGeometryUnique()` (`mesh.ts:1963`) first.

## InstancedMesh

```ts
// instancedMesh.ts:36
export class InstancedMesh extends AbstractMesh
```

Created via `mesh.createInstance(name)` (not by `new InstancedMesh` directly in user code):

```ts
// mesh.ts:4016
public createInstance(name: string): InstancedMesh {
    const instance = Mesh._instancedMeshFactory(name, this);
    instance.parent = this.parent;
    return instance;
}
```

The factory is registered in `instancedMesh.ts:19`. Each instance:
- has its own `position`, `rotation`, `scaling`;
- can be parented, picked, intersected normally;
- shares the source mesh's `Geometry`, material, skeleton, morph manager;
- gets `getClassName() === "InstancedMesh"` (`instancedMesh.ts:94`).

Behind the scenes, when the source mesh draws, Babylon walks `mesh.instances`, builds an instance world-matrix buffer per visible-frustum batch, and issues a single instanced draw call.

```ts
const tree = MeshBuilder.CreateBox("tree", { size: 1 }, scene);
tree.material = treeMat;
for (let i = 0; i < 1000; i++) {
    const inst = tree.createInstance(`tree${i}`);
    inst.position.x = Math.random() * 100;
    inst.position.z = Math.random() * 100;
}
```

### Per-instance custom attributes

```ts
// declared on Mesh via thin-instance/instanced mixin
mesh.registerInstancedBuffer(kind: string, stride: number): void
mesh.instancedBuffers: { [kind: string]: any }
```

When you register a buffer (e.g. `mesh.registerInstancedBuffer("color", 4)`), each `InstancedMesh.instancedBuffers["color"]` becomes a writable `Color4` slot. The source mesh aggregates per-instance values into one GPU buffer per frame. Useful for per-instance tint:

```ts
mesh.registerInstancedBuffer("color", 4);
mesh.instancedBuffers.color = new Color4(1, 1, 1, 1);   // source default
const i1 = mesh.createInstance("i1");
i1.instancedBuffers.color = new Color4(1, 0, 0, 1);     // red
```

The shader needs to declare the attribute (StandardMaterial / PBRMaterial handle `color` automatically; custom shaders need a matching `attribute vec4 color`).

### Light sources delegate

`InstancedMesh._resyncLightSources()` etc. are no-ops (`instancedMesh.ts:103-115`) - light state is computed once on the source.

### Picking

Setting `mesh.thinInstanceEnablePicking = true` enables thin-instance picking. For `InstancedMesh` picking just works (each has its own bounding info).

### Limits

- One material across all instances.
- One skeleton across all instances (a per-instance skeleton requires duplicate meshes).
- One sub-mesh layout - if you toggle materials per sub-mesh you affect everyone.
- Per-instance morph targets are not supported.

## Thin instances

Source: `packages/dev/core/src/Meshes/thinInstanceMesh.ts` (555 lines). It augments `Mesh` via `declare module "./mesh"`.

### Set everything at once

```ts
// thinInstanceMesh.ts:76
thinInstanceSetBuffer(kind: string, buffer: Nullable<Float32Array>, stride?: number, staticBuffer?: boolean): void
```

`kind` is `"matrix"` for transforms (stride 16), or any custom attribute you registered. `staticBuffer = true` (default) tells Babylon you won't change this buffer - subsequent `thinInstanceSetMatrixAt` calls will be ignored unless `mesh.thinInstanceAllowAutomaticStaticBufferRecreation = true`.

```ts
const matrices = new Float32Array(16 * 10000);
for (let i = 0; i < 10000; i++) {
    Matrix.Translation(
        Math.random() * 100, 0, Math.random() * 100
    ).copyToArray(matrices, i * 16);
}
mesh.thinInstanceSetBuffer("matrix", matrices, 16, /* static */ true);
```

### Build incrementally

```ts
// thinInstanceMesh.ts:31
thinInstanceAdd(matrix: Matrix | Matrix[], refresh?: boolean): number

// thinInstanceMesh.ts:38
thinInstanceAddSelf(refresh?: boolean): number

// thinInstanceMesh.ts:53
thinInstanceSetMatrixAt(index: number, matrix: Matrix, refresh?: boolean): void
```

`refresh = false` defers the GPU upload until you call `thinInstanceBufferUpdated("matrix")` - critical for performance when adding many in a loop.

```ts
for (let i = 0; i < 10000; i++) {
    mesh.thinInstanceAdd(Matrix.Translation(i, 0, 0), /* refresh */ false);
}
mesh.thinInstanceBufferUpdated("matrix");
```

### Custom per-instance attribute

```ts
// thinInstanceMesh.ts:45
thinInstanceRegisterAttribute(kind: string, stride: number): void

// thinInstanceMesh.ts:62
thinInstanceSetAttributeAt(kind: string, index: number, value: number[], refresh?: boolean): void
```

```ts
mesh.thinInstanceRegisterAttribute("color", 4);
for (let i = 0; i < count; i++) {
    mesh.thinInstanceSetAttributeAt("color", i, [Math.random(), Math.random(), Math.random(), 1], false);
}
mesh.thinInstanceBufferUpdated("color");
```

### Partial GPU update

```ts
// thinInstanceMesh.ts:101
thinInstancePartialBufferUpdate(kind: string, dataOrLength: Float32Array | number, offset: number): void
```

Use this to push only a slice of the buffer to the GPU when you change a small range. Note: the CPU-side typed array is **not** automatically updated - you have to keep it in sync manually if you also read locally.

### Bounding info

```ts
// thinInstanceMesh.ts:109
thinInstanceRefreshBoundingInfo(forceRefreshParentInfo?: boolean, applySkeleton?: boolean, applyMorph?: boolean): void
```

The mesh's bounding box defaults to the source mesh's box, so off-axis instances will get culled even when on-screen. Call `thinInstanceRefreshBoundingInfo()` after seeding the buffer so the aggregated box covers all instances.

### Display count

```ts
thinInstanceCount: number
```

Limits how many instances Babylon draws this frame. You can hold a buffer of 100 000 matrices and animate `thinInstanceCount` from 0 to 100 000 for a spawn-in effect.

### Picking

```ts
mesh.thinInstanceEnablePicking = true;   // declared on Mesh
```

Otherwise `scene.pick` only picks the source mesh. Picking thin instances incurs a per-instance loop - expensive for large counts.

## Performance ceiling

Numbers are order-of-magnitude on a 2024-era GPU:

| Strategy | Practical cap | Bottleneck |
| --- | --- | --- |
| Cloned Mesh | ~ 1000 | per-instance JS objects, draw calls |
| InstancedMesh | ~ 50 000 | per-frame world matrix loop on JS side |
| Thin instances | ~ 1 000 000 | GPU vertex throughput; bounding info refresh |

If you need millions of grass blades and you don't need per-instance JS state, **thin instances** are the only choice. If you need to attach behaviours/picks/scripts to each blade, prefer `InstancedMesh`. If you need wildly different shapes per copy, clone (and pay the price).

## Snippet: comparing the three

```ts
// 1. Clone - each has its own Mesh object
const cloneA = source.clone("cloneA");
cloneA.position.x = 5;

// 2. InstancedMesh - one Mesh, many InstancedMesh transforms
const instA = source.createInstance("instA");
instA.position.x = 5;

// 3. Thin instance - one Mesh, raw matrix buffer
const matrices = new Float32Array(16);
Matrix.Translation(5, 0, 0).copyToArray(matrices, 0);
source.thinInstanceSetBuffer("matrix", matrices, 16, true);
source.thinInstanceRefreshBoundingInfo();
```

All three render. Only the first two are pickable without extra setup.
