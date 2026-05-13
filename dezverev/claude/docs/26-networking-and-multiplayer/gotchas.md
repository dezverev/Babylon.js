# Gotchas

A grab-bag of failure modes specific to Babylon-on-the-network. Most aren't documented anywhere because each surfaces only once you put a real game on a real network.

## Security

- **Never trust client transforms** in PvP. A client sending `position = (0,0,0)` at the moment of damage is a teleport hack. Authoritative server position is the only source of truth for damageable state.
- **Validate inputs server-side**. Accept "I pressed W for 16 ms" — re-simulate; reject "I moved 50 m".
- **Don't replicate behavior code over the wire.** Avoid sending serialized `ActionManager` or `FlowGraph` from clients to other clients — that's arbitrary code execution.
- **`SceneLoader.AppendAsync` runs code in some asset formats.** `.babylon` files can include serialized `ExecuteCodeAction`s with arbitrary function bodies. Never `AppendAsync` from untrusted URLs.

## Determinism

- **Havok is not deterministic across machines.** SIMD reordering and contact-cache state diverge. Don't rely on physics replays to match exactly.
- **`Math.random()` is non-deterministic.** Use a seeded PRNG (e.g. `mulberry32`) and replicate the seed if simulations must agree.
- **`Date.now()` and `performance.now()` differ per client.** Use a server-authoritative time or your own tick counter for everything game-logical.
- **`requestAnimationFrame` cadence varies.** Always use the fixed-tick accumulator in `tick-loop-and-fixed-step.md`.

## Floating-point and large worlds

- Beyond ~50,000 units from the origin, single-precision position math (Babylon uses `float32` for many shader paths) loses sub-millimeter precision. You'll see jitter in shaders, shadow maps, and physics contacts.
- **Mitigation:** "floating origin" — periodically translate the scene root so the camera stays near `(0,0,0)`. Recompute on a threshold, not every frame; offset all networked transforms before sending and unoffset after receiving.

## Audio sync

- Sound playback is client-local. `sound.play()` triggered by a remote event will be offset by network latency relative to the visual it accompanies. For tightly-synced effects (gunshot + flash), trigger both from the same network event, and tolerate the offset.
- AudioV2 spatial audio uses a single listener (the player's camera). Don't expect other players to "hear what you hear".
- iOS Safari pauses audio when the screen locks. Detect `visibilitychange` and resume context.

## Picking lag

- Local pick (`scene.pick(x, y)`) is instant. Server-authoritative pick (e.g. "did this raycast hit anyone?") takes a round-trip. Players will fire and not see hit feedback for ~50–150 ms.
- Pattern: show a local prediction (muzzle flash, projectile spawn) on click; reconcile actual damage on server response. Don't show damage numbers until the server confirms.

## Particle systems

- CPU `ParticleSystem` and `GPUParticleSystem` are visual-only. **Don't replicate particle state.** Replicate the *event* that spawns the system ("explosion at (x,y,z)") and let each client play its own.
- `SolidParticleSystem` is different — it's mesh-based and pickable. If gameplay depends on its particles (e.g. each is an enemy), you do need replication, but at that point it's just lots of meshes; treat them like regular networked entities.

## Animation timing

- `AnimationGroup` runs in scene time (`scene.deltaTime`). Two clients at different framerates will progress through the same animation at the same speed — but the *current frame* differs by interpolation.
- For replicated avatars: send the **target animation name and target weight**, not the current playback frame. Let local interpolation handle the smooth crossfade.
- Network jitter ≠ animation jitter. Keep animation blend speeds independent of network rate.

## Sleeping bodies

- Physics V2 bodies fall asleep when stationary. Late joiners won't receive updates for sleeping bodies via per-tick deltas — only via the full-state initial snapshot.
- If you forget to include sleeping bodies in the join snapshot, your map will look empty until something hits them.

## glTF coordinate flip

- glTF is right-handed, Babylon is left-handed by default. The glTF loader inserts a 180° rotation at the root by default. If you serialize a glTF on the server (left-handed Babylon) and load it on the client (also left-handed Babylon), there's no flip — good. But if your asset pipeline goes Blender → glTF → server → Babylon, watch the orientation on first load.
- `scene.useRightHandedSystem = true` removes the flip; keep this consistent across server and clients.

## Time-of-day for cached assets

- `enableOfflineSupport` caches by URL. If you append `?v=42` to invalidate, you grow the cache forever. Use the manifest `version` field instead, or clear the cache when ringtone-changing.

## Reflection probes & shadows

- Reflection probes (`ReflectionProbe`) re-render the scene from their viewpoint. Don't replicate them — let each client compute its own. Same for shadow maps.

## Inspector & debug

- `Inspector.Show(scene)` ships ~MBs of UI code. Side-effect-import it only in dev builds; don't replicate "debug mode" via flags that include the inspector.

## Reconnect amnesia

- On reconnect, clients may have stale animation states, particle effects, and physics bodies from before the disconnect. On every successful reconnect, reset:
  - All `AnimationGroup.weight` to a known default,
  - All non-static `PhysicsBody.linearVelocity`/`angularVelocity` to zero (server will re-seed),
  - Local particle systems triggered by remote events.

## Browser tab backgrounding

- `requestAnimationFrame` pauses or throttles to 1 Hz when the tab is hidden. The network tick keeps running (`setInterval`-based or via the queue draining patterns) but **`scene.onBeforeRenderObservable` does not fire**. Don't rely on it for time-sensitive simulation when the tab is hidden — handle backgrounding explicitly:

```ts
document.addEventListener("visibilitychange", () => {
    if (document.hidden) onTabHidden();
    else onTabShown();
});
```
