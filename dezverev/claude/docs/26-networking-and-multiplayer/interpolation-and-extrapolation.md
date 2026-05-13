# Interpolation & extrapolation

Network ticks arrive ~30 Hz; the screen renders at 60–144 Hz. To avoid jittery remote players, you interpolate between the last two received snapshots and render that interpolated state — a small fixed delay (typically 100–200 ms) is the tradeoff.

## Two-snapshot interpolation

Keep a small ring buffer of received frames. Render at `now - interpolationDelay`.

```ts
type Snap = { tick: number; t: number; entities: Map<string, EntityState> };
const buffer: Snap[] = [];
const INTERP_DELAY_MS = 150;

function pushSnapshot(snap: Snap) {
    buffer.push(snap);
    while (buffer.length > 16) buffer.shift();
}

scene.onBeforeRenderObservable.add(() => {
    const renderT = performance.now() - INTERP_DELAY_MS;
    // find the two snapshots that bracket renderT
    let a: Snap | null = null, b: Snap | null = null;
    for (let i = 0; i < buffer.length - 1; i++) {
        if (buffer[i].t <= renderT && buffer[i + 1].t >= renderT) {
            a = buffer[i]; b = buffer[i + 1]; break;
        }
    }
    if (!a || !b) return;                                  // not enough data yet
    const alpha = (renderT - a.t) / Math.max(b.t - a.t, 1);

    for (const [id, sB] of b.entities) {
        const sA = a.entities.get(id);
        const node = scene.getTransformNodeById(id);
        if (!node || !sA) continue;

        Vector3.LerpToRef(sA.pos, sB.pos, alpha, node.position);
        if (!node.rotationQuaternion) node.rotationQuaternion = new Quaternion();
        Quaternion.SlerpToRef(sA.rot, sB.rot, alpha, node.rotationQuaternion);
    }
});
```

Key APIs (see `02-math/vectors.md` and `02-math/quaternions.md`):

- `Vector3.LerpToRef(start, end, amount, result)` — in-place lerp, no allocation
- `Quaternion.SlerpToRef(left, right, amount, result)` — in-place spherical lerp
- `Scalar.Lerp(a, b, t)` — for scalar fields (health bars, animation weights)

Always use `*ToRef` variants in the render loop. Allocating a fresh `Vector3` per entity per frame thrashes GC.

## Extrapolation (dead reckoning)

When packets are late, render `t > b.t`. Two options:

1. **Hold last frame** — safe, but freezes remote players briefly.
2. **Extrapolate from velocity** — keeps them moving, but creates ghost motion that snaps back when the next packet arrives.

```ts
if (renderT > b.t) {
    const dt = (renderT - b.t) / 1000;
    if (sB.vel) {
        node.position.set(
            sB.pos.x + sB.vel.x * dt,
            sB.pos.y + sB.vel.y * dt,
            sB.pos.z + sB.vel.z * dt,
        );
    }
}
```

Cap extrapolation: never extrapolate further than ~100 ms. Beyond that, render the last known state and let the snap settle when the next packet lands.

## Snap-vs-lerp threshold

If the new position is far from the current interpolated position (player teleported, lag spike, respawn), don't lerp into it — snap.

```ts
const SNAP_THRESHOLD_SQ = 5 * 5;       // 5 metres squared
const dSq = Vector3.DistanceSquared(node.position, target);
if (dSq > SNAP_THRESHOLD_SQ) {
    node.position.copyFrom(target);     // hard snap, no lerp
    node.rotationQuaternion!.copyFrom(targetQ);
} else {
    Vector3.LerpToRef(node.position, target, 0.3, node.position);
}
```

## Animation interpolation

For skeletal animations driven over the network, send `animationGroupName` and `weight`. Apply via `AnimationGroup.weight` (a value in [0,1]). Crossfade by lerping weights toward target values per frame:

```ts
const FADE_RATE = 5;       // weight units per second
scene.onBeforeRenderObservable.add(() => {
    const dt = engine.getDeltaTime() / 1000;
    for (const [name, target] of remoteAnimWeights) {
        const ag = scene.getAnimationGroupByName(name);
        if (!ag) continue;
        const cur = ag.weight;
        const next = Scalar.Lerp(cur, target, Math.min(1, FADE_RATE * dt));
        ag.weight = next;
    }
});
```

See `08-animations/blending-and-weight.md` for the underlying weight model.

## Local-player handling

For the **local** player you typically:

- Apply input immediately (client-side prediction).
- Send input to the server.
- Receive server's authoritative position.
- If the server position diverges from predicted, reconcile (re-simulate from the last acknowledged tick using the buffered inputs since then).

Babylon doesn't help with the reconciliation bookkeeping — that's gameplay code. But it does provide the deterministic-step physics primitives (NullEngine + fixed time step) so server and client can run the *same* simulation.

## Bandwidth budget heuristic

| Replicated state per entity | Bytes |
|---|---|
| pos (3 × float32) | 12 |
| rot (4 × float32) | 16 |
| Bit-packed pos (3 × int16) | 6 |
| Bit-packed rot (4 × int16) | 8 |

At 30 Hz × 32 entities × 14 bytes (packed) ≈ 13 KB/s downstream. JSON would be ~4×. For most games quantized binary easily fits inside a single ~64 KB/s WebRTC channel.
