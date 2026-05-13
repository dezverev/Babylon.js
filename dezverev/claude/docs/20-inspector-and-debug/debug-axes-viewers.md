# AxesViewer and BoneAxesViewer

## `AxesViewer`

A simple gizmo that draws three colored arrow `TransformNode`s (red X, green Y,
blue Z) at an arbitrary position/orientation.

### Signature

```ts
// packages/dev/core/src/Debug/axesViewer.ts:14
class AxesViewer {
    scene: Nullable<Scene>;
    scaleLines: number;     // setter rescales all 3 axes
    readonly xAxis: TransformNode;
    readonly yAxis: TransformNode;
    readonly zAxis: TransformNode;

    constructor(
        scene?: Scene,
        scaleLines = 1,
        renderingGroupId: Nullable<number> = 2,
        xAxis?: TransformNode,
        yAxis?: TransformNode,
        zAxis?: TransformNode,
        lineThickness = 1
    );

    update(position: Vector3, xaxis: Vector3, yaxis: Vector3, zaxis: Vector3): void;
    createInstance(): AxesViewer; // shares the same source meshes (cheap)
    dispose(): void;
}
```

Constructor details:

- If a `scene` isn't passed, the last-created scene is used
  (`packages/dev/core/src/Debug/axesViewer.ts:67`).
- If `xAxis/yAxis/zAxis` are omitted, the constructor builds default arrows via
  `AxisDragGizmo._CreateArrow` with red/green/blue emissive `StandardMaterial`
  (lines 72-91).
- `renderingGroupId` defaults to `2` so the axes draw on top of normal geometry.
- The internal scale baseline is `scaleLines * 4` (see `_scaleLinesFactor`).

### Update / placement

```ts
const axes = new AxesViewer(scene, 0.5);
axes.update(
    mesh.absolutePosition,
    mesh.right,    // local X in world space
    mesh.up,       // local Y in world space
    mesh.forward   // local Z in world space
);
```

The three axes are positioned as siblings to the scene root, so call `update`
each frame (or as needed) - there is no automatic node-tracking. You can also
parent the `xAxis`/`yAxis`/`zAxis` `TransformNode`s manually if you want them
to follow a parent.

### Cheap instancing

```ts
const main = new AxesViewer(scene);
const a = main.createInstance();   // shares geometry via _CreateArrowInstance
const b = main.createInstance();
// disposes of instanced viewers leave the source meshes alive (internal _instanced flag)
```

### Dispose

`dispose()` disposes each axis node. When the viewer is an *instance* it skips
disposing the materials (uses `dispose(false, !this._instanced)` -
`packages/dev/core/src/Debug/axesViewer.ts:141`).

## `BoneAxesViewer`

Subclass of `AxesViewer` that tracks a specific bone on a mesh.

### Signature

```ts
// packages/dev/core/src/Debug/boneAxesViewer.ts:13
class BoneAxesViewer extends AxesViewer {
    mesh: Nullable<Mesh>;
    bone: Nullable<Bone>;
    pos: Vector3;
    xaxis: Vector3;
    yaxis: Vector3;
    zaxis: Vector3;

    constructor(scene: Scene, bone: Bone, mesh: Mesh, scaleLines = 1);
    update(): void;
    dispose(): void;
}
```

`update()` reads:

- `bone.getAbsolutePositionToRef(mesh, this.pos)`
- `bone.getDirectionToRef(Axis.X, mesh, this.xaxis)` (and `Y`, `Z`)

then calls `super.update(pos, xaxis, yaxis, zaxis)`
(`packages/dev/core/src/Debug/boneAxesViewer.ts:49-60`).

### Example

```ts
const viewer = new BoneAxesViewer(scene, skeleton.bones[3], hostMesh, 0.2);

scene.onBeforeRenderObservable.add(() => {
    viewer.update(); // re-evaluate position/direction each frame
});

// Later
viewer.dispose();
```

### Notes

- It does **not** add itself to the render loop - you must call `update()` each
  frame.
- After `dispose()`, `mesh` and `bone` are nulled and the base axes are released.
  Repeated calls are no-ops.
- For multiple bones, prefer using a single `SkeletonViewer` with
  `DISPLAY_SPHERE_AND_SPURS` and `displayOptions.showLocalAxes = true`
  (see `skeleton-viewer.md`).
