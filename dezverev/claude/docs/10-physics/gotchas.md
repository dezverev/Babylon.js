# Physics Gotchas

A collection of foot-guns hit by real Babylon.js physics users. None are bugs — they are consequences of how the underlying simulators work.

## TPS / time step

`PhysicsEngine.setTimeStep(t)` and `setSubTimeStep(sub)` (`v2/physicsEngine.ts:70 / 88`).

- Default time step is `1/60 s`.
- Sub time step defaults to `0` (no substeps).
- The scene calls `_advancePhysicsEngineStep(stepInMillis)` once per render frame. If you tell the engine to step `1/60 s` but your render is at 30 FPS, the simulation will run at half speed (when `useDeltaForWorldStep = false`).
- For very fast objects (bullets, projectiles), turn substepping on: `setSubTimeStep(1.0/240.0)` — solver runs 4x finer than the visual frame.
- `HavokPlugin` constructor's `_useDeltaForWorldStep = true` (default) means it follows the frame delta directly — easier but less deterministic. For lockstep / replays / network sync, set it to `false` and feed fixed steps.

## `mass = 0` conventions

V1 (`PhysicsImpostor`): `mass: 0` means **static** body.

V2 (`PhysicsBody`): `mass: 0` does **not** mean static — it means "infinite mass" on whatever motion type the body has. The right way to make something static in V2 is `motionType: PhysicsMotionType.STATIC`.

A `STATIC` body with mass != 0 is still static (the motion type wins). A `DYNAMIC` body with mass = 0 will misbehave (forces produce infinite acceleration internally). Don't do it.

## Static / Dynamic / Animated (Kinematic)

Use the right motion type:

- **STATIC** — never moves at all. Cheapest. Pick this for level geometry.
- **ANIMATED** — moves under your direct control (animation, code-driven), but participates in collision response one-way: it pushes dynamics out of the way but is itself unaffected.
- **DYNAMIC** — full simulation with mass.

`disableSync` is auto-set to true for STATIC (`physicsBody.ts:127`) — Havok knows it doesn't need to write the transform back. For ANIMATED bodies you typically also want `body.disablePreStep = false` so manual mesh moves are visible to the solver, **and** set `setPrestepType(PhysicsPrestepType.ACTION)` if you want the body to be moved via velocity to reach the new transform rather than teleporting through colliders.

## Scaling

**Physics shapes do not follow `mesh.scaling`.** Havok and most plugins assume rigid-body transforms only (translation + rotation). When you build a shape from a mesh, the mesh's absolute scale is baked into the shape at construction time (see `MeshAccumulator` in `havokPlugin.ts:88`).

Consequences:
- Changing `mesh.scaling` after creating the body will **not** rescale the collider. The visual mesh and the collider will diverge.
- For collider re-sizing, dispose the shape and create a new one, or use `PhysicsShapeContainer` and rebuild children.
- Parented meshes can also cause subtle mismatches because physics works in local space. If a body's mesh has a parent and dynamic mass, both V1 and V2 emit a warning (`physicsAggregate.ts:128`, `physicsImpostor.ts:458`).

## Sleeping

Bodies sleep automatically when they have negligible velocity (Havok). This is critical for perf in large worlds with many static-ish dynamic bodies (tower of bricks etc.).

- `startsAsleep: true` in the `PhysicsBody` ctor spawns sleeping (`physicsBody.ts:102`).
- A sleeping body does not call its collision observable. It will wake on contact with a non-sleeping body, on `applyImpulse`, or on `setLinearVelocity`.
- If your dynamic body is mysteriously not reacting to collisions, suspect sleeping. Apply a tiny impulse or set `PhysicsActivationControl.ALWAYS_ACTIVE` on the Havok plugin to force-wake.

## Continuous Collision Detection (CCD) / Tunneling

Discrete time-step solvers can miss collisions if a body moves more than its own size per step. For fast objects:

- Use shorter substeps via `setSubTimeStep`.
- Use a Havok motion property called "linear/angular CCD" — accessed through `plugin.setLinearCCD(body, true)` on the Havok plugin (not on `PhysicsBody`).
- Or replace fast bodies with raycast-based "fake physics" (common for projectiles).

## Parent / child meshes

Both engines warn when a child of another mesh is given physics (`physicsAggregate.ts:128`, `physicsImpostor.ts:458`). Babylon physics works in **local** transforms only. If a parent moves, the physics body does not get the parent's transform applied — it keeps simulating in the world position it was created in.

Workarounds:
- Unparent before creating the body.
- For instanced colliders, use thin instances on a single mesh and let the plugin manage per-instance bodies (`initBodyInstances` in `physicsBody.ts:131`).

## Mesh shapes and concave geometry

`PhysicsShapeMesh` works on any triangle soup but is **only valid for static bodies**. For dynamic bodies you must use `PhysicsShapeConvexHull` (or a `PhysicsShapeContainer` of primitives) — the simulator cannot solve concave-vs-concave dynamic collisions.

If your dynamic body needs a concave silhouette, decompose it into multiple convex hulls and put them in a `PhysicsShapeContainer`.

## Engine version mismatch

`PhysicsBody`, `PhysicsShape`, and `PhysicsConstraint` all assert that the active engine is V2 (`physicsBody.ts:111`, `physicsShape.ts:74`, `physicsConstraint.ts:53`) — throwing `"Plugin version is incorrect. Expected version 2."` otherwise. If you see that error you almost certainly enabled physics without passing a plugin and got the default Cannon V1 path.

## Character controller

Rigid-body character control is hard. Use `PhysicsCharacterController` (`v2/characterController.ts:214`) rather than rolling a dynamic capsule yourself — it implements proper ground detection, slope handling, and step-up. Constructor: `new PhysicsCharacterController(position, characterShapeOptions, scene)` (line 316). See the Babylon doc deep-dive for usage.

## Ragdolls

V2 ragdolls are built with `Ragdoll` (`v2/ragdoll.ts`) — a helper that wires up bone-aligned bodies and constraints. Use `body.syncWithBone(...)` (`physicsBody.ts:614`) for hand-rolled rigs.

## Performance checklist

- Prefer `PhysicsShape*` reused across multiple bodies over per-body shape construction.
- Use thin instances for swarms of identical bodies.
- Keep collision callbacks disabled (`setCollisionCallbackEnabled(false)`) unless you specifically need them; emitting events is the dominant cost in many scenes.
- Avoid `MESH` shapes on dynamic bodies; use convex hulls.
- Static bodies are essentially free at sim time — bake big level geometry into static container shapes.
- Avoid changing `mesh.scaling` on physics-enabled meshes (see "Scaling" above).
- Set `setVelocityLimits` to clamp pathological velocities (`v2/physicsEngine.ts:120`).
