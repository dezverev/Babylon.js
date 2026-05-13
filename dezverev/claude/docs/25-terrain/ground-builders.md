# Ground Builders

All three ground builders live in
`packages/dev/core/src/Meshes/Builders/groundBuilder.ts` and each comes in two flavors:

- a `VertexData` factory (`CreateGroundVertexData`, etc.) — pure geometry data, no mesh
- a high-level builder (`CreateGround`, etc.) — creates a `Mesh` / `GroundMesh`

The `VertexData` factories also get attached to the `VertexData` and `Mesh` namespaces at module load (`groundBuilder.ts:519-521`, `:523-583`), so older code using `Mesh.CreateGround` still works.

## CreateGround (flat grid)

```ts
export function CreateGround(
    name: string,
    options: {
        width?: number;
        height?: number;
        subdivisions?: number;
        subdivisionsX?: number;
        subdivisionsY?: number;
        updatable?: boolean;
    } = {},
    scene?: Scene
): GroundMesh
```
`packages/dev/core/src/Meshes/Builders/groundBuilder.ts:316`

Notes:
- Returns a `GroundMesh`, not a plain `Mesh` — so even a flat ground supports `getHeightAtCoordinates` (it will just return 0 + world y).
- The builder records `_width`, `_height`, `_minX/_maxX/_minZ/_maxZ`, `_subdivisionsX/Y` directly on the mesh. They are used by `GroundMesh` later.
- UVs are flipped according to `useOpenGLOrientationForUV` (`groundBuilder.ts:49`).
- Indices are wound CCW for the default Babylon left-hand world (`:55-61`).

```ts
const ground = CreateGround("g", { width: 100, height: 100, subdivisions: 64 }, scene);
```

## CreateTiledGround

```ts
export function CreateTiledGround(
    name: string,
    options: {
        xmin: number; zmin: number; xmax: number; zmax: number;
        subdivisions?: { w: number; h: number };  // count of tiles
        precision?: { w: number; h: number };     // verts per tile
        updatable?: boolean;
    },
    scene: Nullable<Scene> = null
): Mesh
```
`packages/dev/core/src/Meshes/Builders/groundBuilder.ts:360`

- Returns a plain `Mesh` (not a `GroundMesh`).
- Each tile is laid down by `applyTile` (`:118`), producing a separate set of `(precision.w+1)*(precision.h+1)` vertices per tile — vertices are **not** shared between tiles. That means you can later split this mesh into submeshes or assign per-tile materials with a `MultiMaterial`.
- Default `subdivisions = {w:1, h:1}`, default `precision = {w:1, h:1}`.

Per-tile material example:

```ts
const tg = CreateTiledGround("tg",
    { xmin: -50, zmin: -50, xmax: 50, zmax: 50,
      subdivisions: { w: 4, h: 4 }, precision: { w: 8, h: 8 } }, scene);

const verticesCountPerTile = 9 * 9 * 6 / 6;          // 6 indices per quad
const indicesPerTile       = 8 * 8 * 6;              // 6 indices per quad
const multi = new MultiMaterial("mm", scene);
for (let i = 0; i < 16; i++) {
    const m = new StandardMaterial("t" + i, scene);
    m.diffuseColor = Color3.Random();
    multi.subMaterials.push(m);
}
tg.material = multi;
tg.subMeshes = [];
for (let i = 0; i < 16; i++) {
    new SubMesh(i, 0, (tg.getTotalVertices() / 16) * (i + 1),
                i * indicesPerTile, indicesPerTile, tg);
}
```

## CreateGroundFromHeightMap

```ts
export function CreateGroundFromHeightMap(
    name: string,
    url: string | { data: Uint8Array; width: number; height: number },
    options: {
        width?: number;             // default 10
        height?: number;            // default 10
        subdivisions?: number;      // default 1
        minHeight?: number;         // default 0
        maxHeight?: number;         // default 1
        colorFilter?: Color3;       // default (0.3, 0.59, 0.11)
        alphaFilter?: number;       // default 0
        updatable?: boolean;
        onReady?: (mesh: GroundMesh, heightBuffer?: Float32Array) => void;
        onError?: (message?: string, exception?: any) => void;
        passHeightBufferInCallback?: boolean;
    } = {},
    scene: Nullable<Scene> = null
): GroundMesh
```
`packages/dev/core/src/Meshes/Builders/groundBuilder.ts:397`

### How the heightmap is read

Each vertex `(col, row)` reads a pixel from the source image:

```ts
const heightMapX = (((position.x + width / 2) / width) * (bufferWidth - 1)) | 0;
const heightMapY = ((1 - (position.z + height / 2) / height) * (bufferHeight - 1)) | 0;
const pos = (heightMapX + heightMapY * bufferWidth) * 4;
const r = buffer[pos] / 255, g = buffer[pos+1] / 255, b = buffer[pos+2] / 255;
const a = buffer[pos+3] / 255;
const gradient = r * filter.r + g * filter.g + b * filter.b;
```
`groundBuilder.ts:222-237`

- `colorFilter` is dotted with the RGB to get a 0..1 gradient. The default `(0.3, 0.59, 0.11)` is the **luminance weights**, so any image — grayscale or color — produces a sensible height. If you put a *grayscale* PNG in, every channel is the same and you simply get `gradient = R = G = B`.
- `gradient` then maps to `position.y = minHeight + (maxHeight - minHeight) * gradient`.
- If `minHeight > maxHeight`, the builder **inverts** the colors (`:206-211`) — useful for "white = low" maps.
- `alphaFilter`: if the pixel's alpha is **below** `alphaFilter`, the vertex gets `y = minHeight - Epsilon` and triangles touching it are **omitted** (`:241-244`, `:259-285`). This lets you punch holes in the ground via an alpha mask.

### `onReady` and `passHeightBufferInCallback`

The image load is asynchronous when a URL is passed; the builder uses `Tools.LoadImage` and registers a pending data (`:475`) so `scene.executeWhenReady` will wait. Until the load completes the mesh exists but has no geometry.

```ts
const ground = CreateGroundFromHeightMap("g", "heightmap.png", {
    width: 200, height: 200, subdivisions: 250,
    minHeight: 0, maxHeight: 30,
    passHeightBufferInCallback: true,
    onReady: (g, hb) => {
        // hb is a Float32Array, length = (subdivisions+1)^2, row-major (row*N + col)
        applyPhysicsHeightfield(g, hb!);
    }
}, scene);
```

If you already have the pixel data (e.g. from a custom loader or canvas), pass `{ data, width, height }` instead of a URL and the builder runs synchronously (`:500-502`).

### Synchronous data source

```ts
const canvas = document.getElementById("hm") as HTMLCanvasElement;
const imgData = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height);
CreateGroundFromHeightMap("g", { data: new Uint8Array(imgData.data.buffer),
    width: canvas.width, height: canvas.height },
    { width: 100, height: 100, subdivisions: 200 }, scene);
```

## VertexData variants

If you want to build geometry off the main thread or merge it with other geometry, use:

- `CreateGroundVertexData(options)` — `groundBuilder.ts:23`
- `CreateTiledGroundVertexData(options)` — `groundBuilder.ts:87`
- `CreateGroundFromHeightMapVertexData(options)` — `groundBuilder.ts:184` (requires already-decoded `buffer: Uint8Array` + `bufferWidth/bufferHeight`)

Each returns a `VertexData` you can `applyToMesh(mesh, updatable?)`. Note `CreateGroundFromHeightMapVertexData` also calls `VertexData.ComputeNormals` itself (`:289`) so the resulting normals match the displaced surface.

## Legacy `Mesh.CreateGround*` aliases

The bottom of `groundBuilder.ts` installs three back-compat aliases on `Mesh` (`:523`, `:534`, `:558`). Prefer the new function-based form — same code path, but explicit options and TS-friendly.
