# `Material` base class

> `packages/dev/core/src/Materials/material.ts` — `export class Material implements IAnimatable, IClipPlanesHolder` (`material.ts:85`)

`Material` is abstract in spirit but concrete in code. By itself it does
nothing visible — it has no shader, no `bind`, no defines. Its job is:

- hold *render-state* properties (cull, alpha, depth, stencil, fill mode);
- dispatch the **plugin event pipeline** (`MaterialPluginEvent`);
- mark submeshes dirty when state changes (the *dirty mechanism*);
- expose lifecycle hooks (`onBindObservable`, `onDisposeObservable`,
  `onEffectCreatedObservable`).

`StandardMaterial`, `PBRMaterial`, `ShaderMaterial`, `NodeMaterial`, etc. all
extend `PushMaterial` (`pushMaterial.ts:13`), which itself extends
`Material` and adds `_storeEffectOnSubMeshes = true` plus the
`_activeEffect` pointer used during `bind`.

## Construction

```ts
constructor(name: string, scene?: Nullable<Scene>, doNotAdd?: boolean, forceGLSL = false)
// material.ts:1033
```

The constructor:

- assigns `this.id = name || Tools.RandomId()`
- registers a `_drawWrapper` (`DrawWrapper`) and `_uniformBuffer`
  (`UniformBuffer`) on the scene's engine (`material.ts:1054`–`1057`)
- adds itself to `scene.materials` unless `doNotAdd` is true
- on WebGPU, calls `_createUniformBuffer()` which **switches `_shaderLanguage`
  to `ShaderLanguage.WGSL`** unless `forceGLSL` was set (`material.ts:1079`).
- fires `Material.OnEventObservable` with `MaterialPluginEvent.Created`.

## Identity and metadata

| Property | Type | Notes |
| --- | --- | --- |
| `name` | `string` | display + UI label |
| `id` | `string` | search key (`scene.getMaterialById`) |
| `uniqueId` | `number` | scene-unique (`scene.getUniqueId()`) |
| `metadata` | `any` | user-defined |
| `state` | `string` | optional grouping tag |
| `doNotSerialize` | `boolean` | exclude from `scene.serialize()` |

## Render state

### Backface culling and side orientation

```ts
@serialize("backFaceCulling")
protected _backFaceCulling = true;            // material.ts:400
public set backFaceCulling(value: boolean);   // marks TextureDirtyFlag
public get backFaceCulling(): boolean;

@serialize("cullBackFaces")
protected _cullBackFaces = true;              // material.ts:424
public sideOrientation: Nullable<number>;     // material.ts:485
public static readonly ClockWiseSideOrientation = Constants.MATERIAL_ClockWiseSideOrientation;        // 0
public static readonly CounterClockWiseSideOrientation = Constants.MATERIAL_CounterClockWiseSideOrientation; // 1
```

- `backFaceCulling = false` disables culling entirely (both sides drawn).
- `cullBackFaces` (defaults `true`) picks **which** face is culled when
  culling is on; flipping it culls **front** faces instead. Useful for
  inside-out meshes.
- `sideOrientation` is the winding-order interpretation. If `null` the
  material defers to `mesh.sideOrientation`. `_preBind` resolves it:

  ```ts
  // material.ts:1366
  public _preBind(effect?: Effect | DrawWrapper, overrideOrientation = null): boolean {
      const orientation = overrideOrientation ?? this.sideOrientation;
      const reverse = orientation === Material.ClockWiseSideOrientation;
      engine.setState(this.backFaceCulling, this.zOffset, false, reverse,
                      scene._mirroredCameraPosition ? !this.cullBackFaces : this.cullBackFaces,
                      this.stencil, this.zOffsetUnits);
      return reverse;
  }
  ```

  Note the `_mirroredCameraPosition` swap — mirror cameras flip winding
  automatically.

### Alpha and transparency

```ts
@serialize("alpha")
protected _alpha = 1.0;                       // material.ts:364
public set alpha(value: number);              // 1↔<1 transitions mark MiscDirtyFlag | PrePassDirtyFlag

public set alphaMode(value: number);          // material.ts:633, default ALPHA_COMBINE = 2
public get alphaMode(): number;
public setAlphaMode(value: number, targetIndex = 0): void; // multi-render-target alpha modes
```

`alphaMode` constants live on `Constants.ALPHA_*` (see the full table in
`material.ts:608`–`631`). The most common values:

| Value | Constant | Behavior |
| --- | --- | --- |
| 0 | `ALPHA_DISABLE` | no blending |
| 1 | `ALPHA_ADD` | additive |
| 2 | `ALPHA_COMBINE` | standard `SRC_ALPHA * SRC + (1-SRC_ALPHA) * DEST` (default) |
| 7 | `ALPHA_PREMULTIPLIED` | for premultiplied alpha textures |
| 18 | `ALPHA_MIN` | min-of-rgb darken |
| 19 | `ALPHA_MAX` | max-of-rgb lighten |

### `transparencyMode` constants

```ts
public static readonly MATERIAL_OPAQUE = 0;             // material.ts:176
public static readonly MATERIAL_ALPHATEST = 1;          // discard at alphaCutOff
public static readonly MATERIAL_ALPHABLEND = 2;         // sort + blend
public static readonly MATERIAL_ALPHATESTANDBLEND = 3;  // discard hard edges + blend the rest

protected _transparencyMode: Nullable<number> = null;   // material.ts:1208
@serialize() public get transparencyMode(): Nullable<number>;
public set transparencyMode(value: Nullable<number>);   // marks textures+misc dirty
```

Semantics (`material.ts:1218`–`1320`):

| Mode | `needAlphaBlendingForMesh` | `needAlphaTestingForMesh` | Use when |
| --- | --- | --- | --- |
| `OPAQUE` (0) | false | false | Fully opaque surfaces. Alpha channel of the texture is ignored. |
| `ALPHATEST` (1) | false | true | Cut-out foliage, fences, decals — pixels below `alphaCutOff` are `discard`-ed. No back-to-front sort needed. |
| `ALPHABLEND` (2) | true | false | Glass, smoke, particles — full src-over blending. Mesh is depth-sorted by the scene's transparent pass. |
| `ALPHATESTANDBLEND` (3) | true | true | Mostly-blended surface with hard edges (hair cards). Discard kills the cheap pixels, blending handles the rest. |

If `transparencyMode` is `null` (default), each material falls back to its
own heuristic:
- **base class** `needAlphaBlending()` = `alpha < 1.0`.
- **StandardMaterial** also considers opacity texture, diffuse alpha,
  opacity-fresnel (`standardMaterial.ts:661`).
- **PBRMaterial** considers `useAlphaFromAlbedoTexture`, `forceAlphaTest`,
  the `subSurface.disableAlphaBlending` flag.

Once you start fighting heuristics, **set `transparencyMode` explicitly** —
it short-circuits both checks.

### Depth and color writes

```ts
@serialize() public disableDepthWrite = false;    // material.ts:705
@serialize() public disableColorWrite = false;    // material.ts:711
@serialize() public forceDepthWrite = false;      // material.ts:717
@serialize() public depthFunction = 0;            // material.ts:723, 0 = default
@serialize() public needDepthPrePass = false;     // material.ts:672  also forces checkReadyOnEveryCall
@serialize() public separateCullingPass = false;  // material.ts:729
```

`_afterBind` (`material.ts:1480`) snapshots the engine's prior depth/color
write and depth-func state, applies the material's overrides, and
`unbind()` restores them (`material.ts:1521`).

`depthFunction = 0` means "let the engine decide" (LEQUAL by default).
Common overrides: `Constants.ALWAYS`, `Constants.LESS`, `Constants.GREATER`
for special-effect compositing.

### Stencil

```ts
public readonly stencil = new MaterialStencilState(); // material.ts:866
```

`MaterialStencilState` (`materialStencilState.ts:12`) wraps `IStencilState`
with serializable getters for `enabled`, `mask`, `funcRef`, `funcMask`,
`func`, `opStencilFail`, `opDepthFail`, `opStencilDepthPass`, plus matching
`back*` variants for two-sided stencil. Defaults: disabled,
`func = ALWAYS`, fail/depthFail = `KEEP`, pass = `REPLACE`.

`_preBind` hands the whole `stencil` object to `engine.setState`, so just
mutate the fields and the next bind picks them up.

### Fill mode

```ts
public static readonly TriangleFillMode = ...;       // material.ts:89-117
public static readonly WireFrameFillMode = ...;
public static readonly PointFillMode = ...;
public get fillMode(): number;                       // material.ts:817
public set fillMode(value: number);                  // marks MiscDirtyFlag
public set wireframe(value: boolean);                // sugar for fillMode
public set pointsCloud(value: boolean);
```

### Clip planes

`clipPlane` … `clipPlane6` (`material.ts:836`–`861`) optionally **override**
the scene's clip planes per-material. If left null the scene defaults apply.

### Fog, log depth, points

```ts
@serialize("fogEnabled") private _fogEnabled = true;  // material.ts:735
@serialize() public pointSize = 1.0;                  // material.ts:759
@serialize() public zOffset = 0;                      // material.ts:765
@serialize() public zOffsetUnits = 0;                 // material.ts:771
@serialize() public get useLogarithmicDepth(): boolean; // material.ts:876, requires fragmentDepthSupported
```

`zOffset` / `zOffsetUnits` map to `gl.polygonOffset` and combat z-fighting
for coplanar decals.

## Effect access

```ts
public getEffect(): Nullable<Effect> {        // material.ts:1188
    return this._drawWrapper.effect;
}
```

This returns the **material-level** effect. For materials extending
`PushMaterial` (Standard/PBR/Node/Shader), each submesh has its own
`_drawWrapper` and `PushMaterial.getEffect()` overrides this to return
`this._activeEffect`, which is the effect of whichever submesh is currently
being bound (`pushMaterial.ts:23`).

Subscribe to `onEffectCreatedObservable` to be notified each time a new
effect is compiled (`material.ts:591`).

## `isReadyForSubMesh` / `bindForSubMesh`

```ts
public isReadyForSubMesh(mesh: AbstractMesh, subMesh: SubMesh, useInstances?: boolean): boolean;
// material.ts:1171   – base impl checks defines and runs IsReadyForSubMesh plugin event

public bindForSubMesh(world: Matrix, mesh: Mesh, subMesh: SubMesh): void;
// material.ts:1420   – base impl only fires BindForSubMesh plugin event
```

Subclasses override these and:

1. Lazily build the per-submesh `MaterialDefines` instance.
2. Run `PrepareDefinesForLights/Attributes/Misc/...` helpers.
3. If defines are dirty, call `engine.createEffect(...)` with the new
   uniform/sampler/attribute lists, then store the result back on
   `subMesh._drawWrapper`.
4. Push per-frame uniforms into `_activeEffect` / the material's UBO.

See `standardMaterial.ts:720` (`isReadyForSubMesh`) and
`pbrBaseMaterial.ts:~1050` for representative implementations.

## Freeze / dirty mechanism (see also `freezing-and-perf.md`)

```ts
public freeze(): void   { this.markDirty(); this.checkReadyOnlyOnce = true; }  // material.ts:1139
public unfreeze(): void { this.markDirty(); this.checkReadyOnlyOnce = false; }
public get isFrozen(): boolean { return this.checkReadyOnlyOnce; }

public markDirty(forceMaterialDirty = false): void;     // material.ts:1334
public markAsDirty(flag: number): void;                  // material.ts:1758
public resetDrawCache(): void;                            // material.ts:1803
public atomicMaterialsUpdate(callback: (m: this) => void): void; // material.ts:472
public get blockDirtyMechanism(): boolean;                // material.ts:450
```

Dirty flags (single-bit fields, OR-able):

| Constant | Meaning |
| --- | --- |
| `Material.ImageProcessingDirtyFlag` | tone-map / color-curve recompile |
| `Material.TextureDirtyFlag` | a texture changed presence/format |
| `Material.LightDirtyFlag` | light count or type changed |
| `Material.FresnelDirtyFlag` | one of the `*FresnelParameters` toggled |
| `Material.AttributesDirtyFlag` | vertex attribute set changed |
| `Material.MiscDirtyFlag` | catch-all (fog, fill, transparency mode) |
| `Material.PrePassDirtyFlag` | pre-pass renderer changed |
| `Material.AllDirtyFlag` | recompile everything |

`atomicMaterialsUpdate(cb)` batches multiple state changes inside a
`blockDirtyMechanism = true` window so the material is recompiled at most
once. Scene-level analogue: `scene.blockMaterialDirtyMechanism = true`
(see `freezing-and-perf.md`).

## Observables

| Observable | Fired |
| --- | --- |
| `onBindObservable` | inside `_afterBind`, just before the draw call |
| `onUnBindObservable` | from `unbind()` |
| `onEffectCreatedObservable` | when a fresh `Effect` is created or rebound |
| `onDisposeObservable` | from `dispose()` |
| `Material.OnEventObservable` (static) | global, gets `MaterialPluginEvent.Created` for every new material |

## Disposal

```ts
public dispose(forceDisposeEffect = false, forceDisposeTextures = false, notBoundToMesh = false): void;
```

Releases the UBO, removes the material from the scene array, fires
`onDisposeObservable`. If `forceDisposeEffect` is true it also disposes the
compiled program, otherwise the engine's `Effect` cache keeps it around for
reuse.

## Compilation helpers

```ts
public forceCompilation(
    mesh: AbstractMesh,
    onCompiled?: (m: Material) => void,
    options?: Partial<IMaterialCompilationOptions>,
    onError?: (reason: string) => void
): void;
public forceCompilationAsync(mesh: AbstractMesh, options?: Partial<IMaterialCompilationOptions>): Promise<void>;
```

`IMaterialCompilationOptions` (`material.ts:60`):

```ts
{ clipPlane: boolean; useInstances: boolean; }
```

Use this in loading screens to pre-compile shaders for the meshes you are
about to spawn — otherwise the first frame they appear stalls while
WebGL/WebGPU compiles.
