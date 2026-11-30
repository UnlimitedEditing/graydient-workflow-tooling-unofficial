#if UNITY_EDITOR
using System;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Collections.Generic;
using System.Collections.Concurrent;
using UnityEditor;
using UnityEngine;

/// <summary>
/// PirateUI Unity Bridge (C# Editor IPC Listener)
/// Spawns an asynchronous HTTP/TCP listener on 127.0.0.1:55558.
/// Dispatches editor reflection, scene queries, asset refresh calls,
/// and declarative 3D scene construction directly to the Unity Main Thread.
/// </summary>
[InitializeOnLoad]
public static class PirateUIBridge
{
    private const int PORT = 55558;
    private static HttpListener listener;
    private static Thread listenerThread;
    private static readonly ConcurrentQueue<Action> mainThreadQueue = new ConcurrentQueue<Action>();

    static PirateUIBridge()
    {
        EditorApplication.update -= ProcessMainThreadQueue;
        EditorApplication.update += ProcessMainThreadQueue;
        StartServer();
    }

    public static void StartServer()
    {
        if (listener != null && listener.IsListening) return;

        try
        {
            listener = new HttpListener();
            listener.Prefixes.Add($"http://127.0.0.1:{PORT}/");
            listener.Start();
            listenerThread = new Thread(ListenLoop) { IsBackground = true };
            listenerThread.Start();
            Debug.Log($"[PirateUI] Bridge active on http://127.0.0.1:{PORT}/");
        }
        catch (Exception ex)
        {
            Debug.LogWarning($"[PirateUI] Failed to start bridge on port {PORT}: {ex.Message}");
        }
    }

    public static void StopServer()
    {
        try
        {
            if (listener != null && listener.IsListening)
            {
                listener.Stop();
                listener.Close();
                listener = null;
            }
        }
        catch (Exception) { }
    }

    private static void ProcessMainThreadQueue()
    {
        while (mainThreadQueue.TryDequeue(out var action))
        {
            try { action(); }
            catch (Exception ex) { Debug.LogError($"[PirateUI] Error executing action: {ex}"); }
        }
    }

    private static void ListenLoop()
    {
        while (listener != null && listener.IsListening)
        {
            try
            {
                var context = listener.GetContext();
                ThreadPool.QueueUserWorkItem((_) => HandleRequest(context));
            }
            catch (HttpListenerException) { break; }
            catch (Exception ex) { Debug.LogError($"[PirateUI] Listener error: {ex}"); }
        }
    }

    private static void HandleRequest(HttpListenerContext context)
    {
        var request = context.Request;
        var response = context.Response;

        if (request.HttpMethod == "OPTIONS")
        {
            response.AddHeader("Access-Control-Allow-Origin", "*");
            response.AddHeader("Access-Control-Allow-Methods", "POST, GET, OPTIONS");
            response.AddHeader("Access-Control-Allow-Headers", "Content-Type");
            response.StatusCode = 200;
            response.Close();
            return;
        }

        string responseJson = "{}";
        int statusCode = 200;

        try
        {
            string path = request.Url.AbsolutePath.ToLowerInvariant();
            if (path == "/status" || path == "/")
            {
                responseJson = JsonUtility.ToJson(new StatusResponse {
                    status = "online",
                    unity_version = Application.unityVersion,
                    project_name = Application.productName,
                    project_path = Directory.GetCurrentDirectory(),
                    is_playing = EditorApplication.isPlaying
                });
            }
            else if (path == "/command" && request.HttpMethod == "POST")
            {
                using var reader = new StreamReader(request.InputStream, request.ContentEncoding);
                string body = reader.ReadToEnd();
                var cmd = JsonUtility.FromJson<CommandRequest>(body);

                var waitHandle = new ManualResetEvent(false);
                string executionResult = "";

                mainThreadQueue.Enqueue(() =>
                {
                    try
                    {
                        executionResult = ExecuteEditorCommand(cmd.command, cmd.payload);
                    }
                    catch (Exception e)
                    {
                        executionResult = $"{{\"status\":\"error\",\"message\":\"{EscapeJson(e.Message)}\"}}";
                    }
                    finally
                    {
                        waitHandle.Set();
                    }
                });

                waitHandle.WaitOne(10000); // 10s timeout
                responseJson = executionResult;
            }
            else
            {
                statusCode = 404;
                responseJson = "{\"status\":\"error\",\"message\":\"Not found\"}";
            }
        }
        catch (Exception ex)
        {
            statusCode = 500;
            responseJson = $"{{\"status\":\"error\",\"message\":\"{EscapeJson(ex.Message)}\"}}";
        }

        byte[] buf = Encoding.UTF8.GetBytes(responseJson);
        response.ContentType = "application/json";
        response.StatusCode = statusCode;
        response.AddHeader("Access-Control-Allow-Origin", "*");
        response.OutputStream.Write(buf, 0, buf.Length);
        response.Close();
    }

    private static string ExecuteEditorCommand(string command, string payload)
    {
        switch (command)
        {
            case "refresh_assets":
                AssetDatabase.Refresh(ImportAssetOptions.ForceUpdate);
                return "{\"status\":\"success\",\"message\":\"AssetDatabase refreshed\"}";

            case "get_scene_hierarchy":
                var roots = UnityEngine.SceneManagement.SceneManager.GetActiveScene().GetRootGameObjects();
                var names = new List<string>();
                for (int i = 0; i < roots.Length; i++) names.Add(EscapeJson(roots[i].name));
                return $"{{\"status\":\"success\",\"root_objects\":[\"{string.Join("\",\"", names)}\"]}}";

            case "get_scene_summary":
                return GetSceneSummary();

            case "create_gameobject":
                var goName = string.IsNullOrEmpty(payload) ? "PirateUI_Entity" : payload;
                var go = new GameObject(goName);
                Undo.RegisterCreatedObjectUndo(go, "Create PirateUI GameObject");
                return $"{{\"status\":\"success\",\"name\":\"{EscapeJson(go.name)}\",\"instance_id\":{go.GetInstanceID()}}}";

            case "create_primitive":
                return CreatePrimitiveObject(payload);

            case "instantiate_mesh":
                return InstantiateMeshAsset(payload);

            case "set_transform":
                return SetObjectTransform(payload);

            case "add_component":
                return AddObjectComponent(payload);

            case "snap_to_ground":
                return SnapObjectToGround(payload);

            case "delete_gameobject":
                return DeleteGameObject(payload);

            case "batch_build":
                return ExecuteBatchBuild(payload);

            case "ping":
                return "{\"status\":\"success\",\"pong\":true}";

            default:
                return $"{{\"status\":\"error\",\"message\":\"Unknown command: {EscapeJson(command)}\"}}";
        }
    }

    // ── High-Level Declarative Scene Manipulation Handlers ──────────────────

    private static string GetSceneSummary()
    {
        var roots = UnityEngine.SceneManagement.SceneManager.GetActiveScene().GetRootGameObjects();
        var list = new List<string>();

        void InspectObject(GameObject obj)
        {
            var p = obj.transform.position;
            var r = obj.transform.eulerAngles;
            var s = obj.transform.localScale;
            var comps = new List<string>();
            foreach (var c in obj.GetComponents<Component>())
            {
                if (c != null && !(c is Transform)) comps.Add($"\"{EscapeJson(c.GetType().Name)}\"");
            }
            list.Add($"{{\"name\":\"{EscapeJson(obj.name)}\",\"id\":{obj.GetInstanceID()},\"pos\":[{p.x:F2},{p.y:F2},{p.z:F2}],\"rot\":[{r.x:F1},{r.y:F1},{r.z:F1}],\"scale\":[{s.x:F2},{s.y:F2},{s.z:F2}],\"components\":[{string.Join(",", comps)}]}}");
            for (int i = 0; i < obj.transform.childCount; i++)
            {
                InspectObject(obj.transform.GetChild(i).gameObject);
            }
        }

        foreach (var r in roots) InspectObject(r);
        return $"{{\"status\":\"success\",\"count\":{list.Count},\"objects\":[{string.Join(",", list)}]}}";
    }

    private static string InstantiateMeshAsset(string payload)
    {
        var req = JsonUtility.FromJson<InstantiateMeshRequest>(payload);
        if (req == null || string.IsNullOrEmpty(req.asset_path))
            return "{\"status\":\"error\",\"message\":\"Invalid payload: asset_path is required\"}";

        string assetPath = req.asset_path.Replace('\\', '/');
        if (!assetPath.StartsWith("Assets/"))
        {
            // Auto-resolve relative mesh path
            string filename = Path.GetFileName(assetPath);
            string candidate = $"Assets/Imports/PirateUI/{filename}";
            if (File.Exists(candidate)) assetPath = candidate;
            else
            {
                // Find asset by name in AssetDatabase
                string[] guids = AssetDatabase.FindAssets(Path.GetFileNameWithoutExtension(filename));
                if (guids.Length > 0) assetPath = AssetDatabase.GUIDToAssetPath(guids[0]);
                else assetPath = candidate;
            }
        }

        var asset = AssetDatabase.LoadAssetAtPath<GameObject>(assetPath);
        if (asset == null)
        {
            AssetDatabase.Refresh(ImportAssetOptions.ForceUpdate);
            asset = AssetDatabase.LoadAssetAtPath<GameObject>(assetPath);
        }

        if (asset == null)
            return $"{{\"status\":\"error\",\"message\":\"Asset not found at path: {EscapeJson(assetPath)}. Run refresh_assets or verify import.\"}}";

        var instance = (GameObject)PrefabUtility.InstantiatePrefab(asset);
        if (instance == null) instance = UnityEngine.Object.Instantiate(asset);

        Undo.RegisterCreatedObjectUndo(instance, "Instantiate Mesh Prefab");

        if (!string.IsNullOrEmpty(req.name)) instance.name = req.name;
        if (!string.IsNullOrEmpty(req.parent_name))
        {
            var parent = GameObject.Find(req.parent_name);
            if (parent != null) instance.transform.SetParent(parent.transform, false);
        }

        if (req.position != null && req.position.Length == 3)
            instance.transform.position = new Vector3(req.position[0], req.position[1], req.position[2]);
        if (req.rotation != null && req.rotation.Length == 3)
            instance.transform.eulerAngles = new Vector3(req.rotation[0], req.rotation[1], req.rotation[2]);
        if (req.scale != null && req.scale.Length == 3)
            instance.transform.localScale = new Vector3(req.scale[0], req.scale[1], req.scale[2]);

        return $"{{\"status\":\"success\",\"name\":\"{EscapeJson(instance.name)}\",\"instance_id\":{instance.GetInstanceID()},\"asset_path\":\"{EscapeJson(assetPath)}\"}}";
    }

    private static string CreatePrimitiveObject(string payload)
    {
        var req = JsonUtility.FromJson<CreatePrimitiveRequest>(payload);
        if (req == null) return "{\"status\":\"error\",\"message\":\"Invalid primitive payload\"}";

        PrimitiveType pType = PrimitiveType.Cube;
        string t = (req.type ?? "cube").ToLowerInvariant();
        if (t == "sphere") pType = PrimitiveType.Sphere;
        else if (t == "capsule") pType = PrimitiveType.Capsule;
        else if (t == "cylinder") pType = PrimitiveType.Cylinder;
        else if (t == "plane") pType = PrimitiveType.Plane;
        else if (t == "quad") pType = PrimitiveType.Quad;

        var go = GameObject.CreatePrimitive(pType);
        Undo.RegisterCreatedObjectUndo(go, $"Create Primitive {t}");

        if (!string.IsNullOrEmpty(req.name)) go.name = req.name;
        if (req.position != null && req.position.Length == 3)
            go.transform.position = new Vector3(req.position[0], req.position[1], req.position[2]);
        if (req.rotation != null && req.rotation.Length == 3)
            go.transform.eulerAngles = new Vector3(req.rotation[0], req.rotation[1], req.rotation[2]);
        if (req.scale != null && req.scale.Length == 3)
            go.transform.localScale = new Vector3(req.scale[0], req.scale[1], req.scale[2]);

        if (req.color != null && req.color.Length >= 3)
        {
            var rend = go.GetComponent<Renderer>();
            if (rend != null)
            {
                var mat = new Material(Shader.Find("Standard"));
                mat.color = new Color(req.color[0], req.color[1], req.color[2], req.color.Length > 3 ? req.color[3] : 1f);
                rend.material = mat;
            }
        }

        return $"{{\"status\":\"success\",\"name\":\"{EscapeJson(go.name)}\",\"instance_id\":{go.GetInstanceID()}}}";
    }

    private static string SetObjectTransform(string payload)
    {
        var req = JsonUtility.FromJson<SetTransformRequest>(payload);
        if (req == null || string.IsNullOrEmpty(req.name))
            return "{\"status\":\"error\",\"message\":\"Target name is required\"}";

        var go = GameObject.Find(req.name);
        if (go == null) return $"{{\"status\":\"error\",\"message\":\"GameObject '{EscapeJson(req.name)}' not found in active scene.\"}}";

        Undo.RecordObject(go.transform, "Set Transform");

        if (req.position != null && req.position.Length == 3)
            go.transform.position = new Vector3(req.position[0], req.position[1], req.position[2]);
        if (req.rotation != null && req.rotation.Length == 3)
            go.transform.eulerAngles = new Vector3(req.rotation[0], req.rotation[1], req.rotation[2]);
        if (req.scale != null && req.scale.Length == 3)
            go.transform.localScale = new Vector3(req.scale[0], req.scale[1], req.scale[2]);

        return $"{{\"status\":\"success\",\"name\":\"{EscapeJson(go.name)}\"}}";
    }

    private static string AddObjectComponent(string payload)
    {
        var req = JsonUtility.FromJson<AddComponentRequest>(payload);
        if (req == null || string.IsNullOrEmpty(req.name) || string.IsNullOrEmpty(req.component_type))
            return "{\"status\":\"error\",\"message\":\"Name and component_type are required\"}";

        var go = GameObject.Find(req.name);
        if (go == null) return $"{{\"status\":\"error\",\"message\":\"GameObject '{EscapeJson(req.name)}' not found.\"}}";

        string compType = req.component_type.Trim();
        Undo.RecordObject(go, $"Add Component {compType}");

        if (compType.Equals("Rigidbody", StringComparison.OrdinalIgnoreCase))
        {
            var rb = go.GetComponent<Rigidbody>() ?? go.AddComponent<Rigidbody>();
            rb.isKinematic = req.is_kinematic;
            rb.useGravity = req.use_gravity;
        }
        else if (compType.Equals("BoxCollider", StringComparison.OrdinalIgnoreCase))
        {
            var bc = go.GetComponent<BoxCollider>() ?? go.AddComponent<BoxCollider>();
            bc.isTrigger = req.is_trigger;
        }
        else if (compType.Equals("MeshCollider", StringComparison.OrdinalIgnoreCase))
        {
            var mc = go.GetComponent<MeshCollider>() ?? go.AddComponent<MeshCollider>();
            mc.convex = req.is_convex;
            mc.isTrigger = req.is_trigger;
        }
        else if (compType.Equals("Light", StringComparison.OrdinalIgnoreCase))
        {
            var light = go.GetComponent<Light>() ?? go.AddComponent<Light>();
            string lt = (req.light_type ?? "point").ToLowerInvariant();
            if (lt == "directional") light.type = LightType.Directional;
            else if (lt == "spot") light.type = LightType.Spot;
            else light.type = LightType.Point;

            if (req.light_color != null && req.light_color.Length == 3)
                light.color = new Color(req.light_color[0], req.light_color[1], req.light_color[2]);
            if (req.light_intensity > 0) light.intensity = req.light_intensity;
        }
        else
        {
            var comp = go.AddComponent(Type.GetType(compType) ?? Type.GetType($"UnityEngine.{compType}, UnityEngine"));
            if (comp == null) return $"{{\"status\":\"error\",\"message\":\"Failed to resolve component type: {EscapeJson(compType)}\"}}";
        }

        return $"{{\"status\":\"success\",\"name\":\"{EscapeJson(go.name)}\",\"component\":\"{EscapeJson(compType)}\"}}";
    }

    private static string SnapObjectToGround(string payload)
    {
        var req = JsonUtility.FromJson<SnapToGroundRequest>(payload);
        if (req == null || string.IsNullOrEmpty(req.name))
            return "{\"status\":\"error\",\"message\":\"Name is required for snap_to_ground\"}";

        var go = GameObject.Find(req.name);
        if (go == null) return $"{{\"status\":\"error\",\"message\":\"GameObject '{EscapeJson(req.name)}' not found.\"}}";

        Undo.RecordObject(go.transform, "Snap To Ground");

        Vector3 rayStart = go.transform.position + Vector3.up * 5.0f;
        if (Physics.Raycast(rayStart, Vector3.down, out RaycastHit hit, 100.0f))
        {
            float bottomOffset = 0f;
            var renderers = go.GetComponentsInChildren<Renderer>();
            if (renderers.Length > 0)
            {
                Bounds b = renderers[0].bounds;
                for (int i = 1; i < renderers.Length; i++) b.Encapsulate(renderers[i].bounds);
                bottomOffset = go.transform.position.y - b.min.y;
            }
            go.transform.position = new Vector3(go.transform.position.x, hit.point.y + bottomOffset, go.transform.position.z);
            return $"{{\"status\":\"success\",\"name\":\"{EscapeJson(go.name)}\",\"ground_y\":{hit.point.y:F3},\"new_pos\":[{go.transform.position.x:F3},{go.transform.position.y:F3},{go.transform.position.z:F3}]}}";
        }

        return $"{{\"status\":\"error\",\"message\":\"No collider surface found below object to snap to.\"}}";
    }

    private static string DeleteGameObject(string payload)
    {
        var req = JsonUtility.FromJson<DeleteObjectRequest>(payload);
        if (req == null || string.IsNullOrEmpty(req.name))
            return "{\"status\":\"error\",\"message\":\"Name is required to delete object\"}";

        var go = GameObject.Find(req.name);
        if (go == null) return $"{{\"status\":\"error\",\"message\":\"GameObject '{EscapeJson(req.name)}' not found.\"}}";

        Undo.DestroyObjectImmediate(go);
        return $"{{\"status\":\"success\",\"message\":\"Deleted GameObject {EscapeJson(req.name)}\"}}";
    }

    private static string ExecuteBatchBuild(string payload)
    {
        var req = JsonUtility.FromJson<BatchBuildRequest>(payload);
        if (req == null || req.steps == null || req.steps.Length == 0)
            return "{\"status\":\"error\",\"message\":\"Batch payload contains no steps\"}";

        Undo.IncrementCurrentGroup();
        Undo.SetCurrentGroupName("PirateUI Batch Scene Build");
        int group = Undo.GetCurrentGroup();

        var results = new List<string>();
        foreach (var step in req.steps)
        {
            string res = ExecuteEditorCommand(step.command, step.payload);
            results.Add(res);
        }

        Undo.CollapseUndoOperations(group);
        return $"{{\"status\":\"success\",\"executed\":{results.Count},\"results\":[{string.Join(",", results)}]}}";
    }

    private static string EscapeJson(string s)
    {
        if (string.IsNullOrEmpty(s)) return "";
        return s.Replace("\\", "\\\\").Replace("\"", "\\\"").Replace("\n", "\\n").Replace("\r", "\\r");
    }

    // ── Serializable DTOs ───────────────────────────────────────────────────

    [Serializable] private class StatusResponse { public string status; public string unity_version; public string project_name; public string project_path; public bool is_playing; }
    [Serializable] private class CommandRequest { public string command; public string payload; }
    [Serializable] private class InstantiateMeshRequest { public string asset_path; public string name; public float[] position; public float[] rotation; public float[] scale; public string parent_name; }
    [Serializable] private class CreatePrimitiveRequest { public string type; public string name; public float[] position; public float[] rotation; public float[] scale; public float[] color; }
    [Serializable] private class SetTransformRequest { public string name; public float[] position; public float[] rotation; public float[] scale; }
    [Serializable] private class AddComponentRequest { public string name; public string component_type; public bool is_trigger; public bool is_kinematic; public bool use_gravity; public bool is_convex; public string light_type; public float[] light_color; public float light_intensity; }
    [Serializable] private class SnapToGroundRequest { public string name; }
    [Serializable] private class DeleteObjectRequest { public string name; }
    [Serializable] private class BatchStep { public string command; public string payload; }
    [Serializable] private class BatchBuildRequest { public BatchStep[] steps; }
}
#endif
