"""
Graydient Studio Application Server.
FastAPI backend powering the Desktop Studio with zero-cost Gemini Flash intelligence,
native M3DS 3D unpacking, live linting, and render management.
"""

import os
import json
import time
import subprocess
import urllib.request
from pathlib import Path
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request
from fastapi.responses import HTMLResponse, FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List, Dict, Any

from .gemini_agent import GeminiStudioAgent
from .render_manager import RenderManager, render_mgr
from .m3ds_codec import unpack_and_save, is_m3ds_image, convert_mesh_to_m3ds_file

BASE_DIR = Path(__file__).resolve().parent.parent
STUDIO_DIR = Path(__file__).resolve().parent
STATIC_DIR = STUDIO_DIR / "static"
RENDERS_DIR = BASE_DIR / "renders"

app = FastAPI(title="PirateUI", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize engines
agent = GeminiStudioAgent()

# Ensure directories exist
os.makedirs(STATIC_DIR, exist_ok=True)
os.makedirs(RENDERS_DIR, exist_ok=True)

class ChatRequest(BaseModel):
    message: str
    history: Optional[List[dict]] = None

class KeyRequest(BaseModel):
    api_key: str

class LintRequest(BaseModel):
    code: Optional[str] = None
    script_path: Optional[str] = None

class DiagnoseRequest(BaseModel):
    log_text: str

class RenderSubmitRequest(BaseModel):
    workflow_slug: str
    prompt: str
    slot1: Optional[str] = None
    slot2: Optional[str] = None
    slot3: Optional[str] = None
    slot4: Optional[str] = None
    init_image: Optional[str] = None
    init_video: Optional[str] = None
    init_audio: Optional[str] = None

class SyncRequest(BaseModel):
    commit_message: Optional[str] = "Update via Graydient Studio"
    push: Optional[bool] = False

class VailExecRequest(BaseModel):
    command: str
    params: Optional[Dict[str, Any]] = None

class GodotExecRequest(BaseModel):
    tool_name: str
    params: Optional[Dict[str, Any]] = None

class DeployAssetRequest(BaseModel):
    mesh_path: str
    target_engine: Optional[str] = "godot"
    custom_project_dir: Optional[str] = None

class UnityExecRequest(BaseModel):
    command: str
    payload: Optional[Any] = ""

class StudioLoginRequest(BaseModel):
    magic_link: Optional[str] = None
    video_magic: Optional[str] = None
    image_magic: Optional[str] = None

VailExecRequest.model_rebuild()
GodotExecRequest.model_rebuild()
DeployAssetRequest.model_rebuild()
UnityExecRequest.model_rebuild()
StudioLoginRequest.model_rebuild()

# ── API Endpoints ──────────────────────────────────────────────────────────

@app.get("/api/studio/status")
def get_studio_status():
    config_dir = Path.home() / ".graydient"
    config_file = config_dir / "config.json"
    session_file = config_dir / "archive-session.json"

    origin = ""
    video_magic = "https://capxkya125x.graydient.ai/login/2/EVxQWy/IA2G1VY1"
    image_magic = "https://capxkya125x.graydient.ai/login/2/7rqRvP/QKY5TV8A"

    if config_file.exists():
        try:
            cfg = json.loads(config_file.read_text(encoding="utf-8"))
            origin = cfg.get("archiveOrigin", "")
            if cfg.get("studioVideoMagic"):
                video_magic = cfg.get("studioVideoMagic")
            if cfg.get("studioImageMagic"):
                image_magic = cfg.get("studioImageMagic")
        except Exception:
            pass
    if not origin:
        origin = "https://capxkya125x.graydient.ai"

    has_session = False
    user_name = "Fluxdon"
    if session_file.exists():
        try:
            cookies = json.loads(session_file.read_text(encoding="utf-8"))
            has_session = any(c.get("name") == "_scum_key" for c in cookies)
        except Exception:
            pass

    return {
        "configured": bool(origin),
        "origin": origin,
        "has_session": has_session,
        "user": user_name,
        "video_magic_url": video_magic,
        "image_magic_url": image_magic,
        "image_editor_url": f"{origin}/studio/image",
        "video_editor_url": f"{origin}/studio/video"
    }

@app.post("/api/studio/login")
def login_studio(req: StudioLoginRequest):
    try:
        config_dir = Path.home() / ".graydient"
        config_dir.mkdir(parents=True, exist_ok=True)
        config_file = config_dir / "config.json"

        cfg = {}
        if config_file.exists():
            try:
                cfg = json.loads(config_file.read_text(encoding="utf-8"))
            except Exception:
                cfg = {}

        origin = cfg.get("archiveOrigin", "https://capxkya125x.graydient.ai")
        from urllib.parse import urlparse

        if req.video_magic:
            v_link = req.video_magic.strip()
            cfg["studioVideoMagic"] = v_link
            p = urlparse(v_link)
            if p.netloc:
                origin = f"{p.scheme}://{p.netloc}"

        if req.image_magic:
            i_link = req.image_magic.strip()
            cfg["studioImageMagic"] = i_link
            p = urlparse(i_link)
            if p.netloc:
                origin = f"{p.scheme}://{p.netloc}"

        if req.magic_link:
            link = req.magic_link.strip()
            p = urlparse(link)
            if p.netloc:
                origin = f"{p.scheme}://{p.netloc}"
            if "video" in link.lower() or not req.video_magic:
                cfg["studioVideoMagic"] = link
            elif "image" in link.lower() or not req.image_magic:
                cfg["studioImageMagic"] = link

        cfg["archiveOrigin"] = origin
        config_file.write_text(json.dumps(cfg, indent=2), encoding="utf-8")

        return {
            "status": "configured",
            "origin": origin,
            "video_magic": cfg.get("studioVideoMagic", ""),
            "image_magic": cfg.get("studioImageMagic", "")
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Configuration error: {str(e)}")

@app.get("/api/status")
def get_status():
    ki7_path = BASE_DIR / "comfyui-graydient-okf-catalog" / "catalog" / "KI-007-runtime-constraints-and-graveyard.md"
    graveyard_count = 34
    if ki7_path.exists():
        text = ki7_path.read_text(encoding="utf-8")
        graveyard_count = text.count("## ")

    return {
        "status": "online",
        "has_gemini_key": bool(agent.api_key),
        "total_renders": len(render_mgr.jobs),
        "graveyard_rules": graveyard_count,
        "repo_dir": str(BASE_DIR)
    }

@app.post("/api/settings/key")
def set_api_key(req: KeyRequest):
    key = req.api_key.strip()
    if key.startswith("http://") or key.startswith("https://") or len(key) < 20:
        raise HTTPException(
            status_code=400,
            detail="Invalid key format. You pasted a URL or key is too short. Please paste your Google AI Studio API key (starts with 'AQ' or 'AIza')."
        )
    agent.update_api_key(key)
    # Also save to local config file
    cfg_file = BASE_DIR / ".gemini_key"
    try:
        cfg_file.write_text(key, encoding="utf-8")
    except Exception:
        pass
    return {"status": "saved", "has_key": bool(agent.api_key)}

@app.post("/api/agent/chat")
def chat_agent(req: ChatRequest):
    chunks = list(agent.chat(req.message, req.history))
    return {"responses": chunks}

@app.post("/api/agent/lint")
def lint_code(req: LintRequest):
    target = req.code or req.script_path
    if not target:
        raise HTTPException(status_code=400, detail="Missing code or script_path")
    res = agent._tool_lint(target)
    return res

@app.post("/api/agent/diagnose")
def diagnose_log(req: DiagnoseRequest):
    return agent._tool_diagnose(req.log_text)

@app.get("/api/templates")
def list_templates():
    tpl_candidates = [
        BASE_DIR / "templates",
        BASE_DIR / "graydient-workflow-tooling-unofficial" / "templates"
    ]
    tpl_dir = next((d for d in tpl_candidates if d.exists()), BASE_DIR / "templates")
    templates = []
    if tpl_dir.exists():
        for f in tpl_dir.glob("gen_*.py"):
            templates.append({
                "name": f.name,
                "path": str(f),
                "size": f.stat().st_size
            })
    return {"templates": templates}

@app.get("/api/template/{name}")
def get_template(name: str):
    tpl_candidates = [
        BASE_DIR / "templates" / name,
        BASE_DIR / "graydient-workflow-tooling-unofficial" / "templates" / name
    ]
    tpl_path = next((f for f in tpl_candidates if f.exists()), None)
    if not tpl_path:
        raise HTTPException(status_code=404, detail="Template not found")
    return {"name": name, "content": tpl_path.read_text(encoding="utf-8")}

@app.post("/api/m3ds/decode-file")
def decode_local_file(path: str = Form(...)):
    p = Path(path)
    if not p.exists():
        raise HTTPException(status_code=404, detail=f"File not found: {path}")
    res = unpack_and_save(p, RENDERS_DIR / "decoded")
    return res

@app.post("/api/m3ds/decode")
@app.post("/api/m3ds/upload")
async def decode_or_upload_m3ds(
    file: Optional[UploadFile] = File(None),
    files: Optional[List[UploadFile]] = File(None)
):
    from .m3ds_codec import process_file_batch
    items_to_process = []
    if files:
        for f in files:
            if f.filename:
                data = await f.read()
                items_to_process.append((f.filename, data))
    if file and file.filename:
        data = await file.read()
        items_to_process.append((file.filename, data))

    if not items_to_process:
        raise HTTPException(status_code=400, detail="No file(s) provided for M3DS decoding")

    res = process_file_batch(items_to_process, RENDERS_DIR / "decoded")
    return res

@app.get("/api/renders")
def list_renders():
    return {"renders": render_mgr.get_all_renders()}

@app.post("/api/render/{job_id}/assemble-3d")
def assemble_job_3d(job_id: str):
    res = render_mgr.assemble_job_3d(job_id)
    if not res:
        raise HTTPException(status_code=404, detail="Job not found")
    return res

@app.post("/api/render/submit")
def submit_render(req: RenderSubmitRequest):
    job = render_mgr.submit_render(
        workflow_slug=req.workflow_slug,
        prompt=req.prompt,
        slot1=req.slot1,
        slot2=req.slot2,
        slot3=req.slot3,
        slot4=req.slot4,
        init_image=req.init_image,
        init_video=req.init_video,
        init_audio=req.init_audio
    )
    return job

@app.post("/api/render/upload-input")
async def upload_render_input(file: UploadFile = File(...)):
    """Upload input media (image, video, audio, 3D mesh) for staging in the Render Studio.
    If a 3D mesh (.glb, .ply) is uploaded, it is automatically converted into an M3DS
    steganography PNG so it survives Graydient's transport layer as an --init-image.
    """
    if not file or not file.filename:
        raise HTTPException(status_code=400, detail="No file uploaded")

    inputs_dir = RENDERS_DIR / "inputs"
    inputs_dir.mkdir(parents=True, exist_ok=True)

    safe_name = f"{int(time.time() * 1000)}_{Path(file.filename).name}"
    save_path = inputs_dir / safe_name

    contents = await file.read()
    save_path.write_bytes(contents)

    suffix = save_path.suffix.lower()
    is_3d = suffix in [".glb", ".ply"]
    is_vid = suffix in [".mp4", ".webm", ".mov", ".avi", ".mkv"]
    is_aud = suffix in [".wav", ".mp3", ".ogg", ".flac", ".m4a"]
    is_img = suffix in [".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"]

    m3ds_converted = False
    final_input_path = str(save_path)
    preview_url = f"/files/inputs/{safe_name}"

    if is_3d:
        media_type = "3d"
        init_type = "init_image"
        m3ds_png_name = f"{save_path.stem}.m3ds.png"
        m3ds_png_path = inputs_dir / m3ds_png_name
        try:
            convert_mesh_to_m3ds_file(save_path, m3ds_png_path)
            final_input_path = str(m3ds_png_path)
            preview_url = f"/files/inputs/{m3ds_png_name}"
            m3ds_converted = True
        except Exception as e:
            print(f"Failed to auto-convert 3D file to M3DS: {e}")
            final_input_path = str(save_path)
    elif is_vid:
        media_type = "video"
        init_type = "init_video"
    elif is_aud:
        media_type = "audio"
        init_type = "init_audio"
    else:
        media_type = "image"
        init_type = "init_image"

    return {
        "status": "success",
        "filename": file.filename,
        "media_type": media_type,
        "init_type": init_type,
        "init_value": final_input_path,
        "preview_url": preview_url,
        "file_path": str(save_path),
        "m3ds_converted": m3ds_converted
    }

@app.get("/api/render/{job_id}")
def get_render_job(job_id: str):
    job = render_mgr.get_render(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
    return job

@app.post("/api/render/import-sample")
def import_sample(sample_name: str = Form(...)):
    candidates = [
        BASE_DIR / "Samples" / sample_name,
        BASE_DIR / sample_name,
        BASE_DIR.parent / "Samples" / sample_name,
        BASE_DIR.parent / sample_name,
        BASE_DIR / "graydient-workflow-tooling-unofficial" / sample_name
    ]
    target = next((c for c in candidates if c.exists()), None)
    if not target:
        raise HTTPException(status_code=404, detail=f"Sample {sample_name} not found")

    job = render_mgr.add_existing_render(str(target))
    return job

@app.post("/api/sync")
def sync_repository(req: SyncRequest):
    cmd = ["python", str(BASE_DIR / "wf.py"), "sync", "-m", req.commit_message]
    if req.push:
        cmd.append("--push")
    proc = subprocess.run(cmd, capture_output=True, text=True, cwd=str(BASE_DIR))
    return {
        "status": "success" if proc.returncode == 0 else "error",
        "stdout": proc.stdout,
        "stderr": proc.stderr
    }

# ── Game Dev Agent & Engine Endpoints ──────────────────────────────────────

@app.get("/api/gamedev/status")
def get_gamedev_status():
    from .game_dev_bridge import check_vail_connection, check_godot_status, check_unity_connection
    return {
        "vail": check_vail_connection(),
        "godot": check_godot_status(),
        "unity": check_unity_connection()
    }

@app.get("/api/gamedev/unity/status")
def get_unity_status():
    from .game_dev_bridge import check_unity_connection
    return check_unity_connection()

@app.post("/api/gamedev/unity/command")
def exec_unity_command(req: UnityExecRequest):
    from .game_dev_bridge import send_unity_command
    return send_unity_command(req.command, req.payload)

@app.post("/api/gamedev/vail/exec")
def exec_vail_command(req: VailExecRequest):
    from .game_dev_bridge import send_vail_command
    return send_vail_command(req.command, req.params)

@app.post("/api/gamedev/godot/exec")
def exec_godot_tool(req: GodotExecRequest):
    from .game_dev_bridge import send_godot_tool
    return send_godot_tool(req.tool_name, req.params)

@app.post("/api/gamedev/deploy-asset")
def deploy_asset_to_engine(req: DeployAssetRequest):
    from .game_dev_bridge import deploy_mesh_to_game
    return deploy_mesh_to_game(req.mesh_path, req.target_engine, req.custom_project_dir)

@app.post("/api/gamedev/agent/chat")
def chat_gamedev(req: ChatRequest):
    chunks = list(agent.chat_gamedev(req.message, req.history))
    return {"responses": chunks}

# ── System Coder (General-Purpose Coding Agent) Endpoints ──────────────────

@app.post("/api/coder/chat")
def chat_coder(req: ChatRequest):
    chunks = list(agent.chat_general_coder(req.message, req.history))
    return {"responses": chunks}

@app.get("/api/coder/architecture")
def get_architecture_blueprint():
    return {"blueprint": agent._tool_inspect_pirate_ui_architecture()}

@app.post("/api/coder/validate-syntax")
def validate_python_syntax():
    return agent._tool_validate_all_py_syntax()

@app.post("/api/coder/sync")
def sync_subrepo():
    return agent._tool_sync_subrepo()

@app.get("/api/coder/file")
def get_quick_file(path: str):
    p = Path(path)
    if not p.is_absolute():
        p = BASE_DIR / path
    if not p.exists() or not p.is_file():
        raise HTTPException(status_code=404, detail=f"File not found: {path}")
    try:
        content = p.read_text(encoding="utf-8", errors="replace")
        return {"path": str(p), "name": p.name, "size": p.stat().st_size, "content": content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ── Serve Local Files & Static UI ──────────────────────────────────────────

@app.get("/files/{filepath:path}")
def serve_file(filepath: str):
    file_path = RENDERS_DIR / filepath
    if not file_path.exists():
        # Check decoded folder
        decoded_path = RENDERS_DIR / "decoded" / filepath
        if decoded_path.exists():
            file_path = decoded_path
        else:
            # Search by filename across RENDERS_DIR
            target_name = Path(filepath).name
            found = next((f for f in RENDERS_DIR.rglob(target_name) if f.is_file()), None)
            if found:
                file_path = found
            else:
                # Try absolute path fallback if within base dir
                file_path = Path(filepath)
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found")

    # Serve with appropriate media type
    suffix = file_path.suffix.lower()
    media_types = {
        ".glb": "model/gltf-binary",
        ".ply": "model/ply",
        ".png": "image/png",
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".mp4": "video/mp4",
        ".wav": "audio/wav",
        ".mp3": "audio/mpeg",
        ".json": "application/json"
    }
    return FileResponse(file_path, media_type=media_types.get(suffix, "application/octet-stream"))

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

@app.get("/", response_class=HTMLResponse)
def index():
    index_file = STATIC_DIR / "index.html"
    if index_file.exists():
        return HTMLResponse(content=index_file.read_text(encoding="utf-8"))
    return HTMLResponse("<h3>Graydient Studio is starting up... Please reload in a moment.</h3>")
