# Networking & Multiplayer

## Scope

**Babylon.js does not ship a built-in netcode / multiplayer engine.** There is no `BABYLON.NetworkClient`, no built-in WebRTC transport, no lock-step simulator, no authoritative server. The engine deliberately stays renderer-and-simulation-only; you choose the transport layer.

What Babylon **does** ship that is directly useful for networked scenarios:

| Capability | Where it lives | Use |
|---|---|---|
| Scene/mesh serialization | `Misc/sceneSerializer.ts` | Snapshot a scene or subtree to JSON |
| `.babylon` JSON loader | `Loading/sceneLoader.ts` | Inflate a snapshot back into a scene |
| glTF / GLB loader + exporter | `packages/dev/loaders/src/glTF/`, `packages/dev/serializers/src/glTF/` | Transport assets over network in a portable format |
| Asset streaming | `Loading/sceneLoader.ts` + `MSFT_lod` glTF extension | Progressive load, low-res first |
| Offline / IndexedDB cache | `Offline/database.ts` (`enableOfflineSupport`) | Cache transported assets between sessions |
| Per-class `.serialize()` | All major classes (Camera/Light/Mesh/Material/Animation/...) | Build custom snapshot encoders |
| Observable tick hooks | `scene.onBeforeRenderObservable`, `scene.onAfterRenderObservable` | Drive a fixed-step network loop alongside the render loop |
| `Vector3.Lerp` / `Quaternion.Slerp` | `Maths/math.vector.ts` | Interpolate remote transforms each frame |
| Physics V2 raycast / state | `Physics/v2/*` | Server-authoritative collision queries |

This documentation set explains those primitives and the **patterns** you build on top of them. It does NOT recommend a specific library — that's a product/architecture decision. Common third-party choices: Colyseus, Geckos.io, Photon, raw WebSocket/WebRTC, or PartyKit.

## Reading order

1. **[serialization.md](serialization.md)** — `SceneSerializer.Serialize` / `SerializeMesh`, the `.babylon` JSON format, glTF round-trip
2. **[state-snapshot-and-deltas.md](state-snapshot-and-deltas.md)** — extracting deltas, applying remote updates to TransformNodes
3. **[tick-loop-and-fixed-step.md](tick-loop-and-fixed-step.md)** — fixed-tick simulation on top of Babylon's render loop
4. **[interpolation-and-extrapolation.md](interpolation-and-extrapolation.md)** — buffered interpolation, dead reckoning, snap thresholds
5. **[physics-and-networking.md](physics-and-networking.md)** — server-authoritative vs client-prediction, why Havok is not deterministic
6. **[asset-streaming.md](asset-streaming.md)** — progressive loading, AssetContainer staging, glTF `MSFT_lod`
7. **[offline-and-caching.md](offline-and-caching.md)** — `enableOfflineSupport`, the IndexedDB `Database` provider
8. **[webrtc-and-websocket-patterns.md](webrtc-and-websocket-patterns.md)** — where to wire transport receive into the scene tick
9. **[gotchas.md](gotchas.md)** — security, non-determinism, audio sync, picking lag

## Mental model

```
+----------------+         +-----------------+        +----------------+
| Your transport |  recv   |  Network tick   |  apply | Babylon scene  |
| (WS/WebRTC)    +-------->+ (fixed dt loop) +------->+ (TransformNodes|
| --- send ----  |         |   buffer/lerp   |        |  PhysicsBodies)|
+--------^-------+         +--------+--------+        +--------+-------+
         |                          |                          |
         |   snapshots/deltas       |   onBeforeRender         |
         +--------------------------+--------------------------+
```

Babylon's job: simulate + render. Your job: get bytes across the wire, decide what's authoritative, hand reconciled state to nodes/bodies inside `scene.onBeforeRenderObservable`.
