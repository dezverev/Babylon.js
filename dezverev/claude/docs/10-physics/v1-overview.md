# Physics V1 (Legacy) Overview

V1 lives in `packages/dev/core/src/Physics/v1/` and orbits around a single class: **`PhysicsImpostor`**.

It is still supported for back-compat and for features V2 hasn't shipped — primarily soft bodies / cloth / ropes via the Ammo plugin.

## Plugin choices

`packages/dev/core/src/Physics/v1/Plugins/`:

| Plugin | File | Notes |
|--------|------|-------|
| `CannonJSPlugin` | `v1/Plugins/cannonJSPlugin.ts` | Pure JS, simplest setup. Expects `cannon` global (or pass as ctor param). |
| `OimoJSPlugin` | `v1/Plugins/oimoJSPlugin.ts` | Pure JS, fast simple solver. |
| `AmmoJSPlugin` | `v1/Plugins/ammoJSPlugin.ts` | WASM. Soft bodies, rope, cloth, vehicle joints. |

Mirror copies exist at `packages/dev/core/src/Physics/Plugins/` (top-level) — that's the back-compat path; the implementations are in `v1/Plugins/`.

## Enabling

```ts
import "@babylonjs/core/Physics/physicsEngineComponent";
import { CannonJSPlugin } from "@babylonjs/core/Physics/v1/Plugins/cannonJSPlugin";
import * as CANNON from "cannon";

(globalThis as any).CANNON = CANNON;
scene.enablePhysics(new Vector3(0, -9.81, 0), new CannonJSPlugin());
```

`scene.enablePhysics` detects V1 via `plugin.getPluginVersion() === 1` and wires up `PhysicsEngineV1` (`v1/physicsEngine.ts:14`).

## PhysicsImpostor

`packages/dev/core/src/Physics/v1/physicsImpostor.ts:206`

```ts
class PhysicsImpostor {
    constructor(
        object: IPhysicsEnabledObject,       // usually a Mesh
        type: number,                         // one of the static constants (e.g. PhysicsImpostor.SphereImpostor)
        options?: PhysicsImpostorParameters,  // { mass, friction?, restitution?, ... }
        scene?: Scene,
    ); // line 440

    mass: number;          // 0 == static
    friction: number;
    restitution: number;
    pressure: number;      // soft-body only (Ammo)
    stiffness: number;     // soft-body only
    physicsBody: any;      // native plugin handle
}
```

### Shape types (static constants on `PhysicsImpostor`)

```
NoImpostor       = 0
SphereImpostor   = 1
BoxImpostor      = 2
PlaneImpostor    = 3
MeshImpostor     = 4
CapsuleImpostor  = 6
CylinderImpostor = 7
ParticleImpostor = 8
HeightmapImpostor= 9
ConvexHullImpostor=10
CustomImpostor   = 100
RopeImpostor     = 101   // Ammo soft
ClothImpostor    = 102   // Ammo soft
SoftbodyImpostor = 103   // Ammo soft
```

(See `physicsImpostor.ts:1255+`.)

### Convention: mass = 0 means static

V1 has no separate motion-type enum. **A body with `mass: 0` is static** (does not move, infinite mass for collision response). Any positive mass makes it dynamic. There is no "kinematic" / "animated" tier — manipulating the mesh transform directly while mass>0 fights the physics solver.

For animated bodies in V1, the workaround is to set `mass: 0`, then update `physicsBody.position`/orientation each frame, accepting that no proper kinematic-vs-dynamic interaction takes place.

### Common operations

```ts
const ground = MeshBuilder.CreateGround("g", { width: 50, height: 50 }, scene);
ground.physicsImpostor = new PhysicsImpostor(
    ground, PhysicsImpostor.BoxImpostor,
    { mass: 0, friction: 0.5, restitution: 0.3 },
    scene,
);

const ball = MeshBuilder.CreateSphere("b", { diameter: 1 }, scene);
ball.position.y = 5;
ball.physicsImpostor = new PhysicsImpostor(
    ball, PhysicsImpostor.SphereImpostor,
    { mass: 1, restitution: 0.6 },
    scene,
);

// Velocity / forces
ball.physicsImpostor.setLinearVelocity(new Vector3(0, 10, 0));
ball.physicsImpostor.applyImpulse(new Vector3(0, 5, 0), ball.getAbsolutePosition());

// Collision callback
ball.physicsImpostor.registerOnPhysicsCollide(ground.physicsImpostor, (a, b) => {
    console.log("ball hit ground");
});
```

## Joints (V1)

`PhysicsJoint` (`v1/physicsJoint.ts`) provides:
- `PhysicsJoint.DistanceJoint`
- `PhysicsJoint.HingeJoint`
- `PhysicsJoint.BallAndSocketJoint`
- `PhysicsJoint.WheelJoint` / `Hinge2Joint`
- `PhysicsJoint.SliderJoint`
- `PhysicsJoint.PrismaticJoint`
- `PhysicsJoint.UniversalJoint`
- `PhysicsJoint.LockJoint`
- `PhysicsJoint.PointToPointJoint`

```ts
const joint = new PhysicsJoint(PhysicsJoint.HingeJoint, {
    mainPivot: new Vector3(0, 0, 0),
    connectedPivot: new Vector3(0, 0, 0),
    mainAxis: new Vector3(0, 1, 0),
    connectedAxis: new Vector3(0, 1, 0),
});
parent.physicsImpostor!.addJoint(child.physicsImpostor!, joint);
```

## Migration: V1 → V2

| V1 | V2 equivalent |
|----|---------------|
| `mesh.physicsImpostor = new PhysicsImpostor(mesh, type, opts, scene)` | `new PhysicsAggregate(mesh, shapeType, opts, scene)` (or explicit body+shape) |
| `mass: 0` | `motionType: PhysicsMotionType.STATIC` (+ optional `setMassProperties({mass:0})`) |
| `PhysicsImpostor.SphereImpostor` | `PhysicsShapeSphere` / `PhysicsShapeType.SPHERE` |
| `impostor.applyImpulse(force, point)` | `body.applyImpulse(force, point, instanceIndex?)` |
| `impostor.setLinearVelocity(v)` | `body.setLinearVelocity(v, instanceIndex?)` |
| `impostor.registerOnPhysicsCollide(other, cb)` | `body.setCollisionCallbackEnabled(true); body.getCollisionObservable().add(cb)` |
| `PhysicsJoint.HingeJoint` | `HingeConstraint` (+ `parent.addConstraint(child, joint)`) |
| `new PhysicsHelper(scene)` | Same class works on both engines |

Key behavioral differences to watch for during migration:

- **No more "mass=0 == static" implicit rule.** Set `PhysicsMotionType.STATIC` explicitly. Mass=0 on `DYNAMIC` is a degenerate state in V2.
- **Shape lifetime is independent of body** in V2 — you must `shape.dispose()` separately (or let `body.dispose()` keep it, depending on intent).
- **Soft bodies are not supported** in V2 / Havok. Keep V1+Ammo for cloth/rope/softbody.
- **`enablePhysics` does not infer the engine version** unless you provide a plugin. The default factory tries Cannon. Always pass an explicit plugin in V2 code.

Both V1 and V2 can co-exist in the same project but **only one** `_physicsEngine` is attached per Scene at any time.
