# WebRTC & WebSocket integration patterns

Babylon doesn't ship transport code. You bring your own WebRTC, WebSocket, or library wrapper (Colyseus, Geckos.io, Photon, PartyKit, …). This page is about *where* in the Babylon lifecycle you hook send/receive so it stays responsive and predictable.

## WebSocket: simplest baseline

```ts
const ws = new WebSocket("wss://game.example.com/match/42");
ws.binaryType = "arraybuffer";

ws.onopen = () => sendJoin();
ws.onmessage = (ev) => enqueueIncoming(ev.data);   // do NOT apply here directly
ws.onerror = (e) => console.error("ws err", e);
ws.onclose = () => scheduleReconnect();

// Drained in the render tick:
const incoming: ArrayBuffer[] = [];
function enqueueIncoming(data: ArrayBuffer) { incoming.push(data); }

scene.onBeforeRenderObservable.add(() => {
    while (incoming.length) applySnapshot(decode(incoming.shift()!));
    drainOutgoing();
});
```

Why queue rather than apply in `onmessage`? Because `onmessage` may fire mid-frame. Applying state directly causes a transform read in one place and a write in another — order-of-events bugs. Always reconcile in `onBeforeRenderObservable` so the application order is deterministic.

## WebRTC DataChannel: low-latency, peer-to-peer

```ts
const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });

// Two channels — one reliable, one unreliable:
const stateCh   = pc.createDataChannel("state",   { ordered: false, maxRetransmits: 0 });  // UDP-like
const eventsCh  = pc.createDataChannel("events",  { ordered: true });                       // TCP-like

stateCh.binaryType = "arraybuffer";
stateCh.onmessage = ev => enqueueState(ev.data);
eventsCh.onmessage = ev => enqueueEvent(JSON.parse(ev.data));

// Signaling (offer/answer) happens over your WebSocket/HTTP first
```

Channel guidance:

| Data type | Channel config |
|---|---|
| Per-tick transform snapshots | `ordered: false, maxRetransmits: 0` — newest beats lost |
| Damage events, item pickups, chat | `ordered: true` (default reliable) |
| Voice (if applicable) | Use a `MediaStream` track on the same RTCPeerConnection, not a DataChannel |

## Wiring transport into the tick

The repeatable pattern:

```ts
// One slot per peer/server; arrays for unordered channels
const incomingState:  ArrayBuffer[] = [];
const incomingEvents: any[]        = [];
const outgoingInputs: InputFrame[] = [];

// receive paths just enqueue
ws.onmessage = ev => incomingEvents.push(JSON.parse(ev.data as string));
stateCh.onmessage = ev => incomingState.push(ev.data);

scene.onBeforeRenderObservable.add(() => {
    // 1. Drain events (rare, important)
    while (incomingEvents.length) {
        const e = incomingEvents.shift()!;
        handleGameplayEvent(e);
    }

    // 2. Drain state (frequent, may discard older)
    if (incomingState.length) {
        const newest = incomingState.pop()!;
        incomingState.length = 0;     // drop stale frames for unreliable channel
        applySnapshot(decode(newest));
    }

    // 3. Build & flush local input
    const input = sampleLocalInput();
    outgoingInputs.push(input);
    flushOutgoing();
});

function flushOutgoing() {
    if (outgoingInputs.length === 0) return;
    const packet = encodeInputs(outgoingInputs);
    outgoingInputs.length = 0;
    if (stateCh.readyState === "open") stateCh.send(packet);
    else if (ws.readyState === WebSocket.OPEN) ws.send(packet);
}
```

For unreliable channels, dropping all but the newest state packet is the right move — older packets are obsolete the instant a newer one arrives.

## Reconnect strategy

Disconnects are normal on mobile. Don't tear down the scene; show a non-blocking overlay and reconnect in the background:

```ts
let reconnectAttempt = 0;
function scheduleReconnect() {
    const delay = Math.min(30_000, 1000 * 2 ** reconnectAttempt++);
    setTimeout(() => connect(), delay);
}

function connect() {
    const ws = new WebSocket(URL);
    ws.onopen = () => {
        reconnectAttempt = 0;
        ws.send(JSON.stringify({ type: "rejoin", lastTick: networkTick }));
    };
    // server replies with a full snapshot to resync
}
```

Use the offline cache (`enableOfflineSupport`) so the rejoin doesn't redownload assets.

## Voice over WebRTC + Babylon spatial audio

You can pipe a remote `MediaStreamTrack` from WebRTC into Babylon's AudioV2 spatial graph so each player's voice attenuates with distance:

```ts
import { CreateSoundAsync } from "@babylonjs/core/AudioV2";

pc.ontrack = async (ev) => {
    const stream = ev.streams[0];
    const sound = await CreateSoundAsync("voice", stream, {
        spatialEnabled: true,
        spatialDistanceModel: "inverse",
        spatialMaxDistance: 25,
    });
    sound.spatial.attach(playerMeshForTrack(ev.track.id));
    sound.play();
};
```

See `11-audio/audio-v2-spatial.md`.

## A note on Colyseus / Geckos / Photon

If you use a framework, all of the above still applies — you just substitute its room/state schema for your hand-rolled snapshot. The interpolation, fixed-tick, and onBeforeRender wiring stays the same.

```ts
// Colyseus example skeleton:
room.onStateChange((state) => incomingState.push(state));
scene.onBeforeRenderObservable.add(() => {
    if (!latestState) return;
    for (const [id, p] of latestState.players) {
        const node = scene.getTransformNodeById(id);
        if (node) interpToward(node, p);
    }
});
```

## Don't do these

- **Apply remote transforms inside `onmessage`.** It races with the render path; use the queue + onBeforeRender pattern.
- **Send the result of `SceneSerializer.Serialize` per tick.** Way too big. Use a custom delta encoder.
- **Trust client transforms in PvP.** Always validate server-side.
- **Open a fresh WebSocket per request.** Open once, multiplex with message types.
