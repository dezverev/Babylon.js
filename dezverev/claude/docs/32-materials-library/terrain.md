# TerrainMaterial

`packages/dev/materials/src/terrain/terrainMaterial.ts`

Three-way texture splatting driven by a splat map (R/G/B channels select which of three textures to show). The classic technique for game terrain with multiple ground types (grass, dirt, rock).

## Construction

```ts
import { TerrainMaterial } from "@babylonjs/materials/terrain";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";

const terrain = new TerrainMaterial("terrain", scene);
terrain.mixTexture = new Texture("/textures/mixMap.png", scene);

terrain.diffuseTexture1 = new Texture("/textures/grass.png", scene);
terrain.diffuseTexture2 = new Texture("/textures/dirt.png", scene);
terrain.diffuseTexture3 = new Texture("/textures/rock.png", scene);

// Optional normal maps:
terrain.bumpTexture1 = new Texture("/textures/grass_normal.png", scene);
terrain.bumpTexture2 = new Texture("/textures/dirt_normal.png", scene);
terrain.bumpTexture3 = new Texture("/textures/rock_normal.png", scene);

groundMesh.material = terrain;
```

## Properties

| Property | Effect |
|---|---|
| `mixTexture` | The splat map. R channel = texture 1 weight; G = texture 2; B = texture 3 |
| `diffuseTexture1` / `diffuseTexture2` / `diffuseTexture3` | Three ground textures to blend |
| `bumpTexture1` / `bumpTexture2` / `bumpTexture3` | Optional normal maps for each |
| `diffuseColor` | Tint applied after blending |
| `specularColor` | Standard specular tint |
| `disableLighting` | Skip all lighting (debug or pure-diffuse use) |

The shader samples all three diffuse textures and blends them weighted by the splat map's R/G/B at the current UV. R + G + B doesn't need to sum to 1 — the shader normalizes.

## Splat map authoring

In an image editor:
1. Open the heightmap or a flat black 1024×1024 image at the size of your terrain.
2. Paint with **pure red** (255,0,0) where you want grass to dominate.
3. **Pure green** (0,255,0) for dirt.
4. **Pure blue** (0,0,255) for rock.
5. Use partial colors for blends (e.g. (128,128,0) for half-grass-half-dirt).
6. Save as PNG. Use as `mixTexture`.

## UV scaling

Each diffuse texture inherits the mesh's UV scale. To make diffuse textures tile more often than the splat map:

```ts
terrain.diffuseTexture1.uScale = 20;
terrain.diffuseTexture1.vScale = 20;
// Splat map (mixTexture) stays at default 1:1
```

This way the splat map covers the whole terrain once but grass/dirt/rock textures tile densely. Typical: splat = 1:1, diffuse = 10–50:1 depending on terrain size.

## Geometry pairing

Best paired with a `GroundMesh` from `CreateGroundFromHeightMap`:

```ts
const ground = MeshBuilder.CreateGroundFromHeightMap("g", "/heightmap.png",
    { width: 256, height: 256, subdivisions: 200, minHeight: 0, maxHeight: 30, updatable: false },
    scene
);
ground.material = terrain;
```

See `25-terrain/ground-builders.md`.

## Performance

Each pixel samples 6 textures (3 diffuse + 3 bump) plus the splat map = 7 texture reads. Comparable to a single PBR material. On mobile this is acceptable; on Quest it's borderline if combined with shadows.

Optimizations:
- Skip bump textures when not needed (`bumpTextureN = null`) — saves 3 fetches.
- Use a lower-res splat map (terrain detail won't suffer).
- Disable lighting for distant terrain (`terrain.disableLighting = true`).

## Limitations

- Only 3 textures. For 4-way splatting (e.g. grass/dirt/rock/sand), you'd need a second splat map and shader fork. Some forks of this material exist; not in this package.
- No support for per-tile detail textures (e.g. close-up moss layered on grass).
- Doesn't combine with PBR — purely Standard-style lighting.

## Adding a heightmap visualization

For a debug overlay showing the splat zones:

```ts
const debug = new StandardMaterial("debug", scene);
debug.diffuseTexture = terrain.mixTexture;
debug.disableLighting = true;
// swap onto the ground temporarily to verify splat painting
```

## Alternatives

- **NodeMaterial** with manual splatting blocks — full PBR support, more flexible, more work to author.
- **TriPlanarMaterial** (`tri-planar.md`) — no splat map required, blends based on world-space normals. Great for cliffs and overhangs where UVs don't behave.
- **Manual shader** — for 4+ way splatting or specialized tricks (slope-based blending, height-based blending), fork the TerrainMaterial shader and extend.
