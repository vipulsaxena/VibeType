using System.IO;
using UnityEditor;
using UnityEditor.Build.Reporting;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;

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
        var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
        RenderSettings.skybox = null;
        new GameObject("Studio").AddComponent<Studio>();
        EditorSceneManager.SaveScene(scene, Made + "/Studio.unity");
        EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(Made + "/Studio.unity", true) };
        AssetDatabase.SaveAssets();
    }

    /// The player says nothing to anybody: no statistics about the people who use it.
    static void Quiet()
    {
        foreach (var (file, names) in new[] { ("ProjectSettings/ProjectSettings.asset", new[] { "submitAnalytics" }), ("ProjectSettings/UnityConnectSettings.asset", new[] { "m_Enabled", "UnityAnalyticsSettings.m_Enabled", "CrashReportingSettings.m_Enabled", "UnityAnalyticsSettings.m_InitializeOnStartup" }) })
            foreach (var part in AssetDatabase.LoadAllAssetsAtPath(file))
            {
                var all = new SerializedObject(part);
                foreach (var name in names) if (all.FindProperty(name) is { propertyType: SerializedPropertyType.Boolean } p) p.boolValue = false;
                all.ApplyModifiedPropertiesWithoutUndo();
            }
        AssetDatabase.SaveAssets();
    }

    /// Entry point for the build server.
    public static void Web()
    {
        MakeScene();
        PlayerSettings.productName = "VibeType Unity";
        PlayerSettings.colorSpace = ColorSpace.Gamma; // numbers pass through untouched: the shaders do the colour themselves
        PlayerSettings.SetUseDefaultGraphicsAPIs(BuildTarget.WebGL, false);
        PlayerSettings.SetGraphicsAPIs(BuildTarget.WebGL, new[] { GraphicsDeviceType.OpenGLES3 }); // the shaders are written for it
        PlayerSettings.WebGL.template = "APPLICATION:Minimal"; // its page is replaced by ours, from unity/page
        PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Gzip;
        PlayerSettings.WebGL.decompressionFallback = true; // the host does not need to know about compressed files
        PlayerSettings.WebGL.dataCaching = true;
        PlayerSettings.WebGL.nameFilesAsHashes = false;
        PlayerSettings.SplashScreen.show = false;
        Quiet();
        PlayerSettings.runInBackground = true; // it only ever draws when the page asks
        var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions
        {
            scenes = new[] { Made + "/Studio.unity" }, target = BuildTarget.WebGL, locationPathName = "build/WebGL/VibeType", options = BuildOptions.None,
        });
        if (Application.isBatchMode) EditorApplication.Exit(report.summary.result == BuildResult.Succeeded ? 0 : 1);
    }
}
