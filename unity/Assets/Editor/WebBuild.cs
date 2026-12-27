using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

/// Makes the scene and its settings from code, then builds it for the web. Nothing is set by hand in the editor, so every
/// setting can be read and reviewed here. Run by `.github/workflows/unity.yml`, or from the menu VibeType.
public static class WebBuild
{
    const string Made = "Assets/Generated";

    [MenuItem("VibeType/Make scene")]
    public static void MakeScene()
    {
        Directory.CreateDirectory(Made);
        AssetDatabase.Refresh();
        Pipeline();

        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        RenderSettings.skybox = null;

        var camera = new GameObject("Camera").AddComponent<Camera>();
        camera.clearFlags = CameraClearFlags.SolidColor;
        camera.cullingMask = ~(1 << 30);
        camera.allowHDR = true; camera.allowMSAA = true;
        var extra = camera.GetUniversalAdditionalCameraData();
        extra.renderPostProcessing = true;
        extra.antialiasing = AntialiasingMode.SubpixelMorphologicalAntiAliasing;
        extra.antialiasingQuality = AntialiasingQuality.High;
        extra.dithering = true;

        var key = Lamp("Key", LightShadows.Soft);
        var rim = Lamp("Rim", LightShadows.None);

        var room = new GameObject("Room").AddComponent<ReflectionProbe>();
        room.mode = ReflectionProbeMode.Realtime;
        room.refreshMode = ReflectionProbeRefreshMode.ViaScripting;
        room.timeSlicingMode = ReflectionProbeTimeSlicingMode.NoTimeSlicing;
        room.clearFlags = ReflectionProbeClearFlags.SolidColor;
        room.resolution = 512; room.hdr = true;
        room.cullingMask = 1 << 30;
        room.size = Vector3.one * 200; room.farClipPlane = 60;

        var wall = GameObject.CreatePrimitive(PrimitiveType.Quad);
        wall.name = "Wall";
        Object.DestroyImmediate(wall.GetComponent<Collider>());
        wall.transform.position = new Vector3(0, 0, 0.42f);
        wall.transform.localScale = Vector3.one * 200;
        wall.GetComponent<Renderer>().sharedMaterial = Skin("Wall", "Universal Render Pipeline/Lit", false, 0.05f);

        var volume = new GameObject("Finish").AddComponent<Volume>();
        volume.isGlobal = true;
        volume.sharedProfile = Profile();

        var studio = new GameObject("Studio").AddComponent<Studio>();
        var so = new SerializedObject(studio);
        void Put(string name, Object value) { so.FindProperty(name).objectReferenceValue = value; }
        Put("cam", camera); Put("key", key); Put("rim", rim); Put("room", room); Put("wall", wall.GetComponent<Renderer>()); Put("volume", volume);
        Put("solid", Skin("Solid", "Universal Render Pipeline/Complex Lit", false, 0.7f));
        Put("clear", Skin("Clear", "Universal Render Pipeline/Complex Lit", true, 0.95f));
        Put("panel", Skin("Panel", "Universal Render Pipeline/Unlit", false, 0));
        so.ApplyModifiedPropertiesWithoutUndo();

        EditorSceneManager.SaveScene(scene, Made + "/Studio.unity");
        EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(Made + "/Studio.unity", true) };
        AssetDatabase.SaveAssets();
    }

    /// Entry point for the build server.
    public static void Web()
    {
        MakeScene();
        PlayerSettings.productName = "VibeType Unity";
        PlayerSettings.colorSpace = ColorSpace.Linear;
        PlayerSettings.WebGL.template = "APPLICATION:Minimal"; // its page is replaced by ours, from unity/page
        PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Gzip;
        PlayerSettings.WebGL.decompressionFallback = true; // the host does not need to know about compressed files
        PlayerSettings.WebGL.dataCaching = true;
        PlayerSettings.WebGL.nameFilesAsHashes = false;
        PlayerSettings.runInBackground = false;
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
        {
            scenes = new[] { Made + "/Studio.unity" }, target = BuildTarget.WebGL, locationPathName = "build/WebGL/VibeType", options = BuildOptions.None,
        });
        if (Application.isBatchMode) EditorApplication.Exit(report.summary.result == BuildResult.Succeeded ? 0 : 1);
    }

    static Light Lamp(string name, LightShadows shadows)
    {
        var l = new GameObject(name).AddComponent<Light>();
        l.type = LightType.Directional;
        l.shadows = shadows; l.shadowStrength = 0.85f; l.shadowBias = 0.02f; l.shadowNormalBias = 0.3f;
        return l;
    }

    static Material Skin(string name, string shader, bool clear, float smooth)
    {
        var path = $"{Made}/{name}.mat";
        var m = AssetDatabase.LoadAssetAtPath<Material>(path);
        if (!m) { m = new Material(Shader.Find(shader)); AssetDatabase.CreateAsset(m, path); }
        if (m.HasProperty("_Smoothness")) m.SetFloat("_Smoothness", smooth);
        if (m.HasProperty("_ClearCoat")) { m.SetFloat("_ClearCoat", 1); m.SetFloat("_ClearCoatMask", 1); m.SetFloat("_ClearCoatSmoothness", 0.97f); m.EnableKeyword("_CLEARCOAT"); }
        if (clear)
        {
            m.SetFloat("_Surface", 1); m.SetFloat("_Blend", 0); m.SetFloat("_ZWrite", 0); m.SetFloat("_BlendModePreserveSpecular", 1);
            m.SetFloat("_SrcBlend", (float)BlendMode.One); m.SetFloat("_DstBlend", (float)BlendMode.OneMinusSrcAlpha);
            m.EnableKeyword("_SURFACE_TYPE_TRANSPARENT"); m.EnableKeyword("_ALPHAPREMULTIPLY_ON");
            m.SetOverrideTag("RenderType", "Transparent");
            m.renderQueue = (int)RenderQueue.Transparent;
        }
        EditorUtility.SetDirty(m);
        return m;
    }

    static void Pipeline()
    {
        var path = Made + "/Pipeline.asset";
        var asset = AssetDatabase.LoadAssetAtPath<UniversalRenderPipelineAsset>(path);
        if (!asset)
        {
            var data = ScriptableObject.CreateInstance<UniversalRendererData>();
            data.postProcessData = AssetDatabase.LoadAssetAtPath<PostProcessData>("Packages/com.unity.render-pipelines.universal/Runtime/Data/PostProcessData.asset");
            AssetDatabase.CreateAsset(data, Made + "/Renderer.asset");
            // by name: some versions of the package keep this class to themselves
            var ao = ScriptableObject.CreateInstance("ScreenSpaceAmbientOcclusion") as ScriptableRendererFeature;
            if (ao) { ao.name = "Occlusion"; AssetDatabase.AddObjectToAsset(ao, data); data.rendererFeatures.Add(ao); }
            EditorUtility.SetDirty(data);
            asset = UniversalRenderPipelineAsset.Create(data);
            AssetDatabase.CreateAsset(asset, path);
        }
        asset.supportsHDR = true;
        asset.msaaSampleCount = 4;
        asset.shadowDistance = 40;
        asset.shadowCascadeCount = 1;
        asset.renderScale = 1;
        var so = new SerializedObject(asset);
        void Set(string name, int v) { var p = so.FindProperty(name); if (p != null) p.intValue = v; }
        Set("m_MainLightShadowmapResolution", 4096);
        Set("m_SoftShadowsSupported", 1);
        Set("m_SoftShadowQuality", 3);
        so.ApplyModifiedPropertiesWithoutUndo();
        EditorUtility.SetDirty(asset);
        GraphicsSettings.defaultRenderPipeline = asset;
        for (var i = 0; i < QualitySettings.names.Length; i++) { QualitySettings.SetQualityLevel(i, false); QualitySettings.renderPipeline = asset; }
    }

    static VolumeProfile Profile()
    {
        var path = Made + "/Finish.asset";
        var p = AssetDatabase.LoadAssetAtPath<VolumeProfile>(path);
        if (p) return p;
        p = ScriptableObject.CreateInstance<VolumeProfile>();
        AssetDatabase.CreateAsset(p, path);
        T Add<T>() where T : VolumeComponent { var c = p.Add<T>(true); AssetDatabase.AddObjectToAsset(c, p); return c; }
        // values are set at run time; they are switched on here so the build keeps their shaders
        Add<Tonemapping>().mode.Override(TonemappingMode.Neutral);
        var bloom = Add<Bloom>(); bloom.intensity.Override(0.22f); bloom.threshold.Override(1.1f); bloom.highQualityFiltering.Override(true);
        Add<Vignette>().intensity.Override(0.22f);
        Add<FilmGrain>().intensity.Override(0.12f);
        Add<ColorAdjustments>().contrast.Override(8);
        Add<DepthOfField>().mode.Override(DepthOfFieldMode.Bokeh);
        EditorUtility.SetDirty(p);
        return p;
    }
}
