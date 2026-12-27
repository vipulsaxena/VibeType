using System.Collections.Generic;
using UnityEngine;

/// Pictures laid on the letters: prints for balloons, and the glow in the creases of bubble letters.
public static class Prints
{
    /// How much of the flat sheet one repeat of a print covers, in em.
    public const float Repeat = 0.528f;
    const int Size = 1024;
    static readonly Dictionary<string, Texture2D> made = new();
    static readonly Color[] Dots = { Hex("#ff5a1f"), Hex("#ffc814"), Hex("#1f8f4e"), Hex("#2f62f0"), Hex("#ff8a1f") };

    public static Color Hex(string s) => ColorUtility.TryParseHtmlString(s, out var c) ? c : Color.white;

    public static Texture2D Of(string print, Color color)
    {
        var key = print + ColorUtility.ToHtmlStringRGB(color);
        if (made.TryGetValue(key, out var known) && known) return known;
        var pixels = new Color[Size * Size];
        for (var y = 0; y < Size; y++) for (var x = 0; x < Size; x++) pixels[x + y * Size] = At(print, color, (x + 0.5f) / Size, (y + 0.5f) / Size);
        var t = new Texture2D(Size, Size, TextureFormat.RGBA32, true, false) { wrapMode = TextureWrapMode.Repeat, anisoLevel = 8, filterMode = FilterMode.Trilinear };
        t.SetPixels(pixels);
        t.Apply(true, true);
        return made[key] = t;
    }

    static Color At(string print, Color color, float u, float v)
    {
        const float edge = 1.5f / Size;
        switch (print)
        {
            case "checks":
                return (Mathf.FloorToInt(u * 8) + Mathf.FloorToInt(v * 8)) % 2 == 0 ? color : Hex("#fbfbf9");
            case "stripes":
                return Mathf.Repeat((u + v) * 4, 1) < 0.5f ? color : Hex("#fbfbf9");
            case "grid":
            {
                float a = Mathf.Abs(Mathf.Repeat(u * 5, 1) - 0.5f) / 5, b = Mathf.Abs(Mathf.Repeat(v * 5, 1) - 0.5f) / 5;
                return Color.Lerp(Hex("#ee4a2c"), color, Mathf.InverseLerp(0.007f - edge, 0.007f + edge, Mathf.Min(a, b)));
            }
            case "dots":
            {
                int cx = Mathf.FloorToInt(u * 4), cy = Mathf.FloorToInt(v * 4);
                var r = new System.Random(cx * 31 + cy * 7 + 5);
                float px = (cx + 0.5f + ((float)r.NextDouble() - 0.5f) * 0.3f) / 4, py = (cy + 0.5f + ((float)r.NextDouble() - 0.5f) * 0.3f) / 4, size = 0.05f + 0.034f * (float)r.NextDouble();
                var clear = new Color(color.r, color.g, color.b, 0.42f);
                return Color.Lerp(Dots[(cx * 2 + cy) % 5], clear, Mathf.InverseLerp(size - edge, size + edge, Vector2.Distance(new Vector2(u, v), new Vector2(px, py))));
            }
            default: return color;
        }
    }

    /// From the skin (left) to the bottom of a crease (right).
    public static Texture2D Crease(Color skin)
    {
        var key = "crease" + ColorUtility.ToHtmlStringRGB(skin);
        if (made.TryGetValue(key, out var known) && known) return known;
        Color.RGBToHSV(skin, out var h, out var s, out var v);
        var deep = Color.HSVToRGB(Mathf.Repeat(h - 0.015f, 1), Mathf.Min(1, s * 2.4f + 0.35f), v * 0.86f);
        var t = new Texture2D(256, 1, TextureFormat.RGBA32, false, false) { wrapMode = TextureWrapMode.Clamp };
        for (var x = 0; x < 256; x++) t.SetPixel(x, 0, Color.Lerp(skin, deep, Mathf.SmoothStep(0, 1, Mathf.InverseLerp(0.35f, 0.9f, x / 255f))));
        t.Apply(false, true);
        return made[key] = t;
    }
}
