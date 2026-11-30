"""
M3DS Container Codec & Multi-Modal Media Converter
Extracts and converts embedded payloads (GLB 3D meshes, Gaussian Splat PLY point clouds,
YuE2 song score JSON) from Graydient steganography PNG images. Supports single-chunk
and multi-chunk container assemblies, plus direct 3D model pass-through.
"""

import os
import io
import struct
import zlib
import threading
from pathlib import Path
from PIL import Image
import numpy as np

MAGIC = b"M3DS"
HEADER_SIZE = 40
FLAG_GZIP = 0x01

def is_m3ds_image(image_bytes: bytes) -> bool:
    """Fast check if image bytes represent an M3DS steganography PNG."""
    if len(image_bytes) < HEADER_SIZE:
        return False
    try:
        img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
        rgb = np.array(img, dtype=np.uint8).tobytes()
        return len(rgb) >= HEADER_SIZE and rgb[:4] == MAGIC
    except Exception:
        return False

def parse_m3ds_chunk(image_bytes: bytes) -> dict:
    """
    Parses an M3DS steganography PNG and returns chunk metadata and validated payload.
    """
    if len(image_bytes) < HEADER_SIZE:
        raise ValueError("Image too small to contain an M3DS header")

    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    rgb = np.array(img, dtype=np.uint8).tobytes()

    if len(rgb) < HEADER_SIZE:
        raise ValueError("Image pixel buffer too small for M3DS header")

    magic = rgb[:4]
    if magic != MAGIC:
        raise ValueError(f"Not an M3DS image (magic is {magic!r}, expected {MAGIC!r})")

    version = rgb[4]
    flags = rgb[5]
    if version != 1:
        raise ValueError(f"Unsupported M3DS container version: {version}")

    (
        chunk_idx,
        chunk_cnt,
        blob_total,
        pay_len,
        pay_crc,
        orig_len,
        orig_crc,
        fname_len,
    ) = struct.unpack(">HHQIIQIH", rgb[6:40])

    pos = HEADER_SIZE
    filename = rgb[pos : pos + fname_len].decode("utf-8", errors="ignore")
    pos += fname_len
    payload = rgb[pos : pos + pay_len]

    if len(payload) != pay_len:
        raise ValueError(f"Payload truncated ({len(payload)} of {pay_len} bytes)")

    if zlib.crc32(payload) != pay_crc:
        raise ValueError("M3DS chunk CRC mismatch - pixels may have been compressed or altered")

    return {
        "flags": flags,
        "chunk_index": chunk_idx,
        "chunk_count": chunk_cnt,
        "blob_total": blob_total,
        "pay_len": pay_len,
        "pay_crc": pay_crc,
        "orig_len": orig_len,
        "orig_crc": orig_crc,
        "filename": filename,
        "payload": payload,
    }

class M3DSChunkStager:
    """
    Thread-safe staging buffer for multi-chunk M3DS containers.
    Accumulates chunks until the entire set is available, then reassembles and decompresses.
    """
    def __init__(self):
        self._lock = threading.Lock()
        self._sessions = {}

    def add_chunk(self, chunk: dict) -> dict:
        with self._lock:
            # Group chunks by unique file signature: (filename, orig_len, orig_crc)
            key = f"{chunk['filename']}_{chunk['orig_len']}_{chunk['orig_crc']}"
            if key not in self._sessions:
                self._sessions[key] = {}

            self._sessions[key][chunk["chunk_index"]] = chunk

            have = len(self._sessions[key])
            total = chunk["chunk_count"]

            if have == total:
                # All chunks present - assemble in order
                sorted_chunks = [self._sessions[key][i] for i in range(total)]
                blob = b"".join(c["payload"] for c in sorted_chunks)

                if len(blob) != chunk["blob_total"]:
                    raise ValueError(f"Assembled blob size mismatch: {len(blob)} vs {chunk['blob_total']}")

                if chunk["flags"] & FLAG_GZIP:
                    raw = zlib.decompress(blob, 16 + zlib.MAX_WBITS)
                else:
                    raw = blob

                if len(raw) != chunk["orig_len"]:
                    raise ValueError(f"Decompressed size mismatch: {len(raw)} vs {chunk['orig_len']}")

                if zlib.crc32(raw) != chunk["orig_crc"]:
                    raise ValueError("Final reconstructed CRC mismatch - container altered in transit")

                # Clear session
                del self._sessions[key]

                return {
                    "is_m3ds": True,
                    "complete": True,
                    "filename": chunk["filename"] or "mesh.glb",
                    "payload": raw,
                    "size_bytes": len(raw),
                    "chunk_count": total,
                    "chunks_loaded": total,
                }
            else:
                return {
                    "is_m3ds": True,
                    "complete": False,
                    "filename": chunk["filename"],
                    "chunk_count": total,
                    "chunks_loaded": have,
                    "message": f"{have} of {total} chunks loaded — drop the remaining PNG(s)",
                }

# Global singleton stager
global_stager = M3DSChunkStager()

def decode_m3ds_bytes(png_bytes: bytes) -> tuple[str, bytes]:
    """
    Decode raw PNG bytes into (filename, payload_bytes).
    Works for single-chunk containers or assembles via global stager.
    """
    chunk = parse_m3ds_chunk(png_bytes)
    res = global_stager.add_chunk(chunk)
    if not res.get("complete"):
        raise ValueError(res.get("message", "Incomplete multi-chunk container"))
    return res["filename"], res["payload"]

def decode_m3ds_file(file_path: str | Path) -> tuple[str, bytes]:
    """Decode an M3DS PNG file on disk into (filename, payload_bytes)."""
    with open(file_path, "rb") as f:
        data = f.read()
    return decode_m3ds_bytes(data)

def unpack_and_save_data(filename: str, data: bytes, output_dir: str | Path = None) -> dict:
    """
    Inspects raw data or file bytes.
    Handles:
    - Direct 3D models (.glb, .ply) or JSON
    - Single-chunk and multi-chunk M3DS PNGs
    - Regular images
    """
    out_dir = Path(output_dir) if output_dir else Path(".")
    os.makedirs(out_dir, exist_ok=True)
    lower_fname = filename.lower()

    # 1. Direct pass-through for GLB or PLY or JSON models dropped directly
    if lower_fname.endswith(".glb") or data[:4] == b"glTF":
        clean_fname = filename if lower_fname.endswith(".glb") else f"{Path(filename).stem}.glb"
        target_path = out_dir / clean_fname
        with open(target_path, "wb") as f:
            f.write(data)
        return {
            "is_m3ds": True,
            "complete": True,
            "original_file": filename,
            "extracted_filename": clean_fname,
            "extracted_path": str(target_path),
            "size_bytes": len(data),
            "media_type": "model/gltf-binary",
            "category": "3d_mesh",
        }

    if lower_fname.endswith(".ply") or data[:4] == b"ply\n":
        clean_fname = filename if lower_fname.endswith(".ply") else f"{Path(filename).stem}.ply"
        target_path = out_dir / clean_fname
        with open(target_path, "wb") as f:
            f.write(data)
        return {
            "is_m3ds": True,
            "complete": True,
            "original_file": filename,
            "extracted_filename": clean_fname,
            "extracted_path": str(target_path),
            "size_bytes": len(data),
            "media_type": "model/ply",
            "category": "3d_pointcloud",
        }

    # 2. Check if it's an M3DS steganography image
    if not is_m3ds_image(data):
        return {
            "is_m3ds": False,
            "filename": filename,
            "media_type": "image/png" if lower_fname.endswith(".png") else "image/jpeg",
            "size_bytes": len(data),
        }

    # Parse M3DS chunk
    try:
        chunk = parse_m3ds_chunk(data)
    except Exception as e:
        return {
            "is_m3ds": False,
            "error": str(e),
            "filename": filename,
            "size_bytes": len(data),
        }

    # Stage chunk
    staged = global_stager.add_chunk(chunk)

    if not staged.get("complete"):
        return {
            "is_m3ds": True,
            "complete": False,
            "filename": filename,
            "target_filename": staged.get("filename"),
            "chunk_count": staged.get("chunk_count"),
            "chunks_loaded": staged.get("chunks_loaded"),
            "message": staged.get("message"),
        }

    # Container is complete! Save payload
    raw_payload = staged["payload"]
    clean_fname = staged["filename"] or f"{Path(filename).stem}_extracted.bin"
    target_path = out_dir / clean_fname

    with open(target_path, "wb") as f:
        f.write(raw_payload)

    # Detect media type
    media_type = "application/octet-stream"
    category = "binary"
    if clean_fname.endswith(".glb") or raw_payload[:4] == b"glTF":
        media_type = "model/gltf-binary"
        category = "3d_mesh"
    elif clean_fname.endswith(".ply") or raw_payload[:4] == b"ply\n":
        media_type = "model/ply"
        category = "3d_pointcloud"
    elif clean_fname.endswith(".json") or (raw_payload.strip().startswith(b"{") and raw_payload.strip().endswith(b"}")):
        media_type = "application/json"
        category = "score_json"

    return {
        "is_m3ds": True,
        "complete": True,
        "original_file": filename,
        "extracted_filename": clean_fname,
        "extracted_path": str(target_path),
        "size_bytes": len(raw_payload),
        "media_type": media_type,
        "category": category,
        "chunk_count": staged.get("chunk_count", 1),
    }

def unpack_and_save(file_path: str | Path, output_dir: str | Path = None) -> dict:
    """Inspects a file on disk. Unpacks and writes payload to disk if M3DS/3D."""
    file_path = Path(file_path)
    if not file_path.exists():
        raise FileNotFoundError(f"File not found: {file_path}")

    with open(file_path, "rb") as f:
        data = f.read()

    res = unpack_and_save_data(file_path.name, data, output_dir or file_path.parent)
    if "original_file" in res:
        res["original_png"] = str(file_path)
    return res

def process_file_batch(file_items: list[tuple[str, bytes]], output_dir: str | Path = None) -> dict:
    """
    Process a batch of uploaded files together.
    Returns the final completed M3DS result, or the most recent staging status.
    """
    latest_result = {"is_m3ds": False, "message": "No files processed"}
    for fname, data in file_items:
        res = unpack_and_save_data(fname, data, output_dir)
        # If this file completed an M3DS container or is a 3D mesh, prioritize returning it
        if res.get("complete"):
            return res
        if res.get("is_m3ds"):
            latest_result = res
        elif not latest_result.get("is_m3ds"):
            latest_result = res
    return latest_result

def encode_mesh_to_m3ds_png(data: bytes, filename: str = "mesh.glb", compress: bool = True) -> bytes:
    """
    Encodes raw binary mesh data (.glb, .ply) into an M3DS steganography PNG image.
    This guarantees 3D assets survive Graydient's transport layer when sent as init_image.
    """
    import gzip
    import math

    orig_len = len(data)
    orig_crc = zlib.crc32(data) & 0xFFFFFFFF
    flags = FLAG_GZIP if compress else 0
    blob = gzip.compress(data, compresslevel=6) if compress else data
    blob_total = len(blob)
    fname_bytes = filename.encode("utf-8")
    chunk_crc = zlib.crc32(blob) & 0xFFFFFFFF

    header = struct.pack(
        ">4sBBHHQIIQIH",
        MAGIC, 1, flags, 0, 1,
        blob_total, len(blob), chunk_crc, orig_len, orig_crc, len(fname_bytes)
    )
    raw = header + fname_bytes + blob
    pad = (-len(raw)) % 3
    if pad:
        raw += b"\x00" * pad
    n_pixels = len(raw) // 3
    width = max(1, math.ceil(math.sqrt(n_pixels)))
    height = math.ceil(n_pixels / width)
    pixel_pad = width * height - n_pixels
    if pixel_pad:
        raw += b"\x00" * (pixel_pad * 3)
    arr = np.frombuffer(raw, dtype=np.uint8).reshape((height, width, 3))
    img = Image.fromarray(arr, "RGB")
    buf = io.BytesIO()
    img.save(buf, format="PNG", compress_level=1)
    return buf.getvalue()

def convert_mesh_to_m3ds_file(mesh_path: str | Path, output_png_path: str | Path = None) -> Path:
    """Reads a .glb or .ply file from disk and writes an M3DS PNG file."""
    mesh_path = Path(mesh_path)
    if not mesh_path.exists():
        raise FileNotFoundError(f"Mesh file not found: {mesh_path}")
    data = mesh_path.read_bytes()
    png_bytes = encode_mesh_to_m3ds_png(data, mesh_path.name)
    if not output_png_path:
        output_png_path = mesh_path.parent / f"{mesh_path.stem}.m3ds.png"
    else:
        output_png_path = Path(output_png_path)
    os.makedirs(output_png_path.parent, exist_ok=True)
    output_png_path.write_bytes(png_bytes)
    return output_png_path
