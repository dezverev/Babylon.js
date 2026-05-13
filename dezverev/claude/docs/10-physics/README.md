# Physics Subsystem

Babylon.js ships two parallel physics APIs that live in `packages/dev/core/src/Physics/`:

| API | Location | Plugins | Status |
|-----|----------|---------|--------|
| **V1** | `v1/` | CannonJS, OimoJS, AmmoJS | Legacy. Still functional. Uses `PhysicsImpostor`. |
| **V2** | `v2/` | Havok (production), more possible | **Recommended modern path.** Uses `PhysicsBody` + `PhysicsShape` + `PhysicsMaterial`. |

Both APIs are routed through the same `Scene.enablePhysics(...)` extension defined in `joinedPhysicsEngineComponent.ts:79`; the engine version is inferred from the plugin you pass.

## Why V2?

- Decouples **bodies** (transforms + motion + mass) from **shapes** (collision geometry) and **materials** (friction/restitution). One shape can be reused across many bodies; a single body can use a `PhysicsShapeContainer` for compound geometry.
- Designed around the Havok plugin, which currently has the best stability/performance/feature parity (continuous collision, 6-DoF constraints with motors, dense rigid bodies, raycast collectors).
- Native support for **thin instances** (`initBodyInstances`) so a single `PhysicsBody` can drive thousands of instanced colliders.
- Cleaner constraint API (`PhysicsConstraint` subclasses for `BallAndSocket`, `Distance`, `Hinge`, `Slider`, `Lock`, `Prismatic`, `SixDoF`, `Spring`).
- Collision filtering via bitmask `filterMembershipMask` / `filterCollideMask` (`physicsShape.ts:117`).

V1 remains supported for back-compat and for the Ammo soft-body / cloth / rope features (V2 has no first-class soft-body equivalent).

## Plugin matrix

| Plugin | File | Notes |
|--------|------|-------|
| `HavokPlugin` (V2) | `v2/Plugins/havokPlugin.ts:311` | WASM async init via `HavokPhysics()`. See `havok-setup.md`. |
| `CannonJSPlugin` (V1) | `v1/Plugins/cannonJSPlugin.ts` | Pure JS. Needs `cannon` global. |
| `OimoJSPlugin` (V1) | `v1/Plugins/oimoJSPlugin.ts` | Pure JS. Needs `OIMO` global. |
| `AmmoJSPlugin` (V1) | `v1/Plugins/ammoJSPlugin.ts` | WASM. Supports soft-bodies, ropes, cloth. |

## Enabling physics on a scene

```ts
import "@babylonjs/core/Physics/physicsEngineComponent"; // side-effect: patches Scene
import HavokPhysics from "@babylonjs/havok";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";

const havok = await HavokPhysics();                 // load WASM
const plugin = new HavokPlugin(true, havok);        // useDelta=true
scene.enablePhysics(new Vector3(0, -9.81, 0), plugin);
```

`Scene.enablePhysics(gravity, plugin)` is declared at `joinedPhysicsEngineComponent.ts:34` and implemented at line 79. It inspects `plugin.getPluginVersion()` to decide whether to wire up the V1 (`PhysicsEngineV1`) or V2 (`PhysicsEngineV2`) engine. If no plugin is supplied a `DefaultPluginFactory` lookup is attempted (V1 -> Cannon; if cannon is not bundled, this throws).

## Files in this doc set

- `v2-overview.md` — V2 architecture, lifecycle, mental model
- `v2-bodies-and-shapes.md` — `PhysicsBody`, `PhysicsShape*`, `PhysicsAggregate`
- `v2-constraints.md` — joints, 6-DoF, limits, motors
- `v2-events-and-raycast.md` — collision observers, raycasting, filter masks
- `v2-helpers.md` — `PhysicsHelper` (explosion / updraft / vortex / gravity field)
- `v1-overview.md` — `PhysicsImpostor` legacy world + migration tips
- `havok-setup.md` — WASM bootstrap details
- `gotchas.md` — sleeping, mass=0, TPS, scaling, CCD, parents
