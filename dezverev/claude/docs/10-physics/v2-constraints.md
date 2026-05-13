# Physics V2 Constraints

All constraint classes live in `packages/dev/core/src/Physics/v2/physicsConstraint.ts`. A constraint is created standalone with a `Scene`, then **attached** by calling `parentBody.addConstraint(childBody, constraint)` (`physicsBody.ts:601`).

## Base `PhysicsConstraint`

`physicsConstraint.ts:19`

```ts
class PhysicsConstraint {
    constructor(type: PhysicsConstraintType, options: PhysicsConstraintParameters, scene: Scene); // 45
    readonly type: PhysicsConstraintType;
    readonly options: PhysicsConstraintParameters;
    isEnabled: boolean;            // 90 / 98 — toggle without disposing
    isCollisionsEnabled: boolean;  // 108 — should the two constrained bodies still collide?
    getBodiesUsingConstraint(): ConstrainedBodyPair[]; // 126
    dispose(): void;
}
```

### `PhysicsConstraintParameters` (`IPhysicsEnginePlugin.ts:253`)

| Field | Meaning |
|-------|---------|
| `pivotA`, `pivotB` | Pivot location in the local space of each body. |
| `axisA`, `axisB` | Primary axis used by `LINEAR_X` / `ANGULAR_X` limits. |
| `perpAxisA`, `perpAxisB` | Second axis used by `LINEAR_Y` / `ANGULAR_Y`. The third axis is derived via cross-product. |
| `maxDistance` | Used only by `DISTANCE`. |
| `collision` | If `false`, the two bodies do not collide with each other. Recommended `false` for ragdolls, vehicles, doors. |

## Predefined constraint types

`PhysicsConstraintType` (`IPhysicsEnginePlugin.ts:71`):

| Type | Class | Constructor signature |
|------|-------|----------------------|
| `BALL_AND_SOCKET` | `BallAndSocketConstraint` (`physicsConstraint.ts:346`) | `(pivotA, pivotB, axisA, axisB, scene)` |
| `DISTANCE` | `DistanceConstraint` (362) | `(maxDistance, scene)` |
| `HINGE` | `HingeConstraint` (378) | `(pivotA, pivotB, axisA, axisB, scene)` |
| `SLIDER` | `SliderConstraint` (397) | `(pivotA, pivotB, axisA, axisB, scene)` |
| `LOCK` | `LockConstraint` (415) | `(pivotA, pivotB, axisA, axisB, scene)` |
| `PRISMATIC` | `PrismaticConstraint` (433) | `(pivotA, pivotB, axisA, axisB, scene)` |
| `SIX_DOF` | `Physics6DoFConstraint` (174) | `(params, limits: Physics6DoFLimit[], scene)` |

Semantics:

- **BallAndSocket**: pivots aligned, rotation free on all three axes (shoulder).
- **Distance**: pivots stay within `maxDistance` of each other (chain link).
- **Hinge**: pivots aligned + two rotation axes locked. Rotation free around `axisA` (door hinge, wheel axle).
- **Slider**: free translation along `axisA` and free rotation around the same axis. The other two translation + two rotation axes are locked.
- **Lock**: all 6 DoF locked. Behaves like welding the two bodies.
- **Prismatic**: free translation along one axis only; all rotations locked (sliding drawer, piston).
- **SixDoF**: starts free on all axes; you specify which to limit/lock with `Physics6DoFLimit[]`.

There is also a `SpringConstraint` (`physicsConstraint.ts:454`) which is a `Physics6DoFConstraint` preconfigured with `LINEAR_DISTANCE` axis limits and stiffness/damping for spring-like behavior. Force on the spring is `stiffness * positionError - damping * velocity`.

## Six-DoF limits and motors

`Physics6DoFLimit` (`physicsConstraint.ts:143`):

```ts
class Physics6DoFLimit {
    axis: PhysicsConstraintAxis;
    minLimit?: number;    // meters for LINEAR_*, radians for ANGULAR_*
    maxLimit?: number;
    stiffness?: number;   // for springy / motorized limits
    damping?: number;
}
```

`PhysicsConstraintAxis` (`IPhysicsEnginePlugin.ts:31`):
- `LINEAR_X`, `LINEAR_Y`, `LINEAR_Z` — translation along the three constraint axes.
- `ANGULAR_X`, `ANGULAR_Y`, `ANGULAR_Z` — rotation around each axis.
- `LINEAR_DISTANCE` — combined 3D distance limit (sphere).

### Limit modes (`PhysicsConstraintAxisLimitMode`, line 15)

- `FREE` — axis is unrestricted.
- `LIMITED` — uses `minLimit` / `maxLimit`.
- `LOCKED` — axis allows zero motion.

`Physics6DoFConstraint` exposes per-axis setters/getters:
- `setAxisMode(axis, mode)` / `setAxisMinLimit(axis, v)` / `setAxisMaxLimit(axis, v)`
- `setAxisFriction(axis, friction)`
- Motors: `setAxisMotorType`, `setAxisMotorTarget`, `setAxisMotorMaxForce`.

### Motor types (`PhysicsConstraintMotorType`, line 124)

- `NONE` — no motor.
- `VELOCITY` — solver drives the axis toward `target` velocity (rad/s or m/s).
- `POSITION` — solver drives toward target position/angle (servo).

```ts
// A motorized hinge — a powered wheel axle
const hinge = new HingeConstraint(
    new Vector3(0, 0, 0),  // pivotA local
    new Vector3(0, 0, 0),  // pivotB local
    new Vector3(0, 1, 0),  // axisA — rotation about Y
    new Vector3(0, 1, 0),  // axisB
    scene,
);
chassisBody.addConstraint(wheelBody, hinge);

// Re-cast to Physics6DoFConstraint to access motor API (HingeConstraint internally
// is a SIX_DOF on the Havok plugin)
import { Physics6DoFConstraint } from "@babylonjs/core/Physics/v2/physicsConstraint";
import { PhysicsConstraintAxis, PhysicsConstraintMotorType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";

const six = hinge as unknown as Physics6DoFConstraint;
six.setAxisMotorType(PhysicsConstraintAxis.ANGULAR_X, PhysicsConstraintMotorType.VELOCITY);
six.setAxisMotorTarget(PhysicsConstraintAxis.ANGULAR_X, 6.28); // 1 rev/sec
six.setAxisMotorMaxForce(PhysicsConstraintAxis.ANGULAR_X, 50);
```

## Building a custom 6-DoF constraint

```ts
import { Physics6DoFConstraint } from "@babylonjs/core/Physics/v2/physicsConstraint";
import { PhysicsConstraintAxis, PhysicsConstraintAxisLimitMode } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";

const joint = new Physics6DoFConstraint(
    {
        pivotA: new Vector3(0, 0.5, 0),
        pivotB: new Vector3(0, -0.5, 0),
        axisA:  new Vector3(0, 1, 0),
        axisB:  new Vector3(0, 1, 0),
        perpAxisA: new Vector3(1, 0, 0),
        perpAxisB: new Vector3(1, 0, 0),
        collision: false,
    },
    [
        // Lock all translation
        { axis: PhysicsConstraintAxis.LINEAR_X, minLimit: 0, maxLimit: 0 },
        { axis: PhysicsConstraintAxis.LINEAR_Y, minLimit: 0, maxLimit: 0 },
        { axis: PhysicsConstraintAxis.LINEAR_Z, minLimit: 0, maxLimit: 0 },
        // Limit twist to +/- 30 degrees
        { axis: PhysicsConstraintAxis.ANGULAR_X, minLimit: -Math.PI / 6, maxLimit: Math.PI / 6 },
        // Free swing
    ],
    scene,
);
upperArmBody.addConstraint(forearmBody, joint);
```

`Physics6DoFConstraint.limits` is just an array of limit descriptors; the plugin uses them on `initConstraint`. To change limits at runtime, call `setAxisMin/MaxLimit` rather than mutating the array directly.

## Disabling without disposing

`constraint.isEnabled = false` keeps the plugin object alive (cheap re-enable) — useful for things like "freeze ragdoll" toggles. `constraint.dispose()` frees it entirely.

`getBodiesUsingConstraint()` returns the `ConstrainedBodyPair[]` (`IPhysicsEnginePlugin.ts:378`) — useful for introspection / serialization.
