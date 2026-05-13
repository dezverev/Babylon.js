# VSM — Visual State Manager

## What it is

VSM stands for **Visual State Manager**. The package is an early-stage React-based authoring tool for hooking finite state machines onto Babylon meshes — a state has an "enter" action, transitions are driven by triggers (currently just `ClickTrigger`), and at runtime the machine swaps the current state whenever an in-bound transition fires. Despite the abbreviation potentially colliding with "Variance Shadow Map", this package has nothing to do with shadows: shadow-map code lives in `packages/dev/core/src/Lights/Shadows/`. The package itself self-identifies in its `package.json` description as *"Babylon.js Visual State Manager Tool. This is a very early alpha version and so is not usable yet."* (`packages/tools/vsm/package.json:5`), and the README echoes that the implementation is a skeleton subject to change (`packages/tools/vsm/README.md:3`).

## Package metadata

`packages/tools/vsm/package.json:1`

| Field | Value |
|---|---|
| `name` | `@tools/visual-state-manager` (private) |
| `version` | `0.0.1` |
| `description` | "Babylon.js Visual State Manager Tool. This is a very early alpha version and so is not usable yet." |
| `main` / `module` / `types` | `dist/index.js` / `dist/index.d.ts` |
| `scripts.serve` | `vite` (dev server entry: `src/main.ts`) |
| `scripts.build:deployment` | `npm run clean && vite build` |
| Workspace deps | `@dev/core`, `@dev/gui`, `@dev/shared-ui-components`, `@dev/build-tools`, plus `react`, `react-dom`, `@types/dagre` (`package.json:24-37`) |

## Public API

`packages/tools/vsm/src/index.ts:1` re-exports `./vsm`. The only public symbol is `VSM`:

`packages/tools/vsm/src/vsm.ts:14-32`

```ts
export interface IVSMOptions {
    hostElement?: HTMLElement;
}

export class VSM {
    private static _PopupWindow: Window | null = null;
    public static async Show(options: IVSMOptions) {
        // mounts the React Workbench either in options.hostElement
        // or in a CreatePopup("BABYLON.JS VSM", { width: 1200, height: 800 })
    }
}
```

`Show` mirrors the editor convention used by `NodeEditor.Show`, `GUIEditor.Show`, etc. — if `hostElement` is omitted, the editor opens itself in a 1200×800 popup window using the shared `CreatePopup` helper from `shared-ui-components/popupHelper` (`vsm.ts:22-27`).

## State machine model

The runtime model is in `packages/tools/vsm/src/stateMachine/`.

| File:line | Class | Notes |
|---|---|---|
| `src/stateMachine/State.ts:18` | `State` | A state has a name, auto-assigned numeric `id` (`State.ts:10, 28`), a `_phase: ENTER \| READY \| LEFT`, an `enterState()` action, plus `onStateEnteredObservable` / `onStateLeftObservable`. `canLeaveState()` ↔ phase is `READY`; `canEnterState()` ↔ phase is `LEFT` (`State.ts:69-75`). |
| `src/stateMachine/StateMachine.ts:18` | `StateMachine` | Wraps a mesh and a scene. Builds one default trigger/action pair: a `ClickTrigger(mesh)` whose `ExecuteCodeAction` calls `_transitionStates()` (`StateMachine.ts:27-33`). |
| `StateMachine.ts:36-45` | `_transitionStates` | Reads the outgoing transition for `_currentState.id`, verifies both `canLeaveState()` and `canEnterState()`, then swaps. There is no "transition validation" beyond the phase check. |
| `StateMachine.ts:67-73` | `addTransition(from, to)` | Stored as `_transitions[from.id] = to`. Each state therefore has at most one outgoing edge — the model is currently restricted to deterministic single-successor machines. |
| `StateMachine.ts:104-112` | `start()` | Enters the configured starting state and starts the action coordinator. |
| `StateMachine.ts:114-118` | `pause()` | Currently a no-op (`// No op for now`). |

## Action system

`packages/tools/vsm/src/actions/`:

| File | Purpose |
|---|---|
| `ActionCoordinator.ts:9` | Holds the registered triggers and behaviours; in `start()` it subscribes to `scene.onBeforeRenderObservable` and calls `trigger._check(scene)` for each registered trigger every frame (`ActionCoordinator.ts:27-37`). |
| `BaseBehavior.ts` | Binds a trigger to an action (`addBehavior(trigger, action)` constructs and `.build()`s one). |
| `actions/BaseAction.ts` | Base class for executable actions. |
| `actions/ExecuteCodeAction.ts` | Wraps an arbitrary callback. The state machine uses this internally to call `_transitionStates` when the click trigger fires (`StateMachine.ts:29-31`). |
| `actions/LogAction.ts` | Built-in action that logs a message. |
| `actions/SetPositionAction.ts` | Built-in action that moves a node. |
| `triggers/BaseTrigger.ts` | Base class — exposes `_check(scene)`. |
| `triggers/ClickTrigger.ts` | The only built-in trigger; fires when its mesh is picked. Used as the default state-transition input (`StateMachine.ts:28`). |

The on-every-frame trigger polling (`ActionCoordinator.ts:33-37`) is the only execution loop — there is no event-driven path.

## React workbench

`src/workbench.tsx:24-77` is the React `Workbench` component the `VSM.Show` entry mounts.

| Concern | Where |
|---|---|
| Layout | `src/initialLayout.tsx:9` — a two-column `FlexibleGridLayout` from `shared-ui-components`. Left column: `Scene` (60%), `Edit value` (20%), `Add node` (20%); right column: `States` (60%), `Actions` (40%). |
| Components | `src/components/SceneRendererComponent.tsx`, `EditValueComponent.tsx`, `NodeListComponent.tsx`, `StateViewNodeRenderer.tsx`, `StateBehaviorNodeRenderer.tsx`. `imgs/` holds toolbar icons. |
| Contexts | `src/context/SceneContext.ts`, `StateMachineContext.ts`, `StateSelectionContext.tsx`, `ActionSelectionContext.ts`. The workbench composes them as nested providers (`workbench.tsx:55-58`). |
| Initial wiring | The workbench `useEffect` looks for a mesh named `"sphere"` and constructs a `StateMachine(scene, node)` for it (`workbench.tsx:43-52`). This is hard-coded placeholder behaviour — confirmation that the tool is not yet wired up to general scenes. |
| Toolbar | Two `CommandButtonComponent`s: "Start State Machine" → `stateMachineWrapper.stateMachine.start()`; "Pause State Machine" → `pause()` (which is currently a no-op) (`workbench.tsx:65-67`). |

## Dev server entry

`src/main.ts:1-11` is the Vite serve entry. It mounts `VSM.Show({ hostElement: document.getElementById("host-element") })` against the `index.html` page (`packages/tools/vsm/index.html`).

## Status

VSM is unfinished and not exposed via `babylonServer` (its `package.json` has no UMD build target — only Vite dev/build). The README and the `package.json` description both warn against use. Documentation here covers the present shape so future contributors can pick it up rather than discover its purpose by reading every file.
