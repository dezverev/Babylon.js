# GridMaterial

`packages/dev/materials/src/grid/gridMaterial.ts`

Procedural grid lines drawn in the fragment shader. No texture. Indispensable for prototype scenes, level editors, terrain references, and engineering visualizations.

## Construction

```ts
import { GridMaterial } from "@babylonjs/materials/grid";

const grid = new GridMaterial("grid", scene);
grid.gridRatio = 1;
grid.mainColor = new Color3(0, 0, 0);
grid.lineColor = new Color3(1, 1, 1);
grid.opacity = 0.99;
grid.minorUnitVisibility = 0.45;
grid.majorUnitFrequency = 10;

ground.material = grid;
```

## Properties

| Property | Default | Effect |
|---|---|---|
| `mainColor` | `Color3(1,1,1)` | Background colour (between lines) |
| `lineColor` | `Color3(0,0,0)` | Colour of grid lines |
| `gridRatio` | `1.0` | Distance between minor lines (world units) |
| `majorUnitFrequency` | `10` | Major line appears every Nth minor line |
| `minorUnitVisibility` | `0.33` | Opacity multiplier on minor lines (0..1) |
| `opacity` | `1.0` | Overall material opacity |
| `useMaxLine` | `false` | Use max() blending instead of additive for line color |
| `preMultiplyAlpha` | `false` | Apply pre-multiplied alpha |

## Common configurations

**Engineering blueprint:**
```ts
grid.mainColor  = new Color3(0.05, 0.1, 0.2);   // navy
grid.lineColor  = new Color3(0.5, 0.7, 1);
grid.gridRatio  = 0.5;
grid.majorUnitFrequency = 10;
grid.minorUnitVisibility = 0.2;
```

**Floor reference for game prototype:**
```ts
grid.mainColor  = new Color3(0.95, 0.95, 0.95);
grid.lineColor  = new Color3(0, 0, 0);
grid.gridRatio  = 1;
grid.majorUnitFrequency = 10;
grid.minorUnitVisibility = 0.45;
grid.opacity    = 0.99;
```

**Transparent grid overlay** (let the underlying material show through):
```ts
grid.opacity = 0.5;
grid.mainColor = new Color3(1, 1, 1);
grid.lineColor = new Color3(0, 0, 0);
grid.alphaMode = Constants.ALPHA_COMBINE;
```

## How it works

The shader uses `fract(worldPos / gridRatio)` to find the distance to the nearest grid line, then `dFdx` / `dFdy` to compute screen-space derivatives for anti-aliased line rendering. Lines stay crisp regardless of camera distance — no moire, no shimmering.

Because lines are computed in world space, the grid stays aligned with the world when the mesh rotates. To rotate the grid with the mesh, you'd need a custom shader.

## Performance

Essentially free. Six instructions plus a couple of `dFdx` calls. Use it liberally.

## Limitations

- No texture-based variants (no different patterns per axis).
- No "fade with distance" built in. To fade out far-away lines, layer with a custom post or use fog (`scene.fogEnabled = true`).
- Doesn't support shadows by default. Apply `material.disableLighting = false` (it's `true` by default for grids) if you need self-shadowing.

## Pairing with terrain

Common pattern for height-mapped terrain prototypes:

```ts
const ground = MeshBuilder.CreateGroundFromHeightMap("g", "/heightmap.png", { width: 100, height: 100, subdivisions: 200, minHeight: 0, maxHeight: 5 }, scene);
ground.material = grid;
```

Lines drape over the elevation — instant readable terrain visualization.

## When to use something else

- For pixel-perfect engineering grids (e.g. game level editor with snapping), draw the grid via a `LineSystem` or `LinesMesh` for explicit control over each line.
- For repeating patterned textures (hex grid, brick), use `ProceduralTexture` instead of a custom shader.
- For minimaps, use a `DynamicTexture` with `drawText` — not a 3D grid.
