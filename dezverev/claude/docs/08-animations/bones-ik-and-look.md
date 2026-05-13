# Bone constraints: IK and Look

Babylon ships two runtime bone solvers. Both are minimal, single-purpose
helpers - they don't form a chain solver and they don't blend with each
other automatically. You decide where to call `update()` in your frame
loop (typically `scene.onBeforeRenderObservable` or
`onAfterAnimationsObservable`).

For the `Skeleton` and `Bone` data model itself, see the rigging docs.

## `BoneIKController` (two-bone IK)

Source: `packages/dev/core/src/Bones/boneIKController.ts:12`.

Solves a classic two-bone planar IK problem: given a child bone (e.g.
"forearm") with a parent bone (e.g. "upperarm"), bend the chain so the
child's tip reaches a target world position, with the elbow constrained
toward a pole target.

### Construction

```ts
new BoneIKController(
    mesh: TransformNode,    // the mesh / transform node the bones belong to
    bone: Bone,             // the child bone (must have a parent bone)
    options?: {
        targetMesh?: TransformNode;
        poleTargetMesh?: TransformNode;
        poleTargetBone?: Bone;
        poleTargetLocalOffset?: Vector3;
        poleAngle?: number;
        bendAxis?: Vector3;
        maxAngle?: number;
        slerpAmount?: number;
    }
)
```

Source: `boneIKController.ts:107`. Constraints checked at construction
(`boneIKController.ts:122-135`):

- The bone *must have a parent*; otherwise `_notEnoughInformation = true`
  and `update()` no-ops.
- The bone must either have a non-zero `.length` or at least one child (so
  the controller can infer the chain length).

The constructor measures `_bone1Length` and `_bone2Length` from
`bone.length * scale * mesh.scaling.y`, falling back to absolute-position
distance when `.length` is missing.

### Properties

| Property | File:line | Purpose |
| -------- | --------- | ------- |
| `targetMesh` | `boneIKController.ts:21` | If set, `targetPosition` is read from this each `update()` |
| `targetPosition` | `boneIKController.ts:34` | Else: the world-space position to reach |
| `poleTargetMesh` / `poleTargetBone` | `boneIKController.ts:24,29` | Where the elbow bends toward |
| `poleTargetLocalOffset` | `boneIKController.ts:44` | Offset applied in pole target's local space |
| `poleAngle` | `boneIKController.ts:49` | Rotate the bend plane around the chain axis |
| `slerpAmount` | `boneIKController.ts:60` | `1` = snap; `<1` = damp toward solution each call |
| `maxAngle` (get/set) | `boneIKController.ts:85-91` | Clamp elbow bend; recomputes `_maxReach` via law of cosines |

### Solving

`update()` (`boneIKController.ts:242`) executes per call:

1. Read target world positions (from meshes or fields).
2. Build a basis `[xaxis, yaxis, zaxis]` where `yaxis = toward target`,
   `zaxis = yaxis x upAxis_from_pole`.
3. Use the law of cosines to compute the elbow bend angle from
   `_bone1Length`, `_bone2Length`, and `target distance` (clamped by
   `_maxReach`).
4. Apply rotations to the parent (`_bone1`) and child (`_bone2`) bones,
   with optional slerp damping.

### Example: arm IK with hand target

```ts
import { BoneIKController } from "@babylonjs/core";

const skeleton = mesh.skeleton!;
const upperArm = skeleton.bones[skeleton.getBoneIndexByName("RightArm")];
const forearm  = skeleton.bones[skeleton.getBoneIndexByName("RightForeArm")];

const handTarget = MeshBuilder.CreateSphere("ikTarget", { diameter: 0.05 }, scene);
const elbowPole  = MeshBuilder.CreateSphere("ikPole",   { diameter: 0.05 }, scene);
handTarget.position = new Vector3(0.5, 1.5, 0.2);
elbowPole.position  = new Vector3(0.6, 1.4, -0.3);

const ik = new BoneIKController(mesh, forearm, {
    targetMesh: handTarget,
    poleTargetMesh: elbowPole,
    slerpAmount: 0.5,   // damp updates
    maxAngle: Math.PI * 0.95,
});

scene.onBeforeRenderObservable.add(() => ik.update());
```

### Caveats

- Two-bone only - no FABRIK or CCD chain.
- `update()` writes bone rotations *after* any animation has run. If you
  want IK on top of an animated arm, call `update()` after the scene's
  animation step (e.g. `onAfterAnimationsObservable`).
- A leaf bone with `.length === 0` won't work; either set the length or
  add a child bone to anchor the tip.
- Right-handed skeletons (e.g. glTF) are detected via the absolute matrix
  determinant (`boneIKController.ts:143`) and adjust `bendAxis`
  automatically.

## `BoneLookController`

Source: `packages/dev/core/src/Bones/boneLookController.ts:12`.

Orients a single bone so it points at a world-space `target`, with
optional yaw/pitch limits and yaw/pitch/roll adjustments.

### Construction

```ts
new BoneLookController(
    mesh: TransformNode,
    bone: Bone,
    target: Vector3,
    options?: {
        maxYaw?, minYaw?, maxPitch?, minPitch?,
        slerpAmount?, upAxis?, upAxisSpace?,
        yawAxis?, pitchAxis?,
        adjustYaw?, adjustPitch?, adjustRoll?,
        useAbsoluteValueForYaw?
    }
)
```

Source: `boneLookController.ts:177`.

### Properties

| Property | File:line | Notes |
| -------- | --------- | ----- |
| `target` | `boneLookController.ts:20` | The world-space point to look at; mutate this from your code |
| `upAxis` / `upAxisSpace` | `boneLookController.ts:36,41` | The "up" direction in `BONE`/`LOCAL`/`WORLD` space |
| `adjustYaw`/`adjustPitch`/`adjustRoll` | `boneLookController.ts:46-56` | Pre-applied tweaks for unusual bone orientations |
| `slerpAmount` | `boneLookController.ts:61` | `1` snap, `<1` damp |
| `minYaw`/`maxYaw` (get/set) | `boneLookController.ts:86-115` | Clamp horizontal swing |
| `minPitch`/`maxPitch` (get/set) | `boneLookController.ts:125-144` | Clamp vertical swing |
| `useAbsoluteValueForYaw` | `boneLookController.ts:120` | Treat yaw as symmetric around 0 |

The setters cache `sin`/`cos`/`tan` of the limits to keep `update()` cheap.

### `update()`

`update()` (`boneLookController.ts:286`) computes the desired bone
orientation each frame: builds a yaw-pitch matrix toward the target,
clamps yaw and pitch against the cached sin/cos/tan limits, applies the
`adjust*` rotations, and slerps the bone toward the result by
`slerpAmount`.

### Example: head tracks the camera

```ts
const head = skeleton.bones[skeleton.getBoneIndexByName("Head")];

const look = new BoneLookController(mesh, head, camera.position, {
    maxYaw:   Math.PI / 3,   //  60 deg
    minYaw:  -Math.PI / 3,
    maxPitch: Math.PI / 6,   //  30 deg
    minPitch: -Math.PI / 6,
    slerpAmount: 0.3,        // damped, natural feel
    upAxis: Vector3.Up(),
    upAxisSpace: Space.WORLD,
});

scene.onBeforeRenderObservable.add(() => {
    look.target.copyFrom(camera.position);
    look.update();
});
```

### Caveats

- The bone's natural forward axis varies between rigs; if the head looks
  "sideways", use `adjustYaw / adjustPitch / adjustRoll` to compensate
  rather than rotating the rest pose.
- `slerpAmount < 1` introduces frame-to-frame state, so updates must be
  called every frame for consistent damping.
- The first frame's solution can be off by a tiny amount; the controller
  has a `_firstFrameSkipped` guard internally.
- The min/max getters/setters are `get`/`set` shorthand (no `public`
  keyword on the function), but they're public TypeScript-wise.

## Combining with animation

Both controllers *overwrite* the bone they target. Their preferred order:

1. Scene animation step runs - clip-driven bones are now in their animated
   pose.
2. `BoneIKController.update()` / `BoneLookController.update()` runs in
   `scene.onAfterAnimationsObservable` (or before render) - overriding the
   relevant bones with the IK/look solution.

If you want partial blending ("80% animation, 20% IK"), use
`slerpAmount < 1` on the controller - it slerps the *current* bone
rotation (which is the animation pose) toward the IK solution.
