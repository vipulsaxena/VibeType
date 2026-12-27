using System;
using System.Runtime.InteropServices;

/// What the page and the studio say to each other. The page builds the shapes, Unity lights and photographs them.
public static class Bridge
{
    [Serializable] public class Letter
    {
        public int mesh, vertices, indices;
        public string material, print, color;
        public float[] position, rotation, scale;
    }
    [Serializable] public class Shot
    {
        public Letter[] letters;
        public string backdrop, light, look;
        public float lightAngle, turn, tilt, zoom, panX, panY, lens, blur, focus, spanX, spanY, radius;
        public float frameX, frameY, frameW, frameH; // the picture within the canvas, 0 to 1 from the bottom left
        public bool shapes; // false when only light or camera changed
    }

#if UNITY_WEBGL && !UNITY_EDITOR
    [DllImport("__Internal")] static extern IntPtr VibeScene();
    [DllImport("__Internal")] static extern void VibeFree(IntPtr at);
    [DllImport("__Internal")] static extern void VibeFloats(int mesh, int what, float[] into);
    [DllImport("__Internal")] static extern void VibeIndex(int mesh, int[] into);
    [DllImport("__Internal")] static extern void VibePicture(byte[] png, int size);
    [DllImport("__Internal")] static extern void VibeReady();

    public static string Scene() { var at = VibeScene(); var s = Marshal.PtrToStringUTF8(at); VibeFree(at); return s; }
    public static void Floats(int mesh, int what, float[] into) => VibeFloats(mesh, what, into);
    public static void Index(int mesh, int[] into) => VibeIndex(mesh, into);
    public static void Picture(byte[] png) => VibePicture(png, png.Length);
    public static void Ready() => VibeReady();
#else
    public static string Scene() => "{}";
    public static void Floats(int mesh, int what, float[] into) { }
    public static void Index(int mesh, int[] into) { }
    public static void Picture(byte[] png) { }
    public static void Ready() { }
#endif
}
