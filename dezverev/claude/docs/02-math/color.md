# Color3 and Color4

Defined in `packages/dev/core/src/Maths/math.color.ts`. Babylon stores all colours as **linear-space floats in [0, 1]**. Conversion to gamma space happens only at the boundary (textures, swatches, picker UI, hex strings).

## Class shapes

```ts
export class Color3 implements Tensor<Tuple<number, 3>, IColor3Like>, IColor3Like
    // math.color.ts:34
    constructor(r = 0, g = 0, b = 0);   // math.color.ts:59
    public r: number;
    public g: number;
    public b: number;

export class Color4 implements Tensor<Tuple<number, 4>, IColor4Like>, IColor4Like
    // math.color.ts:1019
    constructor(r = 0, g = 0, b = 0, a = 1);   // math.color.ts:1045
    public r: number;
    public g: number;
    public b: number;
    public a: number;
```

Components are plain public fields - no getters or dirty flags. Both classes plant the V8 hidden-class hack at their declaration (`math.color.ts:42`, `math.color.ts:1027`).

## Construction and conversion

```ts
// Direct
new Color3(1, 0.5, 0);
new Color4(1, 0.5, 0, 0.8);

// Color3 <-> Color4
c3.toColor4(alpha = 1): Color4;                     // math.color.ts:133
Color4.FromColor3(color3, alpha = 1): Color4;       // math.color.ts:1836

// Integer (0..255) inputs
Color3.FromInts(r, g, b): Color3;                   // math.color.ts:825
Color4.FromInts(r, g, b, a): Color4;                // math.color.ts:1871

// Hex strings
Color3.FromHexString("#FF8000"): Color3;            // math.color.ts:792
Color4.FromHexString("#FF8000C0"): Color4;          // math.color.ts:1717
c3.toHexString(): string;                           // math.color.ts:593
c4.toHexString(returnAsColor3 = false): string;     // math.color.ts:1598

// Arrays
Color3.FromArray(array, offset = 0);                // math.color.ts:802
Color3.FromArrayToRef(array, offset, result);       // math.color.ts:812
Color4.FromArray(array, offset = 0);                // math.color.ts:1846
Color4.FromArrayToRef(array, offset, result);       // math.color.ts:1856
```

### Standard colour singletons (Color3 only)

```ts
Color3.Red();      // (1, 0, 0)         math.color.ts:929
Color3.Green();    // (0, 1, 0)         math.color.ts:936
Color3.Blue();     // (0, 0, 1)         math.color.ts:943
Color3.Black();    // (0, 0, 0)         math.color.ts:950
Color3.White();    // (1, 1, 1)         math.color.ts:965
Color3.Purple();   // (0.5, 0, 0.5)     math.color.ts:972
Color3.Magenta();  // (1, 0, 1)         math.color.ts:979
Color3.Yellow();   // (1, 1, 0)         math.color.ts:986
Color3.Gray();     // (0.5, 0.5, 0.5)   math.color.ts:993
Color3.Teal();     // (0, 1, 1)         math.color.ts:1000
Color3.Random();   // RandomRange-based math.color.ts:1007
```

Color4 omits these (use `Color4.FromColor3(Color3.Red(), 1)`).

## Color space conversions: linear vs gamma

Babylon's rendering pipeline operates in **linear RGB**. Texture data and rendered output are gamma-encoded (typically sRGB, gamma ≈ 2.2). The constants live at `math.constants.ts:1-11`:

```ts
export const ToGammaSpace = 1 / 2.2;   // exponent for linear -> gamma
export const ToLinearSpace = 2.2;      // exponent for gamma -> linear
```

### The fast approximation

```ts
c.toLinearSpace(exact = false): Color3;             // math.color.ts:672
c.toLinearSpaceToRef(target, exact = false);        // math.color.ts:684
c.toGammaSpace(exact = false): Color3;              // math.color.ts:702
c.toGammaSpaceToRef(target, exact = false);         // math.color.ts:714
// Color4 has matching methods, math.color.ts:1644-1700.
```

The fast path uses `Math.pow(value, 2.2)` or `Math.pow(value, 1/2.2)` - cheap, approximately matches sRGB.

### The exact sRGB curve

`exact = true` switches to the piecewise sRGB transfer function (`math.color.ts:9-29`):

```ts
function ColorChannelToLinearSpaceExact(color: number): number {
    if (color <= 0.04045) return 0.0773993808 * color;
    return Math.pow(0.947867299 * (color + 0.055), 2.4);
}
function ColorChannelToGammaSpaceExact(color: number): number {
    if (color <= 0.0031308) return 12.92 * color;
    return 1.055 * Math.pow(color, 0.41666) - 0.055;
}
```

Use `exact` for texture authoring, asset import (glTF colour factors), and anywhere you compare to an sRGB tool's output. Use the default fast path inside rendering hot loops.

### Hex strings are interpreted as gamma sRGB

`Color3.FromHexString("#80C0FF")` converts the hex bytes to 0..1 floats *without* gamma decoding - the resulting Color3 is in *gamma space*. If you want a linear colour, follow up with `.toLinearSpace()`.

```ts
import { Color3 } from "@babylonjs/core/Maths/math.color";

const linearOrange = Color3.FromHexString("#ff7f00").toLinearSpace(true);
```

This catches a lot of people: a colour you eyeballed in a hex picker shows up duller than expected after `toLinearSpace` because *both* the input and the output are correct - the picker is in gamma space, the renderer needs linear.

## HSV

Only Color3 has an HSV converter:

```ts
Color3.FromHSV(hue, saturation, value): Color3;                       // math.color.ts:781
Color3.HSVtoRGBToRef(hue, sat, val, result): T;                       // math.color.ts:739
```

- `hue` in degrees `[0, 360]`
- `saturation`, `value` in `[0, 1]`

The conversion happens at `math.color.ts:740-771` using the chroma/x decomposition. The resulting RGB is in *gamma* space (matches the typical colour-picker UX). Convert to linear if you intend to feed it to the material.

```ts
// Animated rainbow hue (gamma space)
const tmp = Color3.Black();
scene.onBeforeRenderObservable.add(() => {
    const t = (performance.now() / 30) % 360;
    Color3.HSVtoRGBToRef(t, 1, 1, tmp);
    material.albedoColor.copyFrom(tmp).toLinearSpaceToRef(material.albedoColor);
});
```

There is no built-in `RGB->HSV` helper in the math module; the inspector and colour picker UI implement it themselves.

## Arithmetic

Same `foo` / `fooInPlace` / `fooToRef` triplets as Vector3:

```ts
c.add(other);              // math.color.ts:1116 (Color4)
c.addInPlace(other);
c.addToRef(other, result);
c.subtract(other);
c.subtractInPlace(other);
c.subtractToRef(other, result);
c.multiply(other);                   // componentwise mul - "modulate"
c.multiplyInPlace(other);
c.multiplyToRef(other, result);
c.multiplyByFloats(r, g, b[, a]);
c.scale(scale);
c.scaleToRef(scale, result);
c.scaleAndAddToRef(scale, result);
c.clampToRef(min, max, result);
```

Color3 has `toLuminance()` (`math.color.ts:149`) computing `0.3 r + 0.59 g + 0.11 b` (the same coefficients SMPTE 240M uses for greyscale).

## Interpolation

```ts
Color3.Lerp(start, end, amount): Color3;            // math.color.ts:836
Color3.LerpToRef(start, end, amount, result);       // math.color.ts:849
Color3.Hermite(v1, t1, v2, t2, amount);             // math.color.ts:864
Color3.Hermite1stDerivative(...);                   // math.color.ts:887
Color3.Hermite1stDerivativeToRef(...);              // math.color.ts:910

Color4.Lerp(left, right, amount): Color4;           // math.color.ts:1732
Color4.LerpToRef(left, right, amount, result);      // math.color.ts:1744
Color4.Hermite(v1, t1, v2, t2, amount);             // math.color.ts:1761
Color4.Hermite1stDerivative(...);                   // math.color.ts:1791
Color4.Hermite1stDerivativeToRef(...);              // math.color.ts:1814
```

**Lerp linearly in the colour space you are in.** Lerping in gamma space "looks wrong" through dark regions because gamma is a nonlinear curve - so for smooth fades, convert to linear, lerp, convert back. The engine does its lerps in linear when it controls the pipeline (e.g. fog, particle gradients).

## Vertex colour helpers

```ts
Color4.CheckColors4(colors: number[], count: number): number[];   // math.color.ts:1882
```

Pads a flat float buffer to a multiple of 4 components - used by mesh ingestion when a vertex buffer is rgb but the renderer expects rgba.

## TmpColors

```ts
export class TmpColors {                            // math.color.ts:1908
    public static Color3: Color3[] = BuildArray(3, Color3.Black);
    public static Color4: Color4[] = BuildArray(3, () => new Color4(0, 0, 0, 0));
}
```

Three slots of each. Use them in render callbacks (lighting accumulation, fog blending) instead of `new Color3()`.

## IColor3Like / IColor4Like

These shape interfaces (`math.like.ts`) let any `{ r, g, b }` literal be passed where a Color3 is expected, and they enable structural typing across worker boundaries. All static methods that take colours type their parameters with `DeepImmutable<IColor3Like>` so a plain object literal works:

```ts
material.diffuseColor = { r: 1, g: 0.5, b: 0.2 } as Color3;
// works, but you lose the methods - prefer `new Color3(...)` if you'll mutate.
```

## Common pitfalls

1. **Hex inputs are sRGB.** `Color3.FromHexString` does *not* gamma-decode. Call `.toLinearSpace()` if you are feeding the colour to PBR materials.
2. **Lerping looks dim through black.** Switch to linear space, lerp, switch back.
3. **Don't mutate `Color3.White()` etc.** They allocate fresh on every call (no read-only singleton). If you need a constant, cache it once.
4. **`luminance()` does not exist; `toLuminance()` does** (`math.color.ts:149`).
5. **Color3.HSVtoRGBToRef outputs gamma-space**, regardless of how you read the name.

## See also

- `vectors.md` — Color3 is shape-compatible with `IVector3Like` for some APIs (e.g. fog colour).
- `coordinate-systems.md` — irrelevant here, but linear/gamma is the analogous "convention everyone forgets".
