# Collision Events and Raycasting (V2)

## Collision event flow

Two layers of observables:

1. **Per-body** observables on `PhysicsBody`:
   - `body.getCollisionObservable(instanceIndex?)` → `Observable<IPhysicsCollisionEvent>` (`physicsBody.ts:532`)
   - `body.getCollisionEndedObservable(instanceIndex?)` → `Observable<IBasePhysicsCollisionEvent>` (line 541)
   - Must enable with `body.setCollisionCallbackEnabled(true)` (line 549) and/or `setCollisionEndedCallbackEnabled(true)` (line 558). Disabled by default for performance.

2. **Plugin-wide** observables:
   - `plugin.onCollisionObservable`        — every collision in the scene (`IPhysicsEnginePlugin.ts:394`)
   - `plugin.onCollisionEndedObservable`   — line 398
   - `plugin.onTriggerCollisionObservable` — fires `TRIGGER_ENTERED` / `TRIGGER_EXITED` for shapes flagged `isTrigger = true` (line 402)

### Event shapes

`IBasePhysicsCollisionEvent` (`IPhysicsEnginePlugin.ts:141`):

```ts
{
    collider: PhysicsBody;
    collidedAgainst: PhysicsBody;
    colliderIndex: number;          // thin instance index (else 0)
    collidedAgainstIndex: number;
    type: PhysicsEventType;          // COLLISION_STARTED | COLLISION_CONTINUED | COLLISION_FINISHED
                                     // | TRIGGER_ENTERED   | TRIGGER_EXITED
}
```

`IPhysicsCollisionEvent extends IBasePhysicsCollisionEvent` (line 167) adds:

```ts
point: Nullable<Vector3>;       // world contact point
distance: number;               // penetration distance
impulse: number;                // solver-applied impulse magnitude
normal: Nullable<Vector3>;      // world-space contact normal
```

`COLLISION_STARTED` / `COLLISION_CONTINUED` come on the **collision** observables (full data). `COLLISION_FINISHED` comes on the **collision-ended** observable (base data only — no contact info).

### Example: detect a bullet hitting a target

```ts
import { PhysicsEventType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";

bulletBody.setCollisionCallbackEnabled(true);
bulletBody.getCollisionObservable().add((evt) => {
    if (evt.type !== PhysicsEventType.COLLISION_STARTED) return;
    if (evt.collidedAgainst === targetBody) {
        console.log("hit at", evt.point, "impulse", evt.impulse);
        bulletBody.dispose();
    }
});
```

## Trigger events

Set `shape.isTrigger = true` (`physicsShape.ts:247`) to make a shape non-solving. The plugin emits trigger events through `onTriggerCollisionObservable` and (if the body has callbacks enabled) the body's collision observable with `type === TRIGGER_ENTERED | TRIGGER_EXITED`.

## Collision filtering (bitmasks)

Two masks per shape (`physicsShape.ts:117 / 144`):

- `filterMembershipMask` — which categories this shape **belongs to**.
- `filterCollideMask`    — which categories this shape **collides with**.

Two shapes A and B will collide only if both:
- `A.membership & B.collide != 0`
- `B.membership & A.collide != 0`

Treat each bit as a category (player=1<<0, enemy=1<<1, pickup=1<<2, world=1<<3, …).

```ts
const Cat = { Player: 1 << 0, Enemy: 1 << 1, Pickup: 1 << 2, World: 1 << 3 };

playerShape.filterMembershipMask = Cat.Player;
playerShape.filterCollideMask    = Cat.Enemy | Cat.World | Cat.Pickup;

pickupShape.filterMembershipMask = Cat.Pickup;
pickupShape.filterCollideMask    = Cat.Player;       // only player can grab pickups
pickupShape.isTrigger = true;                         // and they're triggers
```

`setEventMask(eventMask, instanceIndex?)` on `PhysicsBody` (line 240) further controls which **event types** are reported — independent from collision filtering itself.

## Raycasting

`PhysicsEngine` (`v2/physicsEngine.ts`) offers three forms:

```ts
raycast(from: Vector3, to: Vector3, query?: IRaycastQuery): PhysicsRaycastResult;       // line 204
raycastToRef(from, to, result: PhysicsRaycastResult | PhysicsRaycastResult[], query?);  // line 193
raycastMulti(from, to, query?): PhysicsRaycastResult[];                                 // line 217
```

`IRaycastQuery` (`physicsRaycastResult.ts:9`):

```ts
interface IRaycastQuery {
    membership?: number;     // ray's membership bits
    collideWith?: number;    // ray's collide bits
    shouldHitTriggers?: boolean;
    ignoreBody?: PhysicsBody;
}
```

`PhysicsRaycastResult` (`physicsRaycastResult.ts:24`) gets you:

```ts
result.hasHit            // inherited from CastingResult
result.body              // PhysicsBody hit (also from CastingResult)
result.bodyIndex         // thin-instance index of hit
result.hitDistance       // distance from ray origin
result.hitPointWorld     // Vector3 — world hit point
result.hitNormalWorld    // Vector3 — world hit normal
result.rayFromWorld
result.rayToWorld
```

For multi-hit raycasts to work, configure the plugin's collector size: `havokPlugin.setMaxQueryCollectorHits(N)` or pass `{ maxQueryCollectorHits: N }` to the constructor (`havokPlugin.ts:283 / 545`). Default is 1.

### Example: line-of-sight check

```ts
const engine = scene.getPhysicsEngine()!;
const enemyEye = enemy.position.add(new Vector3(0, 1.5, 0));
const playerHead = player.position.add(new Vector3(0, 1.7, 0));

const result = engine.raycast(enemyEye, playerHead, {
    membership: 1 << 7,             // ray category "vision"
    collideWith: Cat.World | Cat.Player,
    shouldHitTriggers: false,
    ignoreBody: enemy.physicsBody!, // skip self
});

if (result.hasHit && result.body === player.physicsBody) {
    enemy.alertedTo = result.hitPointWorld.clone();
}
```

### Other queries

The Havok plugin also exposes:
- **Shape-cast**: `IPhysicsShapeCastQuery` — sweep a shape along a ray; result in `ShapeCastResult`. See `physicsShapeCastQuery.ts`, `shapeCastResult.ts`.
- **Point proximity**: `IPhysicsPointProximityQuery` — nearest body to a point; result in `ProximityCastResult`.
- **Shape proximity**: `IPhysicsShapeProximityCastQuery` — nearest body to a shape.

These are plugin-specific methods (not on `PhysicsEngine` directly) — call them through `engine.getPhysicsPlugin() as HavokPlugin`.
