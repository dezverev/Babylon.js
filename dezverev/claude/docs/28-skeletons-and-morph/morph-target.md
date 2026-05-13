# MorphTarget

`packages/dev/core/src/Morph/morphTarget.ts:19`

```ts
export class MorphTarget implements IAnimatable {
    public name: string;
    public animations: Animation[];

    public get influence(): number;                          // morphTarget.ts:46
    public set influence(value: number);                     // morphTarget.ts:50

    public get animationPropertiesOverride(): Nullable<AnimationPropertiesOverride>;
    public set animationPropertiesOverride(value: Nullable<AnimationPropertiesOverride>);

    public get uniqueId(): number;                           // morphTarget.ts:117
    public get vertexCount(): number;                        // morphTarget.ts:163
    public get hasPositions(): boolean;
    public get hasNormals(): boolean;
    public get hasTangents(): boolean;
    public get hasUVs(): boolean;
    public get hasUV2s(): boolean;
    public get hasColors(): boolean;

    constructor(name: string, influence?: number, scene?: Nullable<Scene>);

    public setPositions(data: Nullable<FloatArray>): void;
    public setNormals(data: Nullable<FloatArray>): void;
    public setTangents(data: Nullable<FloatArray>): void;
    public setUVs(data: Nullable<FloatArray>): void;
    public setUV2s(data: Nullable<FloatArray>): void;
    public setColors(data: Nullable<FloatArray>): void;

    public getPositions(): Nullable<FloatArray>;
    public getNormals(): Nullable<FloatArray>;
    public getTangents(): Nullable<FloatArray>;
    public getUVs(): Nullable<FloatArray>;
    public getUV2s(): Nullable<FloatArray>;
    public getColors(): Nullable<FloatArray>;

    public clone(): MorphTarget;
    public dispose(): void;

    public static FromMesh(mesh: AbstractMesh, name?: string, influence?: number): MorphTarget;
}
```

A target holds *per-vertex deltas* for one or more attributes. The runtime shader does:

```
finalAttribute = baseAttribute + Σᵢ (target[i].deltaAttribute × influence[i])
```

So positions in a target are **deltas relative to the base mesh**, not absolute positions. `MorphTarget.FromMesh(srcMesh, ...)` handles the subtraction for you.

## Creating from a source mesh

```ts
// Author the smile pose as a separate mesh with the same vertex count and order.
const smileMesh = await loadShape("smile.glb");
const smile = MorphTarget.FromMesh(smileMesh, "smile", 0);
mesh.morphTargetManager!.addTarget(smile);
smileMesh.dispose();              // source can be discarded
```

The bound mesh and the source mesh must share **identical vertex order**. If they don't, you'll get garbled deformation. Most DCC tools (Blender, Maya) preserve order across exported shape keys; verify when in doubt.

## Creating with raw deltas

```ts
const positionDeltas = new Float32Array(vertexCount * 3);
for (let i = 0; i < vertexCount; i++) {
    positionDeltas[i * 3 + 1] = 0.1 * Math.sin(i * 0.1);   // wave up/down
}

const target = new MorphTarget("wave", 0, scene);
target.setPositions(positionDeltas);
mesh.morphTargetManager!.addTarget(target);
```

`setPositions(null)` clears the channel.

## Influence

```ts
target.influence = 0.5;     // 50% blended
```

`influence` is unbounded (no clamp to [0,1]). Values above 1 over-exaggerate the pose; negative values invert. Typical authoring keeps it in [0,1] but extrapolation is a useful artistic trick.

Setting `influence` triggers an event on the manager that rebuilds the active-influencer list. Don't bombard it inside a tight loop with the same value — guard with `if (target.influence !== newValue)`.

## Animating influence

Standard Babylon animation on the `influence` property:

```ts
const blink = new Animation("blink", "influence", 60, Animation.ANIMATIONTYPE_FLOAT);
blink.setKeys([
    { frame: 0,  value: 0 },
    { frame: 6,  value: 1 },
    { frame: 12, value: 0 },
]);
scene.beginAnimation(blink_target, 0, 12, true);
```

For glTF-imported targets, an `AnimationGroup` typically already drives `influence` per-target — just `animationGroup.start()`.

## Tangent deltas

If your morph changes silhouette significantly, providing tangent deltas matters for normal-mapped materials — the bump vectors need to rotate with the surface. Most modern DCC exports include them. If not, you can recompute:

```ts
// not in core API; do offline before shipping the asset.
```

## UVs / UV2s / Colors

These are rare but supported — useful for animated UV scrolling baked into a target, or per-target color tinting. Most rigs morph only positions + normals.

## Cloning a target

```ts
const independent = target.clone();
// changes to `independent.influence` don't affect `target`
manager.addTarget(independent);
```

Useful when you want the same shape applied to multiple meshes with separately animated influences.

## Serialization

```ts
target.serialize();             // -> JSON-compatible
MorphTarget.Parse(json, scene); // -> new MorphTarget
```

The `MorphTargetManager` serializer recurses into each target.

## Dispose

```ts
target.dispose();
```

Removes from any manager, frees the delta arrays. Doesn't dispose the manager itself.

## Practical patterns

**Face rig with N visemes:** create one target per phoneme, drive each `influence` from your audio analysis output. `numMaxInfluencers = 6` is plenty for natural speech.

**Body-shape sliders:** one target per slider ("muscular", "tall", "wide"). Influences are persistent character settings (set once at character creation, not animated).

**Procedural deformation:** create a target with computed deltas (e.g. wind-bowed grass), animate `influence` with a sine wave.

**Combining with skeleton:** completely independent. The vertex shader runs morph first, then skin transform; you can use both on the same mesh.
