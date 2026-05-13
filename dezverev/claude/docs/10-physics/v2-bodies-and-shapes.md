# PhysicsBody and PhysicsShape (V2)

## PhysicsBody

`packages/dev/core/src/Physics/v2/physicsBody.ts:29`

```ts
class PhysicsBody {
    constructor(
        transformNode: TransformNode,
        motionType: PhysicsMotionType,
        startsAsleep: boolean,
        scene: Scene
    ); // line 102

    transformNode: TransformNode;
    shape: Nullable<PhysicsShape>;     // getter/setter (line 203 / 219)
    startAsleep: boolean;              // line 79
    disableSync: boolean;              // line 74 — physics -> transform sync (auto-true for STATIC)
    disablePreStep: boolean;           // line 63 — transform -> physics sync

    setMotionType(motionType: PhysicsMotionType, instanceIndex?: number): void; // 263
    getMotionType(instanceIndex?: number): PhysicsMotionType;                   // 273

    setMassProperties(massProps: PhysicsMassProperties, instanceIndex?: number): void; // 315
    getMassProperties(instanceIndex?: number): PhysicsMassProperties;                  // 329
    computeMassProperties(instanceIndex?: number): PhysicsMassProperties;              // 302

    setLinearDamping/setAngularDamping(damping, instanceIndex?): void;          // 343, 369
    setLinearVelocity(linVel: Vector3, instanceIndex?: number): void;           // 397
    getLinearVelocity(instanceIndex?: number): Vector3;                         // 421
    setAngularVelocity(angVel: Vector3, instanceIndex?: number): void;          // 436
    applyImpulse(impulse: Vector3, location: Vector3, instanceIndex?): void;    // 476
    applyForce(force: Vector3, location: Vector3, instanceIndex?): void;        // 512
    applyAngularImpulse(angImp: Vector3, instanceIndex?: number): void;         // 485
    applyTorque(torque: Vector3, instanceIndex?: number): void;                 // 498

    setEventMask(eventMask: number, instanceIndex?: number): void;              // 240
    setCollisionCallbackEnabled(enabled: boolean): void;                        // 549
    setCollisionEndedCallbackEnabled(enabled: boolean): void;                   // 558
    getCollisionObservable(instanceIndex?): Observable<IPhysicsCollisionEvent>; // 532

    setGravityFactor(factor: number, instanceIndex?: number): void;             // 672 (0 disables gravity for this body)
    setTargetTransform(pos: Vector3, rot: Quaternion, instanceIndex?): void;    // 691 (kinematic move)

    addConstraint(childBody: PhysicsBody, constraint: PhysicsConstraint, ...): void; // 601
    syncWithBone(bone, boneMesh, jointPivot, distToJoint?, adjustRotation?, boneAxis?): void; // 614
    iterateOverAllInstances(cb): void;                                          // 657
}
```

### Motion types

`PhysicsMotionType` enum (`v2/IPhysicsEnginePlugin.ts:351`):

| Value | Meaning |
|-------|---------|
| `STATIC` (0) | Never moves. Optimal for level geometry. Will not be moved by forces or collisions. `disableSync` set to `true` automatically. |
| `ANIMATED` (1) | Driven externally (e.g. by your code or animation). Pushes dynamic bodies out of the way but is itself unaffected by them. Like Unity's "Kinematic". Use `setTargetTransform` or just update the `transformNode` (with `disablePreStep=false`). |
| `DYNAMIC` (2) | Full rigid-body simulation. Mass, inertia, forces, collisions all matter. |

Switch at runtime with `setMotionType(...)`.

### Mass & inertia (`PhysicsMassProperties`)

Defined in `v2/IPhysicsEnginePlugin.ts:304`:

```ts
interface PhysicsMassProperties {
    centerOfMass?: Vector3;
    mass?: number;        // kg. 0 == infinite mass (effectively static for dynamics)
    inertia?: Vector3;    // principal moments. 0 on an axis == infinite -> no rotation about that axis
    inertiaOrientation?: Quaternion;
}
```

`mass = 0` on a `DYNAMIC` body means infinite mass — physically the same as static but the body still ticks. Prefer `motionType = STATIC` for level geometry.

`computeMassProperties()` returns defaults derived from the shape volume and density. Call this first, mutate, and `setMassProperties()` if you want sensible inertia.

### Sleeping

Pass `startsAsleep = true` to the constructor to spawn the body asleep — saves work for body towers etc. Havok will wake bodies on contact automatically. There is no explicit "force sleep" API on `PhysicsBody`; the plugin's `PhysicsActivationControl` enum (`IPhysicsEnginePlugin.ts:369`) exposes `SIMULATION_CONTROLLED` / `ALWAYS_ACTIVE` / `ALWAYS_INACTIVE` if you need finer control (Havok-only).

### Prestep types

`PhysicsPrestepType` (`IPhysicsEnginePlugin.ts:360`):
- `DISABLED` (default for performance — transform changes do not propagate to physics until next force-driven update)
- `TELEPORT` (set position/orientation directly each frame)
- `ACTION` (compute a velocity to reach the new transform — good for kinematic followers)

Wrap with `body.disablePreStep = false` to enable the default `TELEPORT` behavior.

## PhysicsShape

`packages/dev/core/src/Physics/v2/physicsShape.ts:35`. Pure-geometry; cheap to share across bodies.

```ts
class PhysicsShape {
    constructor(options: PhysicShapeOptions, scene: Scene);  // line 66
    type: PhysicsShapeType;          // read-only
    material: PhysicsMaterial;       // friction/restitution; setter at 159
    density: number;                 // setter at 179
    isTrigger: boolean;              // setter at 247 — emits trigger events instead of solving
    filterMembershipMask: number;    // 117
    filterCollideMask: number;       // 144
    addChild(newChild, translation?, rotation?, scale?): void;  // 219
    addChildFromParent(parentTransform, newChild, childTransform): void; // 200
    getBoundingBox(): BoundingBox;   // 243
    dispose(): void;                 // 262
}
```

### Shape variants

All defined in `v2/physicsShape.ts`:

| Class | Constructor | Use |
|-------|-------------|-----|
| `PhysicsShapeSphere` (274) | `(center: Vector3, radius: number, scene)` | Cheapest. |
| `PhysicsShapeBox` (364) | `(center: Vector3, rotation: Quaternion, extents: Vector3, scene)` | `extents` is **full size** (not half-extents). |
| `PhysicsShapeCapsule` (302) | `(pointA, pointB, radius, scene)` | Endpoints of the segment, then capped. |
| `PhysicsShapeCylinder` (333) | `(pointA, pointB, radius, scene)` | Same. |
| `PhysicsShapeConvexHull` (392) | `(mesh: Mesh, scene)` | Computed from mesh vertices; cheaper than `MESH`. |
| `PhysicsShapeMesh` (406) | `(mesh: Mesh, scene)` | Triangle mesh. Only use for STATIC bodies. |
| `PhysicsShapeHeightField` (433) | `(sizeX, sizeZ, samplesX, samplesZ, data: Float32Array, scene)` | Terrain. |
| `PhysicsShapeGroundMesh` (463) | `(groundMesh: GroundMesh, scene)` | Babylon `GroundMesh` -> heightfield. |
| `PhysicsShapeContainer` (420) | `(scene)` then `addChild(...)` repeatedly | Compound shape. |

Each variant also exposes `static FromMesh(mesh)` where applicable to derive sensible defaults from the mesh bounding info.

### Compound shapes

`PhysicsShapeContainer` holds N child shapes each with their own local transform — used for L-shaped pieces, vehicles (wheels + body), etc.

```ts
const container = new PhysicsShapeContainer(scene);
const torso  = new PhysicsShapeBox(new Vector3(0, 0, 0), Quaternion.Identity(), new Vector3(1, 2, 0.5), scene);
const head   = new PhysicsShapeSphere(new Vector3(0, 1.5, 0), 0.3, scene);
container.addChild(torso);
container.addChild(head, new Vector3(0, 1.5, 0));
body.shape = container;
```

`addChildFromParent(parentTransform, child, childTransform)` (`physicsShape.ts:200`) computes the relative transform automatically — convenient when the child and parent already exist in the scene at their final positions.

## Triggers

Set `shape.isTrigger = true` to convert a shape into a non-solving collision sensor. Bodies pass through it but `onTriggerCollisionObservable` (plugin level) and the body's collision observable fire `TRIGGER_ENTERED` / `TRIGGER_EXITED` events.

## Thin instances

If `body.transformNode` is a `Mesh` with thin instances (`hasThinInstances`), the plugin initializes a **per-instance** physics body via `initBodyInstances` (`physicsBody.ts:131`). All `setLinear*`, `applyImpulse`, etc. take an optional `instanceIndex`. Iterate with `body.iterateOverAllInstances((b, i) => ...)`.

Call `body.updateBodyInstances()` after changing the number of instances (`physicsBody.ts:175`).
