# Physics V2 Overview

## Architecture

V2 separates four concerns:

```
              PhysicsEngine (v2/physicsEngine.ts:13)
                       |
                       v
              IPhysicsEnginePluginV2  <-- e.g. HavokPlugin (v2/Plugins/havokPlugin.ts:311)
                       |
       +---------------+----------------+
       |                                |
   PhysicsBody                     PhysicsShape (geometry)
   (v2/physicsBody.ts:29)         (v2/physicsShape.ts:35)
       - transformNode                 - PhysicsShapeSphere
       - motionType                    - PhysicsShapeBox
       - mass / inertia                - PhysicsShapeCapsule
       - linear/angular velocity       - PhysicsShapeCylinder
       - applyForce/Impulse            - PhysicsShapeConvexHull
       - collision observable          - PhysicsShapeMesh
       - addConstraint                 - PhysicsShapeHeightField
                                       - PhysicsShapeContainer (compound)
                                            |
                                            +-- material: PhysicsMaterial
                                                (v2/physicsMaterial.ts)
                                            +-- filterMembershipMask / filterCollideMask
```

`PhysicsConstraint` (`v2/physicsConstraint.ts:19`) bridges two bodies. See `v2-constraints.md`.

A `PhysicsAggregate` (`v2/physicsAggregate.ts:89`) is a convenience that constructs body + shape + material from a single options bag — handy for prototyping. Production code typically builds them explicitly so the shape can be re-used.

## Lifecycle

1. Load the plugin (asynchronously if WASM — see `havok-setup.md`).
2. `scene.enablePhysics(gravity, plugin)` — wires `PhysicsEngine`.
3. Per object:
   - Create a `PhysicsShape*` describing collision geometry.
   - Optionally create / assign a `PhysicsMaterial`.
   - Create a `PhysicsBody(transformNode, motionType, startAsleep, scene)`.
   - Assign `body.shape = shape`.
   - Call `body.setMassProperties({ mass: N })` for dynamic bodies.
4. Scene tick drives `PhysicsEngine._step(delta)` (`v2/physicsEngine.ts:142`) which calls `plugin.executeStep(delta, bodies)`. Substepping is configurable via `setSubTimeStep` (microseconds-ish, accumulates per frame).
5. `body.dispose()` removes from the engine and frees plugin memory. `transformNode.onDispose` is wired to do this automatically (`physicsBody.ts:145`).

## Key engine signatures

`packages/dev/core/src/Physics/v2/physicsEngine.ts`:

- `constructor(gravity: Nullable<Vector3>, plugin?: IPhysicsEnginePluginV2)` — line 44
- `setGravity(gravity: Vector3): void` — line 57
- `setTimeStep(newTimeStep: number = 1/60)` — line 70
- `setSubTimeStep(subTimeStep: number = 0)` — line 88 (0 = no substeps)
- `setVelocityLimits(maxLinear, maxAngular)` — line 120
- `getBodies(): Array<PhysicsBody>` — line 172
- `raycast(from, to, query?): PhysicsRaycastResult` — line 204
- `raycastToRef(from, to, result, query?)` — line 193
- `raycastMulti(from, to, query?): PhysicsRaycastResult[]` — line 217

## Minimal runnable example

```ts
import "@babylonjs/core/Physics/physicsEngineComponent";
import HavokPhysics from "@babylonjs/havok";
import { Scene, MeshBuilder, Vector3, Quaternion } from "@babylonjs/core";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeSphere, PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";

export async function setupPhysics(scene: Scene) {
    const havok = await HavokPhysics();
    scene.enablePhysics(new Vector3(0, -9.81, 0), new HavokPlugin(true, havok));

    // Static ground
    const ground = MeshBuilder.CreateGround("g", { width: 50, height: 50 }, scene);
    const groundBody = new PhysicsBody(ground, PhysicsMotionType.STATIC, false, scene);
    groundBody.shape = new PhysicsShapeBox(
        Vector3.Zero(),
        Quaternion.Identity(),
        new Vector3(50, 0.01, 50),
        scene,
    );

    // Dynamic sphere
    const sphere = MeshBuilder.CreateSphere("s", { diameter: 1 }, scene);
    sphere.position.y = 5;
    const sphereBody = new PhysicsBody(sphere, PhysicsMotionType.DYNAMIC, false, scene);
    sphereBody.shape = new PhysicsShapeSphere(Vector3.Zero(), 0.5, scene);
    sphereBody.setMassProperties({ mass: 1 });
}
```

## PhysicsAggregate shorthand

```ts
import { PhysicsAggregate } from "@babylonjs/core/Physics/v2/physicsAggregate";
import { PhysicsShapeType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";

new PhysicsAggregate(ground, PhysicsShapeType.BOX,   { mass: 0          }, scene); // mass:0 -> STATIC
new PhysicsAggregate(sphere, PhysicsShapeType.SPHERE,{ mass: 1, restitution: 0.6 }, scene); // DYNAMIC
```

The aggregate creates body+shape+material together (`physicsAggregate.ts:109`). It auto-derives size from the mesh bounding box (`_addSizeOptions` line 185), which is convenient but couples the collider to the mesh's local geometry.
