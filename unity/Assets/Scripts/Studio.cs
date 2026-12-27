using System.Collections;
using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

/// Lights, frames and photographs what the page hands over. The page calls `Show` and `Shoot` by name.
public class Studio : MonoBehaviour
{
    [SerializeField] Camera cam;
    [SerializeField] Light key, rim;
    [SerializeField] ReflectionProbe room;
    [SerializeField] Renderer wall;
    [SerializeField] Volume volume;
    [SerializeField] Material solid, clear, panel;

    readonly List<GameObject> letters = new();
    readonly List<GameObject> panels = new();
    readonly Dictionary<string, Material> materials = new();
    MaterialPropertyBlock paint;
    Bridge.Shot shot;
    string rig = "";
    int still;

    // lamps of each rig: width, height, position, brightness
    static readonly Dictionary<string, (float w, float h, Vector3 at, float power, string tint)[]> Rigs = new()
    {
        ["softbox"] = new[] { (11f, 7f, new Vector3(-3, 12, -5), 7f, "#ffffff"), (5f, 11f, new Vector3(-13, 2, -5), 4f, "#eaf1ff"), (1.3f, 13f, new Vector3(12, 2, -7), 9f, "#fff1e2"), (1f, 13f, new Vector3(14.5f, 2, -1), 6f, "#ffffff"), (9f, 3f, new Vector3(3, -10, -8), 1.4f, "#ffe9da"), (15f, 5f, new Vector3(1, 7, -15), 1.5f, "#fffaf4") },
        ["strips"] = new[] { (1.2f, 18f, new Vector3(-9, 0, -8), 13f, "#ffffff"), (1.2f, 18f, new Vector3(9, 0, -8), 13f, "#ffffff"), (16f, 1.2f, new Vector3(0, 12, -4), 12f, "#ffffff"), (14f, 0.8f, new Vector3(0, -9, -8), 3f, "#ffffff") },
        ["gels"] = new[] { (5f, 13f, new Vector3(-12, 2, -5), 20f, "#4d7bff"), (5f, 13f, new Vector3(12, 1, -5), 18f, "#ff3d86"), (8f, 4f, new Vector3(0, 12, -5), 6f, "#fff3e6"), (8f, 2f, new Vector3(0, -10, -7), 3f, "#ff9a3d") },
        ["daylight"] = new[] { (5f, 5f, new Vector3(-6, 11, -8), 16f, "#fff0d2"), (16f, 9f, new Vector3(4, 12, 5), 3f, "#dcebff"), (14f, 10f, new Vector3(0, 14, -9), 2.4f, "#cfe4ff"), (14f, 4f, new Vector3(0, -10, -7), 1.6f, "#fff0dd") },
    };
    static readonly Dictionary<string, (string key, float power, float rim, string low)> Mood = new()
    {
        ["softbox"] = ("#fffaf2", 1.5f, 0.8f, "#8d9199"), ["strips"] = ("#ffffff", 0.9f, 1.8f, "#1b1c21"), ["gels"] = ("#ffd6ea", 1.4f, 1.8f, "#3f4390"), ["daylight"] = ("#fff1d6", 2.4f, 1.6f, "#a9bdd2"),
    };

    void Start()
    {
        paint = new MaterialPropertyBlock();
        Bridge.Ready();
    }

    /// Called by the page after anything changed.
    public void Show()
    {
        shot = JsonUtility.FromJson<Bridge.Shot>(Bridge.Scene());
        if (shot.shapes) Build();
        Light();
        Frame();
        Finish();
        Wake();
    }

    void Build()
    {
        foreach (var g in letters) { Destroy(g.GetComponent<MeshFilter>().sharedMesh); Destroy(g); }
        letters.Clear();
        foreach (var l in shot.letters)
        {
            var g = new GameObject("Letter") { layer = 0 };
            g.transform.SetParent(transform, false);
            // the page counts depth towards the viewer, Unity away from them
            g.transform.localPosition = new Vector3(l.position[0], l.position[1], -l.position[2]);
            g.transform.localRotation = new Quaternion(-l.rotation[0], -l.rotation[1], l.rotation[2], l.rotation[3]);
            g.transform.localScale = new Vector3(l.scale[0], l.scale[1], l.scale[2]);
            g.AddComponent<MeshFilter>().sharedMesh = Read(l);
            var r = g.AddComponent<MeshRenderer>();
            r.sharedMaterial = Skin(l);
            r.shadowCastingMode = ShadowCastingMode.On;
            letters.Add(g);
        }
    }

    static Mesh Read(Bridge.Letter l)
    {
        float[] p = new float[l.vertices * 3], n = new float[l.vertices * 3], u = new float[l.vertices * 2];
        var index = new int[l.indices];
        Bridge.Floats(l.mesh, 0, p); Bridge.Floats(l.mesh, 1, n); Bridge.Floats(l.mesh, 2, u); Bridge.Index(l.mesh, index);
        Vector3[] pos = new Vector3[l.vertices], nor = new Vector3[l.vertices];
        var uv = new Vector2[l.vertices];
        for (var i = 0; i < l.vertices; i++)
        {
            pos[i] = new Vector3(p[i * 3], p[i * 3 + 1], -p[i * 3 + 2]);
            nor[i] = new Vector3(n[i * 3], n[i * 3 + 1], -n[i * 3 + 2]);
            uv[i] = new Vector2(u[i * 2], u[i * 2 + 1]);
        }
        // mirrored in depth, so every triangle has to be read the other way round
        for (var t = 0; t < index.Length; t += 3) (index[t + 1], index[t + 2]) = (index[t + 2], index[t + 1]);
        var m = new Mesh { indexFormat = IndexFormat.UInt32 };
        m.SetVertices(pos); m.SetNormals(nor); m.SetUVs(0, uv);
        m.SetTriangles(index, 0);
        m.RecalculateBounds();
        return m;
    }

    Material Skin(Bridge.Letter l)
    {
        var id = l.material + l.print + l.color;
        if (materials.TryGetValue(id, out var known)) return known;
        var color = Prints.Hex(l.color);
        bool see = l.material == "glass" || l.print == "dots";
        var m = new Material(see ? clear : solid);
        void Set(Color c, Texture t, float metal, float smooth, float coat)
        {
            m.SetColor("_BaseColor", c); m.SetTexture("_BaseMap", t);
            m.SetFloat("_Metallic", metal); m.SetFloat("_Smoothness", smooth);
            m.SetFloat("_ClearCoatMask", coat); m.SetFloat("_ClearCoatSmoothness", 0.97f);
        }
        switch (l.material)
        {
            case "chrome": Set(color, null, 1, 0.97f, 0); break;
            case "glass": Set(new Color(color.r, color.g, color.b, 0.28f), null, 0, 0.98f, 1); break;
            case "bubble": Set(Color.white, Prints.Crease(color), 0, 0.62f, 0.5f); break;
            case "print" when l.print != "gloss":
                Set(Color.white, Prints.Of(l.print, color), 0, 0.72f, 1);
                m.SetTextureScale("_BaseMap", Vector2.one / Prints.Repeat);
                break;
            default: Set(color, null, 0, 0.7f, 1); break;
        }
        return materials[id] = m;
    }

    void Light()
    {
        var mood = Mood[shot.light];
        float a = -shot.lightAngle * Mathf.Deg2Rad, reach = shot.radius + 6;
        key.transform.position = new Vector3(Mathf.Sin(a) * 0.75f, 0.75f, -1).normalized * reach;
        key.transform.LookAt(Vector3.zero);
        key.color = Prints.Hex(mood.key); key.intensity = mood.power;
        rim.transform.position = new Vector3(-Mathf.Sin(a) * 6 - 1.5f, 4, 6);
        rim.transform.LookAt(Vector3.zero);
        rim.intensity = mood.rim;

        var back = Prints.Hex(shot.backdrop);
        wall.GetPropertyBlock(paint);
        paint.SetColor("_BaseColor", back);
        wall.SetPropertyBlock(paint);

        var id = shot.light + shot.backdrop + Mathf.Round(shot.lightAngle / 5);
        if (id == rig) return;
        rig = id;
        foreach (var p in panels) Destroy(p);
        panels.Clear();
        var turn = Quaternion.Euler(0, a * Mathf.Rad2Deg * 0.6f, 0);
        foreach (var (w, h, at, power, tint) in Rigs[shot.light])
        {
            var p = GameObject.CreatePrimitive(PrimitiveType.Quad);
            Destroy(p.GetComponent<Collider>());
            p.layer = 30; // only the reflection probe sees the lamps
            p.transform.position = turn * at;
            p.transform.rotation = Quaternion.LookRotation(p.transform.position);
            p.transform.localScale = new Vector3(w, h, 1);
            var r = p.GetComponent<Renderer>();
            r.sharedMaterial = panel;
            r.shadowCastingMode = ShadowCastingMode.Off;
            var block = new MaterialPropertyBlock();
            block.SetColor("_BaseColor", Prints.Hex(tint).linear * power);
            r.SetPropertyBlock(block);
            panels.Add(p);
        }
        var low = Prints.Hex(mood.low);
        room.backgroundColor = Color.Lerp(low, back, 0.3f);
        RenderSettings.ambientMode = AmbientMode.Trilight;
        RenderSettings.ambientSkyColor = Color.Lerp(low, Color.white, 0.35f);
        RenderSettings.ambientEquatorColor = Color.Lerp(low, back, 0.4f);
        RenderSettings.ambientGroundColor = back * 0.5f;
        room.RenderProbe();
    }

    void Frame()
    {
        cam.fieldOfView = 2 * Mathf.Rad2Deg * Mathf.Atan(12 / shot.lens);
        float t = 12 / shot.lens, aspect = shot.frameW * Screen.width / (shot.frameH * Screen.height);
        float fits = Mathf.Max(shot.spanY / 2 / t, shot.spanX / 2 / (t * aspect)) * 1.04f + 0.25f, away = fits / shot.zoom;
        var look = Quaternion.Euler(shot.tilt, -shot.turn, 0);
        var target = look * new Vector3(shot.panX, shot.panY, 0) * (fits * t);
        cam.transform.SetPositionAndRotation(target - look * Vector3.forward * away, look);
        cam.nearClipPlane = away * 0.05f; cam.farClipPlane = away + 80;
        cam.projectionMatrix = Shifted(aspect, new Rect(shot.frameX, shot.frameY, shot.frameW, shot.frameH));

        if (volume.profile.TryGet(out DepthOfField depth))
        {
            depth.active = shot.blur > 0.02f;
            depth.mode.Override(DepthOfFieldMode.Bokeh);
            // URP measures in metres and millimetres; a letter here is about a metre tall
            depth.focusDistance.Override(Mathf.Max(0.2f, away - 0.12f + shot.focus * shot.radius));
            depth.focalLength.Override(Mathf.Clamp(shot.lens * 3, 50, 300));
            depth.aperture.Override(Mathf.Clamp(1.2f / Mathf.Max(0.04f, shot.blur), 1, 32));
        }
    }

    /// The picture is a part of the window: aim so that it lands there while the scene goes on around it.
    Matrix4x4 Shifted(float aspect, Rect f)
    {
        float top = cam.nearClipPlane * Mathf.Tan(cam.fieldOfView * Mathf.Deg2Rad / 2), right = top * aspect;
        float l = -right - 2 * right * f.x / f.width, r = right + 2 * right * (1 - f.x - f.width) / f.width;
        float b = -top - 2 * top * f.y / f.height, u = top + 2 * top * (1 - f.y - f.height) / f.height;
        return Matrix4x4.Frustum(l, r, b, u, cam.nearClipPlane, cam.farClipPlane);
    }

    void Finish()
    {
        var film = shot.look == "film";
        var clean = shot.look == "clean";
        if (volume.profile.TryGet(out Vignette v)) v.intensity.Override(clean ? 0 : film ? 0.34f : 0.22f);
        if (volume.profile.TryGet(out FilmGrain g)) g.intensity.Override(clean ? 0 : film ? 0.45f : 0.12f);
        if (volume.profile.TryGet(out Bloom b)) b.intensity.Override(film ? 0.6f : 0.22f);
        if (volume.profile.TryGet(out ColorAdjustments c)) c.contrast.Override(clean ? 0 : 8);
    }

    // ── Drawing stops when nothing changes, to spare the battery ──
    void Wake() { still = 0; OnDemandRendering.renderFrameInterval = 1; }
    void Update() { if (++still == 30) OnDemandRendering.renderFrameInterval = 30; }

    /// Called by the page with "width,height".
    public void Shoot(string size) => StartCoroutine(Photograph(size));
    IEnumerator Photograph(string size)
    {
        var parts = size.Split(',');
        int w = int.Parse(parts[0]), h = int.Parse(parts[1]);
        yield return new WaitForEndOfFrame();
        var to = RenderTexture.GetTemporary(w, h, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB, 4);
        var live = cam.projectionMatrix;
        cam.projectionMatrix = Shifted((float)w / h, new Rect(0, 0, 1, 1));
        cam.targetTexture = to;
        cam.Render();
        cam.targetTexture = null;
        cam.projectionMatrix = live;
        var was = RenderTexture.active;
        RenderTexture.active = to;
        var picture = new Texture2D(w, h, TextureFormat.RGB24, false);
        picture.ReadPixels(new Rect(0, 0, w, h), 0, 0);
        RenderTexture.active = was;
        RenderTexture.ReleaseTemporary(to);
        Bridge.Picture(picture.EncodeToPNG());
        Destroy(picture);
        Wake();
    }
}
