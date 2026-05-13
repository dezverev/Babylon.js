# CustomMaterial & PBRCustomMaterial

`packages/dev/materials/src/custom/customMaterial.ts` — extends `StandardMaterial`.
`packages/dev/materials/src/custom/pbrCustomMaterial.ts` — extends `PBRMaterial`.

The power tools of the materials library. You inherit everything from Standard/PBR (lighting, textures, animations, all the bells and whistles) and inject custom GLSL/WGSL into specific shader stages.

## Why these exist

Three real-world needs:

1. **Add a procedural distortion** to a PBR material without writing a whole shader.
2. **Add a custom uniform** that drives some effect (time, intensity, mask) layered on top of Standard.
3. **Modify the final output** (post-light tint, dither, custom dissolve) without losing access to Standard's full feature set.

Writing a `ShaderMaterial` from scratch means giving up `StandardMaterial`'s years of accumulated polish (shadow handling, fog, lightmaps, alpha modes, sub-meshes, instancing). `CustomMaterial` keeps all of it and adds injection points.

## Construction

```ts
import { CustomMaterial } from "@babylonjs/materials/custom";

const mat = new CustomMaterial("custom", scene);
mat.diffuseTexture = new Texture("/textures/wood.png", scene);   // full StandardMaterial property access

// Add custom uniform:
mat.AddUniform("time", "float", 0);

// Inject code at a shader stage:
mat.Fragment_Custom_Diffuse(`
    float wave = sin(time + vDiffuseUV.y * 20.0) * 0.5 + 0.5;
    diffuseColor *= vec3(1.0, wave, 1.0 - wave);
`);

// Update uniform per frame:
let t = 0;
scene.onBeforeRenderObservable.add(() => {
    t += engine.getDeltaTime() / 1000;
    mat.getEffect()?.setFloat("time", t);
});

mesh.material = mat;
```

## Injection points

`CustomMaterial` exposes these named methods, each a no-op until you call it with shader code:

### Vertex shader

```ts
mat.Vertex_Begin(`/* code */`);                       // top of main()
mat.Vertex_Definitions(`/* code */`);                 // before main, for helper functions / structs
mat.Vertex_MainBegin(`/* code */`);                   // immediately inside main()
mat.Vertex_Before_PositionUpdated(`/* code */`);      // can modify `positionUpdated`
mat.Vertex_Before_NormalUpdated(`/* code */`);        // can modify `normalUpdated`
mat.Vertex_Before_WorldPosComputed(`/* code */`);
mat.Vertex_MainEnd(`/* code */`);                     // bottom of main()
```

### Fragment shader

```ts
mat.Fragment_Begin(`/* code */`);
mat.Fragment_Definitions(`/* code */`);
mat.Fragment_MainBegin(`/* code */`);
mat.Fragment_Custom_Diffuse(`/* code */`);            // can modify diffuseColor
mat.Fragment_Custom_Alpha(`/* code */`);              // can modify alpha
mat.Fragment_Before_Lights(`/* code */`);
mat.Fragment_Before_Fog(`/* code */`);
mat.Fragment_Before_FragColor(`/* code */`);          // can modify finalColor / color
mat.Fragment_MainEnd(`/* code */`);
```

The actual variables in scope differ per slot — see the StandardMaterial fragment source for context. Common ones:

- `diffuseColor: vec3` — base diffuse before lighting
- `alpha: float` — fragment alpha
- `vDiffuseUV: vec2` — uv coords for the diffuse texture
- `vPositionW: vec3` — world position
- `vNormalW: vec3` — world normal
- `viewDirectionW: vec3` — view direction
- `color: vec3` (in `Fragment_Before_FragColor`) — final RGB

`positionUpdated`, `normalUpdated` in vertex stage are mutable accumulators that subsequent code reads.

## Adding uniforms, attributes, samplers

```ts
mat.AddUniform("time", "float", 0);
mat.AddUniform("colorTint", "vec3", [1, 0.5, 0.2]);
mat.AddAttribute("vertexCustomData");
// Add a texture sampler:
mat.AddSampler("myTexture");
mat.getEffect()?.setTexture("myTexture", myTex);
```

These add the declarations to the generated shader header AND wire up runtime binding.

## Concrete recipe: dissolve effect

```ts
const dissolve = new CustomMaterial("dissolve", scene);
dissolve.diffuseTexture = new Texture("/textures/wood.png", scene);
dissolve.AddUniform("dissolveAmount", "float", 0);
dissolve.AddUniform("edgeColor", "vec3", [1, 0.4, 0]);
dissolve.AddSampler("noiseSampler");

dissolve.Fragment_Custom_Alpha(`
    float n = texture2D(noiseSampler, vDiffuseUV * 3.0).r;
    if (n < dissolveAmount) discard;
    if (n < dissolveAmount + 0.05) {
        diffuseColor = edgeColor;
    }
`);

dissolve.getEffect()?.setTexture("noiseSampler", new Texture("/textures/noise.png", scene));

// Animate dissolveAmount from 0 to 1 to make the mesh "burn away".
```

## PBRCustomMaterial

Same idea, extends `PBRMaterial`. Injection point names follow PBR's pipeline:

```ts
import { PBRCustomMaterial } from "@babylonjs/materials/custom";

const m = new PBRCustomMaterial("pbrCustom", scene);
m.albedoColor = new Color3(0.8, 0.8, 0.8);
m.metallic = 0;
m.roughness = 0.4;

m.Fragment_Custom_Albedo(`
    surfaceAlbedo *= 1.0 + sin(vPositionW.y * 20.0) * 0.1;
`);
```

PBR-specific slots include `Fragment_Custom_Albedo`, `Fragment_Custom_MetallicRoughness`, plus all the standard injection points.

## How it works internally

When you call an injection method, the class stores your code string. At shader build time, `CustomMaterial` overrides `_buildCustomShader()` to walk the standard fragment source and substitute the matching `// CUSTOM_*` placeholders with your code. The generated shader is then handed to `Effect` like any other.

You can dump the generated shader to verify:

```ts
console.log(mat.getEffect()?.getVertexShaderSource());
console.log(mat.getEffect()?.getFragmentShaderSource());
```

## Limitations

- Must match GLSL or WGSL syntax used by the underlying material. WGSL injection works but the variable names differ slightly — check the WGSL StandardMaterial source.
- Injection points are fixed; you can't insert code at arbitrary lines.
- Changes to injection code at runtime require recompiling the effect (call `markAsDirty(Material.MiscDirtyFlag)` or just set the injection again).

## When to use what

| Need | Pick |
|---|---|
| Tweak a single shader stage on top of Standard/PBR | `CustomMaterial` / `PBRCustomMaterial` |
| Add a feature to all Standard-using meshes globally | `MaterialPluginBase` (core, more invasive) |
| Visual-graph authoring | `NodeMaterial` (core) |
| Total shader control, no Standard/PBR features | `ShaderMaterial` (core) |

`MaterialPluginBase` (in core, not in this materials library) is the more proper way to extend Standard/PBR for a *reusable* feature you want across many materials. `CustomMaterial` is for a one-off injection per material instance.

## Performance

The generated shader is just StandardMaterial + your inserted lines. Cost = base material cost + your lines. No additional overhead at runtime once compiled. The injection happens once per material at compile time.
