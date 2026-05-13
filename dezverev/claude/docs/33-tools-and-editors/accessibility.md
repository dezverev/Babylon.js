# Accessibility (HTML Twin)

## What it is

`@tools/accessibility` makes a Babylon scene reachable to screen readers and keyboard navigation. Because every Babylon scene renders into a single `<canvas>` (which a screen reader announces as a single "Image"), the package builds and maintains an invisible **HTML "twin" tree** alongside the canvas: one DOM element per accessible scene entity, parented to match the scene-graph hierarchy, labelled with the entity's accessibility description, and wired so that keyboard `tab` / `click` / `contextmenu` events on the twin re-dispatch into Babylon's action manager or GUI control. The twin is React-rendered and reactive — it subscribes to the appropriate scene / control observables and re-renders the right subtree whenever the source changes. The user-facing entry is one static method: `HTMLTwinRenderer.Render(scene, options?)`.

Engine-side counterpart: `IAccessibilityTag` (`packages/dev/core/src/IAccessibilityTag.ts:5`) is the metadata that lives on nodes and GUI controls (`description`, optional `eventHandler`, optional ARIA `role` / `aria`). See the related debug surfaces in [`../20-inspector-and-debug/README.md`](../20-inspector-and-debug/README.md) and the GUI overview in [`../13-gui/README.md`](../13-gui/README.md).

## Package metadata

`packages/tools/accessibility/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/accessibility` (UMD published as `babylonjs-accessibility`, served by babylonServer at `accessibility/babylon.accessibility.js`) |
| `description` | "This package is for increasing accessibility of 3D content. It contains HTML twin renderer that renders html twins of the scene objects for 3D content in DOM, thus the 3D content is compatible with screen readers and keyboard navigation." |
| `main` / `module` / `types` | `dist/index` |
| Workspace deps | `@dev/core`, `@dev/gui`, `@dev/loaders`, `react`, `react-dom`, `sass` (`package.json:24-33`) |

## Public API

`packages/tools/accessibility/src/index.ts:2` re-exports `./HtmlTwin/index.ts`, which exposes only the renderer module (`packages/tools/accessibility/src/HtmlTwin/index.ts:1`):

| Export | Source | Purpose |
|---|---|---|
| `HTMLTwinRenderer` | `src/HtmlTwin/htmlTwinRenderer.ts:22` | Single static `Render(scene, options?)` entry point. |
| `IHTMLTwinRendererOptions` | `src/HtmlTwin/htmlTwinRenderer.ts:9` | `{ addAllControls: boolean }` — when `true` (default), every GUI Control gets a twin regardless of whether it has an `accessibilityTag`. |

The internal twin types (`HTMLTwinItem`, `HTMLTwinNodeItem`, `HTMLTwinGUIItem`, `HTMLTwinItemAdapter`, `HTMLTwinSceneTree`, `HTMLTwinHostComponent`, `HTMLTwinAccessibilityItem`, `getAccessibleTexture`, `getDirectChildrenOf`, `isVisible`) are not exported from `index.ts` and are considered package-private.

### Entry point

`packages/tools/accessibility/src/HtmlTwin/htmlTwinRenderer.ts:28-35`

```ts
public static Render(scene: Scene, options?: IHTMLTwinRendererOptions) {
    const htmlTwinHost = React.createElement(HTMLTwinHostComponent, { scene, options });
    const root = createRoot(scene.getEngine().getRenderingCanvas() as HTMLCanvasElement);
    root.render(htmlTwinHost);
}
```

The React root is mounted into the rendering canvas itself. The host wraps the React tree in `<div id="accessibility-host">` (`htmlTwinHostComponent.tsx:27`).

## Class layout

| Class / function | File:line | Responsibility |
|---|---|---|
| `HTMLTwinRenderer.Render` | `src/HtmlTwin/htmlTwinRenderer.ts:28` | Mounts the React app onto the rendering canvas. |
| `HTMLTwinHostComponent` | `src/HtmlTwin/htmlTwinHostComponent.tsx:15` | Renders `<div id="accessibility-host">` and delegates to `HTMLTwinSceneTree`. Stores `options` (default `{ addAllControls: true }`, `htmlTwinHostComponent.tsx:20-22`). |
| `HTMLTwinSceneTree` | `src/HtmlTwin/htmlTwinSceneTree.tsx:32` | Top-level tree. Watches `scene.onNewMeshAddedObservable` and `scene.onNewTextureAddedObservable` to add new roots; surfaces every `AdvancedDynamicTexture._isFullscreen === true` as an extra root (`htmlTwinSceneTree.tsx:17-25, 54-66`). |
| `HTMLTwinItemAdapter` | `src/HtmlTwin/htmlTwinItemAdapter.tsx:29` | Per-entity React adapter. Instantiates a `HTMLTwinNodeItem` or `HTMLTwinGUIItem` depending on the entity type. Subscribes to `onEnabledStateChangedObservable`, `onDisposeObservable`, `onAccessibilityTagChangedObservable`, plus control-specific `onIsVisibleChangedObservable` / `onControlAddedObservable` / `onControlRemovedObservable` (`htmlTwinItemAdapter.tsx:46-104`). |
| `HTMLTwinAccessibilityItem` | `src/HtmlTwin/htmlTwinAccessibilityItem.tsx:9` | Emits a `<button>` if the item is actionable, a `<div>` otherwise. Spreads `entity.accessibilityTag?.aria` directly onto the element (`htmlTwinAccessibilityItem.tsx:20, 34`). |
| `HTMLTwinItem` | `src/HtmlTwin/htmlTwinItem.tsx:68` | Base. `getDescription(options) → accessibilityTag?.description ?? ""` (`htmlTwinItem.tsx:95-97`). |
| `HTMLTwinNodeItem` | `src/HtmlTwin/htmlTwinNodeItem.ts:12` | Specialisation for `Node` entities. Maps Babylon picking triggers to actionability (`htmlTwinNodeItem.ts:30-36`); draws an edge highlight on focus by calling `mesh.enableEdgesRendering(0.999)` with a blue color (`htmlTwinNodeItem.ts:64-69`). |
| `HTMLTwinGUIItem` | `src/HtmlTwin/htmlTwinGUIItem.ts` | Specialisation for GUI `Control` entities. Picking-trigger equivalent for controls is `onPointerClickObservable`. |
| `getAccessibleTexture(item)` | `src/HtmlTwin/htmlTwinItem.tsx:22-33` | Returns an `AdvancedDynamicTexture` mounted on a `StandardMaterial`'s `emissive` or `diffuse` slot — that's how GUI-on-mesh becomes accessible. |
| `getDirectChildrenOf(item)` | `src/HtmlTwin/htmlTwinItem.tsx:41-48` | Walks `Node.getDescendants(true)` for nodes, or `Container.children` for GUI (skipping `Button` because its label is the leaf). |
| `isVisible(item)` | `src/HtmlTwin/htmlTwinItem.tsx:56-63` | `node.isEnabled()` or `control.isEnabled && control.isVisible`. |
| `IAccessibilityTag` | `packages/dev/core/src/IAccessibilityTag.ts:5` | Engine-side per-node accessibility metadata. |

## Render flow

1. `HTMLTwinRenderer.Render(scene)` mounts `HTMLTwinHostComponent` into the canvas.
2. `HTMLTwinSceneTree` emits a `<HTMLTwinItemAdapter />` for each `scene.rootNodes[i]`, plus one per fullscreen ADT (`htmlTwinSceneTree.tsx:42-50`).
3. Each adapter constructs either an `HTMLTwinNodeItem` or `HTMLTwinGUIItem`, queries `getDescription(options)`, walks `getDirectChildrenOf`, and recursively emits child adapters.
4. `HTMLTwinAccessibilityItem` is only emitted when **either** a non-empty description exists **or** the subtree has children (`htmlTwinItemAdapter.tsx:112-117`). This avoids creating empty wrappers for non-accessible nodes that happen to be parents of accessible ones — the children still render but the parent is transparent.
5. Mesh-with-GUI is handled in two layers: the mesh's own twin (with its own description) is rendered, and `getAccessibleTexture` looks at the material; if it carries an ADT, the ADT's `rootContainer` is rendered as a sibling (`htmlTwinItemAdapter.tsx:108-111`).

## Automatic update triggers

Per the README (`packages/tools/accessibility/README.md:62-68`):

- A `Node` is added/removed in the scene
- A `Node`'s enabled status changes
- A `Control` is added/removed from a `Container`
- A `Control`'s `isVisible` changes
- A `Node` or `Control` has its `accessibilityTag` assigned or re-assigned

These map to the observables wired in `htmlTwinItemAdapter.tsx:46-104` and `htmlTwinSceneTree.tsx:53-71`.

## Interaction mapping

`HTMLTwinNodeItem.isActionable` (`packages/tools/accessibility/src/HtmlTwin/htmlTwinNodeItem.ts:25-39`):

- Becomes `true` if `accessibilityTag.eventHandler.click` or `.contextmenu` is defined.
- Otherwise, becomes `true` if `node._getActionManagerForTrigger()?.hasPickTriggers === true`. The triggers honoured by Babylon's action manager and surfaced as actionable here are `ACTION_OnPickTrigger`, `ACTION_OnLeftPickTrigger`, `ACTION_OnRightPickTrigger` (per the README).

`HTMLTwinAccessibilityItem` translates DOM events back to Babylon by calling `a11yItem.triggerEvent(eventName)` (`htmlTwinAccessibilityItem.tsx:16-19, 30-33`). Both `onClick` and `onContextMenu` are wired by default.

For GUI controls, `HTMLTwinGUIItem.isActionable` checks whether `onPointerClickObservable.hasObservers()` is true; clicks on the twin re-dispatch through that observable.

`focus()` highlights the corresponding entity. For mesh nodes the default is `mesh.enableEdgesRendering(0.999); mesh.edgesWidth = 5; mesh.edgesColor = new Color4(0.25, 0.5, 1, 1)` (`htmlTwinNodeItem.ts:64-69`). Users can override `focus`, `blur`, `click`, `contextmenu` by populating `accessibilityTag.eventHandler` (`htmlTwinNodeItem.ts:31-32, 58-61, 77-80`).

## ARIA mapping

`IAccessibilityTag.role` and `IAccessibilityTag.aria` (`packages/dev/core/src/IAccessibilityTag.ts:22-23`) are typed against curated lists of legal ARIA roles (`packages/dev/core/src/IAccessibilityTag.ts:27-83`) and attributes (`:86-132`). At render time they're spread directly onto the produced `<button>` / `<div>` (`htmlTwinAccessibilityItem.tsx:20, 34`). The renderer does **not** validate ARIA consistency — the README explicitly defers responsibility to the developer (`packages/tools/accessibility/README.md:88-89`).

## Babylon GUI default behaviour

By default every `Control` is considered "important" enough to get a twin (because `options.addAllControls` defaults to `true`, `htmlTwinHostComponent.tsx:20-23`). Plain `Node` types only show up if they carry an `accessibilityTag`. Passing `{ addAllControls: false }` to `Render` restricts GUI twins to controls that explicitly have an `accessibilityTag.description`.

## Minimal usage

From the README (`packages/tools/accessibility/README.md:22-38`):

```js
const egg = BABYLON.MeshBuilder.CreateSphere("Egg", { diameterX: 0.62, diameterY: 0.8, diameterZ: 0.6 }, scene);
egg.accessibilityTag = { description: "An easter egg" };
// ...
ACCESSIBILITY.HTMLTwinRenderer.Render(scene);
```

This creates `<div id="accessibility-host">` immediately inside the rendering canvas's DOM tree, with one twin per accessible entity.
