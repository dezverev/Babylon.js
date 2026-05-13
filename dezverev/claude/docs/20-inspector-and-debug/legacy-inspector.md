# Legacy Inspector (v1)

The legacy inspector lives at `packages/dev/inspector/src/` and is published as
`@babylonjs/inspector` *before* the v2 rewrite. The v2 package keeps a
`BABYLON.Inspector`-compatible class wrapper so the same call sites continue to
work; the actual UI is v2.

## v1 entry points

```ts
// packages/dev/inspector/src/inspector.ts:36
class Inspector {
    static OnSelectionChangeObservable: Observable<any>;
    static OnPropertyChangedObservable: Observable<PropertyChangedEvent>;

    // packages/dev/inspector/src/inspector.ts:354
    static Show(scene: Scene, userOptions: Partial<IInspectorOptions>): void;
    // packages/dev/inspector/src/inspector.ts:561
    static Hide(): void;
    // packages/dev/inspector/src/inspector.ts:337
    static get IsVisible(): boolean;

    static PopupEmbed(): void;
    static PopupSceneExplorer(): void;
    static PopupInspector(): void;

    static MarkLineContainerTitleForHighlighting(title: string): void;
    static MarkMultipleLineContainerTitlesForHighlighting(titles: string[]): void;
}
```

### `IInspectorOptions` (`packages/dev/core/src/Debug/debugLayer.ts:102`)

| Field | Default | Meaning |
|---|---|---|
| `overlay` | `false` | If true, the panes float over the canvas; else inline (re-parents canvas). |
| `globalRoot` | parent of canvas | DOM element to host the inspector. |
| `showExplorer` | `true` | Show the scene-explorer pane. |
| `showInspector` | `true` | Show the right-side property/debug/stats/tools panes. |
| `embedMode` | `false` | Put both panes on the right side, stacked. |
| `handleResize` | `true` | Inspector forces `engine.resize()` per frame while open. |
| `enablePopup` | `true` | Show the "pop out" button on each pane. |
| `enableClose` | `true` | Show the "close" button (v1 only; v2 has no close). |
| `explorerExtensibility` | - | Per-entity context menu items. |
| `additionalNodes` | - | Extra top-level scene-explorer roots. |
| `inspectorURL` | CDN | URL for `Tools.LoadBabylonScript` when loading via UMD. |
| `initialTab` | `Properties` | `DebugLayerTab` enum value. |
| `gizmoCamera` | - | Camera used by inspector gizmos. |
| `contextMenu` | - | Section-level context menu items. |
| `contextMenuOverride` | - | List of section types to fully replace default menus. |
| `skipDefaultFontLoading` | - | v1-only; ignored by v2. |

### `DebugLayerTab` (`packages/dev/core/src/Debug/debugLayer.ts:200`)

```ts
const enum DebugLayerTab {
    Properties = 0,
    Debug = 1,
    Statistics = 2,
    Tools = 3,
    Settings = 4,
}
```

## Differences vs Inspector v2

| v1 (legacy) | v2 (current) |
|---|---|
| `BABYLON.Inspector.Show(scene, options)` | `ShowInspector(scene, options)` returning a token |
| Synchronous; UI built immediately | Async setup behind an `AsyncLock` |
| Hand-rolled React tree, three roots | `ModularTool` + service registry |
| Custom CSS + Babylon themes | Fluent UI v9 (`FluentProvider`, themes) |
| `enableClose: true` lets users close panes | Panes cannot be closed (only undocked) |
| `inspectorURL` to fetch UMD bundle | Bundled and lazy-imported as ESM (`Lazy<import()>`) |
| `explorerExtensibility`, `additionalNodes` | `sceneExplorerService.addEntityCommand` / `addSection` |
| `contextMenu` for sections | `sceneExplorerService.addSectionCommand` |
| `gizmoCamera` | `gizmoService.getUtilityLayer(scene).value.setRenderCamera(cam)` |
| Selection observable on `Inspector` static | `selectionService.onSelectedEntityChanged` |

## How v1 calls go through v2

`packages/dev/inspector-v2/src/legacy/inspector.tsx:298`:

```ts
public static Show(scene: Scene, userOptions: Partial<InspectorV1Options>) {
    this._Show(scene, userOptions);
}

private static _Show(scene, userOptions) {
    // ...
    let options = ConvertOptions(userOptions); // v1 -> v2 options
    // Adds back-compat service definitions:
    //   - Popup Service (PopupEmbed/PopupSceneExplorer/PopupInspector)
    //   - Selection Changed Service (bridges OnSelectionChangeObservable)
    //   - Property Changed Service (bridges OnPropertyChangedObservable)
    //   - Section Highlighter Service (MarkLineContainerTitleForHighlighting)
    //   - Opened Panes Service (_OpenedPane backing field)
    this._CurrentInstance = {
        scene, options,
        disposeToken: ShowInspector(scene, options),
    };
}
```

`ConvertOptions` (`packages/dev/inspector-v2/src/legacy/inspector.tsx:32`)
translates each v1 option:

- `overlay` -> `layoutMode` (`true` -> `"overlay"`, `false` -> `"inline"`).
- `handleResize` -> `autoResizeEngine`.
- `globalRoot` -> `containerElement`.
- `showExplorer`, `showInspector`, `embedMode` -> a `sidePaneRemapper` that
  filters or re-locates panes.
- `additionalNodes` -> a `SceneExplorerService` `addSection` registration.
- `explorerExtensibility` -> `addEntityCommand` registrations.
- `contextMenu` -> `addSectionCommand` registrations against the well-known
  section names: `pipeline -> "Rendering Pipelines"`, `node -> "Nodes"`,
  `materials -> "Materials"`, `spriteManagers -> "Sprite Managers"`,
  `particleSystems -> "Particle Systems"`, `frameGraphs -> "Frame Graphs"`.
- `gizmoCamera` -> retains a utility-layer ref and sets `setRenderCamera`.
- `initialTab` -> after construction, `shellService.sidePanes.find(...).select()`.

Options that are silently ignored (see comment block in `ConvertOptions`):

- `enablePopup`, `enableClose` - v2 panes do not expose close; popup is always
  available via undocking.
- `skipDefaultFontLoading` - v2 uses Fluent and does not load Babylon's font.
- `contextMenuOverride` - v2 has no default section menu items to override yet.

## Migration tips

- Replace `BABYLON.Inspector.Show(scene, options)` with
  `ShowInspector(scene, options)` (`Partial<InspectorOptions>`) and keep the
  returned token for later disposal.
- Replace `Inspector.OnSelectionChangeObservable.add` with a
  `SelectionServiceIdentity` consumer (see
  `inspector-extensibility.md`). Inside v2 extensions, prefer
  `selectionService.onSelectedEntityChanged`.
- Replace `Inspector.OnPropertyChangedObservable.add` with
  `propertiesService.onPropertyChanged` (or attach via `IPropertiesService`).
- `additionalNodes` -> register `sceneExplorerService.addSection({ ... })`
  yourself for richer behavior.
- `explorerExtensibility` -> register `sceneExplorerService.addEntityCommand`.
- `gizmoCamera` -> consume `IGizmoService` and call `setRenderCamera` on the
  utility layer.
- `MarkLineContainerTitleForHighlighting` -> `propertiesService.highlightSections`.
- If you depended on `Inspector.IsVisible` polling, use the
  `InspectorToken.onDisposed` observable instead of polling.
