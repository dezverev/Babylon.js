# GUI on a mesh (diegetic UI)

A common pattern: place a 2D GUI on the face of a 3D mesh — a screen, a billboard, a wrist-watch in VR. Babylon supports this through `AdvancedDynamicTexture.CreateForMesh`.

## API

```ts
import { AdvancedDynamicTexture } from "@babylonjs/gui/2D/advancedDynamicTexture";

const adt = AdvancedDynamicTexture.CreateForMesh(
    mesh,                           // mesh to attach to (or a plane)
    width: number = 1024,           // texture width in px
    height: number = 1024,          // texture height in px
    supportPointerMove: boolean = true,
    onlyAlphaTesting: boolean = false,
    materialSetupCallback?: (mesh, uniqueId, material, onBeforeDraw) => void
);
```

Returns a normal `AdvancedDynamicTexture`. Add controls just like a fullscreen GUI:

```ts
import { TextBlock, Button, Control } from "@babylonjs/gui/2D";

const plane = MeshBuilder.CreatePlane("ui", { width: 2, height: 1 }, scene);
plane.position.y = 2;

const adt = AdvancedDynamicTexture.CreateForMesh(plane, 1024, 512);

const btn = Button.CreateSimpleButton("ok", "OK");
btn.width = 0.4;
btn.height = 0.2;
btn.color = "white";
btn.background = "darkblue";
btn.onPointerClickObservable.add(() => console.log("OK clicked"));
adt.addControl(btn);
```

Now the plane shows the GUI as its texture, and clicks on the plane (in 3D) translate to clicks on the GUI controls.

## How clicks work

`supportPointerMove = true` (default) makes the texture register itself with the scene's pointer system. When the pointer picks the mesh, the underlying UV coordinate is calculated and translated to GUI texture coordinates. The control under that texture coordinate receives the event.

This is automatic. The user clicks the mesh in 3D, the right 2D control sees a click. Works in VR with controller pointer rays too.

## Texture sizing

Higher `width`/`height` = sharper text but more memory. Rule of thumb:

| Mesh size on screen | Recommended texture |
|---|---|
| Small (text barely readable) | 512x256 |
| Mid (game HUD panel) | 1024x512 |
| Large (full-screen info kiosk in VR) | 2048x1024 |

Set `adt.idealWidth`/`idealHeight` to design at a fixed resolution and let Babylon scale text/sizes proportionally:

```ts
adt.idealWidth = 1920;
adt.useSmallestIdeal = true;
```

This makes all `Control.width = 100` etc. interpret as "100 px of an ideal 1920-wide texture" — scales correctly when you change `idealWidth`.

## Materials

By default `CreateForMesh` creates a new `StandardMaterial` on the mesh with the ADT as the diffuse texture. To customize (e.g. use PBR, add emissive glow, change transparency):

```ts
const adt = AdvancedDynamicTexture.CreateForMesh(plane, 1024, 512, true, false,
    (mesh, uniqueId, material, onBeforeDraw) => {
        // material is the auto-generated StandardMaterial
        material.diffuseColor = Color3.White();
        material.emissiveColor = Color3.White();   // make the GUI self-illuminate
        material.disableLighting = true;
    }
);
```

Or assign your own material first and override the texture:

```ts
const mat = new PBRMaterial("uiMat", scene);
plane.material = mat;
const adt = AdvancedDynamicTexture.CreateForMesh(plane, 1024, 512);
mat.albedoTexture = adt;
mat.emissiveTexture = adt;
mat.emissiveIntensity = 0.5;
```

## Two-sided GUI

By default the GUI is only on the mesh's front face. To make a double-sided info panel:

```ts
plane.material!.backFaceCulling = false;
```

The reverse side will appear mirror-imaged. To "flip" the back side, render the back face with a separate ADT (one with mirrored UVs).

## Alpha / transparency

```ts
adt.background = "rgba(0,0,0,0.5)";    // semi-transparent dark backdrop
```

The mesh material needs alpha mode:

```ts
plane.material!.hasAlpha = true;        // for StandardMaterial
// Or for PBR:
pbrMat.useAlphaFromAlbedoTexture = true;
pbrMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
```

`onlyAlphaTesting` argument in `CreateForMesh` enables alpha-test (cutout) instead of alpha-blend — better for text where you want crisp edges without depth-sort issues.

## VR / XR usage

GUI-on-mesh is the dominant pattern for VR UI in Babylon (alongside 3D GUI controls). A flat panel mesh placed in front of the user works for menus, info displays, virtual screens.

Combine with `mesh.billboardMode = Mesh.BILLBOARDMODE_ALL` to make the panel always face the camera. Or attach to a controller for hand-anchored UI.

In XR, pointer-laser interactions automatically route to GUI controls via `WebXRControllerPointerSelection` (see `12-xr/input-and-controllers.md`).

## Picking precision

For very small GUI textures on a large mesh, picking precision can be off by a pixel. Increase texture resolution or shrink the mesh to match.

For non-quad meshes (a curved screen, a 3D object with GUI mapped to a face), UV layout must be carefully authored so texture coordinates map predictably to the screen.

## Performance

A GUI-on-mesh costs:
- One extra draw call (the mesh itself).
- Texture memory for the ADT (4 bytes per pixel × width × height).
- Per-frame GPU upload when the GUI changes (Babylon auto-uploads on dirty controls).

For mostly-static UI, set `adt.skipMaterialEarlyZ = true` (avoid unnecessary depth pass). Don't update controls every frame; only mark them dirty when their visible state actually changes.

For animated UI elements that update every frame (a moving cursor on a screen, a scrolling text), the GPU upload happens every frame — typically still cheap (~0.5 ms for 1024x512). Profile if you have many GUI-on-mesh panels.

## Cleanup

```ts
adt.dispose();        // disposes the texture
plane.dispose();      // disposes the mesh + material
```

Disposing the texture detaches it from the material. Disposing the mesh removes the material if `mesh.material` was only used by that mesh.

## Patterns

**Wristwatch UI in VR**: tiny plane attached to one of the controllers, ADT showing time / health / inventory count.

**Computer screen in a level**: large plane in the scene, ADT showing fake OS, characters can interact when nearby (proximity-gated picking).

**Sign / placard with text**: plane with text-only ADT (no buttons). Cheaper than a full Standard/PBR material with a dynamic texture.

**Floating tooltip near a mesh**: small plane parented to a TransformNode, `billboardMode = ALL`, text ADT, hidden by default and shown on hover.
