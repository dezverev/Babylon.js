# State snapshots & deltas

A "snapshot" is the minimum slice of scene state needed to reconstruct one tick's worth of simulation on a remote peer. For 3D multiplayer the typical contents are: replicated entities' world position, rotation (quaternion), velocity, animation weights, and HP/score-like gameplay state. **Don't** send full meshes/materials each tick — author them up front and reference by id.

## A minimal snapshot encoder

```ts
type EntitySnapshot = {
    id: string;
    pos: [number, number, number];
    rot: [number, number, number, number];   // quaternion x,y,z,w
    vel?: [number, number, number];          // optional, for extrapolation
    anim?: { name: string; weight: number }[];
};

function snapshotEntity(node: TransformNode): EntitySnapshot {
    const p = node.position;
    const q = node.rotationQuaternion ?? Quaternion.FromEulerVector(node.rotation);
    return {
        id: node.id,
        pos: [p.x, p.y, p.z],
        rot: [q.x, q.y, q.z, q.w],
    };
}

function snapshotFrame(scene: Scene, replicatedIds: Set<string>): EntitySnapshot[] {
    const out: EntitySnapshot[] = [];
    for (const m of scene.transformNodes) {
        if (replicatedIds.has(m.id)) out.push(snapshotEntity(m));
    }
    return out;
}
```

Encoding choices that matter at scale:

- **Quantize** floats to int16 (positions to 1/1024 m, quats to 16-bit each). Saves ~50%.
- **Bit-pack** boolean flags (jumping, crouching, ...) into a single byte.
- **Use a typed-array binary protocol** (e.g. MessagePack, FlatBuffers, or your own DataView) — JSON is fine for prototyping but burns bandwidth.
- **Send only what changed** (delta encoding): keep last-sent snapshot per peer, diff field-by-field, send a bitmask of present fields plus the changed values.

## Applying a remote snapshot

The receiver runs inside `scene.onBeforeRenderObservable` so the new state is in place before the next render:

```ts
const remoteBuffer: { tick: number; entities: EntitySnapshot[] }[] = [];

scene.onBeforeRenderObservable.add(() => {
    const target = pickInterpolationTick(performance.now());     // see interpolation doc
    const frame = remoteBuffer.find(f => f.tick === target);
    if (!frame) return;

    for (const e of frame.entities) {
        const node = scene.getTransformNodeById(e.id);
        if (!node) continue;
        node.position.set(e.pos[0], e.pos[1], e.pos[2]);
        if (!node.rotationQuaternion) node.rotationQuaternion = new Quaternion();
        node.rotationQuaternion.set(e.rot[0], e.rot[1], e.rot[2], e.rot[3]);
    }
});
```

For physics-driven bodies you generally do **not** want to overwrite transforms directly each tick — instead set kinematic motion type and feed `body.setTargetTransform` (Physics V2) or use velocity replication. See [physics-and-networking.md](physics-and-networking.md).

## Delta encoding pattern

```ts
type FieldMask = number;   // bit 0 = pos, bit 1 = rot, bit 2 = vel, ...
const POS = 1, ROT = 2, VEL = 4;

interface EntityDelta { id: string; mask: FieldMask; pos?: number[]; rot?: number[]; vel?: number[]; }

function diffEntity(prev: EntitySnapshot, curr: EntitySnapshot): EntityDelta | null {
    let mask = 0;
    const d: EntityDelta = { id: curr.id, mask: 0 };
    if (!eqV3(prev.pos, curr.pos)) { d.pos = curr.pos; mask |= POS; }
    if (!eqQ(prev.rot, curr.rot))   { d.rot = curr.rot; mask |= ROT; }
    if (mask === 0) return null;
    d.mask = mask;
    return d;
}
```

Pair this with a per-peer reliability decision: positional updates are usually fine to lose (the next tick supersedes them); animation triggers and gameplay events typically aren't — send them on a separate reliable channel (e.g. ordered WebRTC DataChannel, or a dedicated WebSocket message type).

## Identity: the `id` problem

`scene.getTransformNodeById` requires a stable id. Babylon assigns auto-ids unless you set one explicitly. For networked entities, always set:

```ts
mesh.id = `player-${userId}`;       // stable across reconnects
mesh.metadata = { networked: true, owner: userId, lastTick: 0 };
```

Use `scene.getMeshById`, `scene.getTransformNodeById`, `scene.getNodeById`, or maintain your own `Map<string, TransformNode>` for O(1) lookup.

## What NOT to ship every tick

| Field | Why not |
|---|---|
| Mesh geometry / vertex buffers | Static — preload via glTF |
| Material / shader / textures | Static — preload |
| Skeleton structure | Static — only animation state varies |
| Light positions/colors | Often static; if dynamic, send sparsely |
| Particle systems | Local-only effects; send "spawn" events, not particle state |
| Animation curves | Send the time + weight per `AnimationGroup`, not the keyframes |

The shipping mantra: **state, not shape; events, not effects.**
