# Extending Inspector v2

Inspector v2 is built on the modular tool framework in
`packages/dev/shared-ui-components/src/modularTool/`. Everything UI-visible is
delivered as a `ServiceDefinition` registered with a `ServiceContainer`. To add
a panel, command, gizmo, or property section, write a service definition and
pass it through `InspectorOptions.serviceDefinitions`.

## Core concepts

### Service identities and definitions

A service has:

- An **identity** (a `unique symbol`, e.g. `PropertiesServiceIdentity`).
- A **definition** with `produces`, `consumes`, and a `factory` that receives
  the consumed services and returns the produced services + a `dispose`.

```ts
// shared-ui-components/modularTool/modularity/serviceDefinition.ts
type ServiceDefinition<Produces, Consumes> = {
    friendlyName: string;
    produces?: ServiceIdentities<Produces>;
    consumes?: ServiceIdentities<Consumes>;
    factory(...consumed: Consumes): Produces extends [] ? IDisposable : ProducedAndDisposable;
};
```

The `ServiceContainer` resolves dependencies, instantiating services in the
right order, and disposes them in reverse on teardown.

### Built-in service identities you typically extend

Re-exported from `packages/dev/inspector-v2/src/index.ts`:

- `IShellService` / `ShellServiceIdentity` - add side panes, toolbar items,
  central content.
- `ISceneExplorerService` / `SceneExplorerServiceIdentity` - sections / commands.
- `IPropertiesService` / `PropertiesServiceIdentity` - property-grid sections.
- `IDebugService` / `DebugServiceIdentity` - Debug pane.
- `IStatsService` / `StatsServiceIdentity` - Stats pane.
- `IToolsService` / `ToolsServiceIdentity` - Tools pane (lazy: pane only appears
  when at least one tool registers content).
- `ISettingsService` / `SettingsServiceIdentity` - Settings pane entries.
- `IGizmoService` / `GizmoServiceIdentity` - shared utility layer + gizmo modes.
- `ISelectionService` / `SelectionServiceIdentity` - currently selected entity.
- `IWatcherService` / `WatcherServiceIdentity` - observe property changes
  (auto vs. manual refresh).
- `ISceneContext` / `SceneContextIdentity` - current scene observable.

### Shell service - the side panes / toolbar

Adding a new side pane:

```ts
import {
    type ServiceDefinition,
    type IShellService,
    ShellServiceIdentity,
} from "@babylonjs/inspector";
import { SettingsRegular } from "@fluentui/react-icons";

const MyPaneDefinition: ServiceDefinition<[], [IShellService]> = {
    friendlyName: "My Pane",
    consumes: [ShellServiceIdentity],
    factory: (shellService) => {
        const registration = shellService.addSidePane({
            key: "MyPane",
            title: "My Pane",
            icon: SettingsRegular,
            horizontalLocation: "right",
            verticalLocation: "top",
            order: 500,
            teachingMoment: false,
            content: () => <div>Hello from my pane</div>,
        });
        return { dispose: () => registration.dispose() };
    },
};

ShowInspector(scene, { serviceDefinitions: [MyPaneDefinition] });
```

Real example pattern: the built-in **Debug** pane registers itself via
`shellService.addSidePane({ key: "Debug", icon: BugRegular, horizontalLocation: "right", verticalLocation: "top", order: 200, ... })`
in `packages/dev/inspector-v2/src/services/panes/debugService.tsx:44`.

### Adding scene-explorer sections

```ts
// API: packages/dev/inspector-v2/src/services/panes/scene/sceneExplorerService.tsx:22
interface ISceneExplorerService {
    addSection<T extends object>(section: SceneExplorerSection<T>): IDisposable;
    addEntityCommand<T extends object>(cmd: SceneExplorerCommandProvider<T>): IDisposable;
    addSectionCommand<T extends string>(cmd: SceneExplorerCommandProvider<T, "contextMenu">): IDisposable;
}
```

Each scene-explorer section in the source registers an `addSection` with:

- `displayName` (string),
- `order` (number),
- `getRootEntities() => readonly T[]`,
- `getEntityDisplayInfo(entity) => { name, onChange, dispose }`,
- `entityIcon`, optional `getEntityChildren`, optional `getEntityAddedObservables` /
  `getEntityRemovedObservables`.

The legacy `additionalNodes` shim is a thin wrapper around this:
`packages/dev/inspector-v2/src/legacy/inspector.tsx:98-138`.

### Adding properties-grid content

```ts
// packages/dev/inspector-v2/src/services/panes/properties/propertiesService.tsx:39
interface IPropertiesService {
    addSection(section: DynamicAccordionSection): IDisposable;
    addSectionContent<EntityT>(content: PropertiesSectionContent<EntityT>): IDisposable;
    highlightSections(sectionIds: readonly string[]): void;
    readonly onPropertyChanged: IReadonlyObservable<PropertyChangeInfo>;
}
```

Pattern from `transformPropertiesService.tsx` (`packages/dev/inspector-v2/src/services/panes/properties/transformPropertiesService.tsx:8`):

```ts
export const TransformPropertiesServiceDefinition: ServiceDefinition<[], [IPropertiesService]> = {
    friendlyName: "Transform Properties",
    consumes: [PropertiesServiceIdentity],
    factory: (propertiesService) => {
        const reg = propertiesService.addSectionContent({
            key: "Transform Properties",
            predicate: (entity): entity is TransformNode | Bone =>
                entity instanceof TransformNode || entity instanceof Bone,
            content: [{
                section: "Transform",
                component: ({ context }) => <TransformProperties transform={context} />,
            }],
        });
        return { dispose: () => reg.dispose() };
    },
};
```

`predicate` is a TypeScript type guard - the consumed `entity` is then typed as
`EntityT` inside `component`. `section` ties the content into an accordion section
registered via `addSection({ identity, displayName, order })`.

### Tools / Debug / Stats panes

All three share the same shape - sections plus dynamic content keyed by `key`:

```ts
toolsService.addSectionContent({
    key: "MyTool",
    section: "Capture",      // existing section name
    order: 100,
    component: ({ context }) => <MyTool scene={context} />,
});
```

`context` is the current `Scene` for Tools/Debug/Stats panes
(`packages/dev/inspector-v2/src/services/panes/toolsService.tsx:31`).

The Tools pane lazily appears: see
`packages/dev/inspector-v2/src/services/panes/toolsService.tsx:47-83`; if no
content is registered, the side pane is not added.

### Toolbar items

```ts
shellService.addToolbarItem({
    key: "MyButton",
    component: () => <Button onClick={...}>Hi</Button>,
    horizontalLocation: "left",
    verticalLocation: "top",
    order: 100,
});
```

The built-in gizmo toolbar in
`packages/dev/inspector-v2/src/services/gizmoToolbarService.tsx` is a good model
for stateful toolbar buttons.

### Listening to selection / property changes

```ts
const mySvc: ServiceDefinition<[], [ISelectionService]> = {
    friendlyName: "My selection listener",
    consumes: [SelectionServiceIdentity],
    factory: (selection) => {
        const obs = selection.onSelectedEntityChanged.add(() => {
            console.log("selected:", selection.selectedEntity);
        });
        return { dispose: () => obs.remove() };
    },
};
```

### Gizmos

```ts
const mySvc: ServiceDefinition<[], [IGizmoService]> = {
    friendlyName: "Use shared utility layer",
    consumes: [GizmoServiceIdentity],
    factory: (gizmoService) => {
        const layerRef = gizmoService.getUtilityLayer(scene);
        // layerRef.value is the UtilityLayerRenderer.
        return { dispose: () => layerRef.dispose() };
    },
};
```

The legacy `gizmoCamera` option binds via this service - see
`packages/dev/inspector-v2/src/legacy/inspector.tsx:82-95`.

## Extension feeds (marketplace style)

`InspectorOptions.extensionFeeds` lets you bundle extra services behind dynamic
imports. The defaults (`packages/dev/inspector-v2/src/extensibility/defaultInspectorExtensionFeed.ts:23`)
register "Quick Creation Tools" and "Reflector" via
`getExtensionModuleAsync: () => import("...")` so the actual code is only fetched
when the user enables it from the Settings pane.

```ts
import { BuiltInsExtensionFeed } from "@babylonjs/inspector";

const MyFeed = new BuiltInsExtensionFeed("MyCompany", [{
    name: "My Tool",
    description: "Does X",
    keywords: ["x", "tool"],
    homepage: "https://example.com",
    author: { name: "Me", avatar: base64Png },
    getExtensionModuleAsync: async () => await import("./services/myToolService"),
}]);

ShowInspector(scene, { extensionFeeds: [MyFeed] });
```

The module loaded by `getExtensionModuleAsync` must export
`ServiceDefinition`s as its module exports - the framework iterates `Object.values`
of the imported namespace for definitions.

## End-to-end example: a custom Debug section

```ts
import {
    type IDebugService, DebugServiceIdentity,
    type IShellService, ShellServiceIdentity,
    type ServiceDefinition,
    ShowInspector,
} from "@babylonjs/inspector";

const MyDebugSection: ServiceDefinition<[], [IDebugService]> = {
    friendlyName: "Frustum tools",
    consumes: [DebugServiceIdentity],
    factory: (debug) => {
        const a = debug.addSection({ identity: "frustum", displayName: "Frustum", order: 50 });
        const b = debug.addSectionContent({
            key: "show-frustum",
            section: "frustum",
            component: ({ context }) => (
                <button onClick={() => new DirectionalLightFrustumViewer(context.lights[0] as DirectionalLight)}>
                    Show frustum
                </button>
            ),
        });
        return { dispose: () => { b.dispose(); a.dispose(); } };
    },
};

ShowInspector(scene, { serviceDefinitions: [MyDebugSection] });
```
