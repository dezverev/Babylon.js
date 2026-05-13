# BoneIKController & BoneLookController

Two procedural controllers that compute bone transforms each frame from a target — useful for grounded foot IK, look-at-camera, weapon aiming, hand placement on dynamic surfaces.

Files:
- `packages/dev/core/src/Bones/boneIKController.ts:12`
- `packages/dev/core/src/Bones/boneLookController.ts:12`

## BoneIKController — two-bone IK

Solves for the rotation of a 2-bone chain (e.g. upper arm + forearm) so that the end of the chain reaches a target. Uses cosine-rule IK — analytical, single-pass, cheap.

```ts
export class BoneIKController {
    public targetMesh: AbstractMesh;
    public poleTargetMesh: AbstractMesh;
    public poleTargetBone: Nullable<Bone>;
    public poleTargetLocalOffset: Vector3;
    public poleAngle: number;
    public mesh: AbstractMesh;
    public slerpAmount: number;

    constructor(
        mesh: AbstractMesh,
        bendBone: Bone,                       // the second bone of the chain (e.g. forearm)
        options?: {
            targetMesh?: AbstractMesh;
            poleTargetMesh?: AbstractMesh;
            poleTargetBone?: Bone;
            poleTargetLocalOffset?: Vector3;
            poleAngle?: number;
            bendAxis?: Vector3;
            maxAngle?: number;
            slerpAmount?: number;
        },
    );

    public update(): void;
}
```

Setup:

```ts
const ikController = new BoneIKController(characterMesh, forearmBone, {
    targetMesh: handTargetMesh,         // where the hand should reach
    poleTargetMesh: elbowHintMesh,      // tells the elbow which direction to bend
    poleAngle: Math.PI,                 // rotates the elbow around the chain axis
    slerpAmount: 1.0,                   // 0..1, blend the IK result over current pose
});

scene.onBeforeRenderObservable.add(() => {
    handTargetMesh.position.copyFrom(getDesiredHandPosition());
    ikController.update();
});
```

### Parameters that matter

- **`bendBone`** — the second bone in the chain. The first bone is implicitly `bendBone.getParent()`. Both must exist.
- **`targetMesh`** — required. The IK solver moves the chain end toward `targetMesh.absolutePosition`.
- **`poleTargetMesh` / `poleTargetBone`** — tells the chain which way to bend. Without a pole, the elbow can spin around the shoulder-to-hand axis arbitrarily.
- **`poleAngle`** — extra rotation around the chain axis. Tune until the elbow looks natural for your rig.
- **`bendAxis`** — local axis around which the bend bone rotates. Defaults to `Vector3.Right()` (X). If your rig uses Y or Z for the elbow hinge, override.
- **`maxAngle`** — clamp on bend angle. Defaults to `Math.PI` (180°). Useful for joints that shouldn't hyperextend.
- **`slerpAmount`** — blend factor between current bone pose and IK result, applied as a Slerp. 1.0 = full IK, 0.0 = no IK. Lerp this between 0 and 1 to fade IK in/out cleanly.

### Where to call `update()`

Inside `skeleton.onBeforeComputeObservable` (preferred — matrices stay consistent for the current frame) or `scene.onBeforeRenderObservable` (one-frame lag, acceptable for most cases).

### Common pitfalls

- **Chain doesn't reach**: if the target is farther than the chain length, the chain straightens. Either move the target closer or accept the visual cap.
- **Elbow snaps to a wrong side**: pole hint is on the wrong side, or `poleAngle` is rotated 180°. Try `poleAngle += Math.PI`.
- **Chain visibly snaps when IK turns on**: set `slerpAmount` to 0 initially and lerp to 1 over ~0.2 s.
- **Bones rotate around the wrong axis**: override `bendAxis` to match the rig's elbow hinge axis.

## BoneLookController — aim at a target

Rotates a bone (typically the head, eye, or weapon mount) to face a target position.

```ts
export class BoneLookController {
    public target: Vector3;
    public mesh: AbstractMesh;
    public bone: Bone;
    public upAxis: Vector3;
    public upAxisSpace: Space;
    public adjustYaw: number;
    public adjustPitch: number;
    public adjustRoll: number;
    public slerpAmount: number;

    public minYaw: number;
    public maxYaw: number;
    public minPitch: number;
    public maxPitch: number;
    public yawAxis: Vector3;
    public pitchAxis: Vector3;

    constructor(
        mesh: AbstractMesh,
        bone: Bone,
        target: Vector3,
        options?: {
            adjustYaw?: number;
            adjustPitch?: number;
            adjustRoll?: number;
            slerpAmount?: number;
            maxYaw?: number;
            minYaw?: number;
            maxPitch?: number;
            minPitch?: number;
            yawAxis?: Vector3;
            pitchAxis?: Vector3;
            upAxis?: Vector3;
            upAxisSpace?: Space;
        },
    );

    public update(): void;
}
```

Setup:

```ts
const lookCtrl = new BoneLookController(characterMesh, headBone, Vector3.Zero(), {
    adjustYaw: 0, adjustPitch: 0, adjustRoll: 0,
    maxYaw: Math.PI / 3, minYaw: -Math.PI / 3,        // ±60° horizontal
    maxPitch: Math.PI / 6, minPitch: -Math.PI / 6,    // ±30° vertical
    slerpAmount: 0.5,                                 // smooth follow
});

scene.onBeforeRenderObservable.add(() => {
    lookCtrl.target.copyFrom(scene.activeCamera.position);
    lookCtrl.update();
});
```

### Parameters

- **`target`** — the world-space point to aim at. Update in place each frame.
- **`adjustYaw` / `adjustPitch` / `adjustRoll`** — per-rig calibration offsets. Different rigs have different "neutral forward" axes; tune these once.
- **`maxYaw` / `minYaw` / `maxPitch` / `minPitch`** — clamp the look range (radians). Default is full ±π.
- **`yawAxis` / `pitchAxis`** — local axes for yaw and pitch rotation. Default is `Vector3.Up()` and `Vector3.Right()`. If the head bone's local up isn't world up (e.g. a tilted head bone), set these.
- **`slerpAmount`** — frame-to-frame smoothing. 1.0 = snap to target instantly; 0.1 = lazy follow. 0.3–0.5 looks natural for eye/head tracking.

### Combining with animation

The look controller writes the bone rotation **after** any animation has already written it for the frame. Net effect: animation provides the base pose, look controller overrides head rotation. If you want them blended, animate `slerpAmount` between 0 (let the animation win) and 1 (full look-at).

## Chaining controllers

You can stack: animation drives the body, IK drives the hands, look controller drives the head. Each runs in `onBeforeComputeObservable` in the order you registered them:

```ts
skeleton.onBeforeComputeObservable.add(() => {
    armIK.update();
    legIK.update();
    headLook.update();
});
```

The order matters: if a parent bone is moved by IK, child bones see the new parent transform on the next frame's compute. Within a single compute pass, controllers run in registration order, but bone math is lazily computed — `getAbsoluteMatrix` queries trigger updates.

## Other IK options

Babylon ships only 2-bone analytical IK in core. For longer chains (tail, spine, finger), `BoneIKController` won't do — write a custom FABRIK or CCD solver in `onBeforeComputeObservable`, or use a community extension. There's no built-in full-body IK.
