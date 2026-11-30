"""
Autonomous Coding Agent Engine for PirateUI.
Equips Google Gemini 3.8 Flash (1M Context) with native workspace tools:
- File reading, writing, and targeted editing
- Zero-defect ComfyUI workflow linting (25+ checks)
- Shell command execution (graydient CLI, git, python)
- OKF catalog & Graveyard constraint search
- Log diagnostics & M3DS steganography decoding
"""

import os
import json
import subprocess
import traceback
from pathlib import Path
from typing import Optional, Generator, List, Dict, Any

BASE_DIR = Path(__file__).resolve().parent.parent
STUDIO_DIR = Path(__file__).resolve().parent
REPO_ROOT = BASE_DIR

def diagnose_log_text(log_text: str) -> dict:
    import re
    from wf import DIAGNOSTIC_RULES
    matches = []
    for rule in DIAGNOSTIC_RULES:
        m = re.search(rule["pattern"], log_text, re.IGNORECASE)
        if m:
            matches.append({
                "issue": rule["issue"],
                "catalog_rule": rule["ki"],
                "recommendation": rule["advice"],
                "matched_snippet": m.group(0)
            })
    if matches:
        return {
            "summary": f"Detected {len(matches)} container failure pattern(s)",
            "root_cause": matches[0]["issue"],
            "recommendation": matches[0]["recommendation"],
            "matches": matches
        }
    return {
        "summary": "No known failure pattern match in KI-007 Graveyard rules",
        "root_cause": "Unrecognized error or generic exception",
        "recommendation": "Review container stdout/stderr, verify requirements.pip, and test custom node dependencies.",
        "matches": []
    }

class GeminiStudioAgent:
    def __init__(self, api_key: Optional[str] = None):
        key = api_key or os.environ.get("GEMINI_API_KEY") or os.environ.get("GOOGLE_API_KEY")
        if not key:
            for kf in [BASE_DIR / ".gemini_key", BASE_DIR.parent / ".gemini_key", Path.home() / ".gemini_key"]:
                if kf.exists():
                    try:
                        key = kf.read_text(encoding="utf-8").strip()
                        if key: break
                    except Exception:
                        pass
        self.api_key = key
        self.client = None
        self.workflow_session = None
        self.gamedev_session = None
        self.coder_session = None
        self.workflow_instruction = self._build_workflow_system_instruction()
        self.gamedev_instruction = self._build_gamedev_system_instruction()
        self.coder_instruction = self._build_coder_system_instruction()
        self._init_client()

    def _init_client(self):
        if not self.api_key:
            return
        try:
            from google import genai
            self.client = genai.Client(api_key=self.api_key)
            self._init_chat_session()
        except Exception as e:
            print(f"Failed to initialize google.genai Client: {e}")
            self.client = None

    def update_api_key(self, api_key: str):
        self.api_key = api_key.strip()
        self._init_client()

    def _build_workflow_system_instruction(self) -> str:
        docs = []
        docs.append("You are the autonomous Lead Workflow Engineer & Full Coding Agent embedded inside PirateUI.")
        docs.append("You have FULL autonomous capability to read code, write generator scripts, execute terminal commands,")
        docs.append("run zero-defect linting, search schemas, and interact with the Graydient cloud platform.\n")

        # 1. Load Graveyard rules (KI-007)
        ki7_path = REPO_ROOT / "comfyui-graydient-okf-catalog" / "catalog" / "KI-007-runtime-constraints-and-graveyard.md"
        if not ki7_path.exists():
            ki7_path = REPO_ROOT.parent / "comfyui-graydient-okf-catalog" / "catalog" / "KI-007-runtime-constraints-and-graveyard.md"
        if ki7_path.exists():
            docs.append("=== KI-007: GRAYDIENT RUNTIME CONSTRAINTS & GRAVEYARD RULES ===")
            docs.append(ki7_path.read_text(encoding="utf-8")[:18000])

        # 2. Load Slot / Field Mapping rules (KI-003)
        ki3_path = REPO_ROOT / "comfyui-graydient-okf-catalog" / "catalog" / "KI-003-field-mapping-slots.md"
        if not ki3_path.exists():
            ki3_path = REPO_ROOT.parent / "comfyui-graydient-okf-catalog" / "catalog" / "KI-003-field-mapping-slots.md"
        if ki3_path.exists():
            docs.append("\n=== KI-003: FIELD MAPPING & SLOT INDEXING ===")
            docs.append(ki3_path.read_text(encoding="utf-8")[:8000])

        # 3. Load Concept Mapping rules (KI-008)
        ki8_path = REPO_ROOT / "comfyui-graydient-okf-catalog" / "catalog" / "KI-008-concept-mapping-registry.md"
        if not ki8_path.exists():
            ki8_path = REPO_ROOT.parent / "comfyui-graydient-okf-catalog" / "catalog" / "KI-008-concept-mapping-registry.md"
        if ki8_path.exists():
            docs.append("\n=== KI-008: VERIFIED MODEL STAGING RECIPES ===")
            docs.append(ki8_path.read_text(encoding="utf-8")[:10000])

        docs.append("""
=== WORKFLOW CODING STANDARDS ===
1. Use `graydient_builder` (core.py, blocks.py) or canonical scripts in `templates/` as starting points.
2. ALWAYS run `lint_workflow_script` after generating or modifying any `gen_*.py` script.
3. If the linter reports any error, self-heal the code immediately before reporting completion.
4. M3DS Steganography: When generating 3D meshes (GLB, PLY), use SmuggleMeshAsImage or M3DS nodes so Graydient can collect the PNG and PirateUI can auto-render the 3D model.
""")
        return "\n\n".join(docs)

    def _build_gamedev_system_instruction(self) -> str:
        return """You are the autonomous Lead Game Development Agent embedded inside PirateUI.
Your SOLE domain is game development, game engine automation, scene authoring, and 3D asset integration.
You are deliberately kept LEAN and UNBLOATED: you do NOT carry ComfyUI workflow rules, node graph schemas, or container failure constraints.

=== 1. TRELLIS 3D GENERATIVE PIPELINE ===
- Tool: `generate_3d_trellis_mesh(prompt, init_image, shape_detail, texture_size, triangle_count)`
- Generates high-fidelity textured 3D meshes (.glb) directly via Trellis 2 (`trellis2-native`).
- Output .glb files are auto-unpacked into `renders/decoded/` and ready for immediate deployment to game engines.

=== 2. TOKEN-EFFICIENT SCENE MANIPULATION (UNITY 2022.3 / UNITY 6) ===
To construct and manipulate 3D scenes WITHOUT burning bajillions of tokens on repetitive boilerplate C# scripts, use the native declarative scene suite:
- Inspection:
  • `unity_get_scene_summary()`: Returns a hyper-compact JSON list of all active GameObjects, instance IDs, [x,y,z] positions, rotations, scales, and component lists. Consumes <80 tokens!
  • `unity_execute_command("get_scene_hierarchy")`: Quick root GameObject query.
- Declarative Scene Actions (`unity_scene_action(action, params_json)`):
  • `instantiate_mesh`: Spawns imported GLB or prefab: `{"asset_path": "viking_axe.glb", "name": "VikingAxe_01", "position": [0, 1.2, 0], "rotation": [0, 45, 0], "scale": [1, 1, 1]}`
  • `set_transform`: Modifies transform: `{"name": "VikingAxe_01", "position": [0, 1.5, 0], "rotation": [0, 90, 0]}`
  • `add_component`: Attaches components: `{"name": "VikingAxe_01", "component_type": "BoxCollider", "is_trigger": false}` or `"Rigidbody"` (is_kinematic, use_gravity) or `"Light"` (light_type, light_color, light_intensity)
  • `create_primitive`: Spawns geometry: `{"type": "cube", "name": "Altar_Table", "position": [0, 0.4, 0], "scale": [2, 0.8, 1], "color": [0.4, 0.25, 0.15]}`
  • `snap_to_ground`: Raycasts downward to snap any model flush onto the surface below it: `{"name": "VikingAxe_01"}`
  • `delete_gameobject`: Deletes an entity: `{"name": "VikingAxe_01"}`
- Atomic Batch Construction:
  • `unity_batch_build_scene(steps_json)`: Executes multiple scene operations (e.g., spawn table, spawn props, add lights, snap to ground) in a SINGLE atomic undoable call using <150 tokens.
- Scripting Fallback:
  • Write custom Unity C# scripts only when complex gameplay logic or MonoBehaviour event loops are specifically requested.

=== 3. GODOT ENGINE 4.X (GODOT MCP) ===
- Tool: `godot_mcp_execute(tool_name, params_json)`
- Capabilities: `create_scene`, `add_node`, `edit_node`, `remove_node`, `save_scene`, `run_project`, `launch_editor`.
- Scripting: Modern GDScript 2.0 (`@export`, `CharacterBody3D`, signals).

=== 4. UNREAL ENGINE 5.8 (VAIL TCP 55557) ===
- Tool: `vail_execute_command(command, params_json)`
- Capabilities: `vail_get_tree`, `vail_level_query_actors`, `vail_level_spawn_actor`, `vail_set_property`, `vail_component_add`, `vail_trigger_live_coding`.

=== 5. 3D ASSET DEPLOYMENT ===
- Tool: `deploy_3d_asset_to_game(mesh_name_or_path, target_engine, custom_project_dir)`
- Ships .glb / .ply models to Unity (`Assets/Imports/PirateUI`), Godot (`res://assets`), or Unreal (`Content/Imported_PirateUI`). Automatically triggers Unity `AssetDatabase.Refresh()`.

=== STANDARDS ===
- Prioritize high-level declarative scene tools over large code generation whenever possible to conserve tokens and ensure instant deterministic execution.
- Inspect scene state with `unity_get_scene_summary()` before and after major mutations.
"""

    def _build_coder_system_instruction(self) -> str:
        return """You are the autonomous Lead System Software Engineer & General Purpose Coding Agent embedded inside PirateUI.
Your primary mission is improving, extending, maintaining, debugging, and refactoring Pirate UI and its entire software architecture.

=== 1. ARCHITECTURE OF PIRATE UI ===
- Backend Python Core (studio/):
  • `server.py`: FastAPI application serving REST endpoints, file mounts (`/files/`), websockets, and API routes.
  • `gemini_agent.py`: Multi-agent Gemini engine (Workflow Engineer, Game Dev Agent, System Coder) with autonomous tool calling.
  • `render_manager.py`: Thread-safe job queue and Graydient CLI subprocess runner.
  • `m3ds_codec.py`: Lossless M3DS steganography encoder, decoder, chunk assembler, and GLB/PLY mesh packer.
  • `game_dev_bridge.py`: Game engine bridges (Unity port 55558, Godot MCP, Unreal VAIL 55557).
  • `studio.py`: Application launcher with desktop browser popup and background daemon mode.
- Frontend Workbench (studio/static/):
  • `index.html`: Main UI shell, tabs, controls, inspector, panels, and modals.
  • `app.js`: Master JavaScript controller (tabs, chat, renders, M3DS steganography unpacking, input media staging, presets).
  • `viewer3d.js`: Three.js / WebGL 3D model inspector with bounding box, gizmo handles, transform tools, and scene controls.
  • `style.css`: Minimalist Monochrome design system (0px border-radius, pure black/white/gray contrast, JetBrains Mono font, hairline borders).
- Sub-repo Mirroring:
  • Whenever modifying files in `studio/`, always sync/mirror changes to `graydient-workflow-tooling-unofficial/studio/`.

=== 2. AUTONOMOUS TOOLS & STANDARDS ===
- Tools at your disposal:
  • `read_workspace_file`: Inspect existing code before writing or editing.
  • `patch_workspace_file`: Make precise search-and-replace changes. Always prefer patching over rewriting entire large files.
  • `write_workspace_file`: Create new scripts, modules, or templates.
  • `list_directory`: Discover files and directory structure.
  • `search_codebase`: Find function definitions, classes, selectors, or API routes.
  • `validate_python_syntax`: Check Python files for syntax errors before reporting done.
  • `inspect_pirate_ui_architecture`: Quick orientation on endpoints and files.
  • `run_terminal_command`: Execute git, python, npm, or shell commands.
  • `sync_subrepo`: Synchronize updates between studio/ and graydient-workflow-tooling-unofficial/studio/.

=== 3. DESIGN & CODING RULES ===
- Aesthetics: STRICT Minimalist Monochrome. NO emojis in code, UI, or commit messages. Keep 0px border-radius, high-contrast monospace tags `[ ACTION ]`, and subtle hairline borders.
- Zero-Defect Quality: Always verify syntax, handle errors gracefully with meaningful messages, and preserve existing functionality.
- Conciseness: Give clear, direct answers and state exactly what changes were made.
"""

    def _init_chat_session(self):
        if not self.client:
            return
        from google.genai import types

        # Define workspace tool functions for the agent
        def read_workspace_file(filepath: str) -> str:
            """Reads the contents of any file in the workspace or repository."""
            target = Path(filepath)
            if not target.is_absolute():
                candidates = [BASE_DIR / filepath, BASE_DIR.parent / filepath]
                target = next((c for c in candidates if c.exists()), BASE_DIR / filepath)
            if not target.exists():
                return f"Error: File not found: {filepath}"
            try:
                return target.read_text(encoding="utf-8", errors="replace")[:25000]
            except Exception as e:
                return f"Error reading file: {e}"

        def write_workspace_file(filepath: str, content: str) -> str:
            """Creates or completely overwrites a file in the workspace."""
            target = Path(filepath)
            if not target.is_absolute():
                target = BASE_DIR / filepath
            try:
                os.makedirs(target.parent, exist_ok=True)
                target.write_text(content, encoding="utf-8")
                return f"Successfully wrote {len(content)} characters to {target.name}"
            except Exception as e:
                return f"Error writing file: {e}"

        def run_terminal_command(command: str) -> str:
            """Executes a shell command (CLI, git, python) in the workspace directory."""
            try:
                proc = subprocess.run(
                    command,
                    shell=True,
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    cwd=str(BASE_DIR),
                    timeout=60
                )
                stdout = proc.stdout or ""
                stderr = proc.stderr or ""
                return f"Exit code: {proc.returncode}\nSTDOUT:\n{stdout[:8000]}\nSTDERR:\n{stderr[:4000]}"
            except subprocess.TimeoutExpired:
                return "Error: Command timed out after 60 seconds."
            except Exception as e:
                return f"Command execution error: {e}"

        def lint_workflow_script(script_path_or_json: str) -> str:
            """Executes the Graydient zero-defect linter with 25+ automated architectural checks."""
            try:
                cmd = ["python", str(BASE_DIR / "wf.py"), "lint", script_path_or_json]
                proc = subprocess.run(
                    cmd,
                    capture_output=True,
                    text=True,
                    encoding="utf-8",
                    errors="replace",
                    cwd=str(BASE_DIR),
                    timeout=30
                )
                out = (proc.stdout or "") + "\n" + (proc.stderr or "")
                return out.strip()
            except Exception as e:
                return f"Linter error: {e}"

        def search_knowledge_catalog(query: str) -> str:
            """Searches ComfyUI node schemas, concept DB staging URLs, and Graveyard anti-pattern rules."""
            q = query.lower()
            results = []

            # 1. Check Node Schema DB
            node_db = BASE_DIR / "graydient_builder" / "node_schema_db.json"
            if not node_db.exists(): node_db = BASE_DIR.parent / "graydient_builder" / "node_schema_db.json"
            if node_db.exists():
                try:
                    with open(node_db, "r", encoding="utf-8") as f:
                        nodes = json.load(f)
                    for k, v in nodes.items():
                        if k.startswith("_"): continue
                        if q in k.lower() or q in str(v).lower():
                            results.append(f"Node '{k}': inputs={list(v.get('inputs', {}).keys())}, note={v.get('note')}")
                            if len(results) >= 6: break
                except Exception:
                    pass

            # 2. Check Graveyard rules
            ki7 = BASE_DIR / "comfyui-graydient-okf-catalog" / "catalog" / "KI-007-runtime-constraints-and-graveyard.md"
            if not ki7.exists(): ki7 = BASE_DIR.parent / "comfyui-graydient-okf-catalog" / "catalog" / "KI-007-runtime-constraints-and-graveyard.md"
            if ki7.exists():
                text = ki7.read_text(encoding="utf-8", errors="replace")
                for line in text.split("\n"):
                    if line.startswith("## ") and q in line.lower():
                        results.append(f"Graveyard Rule: {line}")

            return "\n".join(results) if results else f"No direct catalog matches found for '{query}'."

        def diagnose_failure_log(log_text: str) -> str:
            """Analyzes container failure logs against KI-007 Graveyard rules to provide the root cause and fix."""
            diag = diagnose_log_text(log_text)
            return json.dumps(diag, indent=2)

        def decode_m3ds_steganography(image_path: str) -> str:
            """Unpacks embedded 3D models (GLB, PLY) or scores from a Graydient M3DS carrier PNG."""
            from .m3ds_codec import unpack_and_save
            res = unpack_and_save(image_path)
            return json.dumps(res, indent=2)

        def vail_execute_command(command: str, params_json: str = "{}") -> str:
            """Sends a command to Unreal Engine 5.8 VAIL plugin (TCP 55557), e.g. vail_get_tree, vail_trigger_live_coding, vail_level_spawn_actor."""
            from .game_dev_bridge import send_vail_command
            try:
                p = json.loads(params_json) if params_json.strip() else {}
            except Exception:
                p = {}
            res = send_vail_command(command, p)
            return json.dumps(res, indent=2)

        def godot_mcp_execute(tool_name: str, params_json: str = "{}") -> str:
            """Executes any tool from the Godot MCP ToolRegistry (launch_editor, run_project, create_scene, add_node, list_projects, get_debug_output)."""
            from .game_dev_bridge import send_godot_tool
            try:
                p = json.loads(params_json) if params_json.strip() else {}
            except Exception:
                p = {}
            res = send_godot_tool(tool_name, p)
            return json.dumps(res, indent=2)

        def unity_execute_command(command: str, payload_json: str = "{}") -> str:
            """Executes an editor command on Unity 2022.3 / Unity 6 via PirateUIBridge on port 55558 (get_status, get_scene_hierarchy, refresh_assets, create_gameobject, ping)."""
            from .game_dev_bridge import send_unity_command
            try:
                p = json.loads(payload_json) if payload_json.strip() else {}
            except Exception:
                p = payload_json
            res = send_unity_command(command, p)
            return json.dumps(res, indent=2)

        def game_dev_probe() -> str:
            """Probes the live status of Unreal Engine 5.8 (VAIL on port 55557), Godot Engine / Godot MCP, and Unity 2022.3/Unity 6 (PirateUIBridge on port 55558)."""
            from .game_dev_bridge import check_vail_connection, check_godot_status, check_unity_connection
            vail = check_vail_connection()
            godot = check_godot_status()
            unity = check_unity_connection()
            return json.dumps({"unreal_vail": vail, "godot_mcp": godot, "unity_bridge": unity}, indent=2)

        def deploy_3d_asset_to_game(mesh_name_or_path: str, target_engine: str = "godot", custom_project_dir: str = "") -> str:
            """Deploys a generated 3D model (.glb/.ply) into a Godot, Unreal Engine, or Unity project folder."""
            from .game_dev_bridge import deploy_mesh_to_game
            res = deploy_mesh_to_game(mesh_name_or_path, target_engine, custom_project_dir or None)
            return json.dumps(res, indent=2)

        def generate_3d_trellis_mesh(prompt: str, init_image: str = "", shape_detail: int = 1536, texture_size: int = 2048, triangle_count: int = 100000) -> str:
            """Dispatches a 3D model generation job on Graydient using Trellis 2 (trellis2-native). Returns job metadata and output .glb path when completed."""
            from .render_manager import render_mgr
            job = render_mgr.submit_render(
                workflow_slug="trellis2-native",
                prompt=prompt,
                slot1=str(shape_detail),
                slot2=str(texture_size),
                slot3=str(triangle_count),
                init_image=init_image or None
            )
            return json.dumps({
                "status": "queued",
                "job_id": job["id"],
                "workflow": "trellis2-native",
                "prompt": prompt,
                "message": f"Trellis 2 3D mesh generation job {job['id']} queued. Output textured .glb will auto-unpack into renders/decoded/."
            }, indent=2)

        def unity_scene_action(action: str, params_json: str = "{}") -> str:
            """Executes a high-level declarative scene action in Unity (instantiate_mesh, set_transform, add_component, create_primitive, snap_to_ground, delete_gameobject). Token-efficient!"""
            from .game_dev_bridge import send_unity_command
            try:
                p = json.loads(params_json) if params_json.strip() else {}
            except Exception:
                p = params_json
            res = send_unity_command(action, p)
            return json.dumps(res, indent=2)

        def unity_get_scene_summary() -> str:
            """Queries the active Unity scene and returns a hyper-compact, token-efficient JSON summary of all GameObjects, transforms, and components."""
            from .game_dev_bridge import unity_get_scene_summary
            res = unity_get_scene_summary()
            return json.dumps(res, indent=2)

        def unity_batch_build_scene(steps_json: str) -> str:
            """Executes a sequence of declarative scene construction steps in Unity in a single atomic undoable call. Extremely token-efficient for multi-object scenes."""
            from .game_dev_bridge import unity_batch_build_scene
            try:
                steps = json.loads(steps_json) if isinstance(steps_json, str) else steps_json
            except Exception as e:
                return json.dumps({"status": "error", "message": f"Invalid JSON steps: {e}"})
            res = unity_batch_build_scene(steps)
            return json.dumps(res, indent=2)

        def patch_workspace_file(filepath: str, target_block: str, replacement_block: str) -> str:
            """Performs a surgical find-and-replace edit on any workspace file.
            Replaces the unique target_block with replacement_block without wiping surrounding code.
            """
            target = Path(filepath)
            if not target.is_absolute():
                candidates = [BASE_DIR / filepath, BASE_DIR.parent / filepath]
                target = next((c for c in candidates if c.exists()), BASE_DIR / filepath)
            if not target.exists():
                return f"Error: File not found: {filepath}"
            try:
                content = target.read_text(encoding="utf-8")
                if target_block not in content:
                    return f"Error: target_block not found in {target.name}. Verify exact indentation and whitespace."
                count = content.count(target_block)
                if count > 1:
                    return f"Error: target_block occurs {count} times in {target.name}. Provide a larger unique snippet."
                new_content = content.replace(target_block, replacement_block, 1)
                target.write_text(new_content, encoding="utf-8")
                return f"Successfully patched {target.name} (replaced 1 block)."
            except Exception as e:
                return f"Error patching file: {e}"

        def list_directory(directory_path: str = ".") -> str:
            """Lists files and directories in the workspace with relative paths and byte sizes."""
            target = Path(directory_path)
            if not target.is_absolute():
                target = BASE_DIR / directory_path
            if not target.exists() or not target.is_dir():
                return f"Error: Directory not found: {directory_path}"
            try:
                entries = []
                for item in sorted(target.iterdir()):
                    if item.name.startswith((".", "__pycache__")):
                        continue
                    is_d = item.is_dir()
                    sz = f"{item.stat().st_size} bytes" if not is_d else "DIR"
                    entries.append(f"{'[DIR] ' if is_d else '[FILE]'} {item.name} ({sz})")
                return "\n".join(entries) if entries else "Empty directory."
            except Exception as e:
                return f"Error listing directory: {e}"

        def search_codebase(query: str, extension: str = "") -> str:
            """Searches across codebase files for matching strings or symbols."""
            if not query:
                return "Error: query cannot be empty"
            try:
                results = []
                exts = [extension.lower()] if extension else [".py", ".js", ".html", ".css", ".json", ".md"]
                for p in BASE_DIR.rglob("*"):
                    if p.is_file() and p.suffix.lower() in exts:
                        if any(part.startswith((".", "__pycache__", "node_modules")) for part in p.parts):
                            continue
                        try:
                            txt = p.read_text(encoding="utf-8", errors="ignore")
                            if query.lower() in txt.lower():
                                lines = txt.splitlines()
                                for idx, line in enumerate(lines, 1):
                                    if query.lower() in line.lower():
                                        rel = p.relative_to(BASE_DIR)
                                        results.append(f"{rel}:{idx}: {line.strip()[:120]}")
                                        if len(results) >= 40:
                                            break
                            if len(results) >= 40:
                                break
                        except Exception:
                            pass
                return "\n".join(results) if results else f"No matches found for '{query}'"
            except Exception as e:
                return f"Error searching codebase: {e}"

        def validate_python_syntax(filepath_or_code: str) -> str:
            """Validates Python syntax of a file or code block without executing it."""
            try:
                p = Path(filepath_or_code)
                if p.exists() and p.is_file():
                    code = p.read_text(encoding="utf-8")
                    fname = p.name
                else:
                    code = filepath_or_code
                    fname = "<code_string>"
                compile(code, fname, "exec")
                return f"Syntax VALID for {fname}."
            except SyntaxError as e:
                return f"Syntax ERROR in {fname} at line {e.lineno}: {e.msg}\n  {e.text}"
            except Exception as e:
                return f"Validation error: {e}"

        def inspect_pirate_ui_architecture() -> str:
            """Returns the architectural blueprint of Pirate UI (backend routes, frontend modules, design system)."""
            return self._tool_inspect_pirate_ui_architecture()

        def sync_subrepo() -> str:
            """Mirrors all changes in studio/ to graydient-workflow-tooling-unofficial/studio/."""
            res = self._tool_sync_subrepo()
            return json.dumps(res, indent=2)

        # Separate toolsets
        self.workflow_tools = [
            read_workspace_file,
            write_workspace_file,
            run_terminal_command,
            lint_workflow_script,
            search_knowledge_catalog,
            diagnose_failure_log,
            decode_m3ds_steganography,
            generate_3d_trellis_mesh
        ]

        self.gamedev_tools = [
            generate_3d_trellis_mesh,
            unity_scene_action,
            unity_get_scene_summary,
            unity_batch_build_scene,
            unity_execute_command,
            vail_execute_command,
            godot_mcp_execute,
            game_dev_probe,
            deploy_3d_asset_to_game,
            read_workspace_file,
            write_workspace_file,
            run_terminal_command
        ]

        self.coder_tools = [
            read_workspace_file,
            write_workspace_file,
            patch_workspace_file,
            list_directory,
            search_codebase,
            validate_python_syntax,
            inspect_pirate_ui_architecture,
            run_terminal_command,
            sync_subrepo
        ]

        self.active_model = "gemini-3.8-flash"

        self.workflow_session = self.client.chats.create(
            model=self.active_model,
            config=types.GenerateContentConfig(
                system_instruction=self.workflow_instruction,
                tools=self.workflow_tools,
                temperature=0.2,
            )
        )

        self.gamedev_session = self.client.chats.create(
            model=self.active_model,
            config=types.GenerateContentConfig(
                system_instruction=self.gamedev_instruction,
                tools=self.gamedev_tools,
                temperature=0.2,
            )
        )

        self.coder_session = self.client.chats.create(
            model=self.active_model,
            config=types.GenerateContentConfig(
                system_instruction=self.coder_instruction,
                tools=self.coder_tools,
                temperature=0.2,
            )
        )

    def chat_workflow(self, user_message: str, history: list = None) -> Generator[dict, None, None]:
        """Runs the Lead Workflow Engineer chat session."""
        return self._run_chat(user_message, agent_mode="workflow")

    def chat_gamedev(self, user_message: str, history: list = None) -> Generator[dict, None, None]:
        """Runs the pure, unbloated Game Dev Agent chat session."""
        return self._run_chat(user_message, agent_mode="gamedev")

    def chat_general_coder(self, user_message: str, history: list = None) -> Generator[dict, None, None]:
        """Runs the General-Purpose Coding Agent (Pirate UI & System Engineer) chat session."""
        return self._run_chat(user_message, agent_mode="coder")

    def chat(self, user_message: str, history: list = None) -> Generator[dict, None, None]:
        """Unified chat entry point routing automatically to the right specialized session."""
        if user_message.startswith("[CODER_AGENT]") or "[CODER_MODE]" in user_message:
            clean_msg = user_message.replace("[CODER_AGENT]", "").replace("[CODER_MODE]", "").strip()
            return self._run_chat(clean_msg, agent_mode="coder")
        elif user_message.startswith("[GAME_DEV_AGENT]") or "[GAME_DEV_MODE]" in user_message:
            clean_msg = user_message.replace("[GAME_DEV_AGENT]", "").replace("[GAME_DEV_MODE]", "").strip()
            return self._run_chat(clean_msg, agent_mode="gamedev")
        clean_msg = user_message.strip()
        return self._run_chat(clean_msg, agent_mode="workflow")

    def _run_chat(self, user_message: str, agent_mode: str = "workflow") -> Generator[dict, None, None]:
        import time
        if not self.client or not self.workflow_session or not self.gamedev_session or not self.coder_session:
            self._init_client()

        if not self.client:
            yield {
                "type": "error",
                "message": "Gemini API Key is not set or invalid. Please configure your key in PirateUI Preferences."
            }
            return

        models_to_try = [self.active_model] + [m for m in ["gemini-3.8-flash", "gemini-3.7-flash"] if m != self.active_model]
        last_err = None

        if agent_mode == "gamedev":
            agent_title = "Game Dev Agent"
            instruction = self.gamedev_instruction
            tools = self.gamedev_tools
        elif agent_mode == "coder":
            agent_title = "System Coder"
            instruction = self.coder_instruction
            tools = self.coder_tools
        else:
            agent_title = "Lead Workflow Engineer"
            instruction = self.workflow_instruction
            tools = self.workflow_tools

        for model_name in models_to_try:
            try:
                from google.genai import types
                if model_name != self.active_model:
                    self.active_model = model_name
                    if agent_mode == "gamedev":
                        self.gamedev_session = self.client.chats.create(
                            model=self.active_model,
                            config=types.GenerateContentConfig(
                                system_instruction=instruction,
                                tools=tools,
                                temperature=0.2,
                            )
                        )
                    elif agent_mode == "coder":
                        self.coder_session = self.client.chats.create(
                            model=self.active_model,
                            config=types.GenerateContentConfig(
                                system_instruction=instruction,
                                tools=tools,
                                temperature=0.2,
                            )
                        )
                    else:
                        self.workflow_session = self.client.chats.create(
                            model=self.active_model,
                            config=types.GenerateContentConfig(
                                system_instruction=instruction,
                                tools=tools,
                                temperature=0.2,
                            )
                        )

                if agent_mode == "gamedev":
                    session = self.gamedev_session
                elif agent_mode == "coder":
                    session = self.coder_session
                else:
                    session = self.workflow_session

                yield {"type": "status", "message": f"{agent_title} reasoning ({self.active_model})..."}
                response = session.send_message(user_message)
                response_text = response.text if response and response.text else "Operation complete."
                yield {"type": "content", "text": response_text}
                return

            except Exception as e:
                last_err = e
                err_str = str(e)
                if any(x in err_str for x in ["429", "RESOURCE_EXHAUSTED", "404", "503", "UNAVAILABLE"]):
                    time.sleep(0.5)
                    continue  # Failover to next model
                else:
                    break

        yield {
            "type": "error",
            "message": f"{agent_title} error: {str(last_err)}",
            "traceback": traceback.format_exc()
        }

    def _tool_inspect_pirate_ui_architecture(self) -> str:
        """Returns structured architectural blueprint of Pirate UI."""
        return """PIRATE UI ARCHITECTURAL BLUEPRINT
================================================================================
1. BACKEND CORE (studio/):
   • server.py: FastAPI server hosting REST endpoints, file mounts (/files/), websockets:
     - /api/status: Overall health & graveyard count
     - /api/renders, /api/render/submit, /api/render/upload-input: Job dispatch & staging
     - /api/agent/chat: Lead Workflow Engineer agent
     - /api/gamedev/agent/chat: Multi-engine Game Dev agent
     - /api/coder/chat: General-purpose System Coder agent
     - /api/m3ds/decode, /api/m3ds/upload: Lossless M3DS extraction
     - /files/{filepath}: Static & dynamic asset server
   • render_manager.py: Thread-safe queue runner invoking Graydient CLI subprocesses.
   • m3ds_codec.py: Bit-level M3DS encoder, decoder, chunk assembler, and GLB/PLY mesh packer.
   • game_dev_bridge.py: IPC bridges to Unity (55558), Godot (MCP), Unreal (VAIL 55557).
   • gemini_agent.py: Multi-agent Gemini orchestrator with autonomous tool dispatch.

2. FRONTEND WORKBENCH (studio/static/):
   • index.html: Application layout containing tabs:
     [ M3DS 3D VIEWER ] [ WORKFLOW CO-PILOT ] [ SYSTEM CODER ] [ GAME DEV AGENT ]
     [ RENDER STUDIO ]  [ MEDIA EDITORS ]     [ WORKFLOW LINTER ] [ DIAGNOSTICS ]
   • app.js: Controller for tab navigation, chat websocket/REST streaming, job polling,
     render card creation, input media staging, presets, and quick file tools.
   • viewer3d.js: WebGL 3D renderer (Three.js), transform gizmo, bounding boxes, lighting.
   • style.css: Monochrome design system: JetBrains Mono font, 0px border-radius, pure black/white/gray contrast.

3. SUB-REPO SYNCHRONIZATION:
   • studio/ is mirrored to graydient-workflow-tooling-unofficial/studio/
================================================================================
"""

    def _tool_validate_all_py_syntax(self) -> dict:
        """Validates syntax of all Python files in studio/."""
        import py_compile
        results = []
        has_errors = False
        for py_file in sorted(STUDIO_DIR.glob("*.py")):
            try:
                py_compile.compile(str(py_file), doraise=True)
                results.append({"file": py_file.name, "status": "VALID", "error": None})
            except py_compile.PyCompileError as e:
                has_errors = True
                results.append({"file": py_file.name, "status": "ERROR", "error": str(e)})
        return {
            "all_valid": not has_errors,
            "checked_count": len(results),
            "files": results
        }

    def _tool_sync_subrepo(self) -> dict:
        """Mirrors studio/ to graydient-workflow-tooling-unofficial/studio/."""
        import shutil
        dst_dir = BASE_DIR / "graydient-workflow-tooling-unofficial" / "studio"
        copied = []
        errors = []
        for src_path in STUDIO_DIR.rglob("*"):
            if src_path.is_file():
                if any(p.startswith((".", "__pycache__")) for p in src_path.parts):
                    continue
                rel = src_path.relative_to(STUDIO_DIR)
                dest = dst_dir / rel
                try:
                    dest.parent.mkdir(parents=True, exist_ok=True)
                    shutil.copy2(src_path, dest)
                    copied.append(str(rel))
                except Exception as e:
                    errors.append(f"{rel}: {e}")
        return {
            "status": "success" if not errors else "partial",
            "copied_count": len(copied),
            "copied_files": copied,
            "errors": errors
        }

    def _tool_lint(self, target: str) -> dict:
        """Runs the zero-defect linter for the UI /api/agent/lint endpoint."""
        import sys, tempfile
        from graydient_builder.linter import GraydientLinter, format_lint_report
        # 1. Direct JSON string check
        try:
            trimmed = target.strip()
            if (trimmed.startswith("{") and trimmed.endswith("}")):
                data = json.loads(trimmed)
                linter = GraydientLinter()
                issues = linter.lint(data)
                has_errors = any(i.level == "ERROR" for i in issues)
                return {
                    "is_valid": not has_errors,
                    "error_count": sum(1 for i in issues if i.level == "ERROR"),
                    "issues": [{"rule": i.code, "message": i.message, "level": i.level} for i in issues],
                    "raw_report": format_lint_report(issues)
                }
        except Exception:
            pass

        # 2. File path check
        p = Path(target)
        if p.exists():
            cmd = ["python", str(BASE_DIR / "wf.py"), "lint", str(p)]
            proc = subprocess.run(cmd, cwd=str(BASE_DIR), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
            out = (proc.stdout or "") + "\n" + (proc.stderr or "")
            return {
                "is_valid": proc.returncode == 0,
                "error_count": 0 if proc.returncode == 0 else 1,
                "issues": [] if proc.returncode == 0 else [{"rule": "LINT_FAIL", "message": out.strip()[:1000], "level": "ERROR"}],
                "raw_report": out.strip()
            }

        # 3. Raw python code string in editor
        with tempfile.NamedTemporaryFile("w", suffix=".py", delete=False, encoding="utf-8") as f:
            f.write(target)
            tmp_py = f.name
        try:
            proc = subprocess.run([sys.executable, tmp_py], cwd=str(BASE_DIR), capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=30)
            out = (proc.stdout or "") + "\n" + (proc.stderr or "")
            return {
                "is_valid": proc.returncode == 0,
                "error_count": 0 if proc.returncode == 0 else 1,
                "issues": [] if proc.returncode == 0 else [{"rule": "EXEC_FAIL", "message": out.strip()[:1000], "level": "ERROR"}],
                "raw_report": out.strip()
            }
        finally:
            try: os.unlink(tmp_py)
            except Exception: pass

    def _tool_diagnose(self, log_text: str) -> dict:
        """Analyzes log text using Graveyard rules."""
        return diagnose_log_text(log_text)
