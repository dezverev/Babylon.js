# Physics & networking

Physics V2 + Havok is fast and stable but **not bitwise-deterministic across machines**. Two clients running the same physics from the same initial state will drift apart in seconds. That fact dictates every architectural choice below.

## Authoritative models

| Model | Who simulates | Pros | Cons |
|---|---|---|---|
| Server-authoritative | Server runs physics; clients receive transforms | Cheat-resistant; no drift | Server cost, input latency |
| Client-authoritative | Each client simulates its own avatar | Cheap, snappy | Trivially cheatable |
| Distributed/peer | One peer per entity simulates | Cheaper than server | Migration headaches |
| Lockstep | All peers simulate, inputs replicated | No state replication | Requires determinism — Havok can't do this |

For most multiplayer games on Babylon, **server-authoritative for shared world objects + client-authoritative for local cosmetic effects** is the default.

## Replicating a server-driven body

On the server (running `NullEngine` — see `tick-loop-and-fixed-step.md`):

```ts
const body = new PhysicsBody(mesh, PhysicsMotionType.DYNAMIC, false, scene);
body.shape = new PhysicsShapeSphere(Vector3.Zero(), 0.5, scene);
// gameplay code applies impulses, force, etc.
```

Per server tick, broadcast the resulting transform.

On the client, the corresponding mesh has **no physics body** (or a kinematic one). It just receives interpolated transforms:

```ts
const remoteBall = scene.getMeshById("ball-42")!;
// no PhysicsBody — purely visual on the client
// interpolation from snapshots drives position & rotationQuaternion
```

This means the client never "feels" wrong physics — but it also can't react locally to a collision until the server says so. Add a small input-prediction layer for the local player's *own* body if responsiveness matters.

## Kinematic bridging for visual physics

If a client wants the remote object to still cast accurate shadows / collide with **local cosmetics** (a debris particle bouncing off it), use a kinematic body:

```ts
const body = new PhysicsBody(mesh, PhysicsMotionType.ANIMATED, false, scene);
body.shape = new PhysicsShapeSphere(Vector3.Zero(), 0.5, scene);

// each tick, drive the kinematic body to the interpolated transform:
scene.onBeforeRenderObservable.add(() => {
    body.setTargetTransform(mesh.position, mesh.rotationQuaternion!);
});
```

`PhysicsMotionType.ANIMATED` bodies don't respond to forces but they participate in collisions and push dynamic bodies around — perfect for replicated state.

See `10-physics/v2-bodies-and-shapes.md` for the motion types.

## Client-side prediction for the local player

For the local player you usually want immediate input response despite server authority. Pattern:

1. Capture input on client. Apply it locally to your `PhysicsBody` (or to a kinematic transform if you avoid physics on the client). Tag with a sequence number.
2. Send `(sequence, input)` to server.
3. Server runs input through its physics tick, broadcasts authoritative state with `lastProcessedInputSeq` per client.
4. Client receives auth state. If `predicted_pos[lastProcessedInputSeq] ≈ auth_pos`, do nothing. Otherwise:
   - Snap to `auth_pos`.
   - Replay all client inputs with `seq > lastProcessedInputSeq` to recover predicted state.

Replaying requires a way to **deterministically step physics from a known state**. With Havok, replays can be approximate but not perfect — usually fine for character controllers, terrible for chaotic rigid-body stacks. Keep the replicated state on the rigid bodies; predict only the avatar.

## Raycast as collision query

For "did my bullet hit?" you almost never want to replicate the bullet's physics. You want a server-side ray cast:

```ts
const result = scene.getPhysicsEngine()!.raycast(origin, end);
if (result.hasHit) {
    // result.body, result.hitPointWorld, result.hitNormalWorld
}
```

Defined on the V2 plugin (`packages/dev/core/src/Physics/v2/physicsEngine.ts`). Filter by `IRaycastQuery.membership` / `collideWith` bitmasks to restrict groups. See `10-physics/v2-events-and-raycast.md`.

## Determinism caveats

- **Havok**: SIMD ordering and incremental contact caches are not stable across hardware.
- **Floating point**: Even pure JS math diverges between x86 and ARM in rare cases.
- **Ammo / Cannon (V1)**: Similar story — non-deterministic in practice.

If you genuinely need determinism (lockstep RTS, replays), do not use Havok for the gameplay-critical simulation. Run a small custom fixed-point or integer-grid simulation alongside.

## Sleeping bodies

Physics V2 puts inactive bodies to sleep. They stop emitting events and updates. For replication this means: if a peer joins late, you won't get an update from a sleeping body. Either include sleeping bodies in your full-state snapshot on join, or wake them explicitly server-side (`body.setLinearVelocity(...)` with a zero vector force-wakes some plugins).

## Summary checklist

- Server-authoritative for shared world.
- Client kinematic bodies for visual physics around replicated objects.
- Prediction + reconcile only for the local player.
- Quantize transforms; don't send velocities every tick unless you need extrapolation.
- Don't rely on cross-machine physics determinism.
