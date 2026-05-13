# Reflector

## What it is

`@tools/reflector` is a tiny Node WebSocket relay that pairs exactly two clients and forwards messages between them. It's the server half of a debug protocol: one client is a Babylon scene running inside an application (the "source"), the other is the sandbox running in reflector mode (the "viewer"). The source serialises its scene with `SceneSerializer.SerializeAsync(...)` and pushes it over the WebSocket; the relay forwards the payload verbatim to the viewer, which loads it with `SceneLoader.LoadAsync` from a `data:` URL and renders it locally. There is no protocol versioning, no acknowledgement frames, and no scene-graph diffing — every update is a full re-serialise. This makes the tool useful for poking at remote scenes from the inspector (see [`../20-inspector-and-debug/README.md`](../20-inspector-and-debug/README.md)) but not for high-frequency state mirroring.

## Package metadata

`packages/tools/reflector/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/reflector` |
| `type` | `module` (ESM Node) |
| `main` | `index.js` |
| `scripts.start` | `node ./dist/index.js` (port `1234` default) |
| `scripts.start:ssl` | `node ./dist/index.js --ssl` (uses `./cert/cert.pem` + `./cert/key.pem`) |
| Dependencies | `ws ^8.5.0`; optional `bufferutil`, `utf-8-validate` |

The entire server is one ~80-line file: `packages/tools/reflector/src/index.ts:1`.

## Wire protocol

There is no formal schema — the protocol is whatever the engine-side `Reflector` (in `core`) and the sandbox-side reflector zone agree on. From reading both ends:

| Frame | Sender | Format | Handled by |
|---|---|---|---|
| `$$connected` | server → both clients | broadcast when the second client joins | engine `Reflector._handleServerMessage` (`packages/dev/core/src/Misc/reflector.ts:52-62`); sandbox ignores it (`packages/tools/sandbox/src/components/reflectorZone.tsx:47-49`) |
| `$$disconnected` | server → remaining clients | broadcast when either side disconnects | logged on both ends; nothing structural happens |
| `load\|{sceneJson}` | source → server → viewer | pipe-separated command + stringified `SceneSerializer` output | viewer's `_handleClientMessage` calls `SceneLoader.LoadAsync("", "data:" + payload, engine)` (`packages/tools/sandbox/src/components/reflectorZone.tsx:55-75`) |

The `$$` prefix is the only thing distinguishing server-originated frames from peer-originated frames; it's a literal in both implementations (`packages/tools/reflector/src/index.ts:71`, `packages/dev/core/src/Misc/reflector.ts:10`).

## Server behaviour

`packages/tools/reflector/src/index.ts:12-79`

| Behaviour | Code |
|---|---|
| Listens on `process.env.npm_config_port` or default `1234` (`src/index.ts:77`). Plain `ws://` by default; `wss://` if `--ssl` is passed or `process.env.reflector_ssl` is set (`src/index.ts:78-79`). | |
| Assigns each new client an incrementing `_id` (`src/index.ts:13, 29`). | |
| When exactly two clients are connected, links them as each other's `_other` and broadcasts `$$connected` (`src/index.ts:58-65`). | |
| Each incoming message is forwarded verbatim to the paired client. If a peer isn't connected yet, the sender is closed with code `4001` and reason `"received message without two clients connected"` (`src/index.ts:34-44`). | |
| On a `close` event, the other client's `_other` is cleared and `$$disconnected` is broadcast (`src/index.ts:46-54`). | |

The server is intentionally trivial — it does not buffer, transform, or filter. A third connection attempt is accepted (the `WebSocketServer` does not enforce a limit) but it cannot send anything because `_other` is never assigned and the very first message will trigger the `4001` close.

## Engine-side `Reflector` (the source)

`packages/dev/core/src/Misc/reflector.ts:9-67`

```ts
new Reflector(scene, hostname, port);
```

- Opens `new WebSocket("ws://<hostname>:<port>")` and listens for messages (`reflector.ts:24-25`).
- On every `$$connected`, awaits `SceneSerializer.SerializeAsync(scene)` and posts `"load|" + JSON.stringify(serialized)` (`reflector.ts:54-59`). There is no observer wiring back to `scene.onAfterRenderObservable` — the scene is only sent **once per connection**.
- `close()` shuts the socket (`reflector.ts:48-50`).
- `_handleClientMessage` is a no-op (`reflector.ts:64-66`), so messages flowing back from the viewer are ignored.

## Sandbox-side reflector zone (the viewer)

`packages/tools/sandbox/src/components/reflectorZone.tsx:11-130`

- The sandbox enters reflector mode through QSPs on the sandbox URL (`packages/tools/sandbox/src/sandbox.tsx:276-380`). `GlobalState.reflector` carries `{ hostname, port }` and is populated from the URL parser.
- `ReflectorZone.componentDidMount` constructs a regular `Engine` on the sandbox canvas and a `Reflector` (`reflectorZone.tsx:109-119`). This `Reflector` is the sandbox-local copy — it duplicates much of `core/Misc/reflector.ts` but its `_handleClientMessage` actually loads scenes:

```ts
case "load": {
    SceneLoader.LoadAsync("", `data:${payload}`, this._engine).then((scene) => {
        scene.activeCamera?.attachControl();
        this._engine.runRenderLoop(() => scene.render());
        this._globalState.onSceneLoaded.notifyObservers({ scene, filename: "Reflector scene" });
        this._globalState.showDebugLayer();
    });
    break;
}
```

(`reflectorZone.tsx:58-74`)

- After load the sandbox forces the debug layer (Inspector) open via `showDebugLayer()` — so the reflector flow doubles as "open this remote scene in the inspector".

## Topology summary

```
+----------------------+        ws://host:1234          +------------------------------------+
| App scene + engine   | <----------------------------> | @tools/reflector (relay)           |
| core Reflector       |   "load|{serialized scene}"    | pairs first 2 clients              |
| reflector.ts:9       |                                | broadcasts $$connected /             |
+----------------------+                                | $$disconnected (index.ts:67-73)    |
                                                        +-------------------+----------------+
                                                                            |
                                                                            v
                                                        +------------------------------------+
                                                        | Sandbox (reflector mode)           |
                                                        | reflectorZone.tsx                  |
                                                        | SceneLoader.LoadAsync data: URL    |
                                                        +------------------------------------+
```

## Running it

From the package directory (or via `npm -w @tools/reflector run start`):

```
node ./dist/index.js                 # ws://0.0.0.0:1234
node ./dist/index.js --ssl           # wss://0.0.0.0:1234, needs ./cert/{cert,key}.pem
PORT=4000 node ./dist/index.js       # not respected — use npm_config_port instead
npm --port=4000 -w @tools/reflector run start    # respected (npm_config_port)
```

(`src/index.ts:77-79`.)
