"""
Render Manager & Persistent Local Library for Graydient Studio.
Dispatches renders via the Graydient CLI, monitors streaming output,
and automatically extracts M3DS 3D payloads upon download.
"""

import os
import json
import time
import shutil
import subprocess
import threading
from pathlib import Path
from typing import Optional, List, Dict
from .m3ds_codec import unpack_and_save

BASE_DIR = Path(__file__).resolve().parent.parent
RENDERS_DIR = BASE_DIR / "renders"
LIBRARY_FILE = RENDERS_DIR / "library.json"

def _resolve_local_media_path(val: str) -> str:
    if not val:
        return val
    s = str(val).strip()
    if s.startswith("http://") or s.startswith("https://"):
        return s
    # Check if prefixed with /files/
    if s.startswith("/files/"):
        rel = s[len("/files/"):].lstrip("/\\")
        candidate = RENDERS_DIR / rel
        if candidate.exists():
            return str(candidate.resolve())
        cand_decoded = RENDERS_DIR / "decoded" / rel
        if cand_decoded.exists():
            return str(cand_decoded.resolve())
        cand_inputs = RENDERS_DIR / "inputs" / rel
        if cand_inputs.exists():
            return str(cand_inputs.resolve())
        # Try finding in any subdir of RENDERS_DIR
        found = next((f for f in RENDERS_DIR.rglob(Path(rel).name) if f.is_file()), None)
        if found:
            return str(found.resolve())

    p = Path(s)
    if p.exists():
        return str(p.resolve())
    if (RENDERS_DIR / s).exists():
        return str((RENDERS_DIR / s).resolve())
    if (BASE_DIR / s).exists():
        return str((BASE_DIR / s).resolve())
    return s


def _check_s3_url_for_file(path_str: str) -> Optional[str]:
    """Check if a local file is a prior Graydient render output live on public S3."""
    if not path_str or path_str.startswith("http://") or path_str.startswith("https://"):
        return None
    try:
        p = Path(path_str)
        if not p.is_file():
            return None
        parts = p.name.split("-", 1)
        if len(parts) == 2 and 4 <= len(parts[0]) <= 12 and parts[0].isalnum():
            job_hash = parts[0]
            s3_url = f"https://piratediffusion1.s3.amazonaws.com/renders2/{job_hash}/{p.name}"
            import urllib.request
            req = urllib.request.Request(s3_url, method="HEAD")
            with urllib.request.urlopen(req, timeout=3) as resp:
                if resp.status == 200:
                    return s3_url
    except Exception:
        pass
    return None

class RenderManager:
    def __init__(self):
        os.makedirs(RENDERS_DIR, exist_ok=True)
        self.jobs: Dict[str, dict] = {}
        self.lock = threading.Lock()
        self._load_library()

    def _load_library(self):
        if LIBRARY_FILE.exists():
            try:
                with open(LIBRARY_FILE, "r", encoding="utf-8") as f:
                    self.jobs = json.load(f)
            except Exception as e:
                print(f"Error loading render library: {e}")
                self.jobs = {}
        else:
            self.jobs = {}

    def _save_library(self):
        with self.lock:
            try:
                with open(LIBRARY_FILE, "w", encoding="utf-8") as f:
                    json.dump(self.jobs, f, indent=2)
            except Exception as e:
                print(f"Error saving render library: {e}")

    def get_all_renders(self) -> List[dict]:
        with self.lock:
            return sorted(list(self.jobs.values()), key=lambda x: x.get("created_at", 0), reverse=True)

    def get_render(self, job_id: str) -> Optional[dict]:
        with self.lock:
            return self.jobs.get(job_id)

    def submit_render(
        self,
        workflow_slug: str,
        prompt: str,
        slot1: Optional[str] = None,
        slot2: Optional[str] = None,
        slot3: Optional[str] = None,
        slot4: Optional[str] = None,
        init_image: Optional[str] = None,
        init_video: Optional[str] = None,
        init_audio: Optional[str] = None
    ) -> dict:
        job_id = f"job_{int(time.time() * 1000)}"
        job_dir = RENDERS_DIR / job_id
        os.makedirs(job_dir, exist_ok=True)

        job_entry = {
            "id": job_id,
            "workflow": workflow_slug,
            "prompt": prompt,
            "slots": {"slot1": slot1, "slot2": slot2, "slot3": slot3, "slot4": slot4},
            "inputs": {
                "init_image": init_image,
                "init_video": init_video,
                "init_audio": init_audio
            },
            "status": "QUEUED",
            "created_at": time.time(),
            "output_files": [],
            "m3ds_assets": [],
            "error": None,
            "job_dir": str(job_dir)
        }

        with self.lock:
            self.jobs[job_id] = job_entry
        self._save_library()

        # Start execution thread
        t = threading.Thread(target=self._execute_render_job, args=(job_id, workflow_slug, prompt, slot1, slot2, slot3, slot4, init_image, init_video, init_audio, job_dir))
        t.daemon = True
        t.start()

        return job_entry

    def _execute_render_job(self, job_id, workflow, prompt, s1, s2, s3, s4, img, video, audio, job_dir):
        with self.lock:
            self.jobs[job_id]["status"] = "RUNNING"
        self._save_library()

        # Resolve graydient CLI executable
        exe = shutil.which("graydient")
        if not exe:
            win_npm = Path(os.environ.get("APPDATA", "")) / "npm" / "graydient.cmd"
            if win_npm.exists():
                exe = str(win_npm)
            else:
                exe = "graydient"

        # Format prompt with Graydient mini-language slot syntax
        clean_prompt = " ".join((prompt or "").split())
        prompt_parts = [clean_prompt] if clean_prompt else []
        for idx, s in enumerate([s1, s2, s3, s4], start=1):
            if s and str(s).strip():
                val = str(s).strip()
                if val.startswith("/"):
                    prompt_parts.append(val)
                elif ":" in val:
                    prompt_parts.append(f"/{val}")
                else:
                    prompt_parts.append(f"/slot{idx}:{val}")
        full_prompt = " ".join(prompt_parts) if prompt_parts else "render"

        # Build CLI command: graydient render <prompt> [options]
        # Note: <prompt> is positional, workflow is passed via --workflow, destination via --out
        cmd = [exe, "render", full_prompt, "--out", str(job_dir), "--timeout", "45"]
        if workflow and workflow.strip():
            cmd.extend(["--workflow", workflow.strip()])
        if img and str(img).strip():
            img_val = _resolve_local_media_path(str(img).strip())
            # If 3D mesh is passed as input media, auto-convert to M3DS PNG to survive transport!
            img_path = Path(img_val)
            if img_path.exists() and img_path.suffix.lower() in [".glb", ".ply"]:
                try:
                    from .m3ds_codec import convert_mesh_to_m3ds_file
                    m3ds_path = convert_mesh_to_m3ds_file(img_path, job_dir / f"{img_path.stem}.m3ds.png")
                    cmd.extend(["--init-image", str(m3ds_path)])
                except Exception as e:
                    print(f"Failed to auto-convert 3D mesh to M3DS: {e}, falling back to raw path")
                    cmd.extend(["--init-image", img_val])
            else:
                s3_url = _check_s3_url_for_file(img_val)
                cmd.extend(["--init-image", s3_url or img_val])
        if video and str(video).strip():
            vid_val = _resolve_local_media_path(str(video).strip())
            s3_url = _check_s3_url_for_file(vid_val)
            cmd.extend(["--init-video", s3_url or vid_val])
        if audio and str(audio).strip():
            aud_val = _resolve_local_media_path(str(audio).strip())
            s3_url = _check_s3_url_for_file(aud_val)
            cmd.extend(["--init-audio", s3_url or aud_val])

        try:
            # Execute render
            proc = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                cwd=str(BASE_DIR),
                timeout=2700,
                shell=(os.name == "nt")
            )
            output_files = []
            m3ds_assets = []

            # Check outputs in job_dir in sorted order so multi-chunk containers unpack in index order
            for f in sorted(job_dir.glob("*.*"), key=lambda p: p.name):
                if f.is_file():
                    output_files.append(str(f))
                    # Auto-check for M3DS container
                    if f.suffix.lower() == ".png":
                        try:
                            unpack_res = unpack_and_save(f, job_dir)
                            if unpack_res.get("is_m3ds"):
                                m3ds_assets.append(unpack_res)
                        except Exception as e:
                            print(f"Error checking M3DS on {f}: {e}")

            # Clean up intermediate multi-chunk staging entries:
            # If an asset was completed, discard any partial/incomplete chunk entries for that file
            completed_targets = {
                a.get("extracted_filename") or a.get("target_filename")
                for a in m3ds_assets
                if a.get("complete")
            }
            cleaned_m3ds_assets = []
            seen_entries = set()
            for a in m3ds_assets:
                ef = a.get("extracted_filename") or a.get("filename")
                if a.get("complete"):
                    if ef not in seen_entries:
                        seen_entries.add(ef)
                        cleaned_m3ds_assets.append(a)
                elif a.get("target_filename") not in completed_targets and a.get("filename") not in completed_targets:
                    if ef not in seen_entries:
                        seen_entries.add(ef)
                        cleaned_m3ds_assets.append(a)

            with self.lock:
                if proc.returncode == 0:
                    self.jobs[job_id]["status"] = "SUCCESS"
                    self.jobs[job_id]["error"] = None
                else:
                    self.jobs[job_id]["status"] = "FAILED"
                    err_msg = proc.stderr.strip() if proc.stderr else proc.stdout.strip()
                    self.jobs[job_id]["error"] = err_msg or f"Render exited with code {proc.returncode}"
                self.jobs[job_id]["output_files"] = output_files
                self.jobs[job_id]["m3ds_assets"] = cleaned_m3ds_assets
            self._save_library()

        except Exception as e:
            with self.lock:
                self.jobs[job_id]["status"] = "FAILED"
                self.jobs[job_id]["error"] = str(e)
            self._save_library()

    def assemble_job_3d(self, job_id: str) -> dict:
        """Inspects all output files of a job and auto-assembles multi-chunk M3DS / 3D files."""
        with self.lock:
            job = self.jobs.get(job_id)
            if not job:
                return {}

        job_dir = Path(job.get("job_dir", RENDERS_DIR / job_id))
        if not job_dir.exists():
            return job

        output_files = []
        m3ds_assets = []

        files = sorted(list(job_dir.glob("*.*")), key=lambda p: p.name)
        for f in files:
            if f.is_file():
                output_files.append(str(f))
                if f.suffix.lower() in [".png", ".glb", ".ply"]:
                    try:
                        unpack_res = unpack_and_save(f, job_dir)
                        if unpack_res.get("is_m3ds"):
                            m3ds_assets.append(unpack_res)
                    except Exception as e:
                        print(f"Error inspecting 3D on {f}: {e}")

        completed_names = {
            a.get("extracted_filename") or a.get("target_filename")
            for a in m3ds_assets
            if a.get("complete")
        }
        cleaned_assets = []
        seen_filenames = set()
        for a in m3ds_assets:
            ef = a.get("extracted_filename") or a.get("filename")
            if a.get("complete"):
                if ef not in seen_filenames:
                    seen_filenames.add(ef)
                    cleaned_assets.append(a)
            elif (a.get("target_filename") or a.get("filename")) not in completed_names:
                if ef not in seen_filenames:
                    seen_filenames.add(ef)
                    cleaned_assets.append(a)

        with self.lock:
            self.jobs[job_id]["output_files"] = output_files
            self.jobs[job_id]["m3ds_assets"] = cleaned_assets
        self._save_library()
        return self.jobs[job_id]

    def add_existing_render(self, file_path: str) -> dict:
        """Import an existing file into the local library, auto-extracting M3DS."""
        path = Path(file_path)
        if not path.exists():
            raise FileNotFoundError(f"File not found: {file_path}")

        job_id = f"import_{int(time.time() * 1000)}"
        job_dir = RENDERS_DIR / job_id
        os.makedirs(job_dir, exist_ok=True)

        # Copy original file
        import shutil
        dest = job_dir / path.name
        shutil.copy2(path, dest)

        m3ds_assets = []
        if dest.suffix.lower() == ".png":
            try:
                res = unpack_and_save(dest, job_dir)
                if res.get("is_m3ds"):
                    m3ds_assets.append(res)
            except Exception as e:
                print(f"M3DS unpack error on import: {e}")

        job_entry = {
            "id": job_id,
            "workflow": "imported",
            "prompt": path.stem,
            "slots": {},
            "status": "SUCCESS",
            "created_at": time.time(),
            "output_files": [str(dest)],
            "m3ds_assets": m3ds_assets,
            "error": None,
            "job_dir": str(job_dir)
        }

        with self.lock:
            self.jobs[job_id] = job_entry
        self._save_library()
        return job_entry

# Singleton instance
render_mgr = RenderManager()
