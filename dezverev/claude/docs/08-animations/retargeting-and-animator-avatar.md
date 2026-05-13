# Retargeting and `AnimatorAvatar`

The `AnimatorAvatar`
(`packages/dev/core/src/Animations/animatorAvatar.ts:115`) packages an
avatar's meshes, skeletons, and morph-target managers into one object,
and provides `retargetAnimationGroup()` to rewrite a source clip so it
drives *this* avatar's bones / morph targets instead of the source's.

The file was added (and recently fixed) to allow the common case of
loading a clip authored on one skeleton (e.g. a Mixamo character) and
playing it on a differently-proportioned skeleton (a glTF avatar), without
manual bone-name mapping or matrix munging.

## Concept

A glTF animation typically targets `TransformNode`s by name. The avatar's
skeleton has `Bone`s, some of which are linked to `TransformNode`s
(`bone._linkedTransformNode`). Retargeting takes each
`TargetedAnimation` and:

1. Looks up the source `TransformNode.name` in the avatar's skeletons.
2. Reassigns the animation's target to the matching avatar bone (or its
   linked transform node).
3. Optionally re-bakes the keyframe values so that "local rotation X" on
   the source becomes "local rotation X" *in the avatar's coordinate
   space*.

If a source target has no matching bone, the corresponding
`TargetedAnimation` is dropped from the cloned group.

## Construction

```ts
new AnimatorAvatar(
    name: string,
    rootNode?: TransformNode,    // walked to collect meshes/skeletons/morphs
    _disposeResources = true,    // dispose meshes/skeletons in dispose()
    setAvatarName = true         // rename rootNode to `name`
)
```

`animatorAvatar.ts:156`. When `rootNode` is provided, the constructor
collects:

- `meshes: AbstractMesh[]` - all descendants with `getTotalVertices() > 0`
- `skeletons: Set<Skeleton>` - de-duplicated from `mesh.skeleton`
- `morphTargetManagers: Set<MorphTargetManager>` - configures
  `meshName` and bumps `numMaxInfluencers` to `numTargets`

## Public API

```ts
findBoneByTransformNode(nameOrTransformNode: string | TransformNode): Nullable<Bone>;  // animatorAvatar.ts:205
findBoneByName(name: string): Nullable<Bone>;                                          // animatorAvatar.ts:233
retargetAnimationGroup(group: AnimationGroup, options?: IRetargetOptions): AnimationGroup;  // animatorAvatar.ts:260
dispose(): void;                                                                        // animatorAvatar.ts:479

get mapMorphTargetNameToMorphTarget: Immutable<Map<string, MorphTarget>>;  // animatorAvatar.ts:137
showWarnings: boolean;                                                     // animatorAvatar.ts:147
```

## `IRetargetOptions`

`animatorAvatar.ts:22`. Defaults are merged in `retargetAnimationGroup`
(`animatorAvatar.ts:261`):

| Option | Default | Effect |
| ------ | ------- | ------ |
| `animationGroupName` | source group's name | Name of the cloned group |
| `fixAnimations` | `false` | Detect orthogonal-quaternion glitches and patch by copying the previous quaternion (`animatorAvatar.ts:641`) |
| `checkHierarchy` | `false` | Refuse to remap an animation when the bone's parent chain doesn't match the source transform node's parent chain by name (`animatorAvatar.ts:683`) |
| `retargetAnimationKeys` | `true` | Bake keyframe values into avatar local-space; if `false`, animation keys are kept verbatim (works only when source/target rest poses match) |
| `fixRootPosition` | `true` | Scale and re-anchor the root translation animation according to the source/avatar proportion ratio |
| `fixGroundReference` | `false` | Vertically offset the root so a chosen foot bone stays on the ground; requires `groundReferenceNodeName` |
| `fixGroundReferenceDynamicRefNode` | `false` | Use the *lowest* point each frame as ground reference (helps with walk/run cycles) |
| `rootNodeName` | auto | Source root bone name (defaults to first parent-less bone in avatar) |
| `groundReferenceNodeName` | none | Name of a foot bone in the source animation |
| `groundReferenceVerticalAxis` | auto | `"X" \| "Y" \| "Z" \| ""` |
| `mapNodeNames` | `new Map()` | Per-name rename: source bone name -> avatar bone name (use when naming conventions differ) |

## Algorithm summary

`retargetAnimationGroup()` (`animatorAvatar.ts:260`):

1. **Snapshot the avatar's current bone state**
   (`animatorAvatar.ts:279`, calling `_captureAvatarSkeletonStates`,
   `animatorAvatar.ts:872`). This stores either each bone's linked
   transform node TRS or the bone's local matrix - whichever applies.
2. `try { ... } finally { _restoreAvatarSkeletonStates(...) }`
   (`animatorAvatar.ts:281, 470, 895`). The restore step is what the
   recent fix added (see below).
3. **Compute bone world matrices** by calling
   `skeleton.returnToRest()` + `prepare(true)`
   (`animatorAvatar.ts:497-506`). This is necessary so subsequent
   per-key matrix arithmetic works in a known coordinate frame.
4. **Index source transform nodes** by name (with optional rename via
   `mapNodeNames`). For each, snapshot the initial TRS so it can be
   restored after temporary manipulations.
5. **Clone the source `AnimationGroup`** with
   `sourceAnimationGroup.clone(name, undefined, true, true)`
   (`animatorAvatar.ts:318`) - both animations and keys are cloned, so
   editing the result does not mutate the source.
6. **Per targeted animation** (`animatorAvatar.ts:323-391`):
   - If `targetProperty === "influence"` -> reroute to the matching
     `MorphTarget` (`_retargetMorphTarget`, `animatorAvatar.ts:527`).
   - If `targetProperty in {position, rotationQuaternion, scaling}` ->
     find a matching bone, optionally check hierarchy, then
     `_retargetTransformNodeToBone` (`animatorAvatar.ts:545`) and, if
     `retargetAnimationKeys`, `_retargetAnimationKeys`
     (`animatorAvatar.ts:577`).
7. **Optional**: `_fixAnimationGroup` (`animatorAvatar.ts:641`) to repair
   orthogonal-quaternion artifacts.
8. **Optional**: `_findVerticalAxis` then `_fixRootPosition` /
   `_fixGroundReference` to scale and re-anchor root translation.

### Key-baking math

`_retargetAnimationKeys` (`animatorAvatar.ts:577`) is where the local
rest-pose difference is compensated. For a quaternion key:

```ts
const localMat = compose(sourceTN.scaling, key.value, sourceTN.position);
//   transform from source local to source world
//                  to target world
//                       to target parent local
sourceInvWorld * localMat * sourceParentWorld -> targetWorld * ... * targetParentInv

decompose(...).rotation -> new key.value
```

In English: re-express the keyframe rotation in the *target* bone's local
frame, given the rest-pose difference between source and target.

## The recent fix (commit e61e24af30)

`AnimatorAvatar.retargetAnimationGroup()` used to call `skeleton.returnToRest()`
unconditionally (via `_computeBoneWorldMatrices`). If another animation
was already playing on the avatar, the reset wasn't visible *while* that
animation kept overwriting bones - but stopping the animation later would
snap the avatar to T-pose because the rest pose was the last thing
written.

The fix wraps the body in a snapshot+restore:

```ts
const avatarSkeletonStates = this._captureAvatarSkeletonStates();  // line 279
try {
    // ... existing body that calls returnToRest, fixRootPosition, etc.
    return animationGroup;
} finally {
    this._restoreAvatarSkeletonStates(avatarSkeletonStates);       // line 470
}
```

`_captureAvatarSkeletonStates` (`animatorAvatar.ts:872`) clones each
bone's linked transform node TRS *or* (for unlinked bones) the bone's
local matrix. `_restoreAvatarSkeletonStates` (`animatorAvatar.ts:895`)
writes those values back and calls `skeleton.prepare(true)` so the
restored state is reflected immediately rather than next frame.

The `finally` clause ensures the avatar is restored even if a helper
throws.

## Example

```ts
import { SceneLoader, AnimatorAvatar } from "@babylonjs/core";

// 1. Load the target avatar.
const avatarResult = await SceneLoader.ImportMeshAsync("", "models/", "avatar.glb", scene);
const avatar = new AnimatorAvatar("hero", avatarResult.meshes[0] as TransformNode);

// 2. Load a "library" character that owns the animation clips (Mixamo-style).
const animsResult = await SceneLoader.ImportMeshAsync("", "models/", "anims.glb", scene);
const sourceWalk = animsResult.animationGroups.find(g => g.name === "Walk")!;

// 3. Retarget the clip onto the avatar's skeleton.
const walkOnAvatar = avatar.retargetAnimationGroup(sourceWalk, {
    animationGroupName: "Walk_hero",
    retargetAnimationKeys: true,
    fixRootPosition: true,
    fixGroundReference: true,
    groundReferenceNodeName: "LeftFoot",
    mapNodeNames: new Map([
        ["mixamorig:Hips",  "Hips"],
        ["mixamorig:Spine", "Spine"],
        // ... etc.
    ]),
});

// 4. Optional: dispose of the source avatar's meshes; we don't need them anymore.
animsResult.meshes.forEach(m => m.dispose());

walkOnAvatar.start(true);
```

## Caveats

- The source group **must target `TransformNode`s, not `Bone`s** - this is
  the glTF convention. Bone-targeted clips need pre-processing.
- `mapNodeNames` is keyed on the *source* node name (looked up *before*
  retargeting); when a Mixamo skeleton uses `mixamorig:` prefixes you'll
  almost always need a map.
- The hierarchy check (`checkHierarchy: true`) compares names through
  the entire parent chain - useful as a sanity check, intrusive if your
  rigs differ by extra "pivot" nodes.
- The cloned `AnimationGroup` is created with full key cloning, so it's
  safe to dispose the source group afterwards.
- An avatar with `disposeResources = true` will tear down meshes,
  skeletons, morph target managers, and root node on `dispose()`. For
  avatars where you manage lifecycle elsewhere, pass `false`.
- If you call `retargetAnimationGroup` while an animation is already
  playing on the avatar, the post-fix snapshot/restore now preserves it.
- The class doesn't itself blend or sequence retargeted clips - it
  *produces* an `AnimationGroup`. Use `group.weight` / `isAdditive` /
  `AnimationGroupMask` to combine and layer them as needed.
