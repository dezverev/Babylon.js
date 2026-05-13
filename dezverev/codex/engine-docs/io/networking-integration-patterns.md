# Networking Integration Patterns

## Table of Contents

1. [What Babylon.js Does and Does Not Provide](#what-babylonjs-does-and-does-not-provide)
2. [Network-Adjacent Engine APIs](#network-adjacent-engine-apis)
3. [HTTP Asset Loading](#http-asset-loading)
4. [Streaming and Late-Bound Assets](#streaming-and-late-bound-assets)
5. [Multiplayer State Architecture](#multiplayer-state-architecture)
6. [Replication Targets](#replication-targets)
7. [Interpolation and Prediction](#interpolation-and-prediction)
8. [Authority, Security, and Determinism](#authority-security-and-determinism)
9. [XR and Collaboration](#xr-and-collaboration)
10. [Source Paths](#source-paths)

## What Babylon.js Does and Does Not Provide

Babylon.js is a rendering and runtime engine. It does not include a full multiplayer networking stack, authoritative server, rollback system, lobby service, matchmaking layer, entity replication protocol, or WebRTC signaling implementation.

It does provide the runtime objects and loading hooks that a networking layer needs:

- Scene graph objects to replicate.
- Transform, animation, skeleton, particle, material, and physics APIs.
- File and HTTP request hooks.
- Asset loading and container APIs.
- Observables and per-frame callbacks.
- Pointer, gamepad, keyboard, XR controller, and GUI input events.

The practical model is: application/networking code owns transport and protocol; Babylon owns local presentation, simulation helpers, asset loading, and input capture.

## Network-Adjacent Engine APIs

The source areas most relevant to networked applications are:

- `packages/dev/core/src/Misc/webRequest.ts` for HTTP request customization.
- `packages/dev/core/src/Misc/fileTools.ts` for generic file loading.
- `packages/dev/core/src/Loading/sceneLoader.ts` for format/plugin loading.
- `packages/dev/core/src/Misc/assetsManager.ts` for loading batches.
- `packages/dev/core/src/assetContainer.ts` for detached content.
- `packages/dev/core/src/Misc/observable.ts` for event fan-out.
- `packages/dev/core/src/scene.ts` for per-frame callbacks and active request tracking.
- `packages/dev/core/src/Meshes/transformNode.ts` and `packages/dev/core/src/Meshes/abstractMesh.ts` for replicated transform targets.

## HTTP Asset Loading

For HTTP-backed assets, Babylon's request path can be customized globally through `WebRequest`:

- `CustomRequestHeaders` adds headers such as authorization tokens.
- `CustomRequestModifiers` can rewrite URLs or set request headers.
- `FetchAsync` applies the same customizations when fetch is available.

This is useful for:

- Signed CDN URLs.
- Tenant-specific asset routing.
- Authenticated asset services.
- Per-environment URL rewriting.

Be careful with global mutation. A request modifier applies broadly, and Babylon intentionally skips modification for Babylon CDN URLs by default. If an app needs per-system policy, wrap asset requests behind an application loader rather than scattering global header changes through gameplay code.

## Streaming and Late-Bound Assets

Large worlds and networked sessions should avoid loading every asset directly into the live scene. Prefer detached loading:

1. Use `SceneLoader.LoadAssetContainerAsync` or equivalent container flow.
2. Validate metadata and map source names to stable gameplay IDs.
3. Add assets to the scene only after dependencies are ready.
4. Keep a registry from network entity ID to Babylon object references.
5. Remove or dispose assets when the server says the entity or level chunk is gone.

This is safer than calling `Append` directly for streamed content because the application gets a checkpoint between "bytes parsed" and "objects visible."

For media, see `packages/dev/core/src/AudioV2/webAudio/webAudioStreamingSound.ts`. Streaming audio uses browser-native media loading while still applying `WebRequest` URL customizations where possible.

## Multiplayer State Architecture

A typical Babylon multiplayer app separates state into four layers:

1. Transport: WebSocket, WebTransport, WebRTC data channel, or HTTP polling.
2. Protocol: snapshots, commands, deltas, reliable events, and schema versioning.
3. Simulation model: authoritative state, predicted local state, interpolation buffers.
4. Babylon presentation: meshes, materials, particles, animation groups, audio, GUI, and XR controllers.

Do not use the scene graph as the network protocol. Scene objects have runtime-only fields, circular references, local caches, and browser-specific resources. Send compact application state, then apply it to Babylon objects.

Example replication targets:

- Entity transform: position, rotation, scale, parent ID, visibility.
- Animation: clip or animation group ID, time, speed ratio, blend state.
- Appearance: material ID, texture variant, tint, morph target weights.
- Physics: authoritative pose, velocity, sleep state, collision event IDs.
- Effects: particle effect ID, emitter transform, start/stop timestamp, seed if deterministic.

## Replication Targets

### Transform Nodes and Meshes

`TransformNode` is often the cleanest replication target because it owns transform hierarchy without requiring geometry. Meshes, lights, cameras, particle emitters, and audio nodes can be attached beneath replicated transform roots.

Use stable IDs in application metadata. Avoid using Babylon's generated `uniqueId` as a network ID because it is runtime-local.

### Materials

Replicate material identity and small parameters, not entire material objects. For example, send `materialId: "enemy-armored"` and `emissiveIntensity: 0.6`, then resolve locally to a cached `Material`.

### Particles and Effects

Effects are best represented by commands:

- `spawnEffect(effectId, position, timestamp)`
- `stopEffect(instanceId, timestamp)`
- `setEmitter(entityId)`

This keeps bandwidth bounded and avoids trying to replicate every particle.

### Animation

Send animation group names, clip IDs, normalized time, and speed. Use local blending and interpolation to hide network jitter.

## Interpolation and Prediction

Babylon provides a render loop and math types; the networking layer supplies the buffer policy.

Recommended client-side pattern:

1. Receive authoritative snapshots into a time-ordered buffer.
2. Render remote entities slightly behind server time.
3. Interpolate transforms between two snapshots.
4. Extrapolate only for short gaps.
5. Smooth corrections rather than snapping visible meshes.

For local player movement:

1. Read input through Babylon input APIs.
2. Send input commands to the server with sequence numbers.
3. Predict locally for responsiveness.
4. Reconcile when authoritative state arrives.
5. Re-apply unacknowledged commands.

Physics integration needs special care. If the server is authoritative, the client-side physics body should often be presentation-only for remote entities. Let server state win.

## Authority, Security, and Determinism

Never trust a browser client for authoritative game state. Babylon runs in an environment users can inspect and modify.

Use server authority for:

- Damage, scoring, inventory, and economy.
- Physics interactions that matter to fairness.
- Object creation/destruction.
- Permissions and ownership.
- Random outcomes.

Use clients for:

- Input collection.
- Prediction.
- Local visual effects.
- Camera and UI state.
- Non-authoritative cosmetic state.

If determinism matters, isolate deterministic simulation code from Babylon presentation. Rendering frame rate, browser timers, GPU behavior, asset loading time, and floating-point differences are not a stable distributed simulation contract.

## XR and Collaboration

WebXR adds extra state to replicate:

- Head pose.
- Hand/controller poses.
- Pointer rays.
- Teleport targets.
- Anchor IDs or shared-world mapping IDs.

Babylon exposes XR sessions, controllers, features, and cameras under `packages/dev/core/src/XR`. It does not solve shared spatial anchors across users; the app still needs a platform service or protocol that maps real-world anchors to shared IDs.

For collaborative XR, separate:

- Local XR input and camera state.
- Shared room/session state.
- Avatar rig state derived from head and hand poses.
- Environment anchors or colocated coordinate alignment.

## Source Paths

- `packages/dev/core/src/Misc/webRequest.ts`
- `packages/dev/core/src/Misc/fileTools.ts`
- `packages/dev/core/src/Misc/fileRequest.ts`
- `packages/dev/core/src/Loading/sceneLoader.ts`
- `packages/dev/core/src/Misc/assetsManager.ts`
- `packages/dev/core/src/assetContainer.ts`
- `packages/dev/core/src/Misc/observable.ts`
- `packages/dev/core/src/scene.ts`
- `packages/dev/core/src/Meshes/transformNode.ts`
- `packages/dev/core/src/Meshes/abstractMesh.ts`
- `packages/dev/core/src/XR`
- `packages/dev/core/src/AudioV2/webAudio/webAudioStreamingSound.ts`
