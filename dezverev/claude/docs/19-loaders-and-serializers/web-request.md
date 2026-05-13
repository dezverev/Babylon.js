# WebRequest — HTTP customization

`packages/dev/core/src/Misc/webRequest.ts`
`packages/dev/core/src/Misc/webRequest.fetch.ts`
`packages/dev/core/src/Misc/fileTools.ts`
`packages/dev/core/src/Misc/fileRequest.ts`

All Babylon asset loading routes through `WebRequest`. It wraps `XMLHttpRequest` (with a fetch fallback) and provides three global hooks for app-level customization: headers, URL modifiers, and a Babylon-CDN bypass flag.

## Static configuration

```ts
class WebRequest {
    public static CustomRequestHeaders: { [key: string]: string } = {};           // webRequest.ts:29
    public static CustomRequestModifiers: Array<(request: XMLHttpRequest, url: string) => string | void> = [];  // webRequest.ts:34
    public static SkipRequestModificationForBabylonCDN: boolean = true;           // webRequest.ts:39

    public static IsCustomRequestAvailable(): boolean;                            // webRequest.ts:46
    public static IsBabylonCDN(url: string): boolean;                             // webRequest.ts:56

    public static FetchAsync(url: string, init?: RequestInit): Promise<Response>;
}
```

## Adding authentication headers

For asset CDNs behind an auth gateway:

```ts
import { WebRequest } from "@babylonjs/core/Misc/webRequest";

WebRequest.CustomRequestHeaders["Authorization"] = `Bearer ${myToken}`;
WebRequest.CustomRequestHeaders["X-Tenant-Id"] = currentTenantId;
```

These headers are added to **every** Babylon-initiated request — texture fetches, glTF binary chunks, `.babylon` JSON, environment maps, decoder WASM, etc.

Babylon's CDN URLs (`cdn.babylonjs.com`, `preview.babylonjs.com`) are skipped by default to avoid leaking auth tokens to public Babylon infrastructure (see `webRequest.ts:56`):

```ts
public static IsBabylonCDN(url: string): boolean {
    return WebRequest.SkipRequestModificationForBabylonCDN &&
           (url.includes("preview.babylonjs.com") || url.includes("cdn.babylonjs.com"));
}
```

If your app *needs* headers on every request including Babylon CDN ones (rare):

```ts
WebRequest.SkipRequestModificationForBabylonCDN = false;
```

## URL modifiers

Rewrite URLs before the request fires:

```ts
WebRequest.CustomRequestModifiers.push((request, url) => {
    // Add cache-busting query parameter
    return `${url}${url.includes("?") ? "&" : "?"}v=${appVersion}`;
});

WebRequest.CustomRequestModifiers.push((request, url) => {
    // Sign URL for AWS-style temporary auth
    return signWithCredentials(url, credentials);
});

WebRequest.CustomRequestModifiers.push((request, url) => {
    // Mutate the request object directly (set responseType, timeouts, etc.)
    request.timeout = 30_000;
    // No return = keep original URL
});
```

Each modifier returns the (possibly rewritten) URL. Returning `undefined` keeps the previous URL. Modifiers run in registration order.

Return-value semantics matter: modifiers form a pipeline. The string returned by modifier N becomes the URL input to modifier N+1. Don't return `null` — use `void` to keep the URL unchanged.

## FetchAsync

For one-off fetches that should still go through the customization layer:

```ts
const response = await WebRequest.FetchAsync("/api/assets/list", {
    method: "GET",
    credentials: "include",
});
const data = await response.json();
```

`FetchAsync` uses the browser's `fetch()` API directly and applies `CustomRequestHeaders` + `CustomRequestModifiers`. Use for your own non-asset HTTP calls when you want consistent header/modifier behavior.

The fetch path is enabled when the global has `fetch` (always true in browsers; not in older Node test runners — use a polyfill).

## Cleanup at engine teardown

`CustomRequestHeaders` is a **global static** that persists across engines and scenes. After your app shuts down (single-page app navigation, hot reload during dev), clear them or they leak into the next session:

```ts
function teardownNetworkConfig() {
    delete WebRequest.CustomRequestHeaders["Authorization"];
    delete WebRequest.CustomRequestHeaders["X-Tenant-Id"];
    WebRequest.CustomRequestModifiers.length = 0;
    WebRequest.SkipRequestModificationForBabylonCDN = true;
}
```

## Request tracking

Both `AbstractEngine` and `Scene` keep internal `_activeRequests` lists. When the engine or scene disposes, pending requests are aborted automatically. This matters for SPA navigation and React/Vue component unmount.

`FileTools.LoadFile` (and `FileTools.LoadImage`, `FileTools.LoadFileWithProgress`) push their `WebRequest` into the tracking list and remove on completion/abort.

If you bypass `WebRequest` (raw `fetch()` calls), your requests are NOT tracked and won't abort with the scene — clean up yourself with `AbortController`.

## Common pitfalls

- **Headers leak to public CDNs.** Verify `SkipRequestModificationForBabylonCDN` semantics if your app uses Babylon's CDN-hosted decoders or models — auth tokens shouldn't leave your domain.
- **Mutating request inside modifier doesn't change URL.** If you set `request.url = "..."`, browsers ignore it once `open()` is called. Return the new URL string instead.
- **Modifier order matters.** Signing must happen *after* cache-busting params are added; otherwise the signature won't match the actual URL.
- **CORS headers go on the server, not here.** `CustomRequestHeaders` adds request headers; response CORS headers (Access-Control-Allow-Origin etc.) are server-side.
- **Service Workers see your modified URLs.** If you also have a Service Worker intercepting, ensure your modifiers don't break SW route matching.

## Side-stepping for special protocols

`blob:` and `data:` URLs bypass HTTP entirely. Headers and modifiers don't fire for them. If you build asset URLs from `URL.createObjectURL(blob)`, the customization layer is inert.

For very-large self-hosted assets behind auth where you'd prefer to pre-fetch with `fetch()` and pass a blob URL into Babylon, that's a valid pattern:

```ts
const res = await fetch("/cdn/models/big.glb", { headers: { Authorization: `Bearer ${token}` } });
const blob = await res.blob();
const url = URL.createObjectURL(blob);
const result = await SceneLoader.ImportMeshAsync("", "", url, scene, undefined, ".glb");
URL.revokeObjectURL(url);
```

This is the recommended pattern for very-large assets — gives you full HTTP control (Range requests, retry logic, custom progress) while still using Babylon's parser.
