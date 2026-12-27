using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using UnityEngine;
using UnityEngine.Experimental.Rendering;
using UnityEngine.Rendering;

/// Draws what the page puts on the tape. The page decides what stands where and how it is lit; every picture is drawn here,
/// synchronously, whenever the page calls `Run`. Nothing is drawn between two calls.
public class Studio : MonoBehaviour
{
    const int TEXTURE = 1, INDEX = 2, TARGET = 3, FREE = 4, SET = 5, CLEAR = 6, DRAW = 7, MIPS = 8;

#if UNITY_WEBGL && !UNITY_EDITOR
    [DllImport("__Internal")] static extern void VibeTape(float[] into, int room);
    [DllImport("__Internal")] static extern void VibeBytes(int slot, byte[] into);
    [DllImport("__Internal")] static extern void VibeReady(int most);
    [DllImport("__Internal")] static extern void VibeSay(string what);
#else
    static void VibeTape(float[] into, int room) { }
    static void VibeBytes(int slot, byte[] into) { }
    static void VibeReady(int most) { }
    static void VibeSay(string what) { }
#endif

    readonly Dictionary<int, Texture> textures = new();
    readonly Dictionary<int, GraphicsBuffer> indices = new();
    readonly Dictionary<(int, int), Material> materials = new();
    readonly Dictionary<int, Shader> shaders = new();
    readonly Dictionary<int, Vector4[]> packs = new(); // one array for each length: Unity fixes the length at the first use
    readonly int[] slots = new int[16];
    static readonly int U = Shader.PropertyToID("U");
    float[] tape = new float[1 << 16];
    MaterialPropertyBlock paint;
    CommandBuffer to;

    void Start()
    {
        paint = new MaterialPropertyBlock();
        to = new CommandBuffer { name = "Vibe" };
        for (var i = 0; i < slots.Length; i++) slots[i] = Shader.PropertyToID("T" + i);
        Application.logMessageReceived += (what, _, kind) => { if (kind != LogType.Log) VibeSay(what); };
        VibeReady(SystemInfo.maxTextureSize);
    }

    /// Called by the page with how many numbers are on the tape.
    public void Run(int size)
    {
        if (tape.Length < size) tape = new float[Mathf.NextPowerOfTwo(size)];
        VibeTape(tape, size);
        var t = 0;
        to.SetInvertCulling(true); // the page counts the corners of a face the other way round
        RenderTargetIdentifier? at = null; Rect box = default; // where is drawn: a new buffer has to be told again
        int N() => (int)tape[t++];
        void Flush() { Graphics.ExecuteCommandBuffer(to); to.Clear(); to.SetInvertCulling(true); if (at.HasValue) { to.SetRenderTarget(at.Value); to.SetViewport(box); } }
        while (t < size)
            switch (N())
            {
                case TEXTURE:
                {
                    int id = N(), w = N(), h = N(), kind = N(), soft = N(), round = N(), slot = N(), bytes = N();
                    var format = kind switch { 0 => TextureFormat.RGBAFloat, 1 => TextureFormat.RGBAHalf, 2 => TextureFormat.RGBA32, 3 => TextureFormat.RGFloat, _ => TextureFormat.RFloat };
                    if (!(textures.TryGetValue(id, out var had) && had is Texture2D x && x.width == w && x.height == h && x.format == format))
                    {
                        if (had) { Flush(); DestroyImmediate(had); }
                        textures[id] = x = new Texture2D(w, h, format, false, true) { filterMode = soft > 0 ? FilterMode.Bilinear : FilterMode.Point, wrapMode = round > 0 ? TextureWrapMode.Repeat : TextureWrapMode.Clamp, anisoLevel = 0 };
                    }
                    else Flush();
                    var raw = Room(bytes);
                    VibeBytes(slot, raw);
                    x.LoadRawTextureData(raw);
                    x.Apply(false, false);
                    break;
                }
                case INDEX:
                {
                    int id = N(), count = N(), slot = N();
                    if (indices.Remove(id, out var had)) { Flush(); had.Dispose(); }
                    var raw = new byte[count * 4];
                    VibeBytes(slot, raw);
                    var b = new GraphicsBuffer(GraphicsBuffer.Target.Index, count, 4);
                    b.SetData(raw);
                    indices[id] = b;
                    break;
                }
                case TARGET:
                {
                    int id = N(), w = N(), h = N(), kind = N(), samples = N(), depth = N(), mips = N(), soft = N();
                    if (textures.TryGetValue(id, out var had) && had) { Flush(); ((RenderTexture)had).Release(); DestroyImmediate(had); }
                    var format = kind switch { 0 => GraphicsFormat.R32G32B32A32_SFloat, 1 => GraphicsFormat.R16G16B16A16_SFloat, _ => GraphicsFormat.R8G8B8A8_UNorm };
                    var made = new RenderTexture(new RenderTextureDescriptor(w, h) { graphicsFormat = format, depthStencilFormat = depth > 0 ? GraphicsFormat.D24_UNorm_S8_UInt : GraphicsFormat.None, msaaSamples = Mathf.Max(1, samples), useMipMap = mips > 0, autoGenerateMips = false, volumeDepth = 1, dimension = TextureDimension.Tex2D })
                    { filterMode = mips > 0 ? FilterMode.Trilinear : soft > 0 ? FilterMode.Bilinear : FilterMode.Point, wrapMode = TextureWrapMode.Clamp };
                    made.Create();
                    textures[id] = made;
                    break;
                }
                case FREE:
                {
                    int what = N(), id = N();
                    Flush();
                    if (what == 1) { if (indices.Remove(id, out var b)) b.Dispose(); }
                    else if (textures.Remove(id, out var x) && x) { if (x is RenderTexture r) r.Release(); DestroyImmediate(x); }
                    break;
                }
                case SET:
                {
                    int id = N(); box = new Rect(tape[t], tape[t + 1], tape[t + 2], tape[t + 3]); t += 4;
                    at = id < 0 ? BuiltinRenderTextureType.CameraTarget : textures[id];
                    to.SetRenderTarget(at.Value);
                    to.SetViewport(box);
                    break;
                }
                case CLEAR:
                {
                    int flags = N();
                    to.ClearRenderTarget((flags & 2) > 0, (flags & 1) > 0, new Color(tape[t], tape[t + 1], tape[t + 2], tape[t + 3]));
                    t += 4;
                    break;
                }
                case DRAW:
                {
                    int shader = N(), state = N(), index = N(), count = N(), copies = N(), pictures = N(), numbers = N();
                    paint.Clear();
                    for (var i = 0; i < pictures; i++)
                    {
                        // twice the number of a picture, and one more for the depth of a target
                        var id = N();
                        if (id < 0 || !textures.TryGetValue(id >> 1, out var x) || !x) paint.SetTexture(slots[i], Texture2D.blackTexture);
                        else if ((id & 1) > 0) paint.SetTexture(slots[i], (RenderTexture)x, RenderTextureSubElement.Depth);
                        else paint.SetTexture(slots[i], x);
                    }
                    if (numbers > 0)
                    {
                        if (!packs.TryGetValue(numbers, out var pack)) packs[numbers] = pack = new Vector4[numbers];
                        for (var i = 0; i < numbers; i++, t += 4) pack[i] = new Vector4(tape[t], tape[t + 1], tape[t + 2], tape[t + 3]);
                        paint.SetVectorArray(U, pack);
                    }
                    var m = Made(shader, state);
                    if (!m) break;
                    if (index >= 0) to.DrawProcedural(indices[index], Matrix4x4.identity, m, 0, MeshTopology.Triangles, count, copies, paint);
                    else to.DrawProcedural(Matrix4x4.identity, m, 0, MeshTopology.Triangles, count, copies, paint);
                    break;
                }
                case MIPS: to.GenerateMips((RenderTexture)textures[N()]); break;
                default: VibeSay($"The tape is damaged at {t - 1}"); to.Clear(); return;
            }
        to.SetInvertCulling(false);
        Graphics.ExecuteCommandBuffer(to); to.Clear();
    }

    /// Room for numbers on their way in, kept for the next ones of the same size: what moves is sent with every picture.
    byte[] Room(int bytes)
    {
        if (rooms.TryGetValue(bytes, out var r)) return r;
        if (rooms.Count > 24) rooms.Clear();
        return rooms[bytes] = new byte[bytes];
    }
    readonly Dictionary<int, byte[]> rooms = new();

    /// `state` holds, from its lowest bits: which side is left out (2), depth test (3), writes depth (1), writes colour (1), and four ways to mix (4 each).
    Material Made(int shader, int state)
    {
        if (materials.TryGetValue((shader, state), out var m)) return m;
        if (!shaders.TryGetValue(shader, out var s))
        {
            s = shaders[shader] = Resources.Load<Shader>($"S{shader}");
            if (!s) VibeSay($"Shader {shader} is missing");
        }
        if (!s) return materials[(shader, state)] = null;
        m = new Material(s) { hideFlags = HideFlags.HideAndDontSave };
        int Bits(int n) { var v = state & ((1 << n) - 1); state >>= n; return v; }
        var key = state;
        m.SetFloat("_Cull", Bits(2)); m.SetFloat("_Test", Bits(3) switch { 0 => (float)CompareFunction.Always, 1 => (float)CompareFunction.LessEqual, 2 => (float)CompareFunction.Less, 3 => (float)CompareFunction.Equal, 4 => (float)CompareFunction.GreaterEqual, 5 => (float)CompareFunction.Greater, 6 => (float)CompareFunction.NotEqual, _ => (float)CompareFunction.Never });
        m.SetFloat("_Deep", Bits(1)); m.SetFloat("_Mask", Bits(1) > 0 ? 15 : 0);
        m.SetFloat("_From", Bits(4)); m.SetFloat("_Onto", Bits(4)); m.SetFloat("_FromA", Bits(4)); m.SetFloat("_OntoA", Bits(4));
        return materials[(shader, key)] = m;
    }
}
