# Lines, Trails, GreasedLines

Babylon offers three families of "line-like" meshes:

| Family | Source | Width | When |
| --- | --- | --- | --- |
| `LinesMesh` | `Meshes/linesMesh.ts` + `Builders/linesBuilder.ts` | 1px (GL primitive) | Cheap, no thickness; debug |
| `TrailMesh` | `Meshes/trailMesh.ts` | Triangulated tube | Trails following a node |
| `GreasedLine*` | `Meshes/GreasedLine/*` | Camera-facing ribbon or true ribbon | Screen-space-sized lines |

## LinesMesh

**Source:** `packages/dev/core/src/Meshes/linesMesh.ts`.

```ts
export class LinesMesh extends Mesh {
    public color = new Color3(1, 1, 1);                  // linesMesh.ts:33
    public alpha = 1;                                    // linesMesh.ts:38
    public intersectionThreshold: number;                // linesMesh.ts:45 (default 0.1)
    public readonly useVertexColor?: boolean;
    public readonly useVertexAlpha?: boolean;

    constructor(
        name: string, scene?: Nullable<Scene>, parent?: Nullable<Node>,
        source?: Nullable<LinesMesh>, doNotCloneChildren?: boolean,
        useVertexColor?: boolean, useVertexAlpha?: boolean, material?: Material
    );
}
```

The class registers a tiny built-in `ShaderMaterial` (`color.vertex`/`color.fragment`) unless you pass your own. WebGPU uses the WGSL variant (`ShadersWGSL/color.vertex`).

`intersectionThreshold` is the world-space distance within which `mesh.intersects(ray)` will consider a point on a line a hit. Increase it to make picking thin lines easier.

The class is also extended by `InstancedLinesMesh` (`linesMesh.ts:340`) - instances of a `LinesMesh` retain the source's `intersectionThreshold`.

### `CreateLines` / `CreateLineSystem` / `CreateDashedLines`

Source: `packages/dev/core/src/Meshes/Builders/linesBuilder.ts`.

```ts
// linesBuilder.ts:193
CreateLines(name, {
    points: Vector3[],
    updatable?: boolean,
    instance?: Nullable<LinesMesh>,
    colors?: Color4[],
    useVertexAlpha?: boolean,
    material?: Material,
}, scene?): LinesMesh

// linesBuilder.ts:124
CreateLineSystem(name, {
    lines: Vector3[][],
    updatable?: boolean,
    instance?: Nullable<LinesMesh>,
    colors?: Nullable<Color4[][]>,
    useVertexAlpha?: boolean,
    material?: Material,
}, scene?): LinesMesh

// linesBuilder.ts:226
CreateDashedLines(name, {
    points: Vector3[],
    dashSize?: number,   // default 3
    gapSize?: number,    // default 1
    dashNb?: number,     // total dash count, default 200
    updatable?: boolean,
    instance?: LinesMesh,
    useVertexAlpha?: boolean,
    material?: Material,
}, scene?): LinesMesh
```

Updating in-place: pass `instance` of the existing `LinesMesh`. The point count must match.

```ts
const lines = MeshBuilder.CreateLines("trail", {
    points: [new Vector3(0,0,0), new Vector3(0,1,0)],
    updatable: true,
}, scene);

// later
MeshBuilder.CreateLines("trail", {
    points: [new Vector3(0,0,0), new Vector3(1,1,0)],
    instance: lines,    // reuses GPU buffer
}, scene);
```

### Limits

Vertex-color and alpha are toggled by `useVertexColor`/`useVertexAlpha` and bake into the internal shader defines (`linesMesh.ts:112-124`). You cannot switch them at runtime - rebuild the mesh.

GL `LINE` primitives are always 1 pixel wide on most drivers. If you need thicker lines on the screen, use **GreasedLine**.

## TrailMesh

**Source:** `packages/dev/core/src/Meshes/trailMesh.ts`.

```ts
// trailMesh.ts:75 (overload 1) - legacy positional args
constructor(name: string, generator: TransformNode, scene?: Scene, diameter?: number, length?: number, autoStart?: boolean)

// trailMesh.ts:84 (overload 2) - options object
constructor(name: string, generator: TransformNode, scene?: Scene, options?: ITrailMeshOptions)

interface ITrailMeshOptions {
    diameter?: number;        // default 1
    length?: number;          // default 60
    segments?: number;        // default = length
    sections?: number;        // polygon side count of the tube, default 4
    doNotTaper?: boolean;     // default false (the tail end shrinks)
    autoStart?: boolean;      // default true
}
```

The trail is a tube of `sections` polygons swept along the generator's recent positions. It updates every frame in a `scene.onBeforeRenderObservable` (`_beforeRenderObserver`), advancing one segment per frame from the generator's current world center.

```ts
public start(): void                  // trailMesh.ts:181
public stop(): void                   // trailMesh.ts:193
public update(): void                 // trailMesh.ts:203
```

`autoStart: false` lets you call `trail.start()` manually. `update()` is the per-frame work - normally called via observer, but you can drive it externally.

```ts
const generator = MeshBuilder.CreateBox("comet", { size: 0.5 }, scene);
const trail = new TrailMesh("trail", generator, scene, { diameter: 0.3, length: 80, sections: 6 });
trail.material = trailMat;
```

The trail's bounding info is **not** auto-refreshed as the trail extends. Set `trail.alwaysSelectAsActiveMesh = true` if you see it pop-culled.

## GreasedLineMesh / GreasedLineRibbonMesh

**Source:** `packages/dev/core/src/Meshes/GreasedLine/` and `Builders/greasedLineBuilder.ts`.

GreasedLines are *screen-thick* lines (or true 3D ribbons) drawn as 4-vertex quad-strip ribbons. They use a dedicated material (`Materials/GreasedLine/greasedLineSimpleMaterial.ts` or `greasedLineMaterial.ts`).

### Mesh classes

```ts
abstract class GreasedLineBaseMesh extends Mesh        // greasedLineBaseMesh.ts:156
class GreasedLineMesh extends GreasedLineBaseMesh      // greasedLineMesh.ts:22  - camera-facing ribbon
class GreasedLineRibbonMesh extends GreasedLineBaseMesh // greasedLineRibbonMesh.ts:27 - true 3D ribbon
```

The base class owns the four per-vertex attribute buffers:
- positions (the line points, each used twice for the two sides of the ribbon),
- `offsets` (perpendicular offsets - the GPU expands the line into a ribbon),
- `widths` (segment-by-segment width multiplier),
- `colorPointers` (index into the material's color texture for per-segment color).

### Options (`greasedLineBaseMesh.ts:107`)

```ts
interface GreasedLineMeshOptions {
    points: GreasedLinePoints;        // Vector3[] | Vector3[][] | number[] | number[][] | Float32Array
    widths?: number[];                // segment-wise width multipliers (final = widths[i] * material.width)
    instance?: GreasedLineBaseMesh;   // update existing
    colorPointers?: number[];         // per-segment color index into material.colors
    uvs?: FloatArray;
    updatable?: boolean;              // offsets and widths become updatable
    lazy?: boolean;                   // delay rebuild until updateLazy()
    ribbonOptions?: GreasedLineRibbonOptions;   // switch to 3D ribbon
    pointsOptions?: GreasedLinePointsOptions;
}
```

### Factory

```ts
// greasedLineBuilder.ts:148
CreateGreasedLine(
    name: string,
    options: GreasedLineMeshBuilderOptions,
    materialOptions?: Nullable<GreasedLineMaterialBuilderOptions>,
    scene?: Nullable<Scene>
): GreasedLineBaseMesh
```

`materialOptions` configures color, width, dashes, raycasting. If you pass an `instance`, the same material is reused.

```ts
const line = CreateGreasedLine("path", {
    points: [
        new Vector3(0, 0, 0),
        new Vector3(2, 0.5, 0),
        new Vector3(4, 0,  0),
    ],
    widths: [1, 2, 1, 1, 2, 1],     // 2 per segment (each side)
}, {
    color: new Color3(0.2, 0.8, 1),
    width: 0.5,                      // world units (cameraFacing) or screen-space
}, scene);
```

### Lazy mode

```ts
const line = CreateGreasedLine("line1", { points: pts1, lazy: true }, mat, scene);
CreateGreasedLine("line1", { points: pts2, instance: line }, undefined, scene);
CreateGreasedLine("line1", { points: pts3, instance: line }, undefined, scene);
line.updateLazy();    // single GPU upload at the end
```

Lazy mode coalesces multiple geometry updates into one buffer upload - essential when you build up a complex grease line from many segments.

### Ribbon mode

Setting `ribbonOptions` switches the line off camera-facing and into a true 3D ribbon (a quad-strip in world space). You give `directions` per point (or auto-compute from a path), and the material's `width` becomes a world-space width.

```ts
const ribbon = CreateGreasedLine("r", {
    points: path,
    ribbonOptions: {
        pointsMode: GreasedLineRibbonPointsMode.POINTS_MODE_POINTS,
        widths: [1, 2, 3],
        directions: [Vector3.Up()],     // world-space orient
    },
}, { width: 0.3 }, scene);
```

### Picking

GreasedLine meshes implement raycasting via the material's `raycastInWorld` option - they intersect the original 3D path segments, not the inflated ribbon. Bump the threshold via the material's `intersectionThreshold` if needed.

### Performance notes

- The ribbon math runs in the vertex shader, so adding more points is cheap.
- `lazy: true` is crucial when you push many points incrementally.
- Camera-facing lines are 4 verts/segment (one quad). Ribbon mode is 4 verts/segment too but with directional offsets baked in.
- Each `GreasedLineMesh` owns its own draw call; if you have many distinct lines that share a material, consider `CreateLineSystem` with vertex colors and accept the 1-pixel width.

## When to pick which

| Need | Use |
| --- | --- |
| Debug bounds, gizmo wires | `CreateLines` |
| Wireframes overlay | `mesh.enableEdgesRendering()` (not a LinesMesh) |
| Comet trail / motion trail behind a moving node | `TrailMesh` |
| Thick line in HUD or screen-relative width | `GreasedLineMesh` (camera-facing) |
| Path with world-thickness (e.g. road) | `GreasedLineMesh` with `ribbonOptions` |
| Animated growth (one new point per frame) | `GreasedLine` with `lazy: true` + `instance` |
