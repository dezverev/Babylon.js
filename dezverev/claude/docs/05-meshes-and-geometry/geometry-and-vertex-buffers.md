# Geometry, Vertex Buffers, Index Buffer, Storage Buffer

This is the layer that owns the GPU side of a mesh. The hierarchy is:

```
Mesh ──► Geometry ──► { [kind: string]: VertexBuffer }  +  IndexBuffer (DataBuffer)
                                  │
                                  ▼
                              Buffer (GPU handle + DataBuffer)
                                  │
                                  ▼
                              DataBuffer (engine-level GPU resource)
```

A `Geometry` can be shared by multiple `Mesh` objects. Sharing is by reference - if you `updateVerticesData` on one mesh and they share the same geometry, every consumer sees it.

## Geometry

**Source:** `packages/dev/core/src/Meshes/geometry.ts` (1697 lines).

```ts
// geometry.ts:144
constructor(id: string, scene?: Scene, vertexData?: VertexData, updatable: boolean = false, mesh: Nullable<Mesh> = null, totalVertices: Nullable<number> = null)
```

Key methods:

| API | Signature | Source |
| --- | --- | --- |
| Check readiness | `isReady(): boolean` | `geometry.ts:207` |
| Add/replace a vertex stream | `setVerticesData(kind, data, updatable?, stride?): void` | `geometry.ts:263` |
| Remove a stream | `removeVerticesData(kind: string)` | `geometry.ts:281` |
| Update an existing stream | `updateVerticesData(kind, data, updateExtends?): void` | `geometry.ts:361` |
| Vertex count | `getTotalVertices(): number` | `geometry.ts:442` |
| Get data (typed array) | `getVerticesData(kind, copyWhenShared?, forceCopy?): FloatArray \| null` | `geometry.ts:457` |
| Get the `VertexBuffer` wrapper | `getVertexBuffer(kind): VertexBuffer \| null` | `geometry.ts:513` |
| All buffers | `getVertexBuffers(): { [k]: VertexBuffer } \| null` | `geometry.ts:524` |
| Update indices | `updateIndices(indices, offset?, gpuMemoryOnly?): void` | `geometry.ts:572` |
| Set indices | `setIndices(indices, totalVertices?, updatable?, dontForceSubMeshRecreation?): void` | `geometry.ts:629` |
| Get indices | `getIndices(copyWhenShared?, forceCopy?): IndicesArray \| null` | `geometry.ts:670` |
| Raw index buffer | `getIndexBuffer(): DataBuffer \| null` | `geometry.ts:686` |
| Detach from a mesh | `releaseForMesh(mesh, shouldDispose?): void` | `geometry.ts:712` |
| Attach to a mesh | `applyToMesh(mesh): void` | `geometry.ts:737` |
| Disposal check | `isDisposed(): boolean` | `geometry.ts:964` |
| Dispose | `dispose(): void` | `geometry.ts:986` |
| Clone the geometry | `copy(id: string): Geometry` | `geometry.ts:1033` |
| Serialize to plain object | `serialize(): any` | `geometry.ts:1103` |

### `setVerticesData` vs `updateVerticesData`

- `setVerticesData(kind, data, updatable, stride?)` allocates (or reallocates) a `VertexBuffer` for `kind` and uploads `data`. Pass `updatable: true` to mark it as dynamic.
- `updateVerticesData(kind, data, updateExtends?)` re-uploads to an **existing** updatable buffer. The buffer must already exist and be updatable, or the call silently does nothing useful.

Use `set` when the buffer doesn't exist yet or its size changes. Use `update` when only the values change.

## Buffer

**Source:** `packages/dev/core/src/Buffers/buffer.ts:1-348` (`Buffer`), `:349-948` (`VertexBuffer`).

A `Buffer` wraps a `DataBuffer` (engine GPU handle) and the originating CPU-side typed array. Multiple `VertexBuffer` wrappers can share one `Buffer` (interleaved vertex data: one big `Buffer`, several `VertexBuffer`s with different `byteOffset` and `byteStride`).

```ts
// buffer.ts:48 - Buffer constructor (abbreviated)
constructor(
    engine: AbstractEngine,
    data: DataArray | DataBuffer,
    updatable: boolean,
    stride?: number,
    postponeInternalCreation?: boolean,
    instanced?: boolean,
    useBytes?: boolean,
    divisor?: number,
    takeBufferOwnership?: boolean
)
```

| Method | Source |
| --- | --- |
| `isUpdatable(): boolean` | `buffer.ts:126` |
| `getData(): DataArray \| null` | `buffer.ts:134` |
| `getBuffer(): DataBuffer \| null` | `buffer.ts:142` |
| `getStrideSize(): number` | `buffer.ts:152` |
| `create(data?): void` (allocates the underlying GPU buffer) | `buffer.ts:163` |
| `update(data: DataArray): void` | `buffer.ts:217` |

A buffer created with `updatable=true` is allocated as `gl.DYNAMIC_DRAW` (WebGL) / mappable storage (WebGPU). `update()` calls `gl.bufferSubData` / write-mapping; on a static buffer `update()` is silently ignored.

## VertexBuffer

`VertexBuffer` is the **view** of a `Buffer` for a specific attribute kind. One mesh can have many vertex buffers all backed by the same underlying `Buffer` (interleaved) or separate buffers (planar layout - what Babylon does by default).

```ts
// buffer.ts:488 / 515 - two overloads
constructor(
    engine: AbstractEngine,
    data: DataArray | Buffer | DataBuffer,
    kind: string,
    updatable: boolean,
    postponeInternalCreation?: boolean,
    stride?: number,
    instanced?: boolean,
    offset?: number,
    size?: number,
    type?: number,
    normalized?: boolean,
    useBytes?: boolean,
    divisor?: number,
    takeBufferOwnership?: boolean
);
constructor(engine: AbstractEngine, data: DataArray | Buffer | DataBuffer, kind: string, options?: IVertexBufferOptions);
```

| Property / method | Source |
| --- | --- |
| `getKind(): string` | `buffer.ts:611` |
| `isUpdatable(): boolean` | `buffer.ts:621` |
| `getData(): DataArray \| null` | `buffer.ts:630` |
| `getBuffer(): DataBuffer \| null` | `buffer.ts:653` |
| `getStrideSize(): number` | `buffer.ts:671` |
| `getOffset(): number` | `buffer.ts:680` |
| `getSize(sizeInBytes?): number` | `buffer.ts:689` |
| `create(data?): void` | `buffer.ts:715` |
| `update(data: DataArray): void` | `buffer.ts:725` |
| `instanceDivisor` (getter/setter) | `buffer.ts:402-414` |
| `byteStride` (readonly) | `buffer.ts:419` |
| `byteOffset` (readonly) | `buffer.ts:424` |
| `type` (FLOAT/BYTE/SHORT etc.) | `buffer.ts:434` |
| `normalized` | `buffer.ts:429` |
| `hashCode` (format hash) | `buffer.ts:445` |

### Kind constants (`buffer.ts:773-829`)

```ts
VertexBuffer.PositionKind              // 3 floats
VertexBuffer.NormalKind                // 3 floats
VertexBuffer.TangentKind               // 4 floats
VertexBuffer.UVKind                    // 2 floats
VertexBuffer.UV2Kind ... UV6Kind       // 2 floats each
VertexBuffer.ColorKind                 // 4 floats
VertexBuffer.ColorInstanceKind         // 4 floats (per-instance)
VertexBuffer.MatricesIndicesKind       // 4 floats (bone indices)
VertexBuffer.MatricesWeightsKind       // 4 floats (bone weights)
VertexBuffer.MatricesIndicesExtraKind  // 4 floats (extra 4 bones)
VertexBuffer.MatricesWeightsExtraKind  // 4 floats (extra 4 weights)
```

`DeduceStride(kind)` at `buffer.ts:836` returns the canonical stride for a kind, e.g. `VertexBuffer.DeduceStride(VertexBuffer.PositionKind) === 3`.

### Type constants (`buffer.ts:360-390`)

```ts
VertexBuffer.BYTE / UNSIGNED_BYTE / SHORT / UNSIGNED_SHORT / INT / UNSIGNED_INT / FLOAT
```

Use these for non-float attributes - e.g. `MatricesIndicesKind` as `UNSIGNED_BYTE` with `normalized=false` saves memory vs floats.

### Instanced buffers

`instanceDivisor` controls how often the attribute advances per instance (1 = once per instance, 0 = once per vertex). The `_computeHashCode` is re-run when this changes - matters for VAO caching. Thin-instance buffers are created with `instanced=true` internally.

## IndicesBuffer (no dedicated class - just `DataBuffer`)

The index buffer is a raw `DataBuffer` stored in `Geometry._indexBuffer`. The CPU-side typed array (`Uint16Array` or `Uint32Array`) is on `Geometry._indices`.

```ts
geometry.setIndices(indices: IndicesArray, totalVertices?, updatable?): void
geometry.updateIndices(indices, offset?, gpuMemoryOnly?): void   // partial update
```

Babylon auto-promotes to 32-bit indices if `totalVertices > 65535` (`mesh.useThirtyTwoBitsIndices`). Setting `updatable=true` is needed if you plan to mutate the index range later (rare).

`updateIndices(indices, offset, gpuMemoryOnly)`:
- `offset` (in indices) where to splice;
- `gpuMemoryOnly=true` skips updating the CPU-side `Uint32Array` (saves memory if you don't need to read it back).

## Storage Buffer (WebGPU)

**Source:** `packages/dev/core/src/Buffers/storageBuffer.ts`.

```ts
// storageBuffer.ts:23
constructor(engine: WebGPUEngine, size: number, creationFlags = Constants.BUFFER_CREATIONFLAG_READWRITE, label?: string)

public getBuffer(): DataBuffer                                  // storageBuffer.ts:45
public update(data: DataArray, byteOffset?: number, byteLength?: number): void   // storageBuffer.ts:64
public dispose(): void                                          // storageBuffer.ts:88
```

A `StorageBuffer` is a WebGPU compute / fragment shader-accessible buffer (UAV/SSBO). It is **not** an attribute buffer - you bind it to a `ShaderMaterial` / `ComputeShader` via uniform-block-like APIs. Used for:
- Compute pipelines (post-process, particle simulation);
- Large per-vertex/per-fragment scratch data that doesn't fit in uniforms.

WebGL fallback raises a warning - storage buffers are WebGPU-only.

## VertexData (CPU-side staging)

`packages/dev/core/src/Meshes/mesh.vertexData.ts` defines `VertexData`, the CPU-side aggregate used by builders before upload:

```ts
class VertexData {
    positions: FloatArray;
    normals: FloatArray;
    tangents: FloatArray;
    uvs: FloatArray;        // ... uvs2 ... uvs6
    colors: FloatArray;
    matricesIndices: FloatArray;
    matricesWeights: FloatArray;
    indices: IndicesArray;

    applyToMesh(mesh: Mesh, updatable?: boolean): VertexData;
    applyToGeometry(geometry: Geometry, updatable?: boolean): VertexData;
    updateMesh(mesh: Mesh): VertexData;

    transform(matrix: Matrix): VertexData;
    merge(others: VertexData[] | VertexData, ...): VertexData;
    static ExtractFromMesh(...): VertexData;
    static ComputeNormals(positions, indices, normals): void;
}
```

`VertexData.applyToMesh(mesh, updatable)` is the canonical way to put procedurally generated buffers onto a `Mesh`. Every builder under `Meshes/Builders/` builds a `VertexData` and calls `applyToMesh`.

`VertexData.ComputeNormals(positions, indices, normals)` is the workhorse for recomputing normals after a position change.

## Updatable vs static - decision tree

```
Will I ever change this buffer after creation?
 ├─ NO  → updatable: false   (gl.STATIC_DRAW)
 └─ YES → updatable: true    (gl.DYNAMIC_DRAW)
            │
            ├─ Many updates per frame? → keep typed array around, call updateVerticesData
            ├─ One update later? → consider static + markVerticesDataAsUpdatable(true) once
            └─ Partial range update? → use updateIndices(..., gpuMemoryOnly: true) for index buffer
```

`mesh.markVerticesDataAsUpdatable(kind, true)` (`mesh.ts:1870`) recreates the buffer as updatable. The old static GPU buffer is disposed, the typed array is re-uploaded. One-time cost - good for "mostly static but occasionally morphed" geometry.

## Memory note

Babylon keeps the CPU-side typed array around by default for every `VertexBuffer` (so `getVerticesData(kind)` works synchronously). For very large static meshes you can free it after upload:

```ts
mesh._geometry._releaseVertexArrayObject();   // internal
geometry.getVertexBuffer(VertexBuffer.PositionKind)._buffer = null; // careful
```

In practice prefer `mesh.serialize()` then `dispose()` and reload only when needed - manual buffer freeing is fragile.
