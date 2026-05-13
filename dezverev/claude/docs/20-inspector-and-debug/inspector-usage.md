# Inspector usage (Inspector v2)

## Primary entry point

```ts
// packages/dev/inspector-v2/src/inspector.tsx:133
export function ShowInspector(
    scene: Scene,
    options?: Partial<InspectorOptions>
): InspectorToken;
```

Inspector v2 is a `ModularTool`. `ShowInspector`:

1. Creates a container `<div id="babylon-inspector-container">` and inserts it
   above the rendering canvas (or into `options.containerElement`).
2. Starts the `Inspectable` bridge for the scene
   (`packages/dev/inspector-v2/src/inspectable.ts:74`).
3. Calls `MakeModularTool` with a large bundle of default
   `serviceDefinitions` (Scene Explorer, Properties, Debug, Statistics, Tools,
   Settings, Gizmos, etc.).
4. Returns an `InspectorToken` whose `dispose()` tears everything down.

### `InspectorOptions`

```ts
// packages/dev/inspector-v2/src/inspector.tsx:81
type InspectorOptions = Omit<ModularToolOptions, "namespace" | "toolbarMode"> & {
    autoResizeEngine?: boolean;          // default: true
    layoutMode?: "inline" | "overlay";   // default: "overlay"
};
```

Inherited from `ModularToolOptions`:

- `containerElement?: HTMLElement` - explicit DOM host (else the rendering
  canvas' parent is used).
- `serviceDefinitions?: WeaklyTypedServiceDefinition[]` - extra services to
  register alongside the defaults.
- `extensionFeeds?` - extension marketplace feeds.
- `sidePaneRemapper?: (sidePane) => SidePaneDefinition | null` - filter / move
  panes.
- `leftPaneDefaultCollapsed?`, `rightPaneDefaultCollapsed?: boolean`.
- `themeMode?`, `showThemeSelector?`.

### Layout modes

- `"overlay"` (default) - the inspector is an absolutely positioned layer with
  `pointer-events: none` on the container; only the side panes / toolbar capture
  input. The canvas keeps full pixel area underneath.
- `"inline"` - the inspector re-parents the existing children of the parent
  element into a `Canvas Injector` central-content region between the side panes.
  See `packages/dev/inspector-v2/src/inspector.tsx:260-295`.

### `InspectorToken`

```ts
// packages/dev/inspector-v2/src/inspector.tsx:100
type InspectorToken = {
    dispose(): Promise<void>;
    readonly isDisposed: boolean;
    readonly onDisposed: IReadonlyObservable<void>;
};
```

`dispose` is asynchronous because React unmount and the `ServiceContainer`
teardown both run async cleanup. `ShowInspector` and `dispose` serialize
through a single `AsyncLock` (`packages/dev/inspector-v2/src/inspector.tsx:125`)
so back-to-back show/hide calls do the right thing.

## Convenience APIs

### Through `scene.debugLayer`

After `import "@babylonjs/inspector"` runs `AttachDebugLayer()`:

```ts
// packages/dev/core/src/Debug/debugLayer.ts:450
await scene.debugLayer.show(config?: IInspectorOptions);
// packages/dev/core/src/Debug/debugLayer.ts:400
scene.debugLayer.hide();
// packages/dev/core/src/Debug/debugLayer.ts:393
scene.debugLayer.isVisible(); // boolean

scene.debugLayer.select(entity, lineContainerTitles?); // open property pane on a node
scene.debugLayer.onPropertyChangedObservable;
scene.debugLayer.onSelectionChangedObservable;
```

`DebugLayerEx.show` lazy-imports the inspector module if no `inspectorURL` is
provided (`packages/dev/inspector-v2/src/legacy/debugLayer.ts:11`).

### Legacy class wrapper

```ts
import { Inspector } from "@babylonjs/inspector";
// packages/dev/inspector-v2/src/legacy/inspector.tsx:298
Inspector.Show(scene, {
    embedMode: true,
    handleResize: true,
    overlay: false,
    globalRoot: document.getElementById("inspector-root"),
    additionalNodes: [...],
    explorerExtensibility: [...],
    contextMenu: { node: [...] },
    initialTab: DebugLayerTab.Statistics,
    gizmoCamera: scene.activeCamera,
});
Inspector.Hide();
Inspector.IsVisible; // getter
Inspector.PopupEmbed();
Inspector.PopupSceneExplorer();
Inspector.PopupInspector();
Inspector.OnSelectionChangeObservable.add(entity => /*...*/);
Inspector.OnPropertyChangedObservable.add(({ object, property, value }) => /*...*/);
```

Notable v1 -> v2 option mapping (`ConvertOptions`, `packages/dev/inspector-v2/src/legacy/inspector.tsx:32`):

- `overlay: false` -> `layoutMode: "inline"`; `overlay: true` -> `"overlay"`.
- `handleResize` -> `autoResizeEngine`.
- `globalRoot` -> `containerElement`.
- `showExplorer: false` strips the Scene Explorer pane via `sidePaneRemapper`.
- `showInspector: false` strips Properties / Debug / Statistics / Settings / Tools.
- `embedMode: true` collapses all panes onto the right side.
- `initialTab` selects the corresponding pane after construction.
- `additionalNodes` -> a new `sceneExplorer.addSection({ ... })`.
- `explorerExtensibility` -> `addEntityCommand` registrations.
- `contextMenu` -> `addSectionCommand` registrations.

## Examples

### Minimal overlay

```ts
import { ShowInspector } from "@babylonjs/inspector";

const token = ShowInspector(scene);   // overlay, autoResizeEngine = true
button.onclick = () => token.dispose();
```

### Inline alongside the canvas

```ts
const token = ShowInspector(scene, {
    layoutMode: "inline",
    autoResizeEngine: true,
});
```

### Embed within a specific div

```html
<div id="game"><canvas id="renderCanvas"></canvas></div>
```

```ts
const host = document.getElementById("game");
const token = ShowInspector(scene, {
    containerElement: host,
    layoutMode: "inline",
});
```

### Disable a pane

```ts
const token = ShowInspector(scene, {
    sidePaneRemapper: (pane) => (pane.key === "Statistics" ? null : pane),
});
```

### Show then jump to an entity

```ts
await scene.debugLayer.show();
scene.debugLayer.select(myMesh, "Transform"); // also highlights the section
```

### Pop the inspector out of the page

```ts
import { Inspector } from "@babylonjs/inspector";
Inspector.Show(scene, {});
Inspector.PopupInspector();      // undocks the right pane container
Inspector.PopupSceneExplorer();  // undocks the left pane container
```

Internally these toggle dock state on `shellService.leftSidePaneContainer` /
`rightSidePaneContainer` (`packages/dev/inspector-v2/src/legacy/inspector.tsx:326`).
