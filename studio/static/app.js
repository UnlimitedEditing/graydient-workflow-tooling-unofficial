/**
 * PirateUI Frontend Application Logic — Minimalist Monochrome System.
 * Orchestrates Three.js 3D Viewport, Gemini Agent Chat, M3DS Auto-Decoder,
 * Render Library, Workflow Linter, and Multi-Engine Bridge (Unreal VAIL, Godot MCP, Unity).
 */

import { StudioViewer3D } from './viewer3d.js';

let viewer = null;
let currentExtractedAsset = null;

document.addEventListener('DOMContentLoaded', () => {
  try {
    initViewer();
  } catch (err) {
    console.error("Three.js Viewer initialization error:", err);
  }
  initTabs();
  initM3DS();
  initAgent();
  initSystemCoder();
  initGameDev();
  initRenders();
  initMediaEditors();
  initLinter();
  initDiagnostics();
  initSettings();
  checkStatus();
});

// ── 1. 3D Viewer Initialization ───────────────────────────────────────────
function initViewer() {
  viewer = new StudioViewer3D('three-viewport');

  // Wireframe toggle
  const wireframeToggle = document.getElementById('wireframe-toggle');
  if (wireframeToggle) {
    wireframeToggle.addEventListener('change', (e) => {
      viewer.toggleWireframe(e.target.checked);
    });
  }

  // Camera reset
  const resetCamBtn = document.getElementById('reset-cam-btn');
  if (resetCamBtn) {
    resetCamBtn.addEventListener('click', () => {
      viewer.frameObject();
    });
  }

  // Gizmo Mode Buttons (W, E, R)
  const btnT = document.getElementById('gizmo-translate-btn');
  const btnR = document.getElementById('gizmo-rotate-btn');
  const btnS = document.getElementById('gizmo-scale-btn');

  function setMode(mode) {
    viewer.setGizmoMode(mode);
    [btnT, btnR, btnS].forEach(b => b && b.classList.remove('active'));
    if (mode === 'translate' && btnT) btnT.classList.add('active');
    if (mode === 'rotate' && btnR) btnR.classList.add('active');
    if (mode === 'scale' && btnS) btnS.classList.add('active');
    const tag = document.getElementById('inspector-mode-tag');
    if (tag) tag.textContent = `${mode.toUpperCase()} (${mode === 'translate' ? 'W' : mode === 'rotate' ? 'E' : 'R'})`;
  }

  if (btnT) btnT.addEventListener('click', () => setMode('translate'));
  if (btnR) btnR.addEventListener('click', () => setMode('rotate'));
  if (btnS) btnS.addEventListener('click', () => setMode('scale'));

  // Snapping cycle button
  const snapBtn = document.getElementById('gizmo-snap-btn');
  if (snapBtn) {
    snapBtn.addEventListener('click', () => {
      const label = viewer.cycleSnapping();
      snapBtn.textContent = `[ SNAP: ${label} ]`;
    });
  }

  // Coordinate Space toggle
  const spaceBtn = document.getElementById('gizmo-space-btn');
  if (spaceBtn) {
    spaceBtn.addEventListener('click', () => {
      const space = viewer.toggleSpace();
      spaceBtn.textContent = `[ ${space} ]`;
    });
  }

  // Ground Prop Button
  const groundBtn = document.getElementById('gizmo-ground-btn');
  if (groundBtn) {
    groundBtn.addEventListener('click', () => {
      viewer.snapToGround();
    });
  }

  // Focus Prop Button
  const focusBtn = document.getElementById('gizmo-focus-btn');
  if (focusBtn) {
    focusBtn.addEventListener('click', () => {
      viewer.frameObject();
    });
  }

  // Undo / Redo Buttons
  const undoBtn = document.getElementById('undo-btn');
  const redoBtn = document.getElementById('redo-btn');

  if (undoBtn) {
    undoBtn.addEventListener('click', () => {
      viewer.undo();
    });
  }

  if (redoBtn) {
    redoBtn.addEventListener('click', () => {
      viewer.redo();
    });
  }

  // Duplicate Selected Prop Button
  const duplicateBtn = document.getElementById('duplicate-btn');
  if (duplicateBtn) {
    duplicateBtn.addEventListener('click', () => {
      viewer.duplicateSelectedAsset();
    });
  }

  // Delete Selected Prop
  const deleteBtn = document.getElementById('delete-asset-btn');
  if (deleteBtn) {
    deleteBtn.addEventListener('click', () => {
      viewer.deleteSelectedAsset();
    });
  }

  // Export Combined Scene (.glb)
  const exportSceneBtn = document.getElementById('export-scene-btn');
  if (exportSceneBtn) {
    exportSceneBtn.addEventListener('click', () => {
      if (viewer.assets.length === 0) {
        alert('No 3D props staged in scene to export.');
        return;
      }
      viewer.exportCombinedScene('staged_environment.glb');
    });
  }

  // Setup Viewer Callbacks
  viewer.onAssetSelected = (assetId) => {
    updateSceneOutliner();
  };

  viewer.onModeChanged = (mode) => {
    setMode(mode);
  };

  viewer.onAssetDeleted = () => {
    updateSceneOutliner();
  };

  viewer.onAssetRestored = (asset) => {
    updateSceneOutliner();
    updateViewportStatus(`[ RESTORED PROP ]: ${asset.name}`);
  };

  viewer.onAssetAdded = (asset) => {
    updateSceneOutliner();
  };

  viewer.onTransformChanged = (data) => {
    updateInspectorHUD(data);
  };

  viewer.onHistoryChanged = (history) => {
    if (undoBtn) {
      undoBtn.disabled = !history.canUndo;
      undoBtn.title = history.canUndo ? `Undo (Ctrl+Z): ${history.lastUndoDesc}` : 'Nothing to Undo (Ctrl+Z)';
    }
    if (redoBtn) {
      redoBtn.disabled = !history.canRedo;
      redoBtn.title = history.canRedo ? `Redo (Ctrl+Y): ${history.lastRedoDesc}` : 'Nothing to Redo (Ctrl+Y)';
    }
  };

  viewer.onHistoryAction = (type, desc) => {
    updateViewportStatus(`[ ${type.toUpperCase()} ]: ${desc}`);
  };

  // Wire up Inspector HUD Controls
  initInspectorHUD();
}

function updateInspectorHUD(data) {
  const inspector = document.getElementById('viewport-inspector');
  if (!inspector) return;

  if (!data) {
    inspector.style.display = 'none';
    return;
  }

  inspector.style.display = 'flex';

  const titleEl = document.getElementById('inspector-asset-name');
  if (titleEl) titleEl.textContent = data.name || 'PROP INSPECTOR';

  const modeTag = document.getElementById('inspector-mode-tag');
  if (modeTag) {
    const m = data.mode || 'translate';
    modeTag.textContent = `${m.toUpperCase()} (${m === 'translate' ? 'W' : m === 'rotate' ? 'E' : 'R'})`;
  }

  // Only update input values if user is not actively editing them
  const activeEl = document.activeElement;
  const isEditing = activeEl && activeEl.closest && activeEl.closest('#viewport-inspector');

  if (!isEditing) {
    const px = document.getElementById('inspector-pos-x');
    const py = document.getElementById('inspector-pos-y');
    const pz = document.getElementById('inspector-pos-z');
    if (px) px.value = data.position.x.toFixed(2);
    if (py) py.value = data.position.y.toFixed(2);
    if (pz) pz.value = data.position.z.toFixed(2);

    const rx = document.getElementById('inspector-rot-x');
    const ry = document.getElementById('inspector-rot-y');
    const rz = document.getElementById('inspector-rot-z');
    if (rx) rx.value = Math.round(data.rotationDeg.x);
    if (ry) ry.value = Math.round(data.rotationDeg.y);
    if (rz) rz.value = Math.round(data.rotationDeg.z);

    const sx = document.getElementById('inspector-scl-x');
    const sy = document.getElementById('inspector-scl-y');
    const sz = document.getElementById('inspector-scl-z');
    if (sx) sx.value = data.scale.x.toFixed(2);
    if (sy) sy.value = data.scale.y.toFixed(2);
    if (sz) sz.value = data.scale.z.toFixed(2);
  }

  const dimsEl = document.getElementById('inspector-dims-val');
  if (dimsEl && data.dimensions) {
    dimsEl.textContent = `${data.dimensions.width.toFixed(2)} × ${data.dimensions.height.toFixed(2)} × ${data.dimensions.depth.toFixed(2)} m`;
  }
}

function initInspectorHUD() {
  const readPos = () => ({
    x: parseFloat(document.getElementById('inspector-pos-x')?.value || 0),
    y: parseFloat(document.getElementById('inspector-pos-y')?.value || 0),
    z: parseFloat(document.getElementById('inspector-pos-z')?.value || 0)
  });

  const readRot = () => ({
    x: parseFloat(document.getElementById('inspector-rot-x')?.value || 0),
    y: parseFloat(document.getElementById('inspector-rot-y')?.value || 0),
    z: parseFloat(document.getElementById('inspector-rot-z')?.value || 0)
  });

  const readScl = () => ({
    x: parseFloat(document.getElementById('inspector-scl-x')?.value || 1),
    y: parseFloat(document.getElementById('inspector-scl-y')?.value || 1),
    z: parseFloat(document.getElementById('inspector-scl-z')?.value || 1)
  });

  const allInspectorInputs = [
    'inspector-pos-x', 'inspector-pos-y', 'inspector-pos-z',
    'inspector-rot-x', 'inspector-rot-y', 'inspector-rot-z',
    'inspector-scl-x', 'inspector-scl-y', 'inspector-scl-z'
  ];

  allInspectorInputs.forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('focus', () => {
      viewer.beginInspectorEdit();
    });
    el.addEventListener('change', () => {
      viewer.endInspectorEdit('Edit Property');
    });
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') el.blur();
    });
  });

  ['inspector-pos-x', 'inspector-pos-y', 'inspector-pos-z'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => {
      const p = readPos();
      viewer.setPropPosition(p.x, p.y, p.z);
    });
  });

  ['inspector-rot-x', 'inspector-rot-y', 'inspector-rot-z'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => {
      const r = readRot();
      viewer.setPropRotationDegrees(r.x, r.y, r.z);
    });
  });

  ['inspector-scl-x', 'inspector-scl-y', 'inspector-scl-z'].forEach(id => {
    document.getElementById(id)?.addEventListener('input', () => {
      const s = readScl();
      viewer.setPropScale(s.x, s.y, s.z);
    });
  });

  // Action Buttons inside Inspector HUD
  document.getElementById('inspector-reset-pos-btn')?.addEventListener('click', () => viewer.centerAtOrigin());
  document.getElementById('inspector-reset-rot-btn')?.addEventListener('click', () => viewer.resetRotation());
  document.getElementById('inspector-reset-scl-btn')?.addEventListener('click', () => viewer.resetScale());
  document.getElementById('inspector-ground-btn')?.addEventListener('click', () => viewer.snapToGround());
  document.getElementById('inspector-focus-btn')?.addEventListener('click', () => viewer.frameObject());
}

function updateSceneOutliner() {
  const listEl = document.getElementById('staged-assets-list');
  if (!listEl) return;
  listEl.innerHTML = '';

  if (viewer.assets.length === 0) {
    listEl.innerHTML = '<div class="empty-list-note">No props staged yet. Load or drop assets to assemble environments.</div>';
    return;
  }

  viewer.assets.forEach((a, idx) => {
    const item = document.createElement('div');
    item.className = 'staged-asset-item' + (viewer.selectedAsset && viewer.selectedAsset.id === a.id ? ' selected' : '');
    item.innerHTML = `
      <span>${escapeHtml(a.name || 'Prop ' + (idx + 1))}</span>
      <span style="font-size:10px;color:var(--fg-muted);text-transform:uppercase;">[ ${escapeHtml(a.type)} ]</span>
    `;
    item.addEventListener('click', () => {
      viewer.selectAsset(a.id);
      updateSceneOutliner();
    });
    listEl.appendChild(item);
  });
}

// ── 2. Tab Navigation ─────────────────────────────────────────────────────
function initTabs() {
  const tabs = document.querySelectorAll('.nav-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));

      tab.classList.add('active');
      const targetId = tab.getAttribute('data-tab');
      const panel = document.getElementById(targetId);
      if (panel) {
        panel.classList.add('active');
        // Trigger resize on 3D viewer if switching to M3DS tab
        if (targetId === 'tab-m3ds' && viewer) {
          setTimeout(() => viewer.onResize(), 50);
        }
        if (targetId === 'tab-editors' && window.setMediaEditorMode) {
          window.setMediaEditorMode(window.currentMediaEditorMode || 'image');
        }
      }
    });
  });
}

// ── 3. M3DS Auto-Decoder & Drag-Drop ───────────────────────────────────────
function initM3DS() {
  const dropZone = document.getElementById('m3ds-drop-zone');
  const fileInput = document.getElementById('m3ds-file-input');
  const exportBtn = document.getElementById('download-extracted-btn');

  // Drag and drop events
  ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, preventDefaults, false);
  });

  function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
  }

  ['dragenter', 'dragover'].forEach(eventName => {
    dropZone.addEventListener(eventName, () => dropZone.classList.add('dragover'), false);
  });

  ['dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, () => dropZone.classList.remove('dragover'), false);
  });

  dropZone.addEventListener('drop', (e) => {
    const dt = e.dataTransfer;
    const files = dt.files;
    if (files.length > 0) uploadAndDecodeFiles(files);
  });

  dropZone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) uploadAndDecodeFiles(e.target.files);
  });

  // Export decoded asset button
  exportBtn.addEventListener('click', () => {
    if (!currentExtractedAsset || !currentExtractedAsset.extracted_filename) return;
    const downloadUrl = `/files/${encodeURIComponent(currentExtractedAsset.extracted_filename)}`;
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = currentExtractedAsset.extracted_filename;
    a.click();
  });

  // Sample buttons
  const splatBtn = document.getElementById('load-sample-splat');
  const scoreBtn = document.getElementById('load-sample-score');

  if (splatBtn) splatBtn.addEventListener('click', () => loadLocalSample('sample_gaussian_splat.png'));
  if (scoreBtn) scoreBtn.addEventListener('click', () => loadLocalSample('sample_song_score.png'));
}

async function uploadAndDecodeFiles(fileList) {
  const files = Array.from(fileList);
  if (!files.length) return;

  if (files.length === 1) {
    updateViewportStatus(`Decoding container: ${files[0].name}...`);
  } else {
    updateViewportStatus(`Decoding batch of ${files.length} file(s)...`);
  }

  const fd = new FormData();
  for (const f of files) {
    fd.append('files', f);
  }
  // Also append first file as 'file' for single-file API compatibility
  fd.append('file', files[0]);

  try {
    const res = await fetch('/api/m3ds/decode', { method: 'POST', body: fd });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      throw new Error(errJson.detail || `Server returned HTTP ${res.status}`);
    }
    const data = await res.json();
    handleM3DSResult(data);
  } catch (err) {
    alert('Failed to process M3DS container: ' + err.message);
  }
}

async function loadLocalSample(filename) {
  updateViewportStatus(`Loading local sample: ${filename}...`);
  try {
    const fd = new FormData();
    fd.append('sample_name', filename);
    const res = await fetch('/api/render/import-sample', { method: 'POST', body: fd });
    const job = await res.json();
    if (job.m3ds_assets && job.m3ds_assets.length > 0) {
      handleM3DSResult(job.m3ds_assets[0]);
    } else {
      alert('Sample did not contain an M3DS payload');
    }
  } catch (err) {
    alert('Error loading sample: ' + err.message);
  }
}

function handleM3DSResult(meta) {
  currentExtractedAsset = meta;
  const infoCard = document.getElementById('decoded-info-card');
  const typeBadge = document.getElementById('decoded-type-badge');
  const sizeLabel = document.getElementById('decoded-size');
  const fnameLabel = document.getElementById('decoded-filename');
  const hintEl = document.getElementById('three-hint');
  const jsonView = document.getElementById('json-viewport');
  const chunkStatus = document.getElementById('m3ds-chunk-status');
  const chunkText = document.getElementById('m3ds-chunk-text');

  if (!meta.is_m3ds) {
    if (chunkStatus) chunkStatus.style.display = 'none';
    alert('This image does not contain an M3DS steganography container.');
    return;
  }

  // Multi-chunk staging in progress
  if (meta.complete === false) {
    if (chunkStatus && chunkText) {
      chunkStatus.style.display = 'block';
      chunkText.textContent = `[ STAGED CHUNK ${meta.chunks_loaded} / ${meta.chunk_count} ] Drop remaining PNG chunk(s) to finalize assembly`;
    }
    updateViewportStatus(`[ CHUNK ${meta.chunks_loaded} / ${meta.chunk_count} LOADED ] Waiting for remaining PNG chunk(s)...`);
    return;
  }

  // Assembly complete
  if (chunkStatus) {
    chunkStatus.style.display = 'none';
  }

  infoCard.style.display = 'block';
  typeBadge.textContent = meta.category === '3d_mesh' ? '3D GLB MESH' :
                          meta.category === '3d_pointcloud' ? 'GAUSSIAN SPLAT (.PLY)' : 'SCORE JSON';
  sizeLabel.textContent = `${(meta.size_bytes / 1024).toFixed(1)} KB`;
  fnameLabel.textContent = meta.extracted_filename;

  const fileUrl = `/files/${encodeURIComponent(meta.extracted_filename)}`;

  if (meta.category === '3d_mesh') {
    if (hintEl) hintEl.style.display = 'none';
    if (jsonView) jsonView.style.display = 'none';
    updateViewportStatus(`Staging 3D Prop: ${meta.extracted_filename}`);
    viewer.addGLBToScene(fileUrl, meta.extracted_filename, () => {
      updateSceneOutliner();
    });
  } else if (meta.category === '3d_pointcloud') {
    if (hintEl) hintEl.style.display = 'none';
    if (jsonView) jsonView.style.display = 'none';
    updateViewportStatus(`Rendering Point Cloud: ${meta.extracted_filename}`);
    viewer.loadPLY(fileUrl);
    updateSceneOutliner();
  } else if (meta.category === 'score_json') {
    if (hintEl) hintEl.style.display = 'none';
    if (jsonView) {
      jsonView.style.display = 'block';
      fetch(fileUrl)
        .then(r => r.json())
        .then(data => {
          document.getElementById('json-score-code').textContent = JSON.stringify(data, null, 2);
        });
    }
    updateViewportStatus(`Decoded Musical Score: ${meta.extracted_filename}`);
  }
}

function updateViewportStatus(text) {
  const el = document.getElementById('viewport-status');
  if (el) el.textContent = text;
}

// ── 4. Gemini Flash Agent Chat ────────────────────────────────────────────
function initAgent() {
  const input = document.getElementById('agent-input');
  const sendBtn = document.getElementById('agent-send-btn');

  async function sendMessage(text) {
    const msg = text || input.value.trim();
    if (!msg) return;

    // Append User Message
    appendMessage('user', msg);
    if (!text) input.value = '';

    // Append Temporary Assistant Bubble
    const typingMsg = appendMessage('assistant', 'Thinking with Gemini Flash (1M Context)...');

    try {
      const res = await fetch('/api/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg })
      });
      const data = await res.json();
      let fullText = '';
      if (data.responses) {
        data.responses.forEach(chunk => {
          if (chunk.text) fullText += chunk.text;
          if (chunk.message) fullText += `\n*${chunk.message}*\n`;
        });
      }
      typingMsg.innerHTML = formatMarkdown(fullText || 'No response returned.');
    } catch (err) {
      typingMsg.innerHTML = `<span>[ Error calling Gemini Flash: ${escapeHtml(err.message)} ]</span>`;
    }
  }

  if (sendBtn) sendBtn.addEventListener('click', () => sendMessage());
  if (input) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
  }

  // Suggestion chips
  document.querySelectorAll('.chip-suggestion').forEach(chip => {
    chip.addEventListener('click', () => {
      const prompt = chip.getAttribute('data-prompt');
      sendMessage(prompt);
    });
  });
}

// ── 4. System Coder (General-Purpose Code Agent) ──────────────────────────
function initSystemCoder() {
  const input = document.getElementById('coder-input');
  const sendBtn = document.getElementById('coder-send-btn');
  const clearBtn = document.getElementById('coder-clear-chat-btn');
  const syntaxBtn = document.getElementById('coder-test-syntax-btn');
  const syncBtn = document.getElementById('coder-sync-subrepo-btn');
  const archBtn = document.getElementById('coder-arch-summary-btn');
  const outputBox = document.getElementById('coder-output-box');

  function appendCoderMessage(role, text) {
    const messages = document.getElementById('coder-messages');
    if (!messages) return null;
    const msgEl = document.createElement('div');
    msgEl.className = `message msg-${role}`;
    const bubble = document.createElement('div');
    bubble.className = 'msg-bubble';
    bubble.innerHTML = formatMarkdown(text);
    msgEl.appendChild(bubble);
    messages.appendChild(msgEl);
    messages.scrollTop = messages.scrollHeight;
    return bubble;
  }

  async function sendCoderMessage(text) {
    const msg = text || (input ? input.value.trim() : '');
    if (!msg) return;

    appendCoderMessage('user', msg);
    if (!text && input) input.value = '';

    const typingMsg = appendCoderMessage('assistant', 'System Coder reasoning (Gemini Flash)...');

    try {
      const res = await fetch('/api/coder/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg })
      });
      const data = await res.json();
      let fullText = '';
      if (data.responses) {
        data.responses.forEach(chunk => {
          if (chunk.text) fullText += chunk.text;
          if (chunk.message) fullText += `\n*${chunk.message}*\n`;
        });
      }
      if (typingMsg) typingMsg.innerHTML = formatMarkdown(fullText || 'Operation complete.');
    } catch (err) {
      if (typingMsg) typingMsg.innerHTML = `<span>[ System Coder Error: ${escapeHtml(err.message)} ]</span>`;
    }
  }

  if (sendBtn) sendBtn.addEventListener('click', () => sendCoderMessage());
  if (input) {
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendCoderMessage();
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      const messages = document.getElementById('coder-messages');
      if (messages) {
        messages.innerHTML = `
          <div class="message msg-assistant">
            <div class="msg-bubble">
              <strong>SYSTEM CODER ONLINE</strong><br><br>
              Conversation history reset. Specify any engineering task, Pirate UI improvement, or codebase refactoring.
            </div>
          </div>
        `;
      }
    });
  }

  // Suggestion chips
  document.querySelectorAll('.chip-suggestion-coder').forEach(chip => {
    chip.addEventListener('click', () => {
      const prompt = chip.getAttribute('data-prompt');
      sendCoderMessage(prompt);
    });
  });

  // Quick Action: Test Python Syntax
  if (syntaxBtn) {
    syntaxBtn.addEventListener('click', async () => {
      syntaxBtn.textContent = '[ TESTING SYNTAX... ]';
      try {
        const res = await fetch('/api/coder/validate-syntax', { method: 'POST' });
        const data = await res.json();
        if (outputBox) {
          outputBox.style.display = 'block';
          outputBox.textContent = `=== PYTHON SYNTAX AUDIT ===\nChecked: ${data.checked_count} files\nAll Valid: ${data.all_valid}\n\n` +
            data.files.map(f => `${f.status === 'VALID' ? '✓' : '✗'} ${f.file}${f.error ? ': ' + f.error : ''}`).join('\n');
        }
      } catch (err) {
        alert('Syntax test failed: ' + err.message);
      } finally {
        syntaxBtn.textContent = '[ TEST PYTHON SYNTAX ]';
      }
    });
  }

  // Quick Action: Sub-Repo Sync
  if (syncBtn) {
    syncBtn.addEventListener('click', async () => {
      syncBtn.textContent = '[ SYNCING MIRROR... ]';
      try {
        const res = await fetch('/api/coder/sync', { method: 'POST' });
        const data = await res.json();
        if (outputBox) {
          outputBox.style.display = 'block';
          outputBox.textContent = `=== SUB-REPO MIRROR SYNC ===\nStatus: ${data.status}\nCopied Files: ${data.copied_count}\n\n` +
            data.copied_files.map(f => `→ ${f}`).join('\n');
        }
      } catch (err) {
        alert('Mirror sync failed: ' + err.message);
      } finally {
        syncBtn.textContent = '[ SYNC SUB-REPO MIRROR ]';
      }
    });
  }

  // Quick Action: Architecture Blueprint
  if (archBtn) {
    archBtn.addEventListener('click', async () => {
      archBtn.textContent = '[ FETCHING BLUEPRINT... ]';
      try {
        const res = await fetch('/api/coder/architecture');
        const data = await res.json();
        if (outputBox) {
          outputBox.style.display = 'block';
          outputBox.textContent = data.blueprint;
        }
      } catch (err) {
        alert('Failed to fetch blueprint: ' + err.message);
      } finally {
        archBtn.textContent = '[ ARCHITECTURE BLUEPRINT ]';
      }
    });
  }

  // Source File Explorer Chips
  document.querySelectorAll('.coder-file-chip').forEach(chip => {
    chip.addEventListener('click', async () => {
      const file = chip.getAttribute('data-file');
      if (!file) return;
      if (outputBox) {
        outputBox.style.display = 'block';
        outputBox.textContent = `[ LOADING ${file}... ]`;
      }
      try {
        const res = await fetch(`/api/coder/file?path=${encodeURIComponent(file)}`);
        const data = await res.json();
        if (outputBox) {
          outputBox.textContent = `=== FILE: ${data.name} (${data.size} bytes) ===\n\n${data.content.slice(0, 1500)}${data.content.length > 1500 ? '\n\n... [TRUNCATED FOR PREVIEW] ...' : ''}`;
        }
      } catch (err) {
        if (outputBox) outputBox.textContent = `Error loading file: ${err.message}`;
      }
    });
  });
}

function appendMessage(role, text) {
  const messages = document.getElementById('chat-messages');
  if (!messages) return null;
  const msgEl = document.createElement('div');
  msgEl.className = `message msg-${role}`;
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.innerHTML = formatMarkdown(text);
  msgEl.appendChild(bubble);
  messages.appendChild(msgEl);
  messages.scrollTop = messages.scrollHeight;
  return bubble;
}

function formatMarkdown(text) {
  if (!text) return '';
  // 1. Triple backtick code blocks
  let formatted = text.replace(/```([a-zA-Z0-9_\-]*)\n([\s\S]*?)```/g, (match, lang, code) => {
    return `<pre><code class="lang-${lang}">${escapeHtml(code)}</code></pre>`;
  });
  // 2. Bold & Italic
  formatted = formatted.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
  formatted = formatted.replace(/\*(.*?)\*/g, '<em>$1</em>');
  // 3. Inline backtick code
  formatted = formatted.replace(/`([^`]+)`/g, '<code>$1</code>');
  // 4. Line breaks
  formatted = formatted.replace(/\n\n/g, '<br><br>').replace(/\n/g, '<br>');
  return formatted;
}

function escapeHtml(str) {
  if (typeof str !== 'string') return String(str);
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// ── 5. Render Studio & Library ────────────────────────────────────────────
let renderPollTimer = null;

function initRenders() {
  const form = document.getElementById('render-form');
  const refreshBtn = document.getElementById('refresh-renders-btn');
  const submitBtn = document.getElementById('submit-render-btn');

  // Quick Preset Buttons
  const presetTrellis = document.getElementById('preset-trellis-btn');
  const presetMoss = document.getElementById('preset-moss-btn');
  const presetFastwan = document.getElementById('preset-fastwan-btn');
  const slugInput = document.getElementById('render-slug');
  const promptInput = document.getElementById('render-prompt');
  const slot1Input = document.getElementById('render-slot1');
  const slot2Input = document.getElementById('render-slot2');

  function setPreset(btn, slug, prompt, s1, s2, submitText) {
    [presetTrellis, presetMoss, presetFastwan].forEach(b => b && b.classList.remove('active'));
    if (btn) btn.classList.add('active');
    if (slugInput) slugInput.value = slug;
    if (promptInput) promptInput.value = prompt;
    if (slot1Input) slot1Input.value = s1;
    if (slot2Input) slot2Input.value = s2;
    if (submitBtn) submitBtn.textContent = submitText;
  }

  if (presetTrellis) {
    presetTrellis.addEventListener('click', () => {
      setPreset(presetTrellis, 'trellis2-native', 'A weathered Viking battleaxe with glowing runic carvings, sharp metal edge, ornate leather-wrapped wooden handle, game-ready 3D prop', '1536', '2048', '[ DISPATCH 3D MESH TO GRAYDIENT ]');
    });
  }
  if (presetMoss) {
    presetMoss.addEventListener('click', () => {
      setPreset(presetMoss, 'turbo-moss', 'hyperrealistic macro photograph of an enchanted forest creature covered in dew and glowing moss, cinematic 8k', '1', '20', '[ DISPATCH RENDER TO GRAYDIENT ]');
    });
  }
  if (presetFastwan) {
    presetFastwan.addEventListener('click', () => {
      setPreset(presetFastwan, 'fastwan', 'cinematic camera sweep across an ancient temple at sunset, volumetric light rays, 4k', '1', '1', '[ DISPATCH VIDEO TO GRAYDIENT ]');
    });
  }

  // Input media dropzone and file picker
  const dropzone = document.getElementById('render-input-dropzone');
  const filePicker = document.getElementById('render-input-file-picker');
  const clearMediaBtn = document.getElementById('clear-input-media-btn');

  if (dropzone && filePicker) {
    dropzone.addEventListener('click', () => filePicker.click());
    filePicker.addEventListener('change', () => {
      if (filePicker.files && filePicker.files[0]) {
        uploadInputMediaFile(filePicker.files[0]);
      }
    });

    dropzone.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.style.borderColor = 'var(--fg-primary)';
      dropzone.style.backgroundColor = 'var(--bg-secondary)';
    });

    ['dragleave', 'dragend'].forEach(evt => {
      dropzone.addEventListener(evt, () => {
        dropzone.style.borderColor = 'var(--border-color)';
        dropzone.style.backgroundColor = 'var(--bg-primary)';
      });
    });

    dropzone.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.style.borderColor = 'var(--border-color)';
      dropzone.style.backgroundColor = 'var(--bg-primary)';
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) {
        uploadInputMediaFile(e.dataTransfer.files[0]);
      }
    });
  }

  if (clearMediaBtn) {
    clearMediaBtn.addEventListener('click', clearInputMedia);
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        workflow_slug: document.getElementById('render-slug').value.trim(),
        prompt: document.getElementById('render-prompt').value.trim(),
        slot1: document.getElementById('render-slot1').value.trim() || null,
        slot2: document.getElementById('render-slot2').value.trim() || null,
        init_image: document.getElementById('render-init-image').value.trim() || null,
        init_video: document.getElementById('render-init-video').value.trim() || null,
        init_audio: document.getElementById('render-init-audio').value.trim() || null
      };

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = '[ DISPATCHING TO GRAYDIENT... ]';
      }

      try {
        const res = await fetch('/api/render/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        const job = await res.json();
        loadRenders();
      } catch (err) {
        alert('Error submitting render: ' + err.message);
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = slugInput && slugInput.value.includes('trellis') ? '[ DISPATCH 3D MESH TO GRAYDIENT ]' : '[ DISPATCH RENDER TO GRAYDIENT ]';
        }
      }
    });
  }

  if (refreshBtn) refreshBtn.addEventListener('click', () => loadRenders());
  loadRenders();
}

async function loadRenders() {
  const grid = document.getElementById('renders-grid');
  if (!grid) return;

  try {
    const res = await fetch('/api/renders');
    const data = await res.json();
    grid.innerHTML = '';

    if (!data.renders || data.renders.length === 0) {
      grid.innerHTML = '<div style="color:var(--fg-muted);grid-column:1/-1;padding:24px;text-align:center;font-style:italic;">No renders in local library. Dispatch one on the left or drop an M3DS image in 3D Viewer.</div>';
      return;
    }

    let hasPending = false;

    data.renders.forEach(job => {
      const card = document.createElement('div');
      card.className = 'render-card';

      const has3D = job.m3ds_assets && job.m3ds_assets.length > 0;
      const isSuccess = job.status === 'SUCCESS';
      const isRunning = job.status === 'RUNNING';
      const isQueued = job.status === 'QUEUED';
      const isFailed = job.status === 'FAILED';

      if (isRunning || isQueued) {
        hasPending = true;
      }

      // Find preview media
      let mediaHtml = '';
      const outputs = job.output_files || [];
      const imgFile = outputs.find(f => /\.(png|jpe?g|webp|gif)$/i.test(f));
      const vidFile = outputs.find(f => /\.(mp4|webm)$/i.test(f));

      if (imgFile) {
        const fname = imgFile.split(/[/\\]/).pop();
        const url = `/files/${encodeURIComponent(job.id + '/' + fname)}`;
        mediaHtml = `<img src="${url}" alt="${escapeHtml(job.prompt)}" loading="lazy">`;
      } else if (vidFile) {
        const fname = vidFile.split(/[/\\]/).pop();
        const url = `/files/${encodeURIComponent(job.id + '/' + fname)}`;
        mediaHtml = `<video src="${url}" autoplay loop muted playsinline style="width:100%;height:100%;object-fit:cover;"></video>`;
      } else if (isRunning) {
        mediaHtml = `<span style="font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:0.08em;color:var(--fg-primary);">[ RENDERING ON CLOUD... ]</span>`;
      } else if (isQueued) {
        mediaHtml = `<span style="font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:0.08em;color:var(--fg-muted);">[ QUEUED... ]</span>`;
      } else {
        mediaHtml = `<span style="font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:0.08em;color:var(--fg-muted);">[ ${has3D ? '3D MESH' : 'MEDIA ASSET'} ]</span>`;
      }

      let statusBadge = '';
      if (isSuccess) {
        statusBadge = `<span class="badge-tag active">[ SUCCESS ]</span>`;
      } else if (isRunning) {
        statusBadge = `<span class="badge-tag active" style="font-weight:700;">[ RUNNING ]</span>`;
      } else if (isQueued) {
        statusBadge = `<span class="badge-tag">[ QUEUED ]</span>`;
      } else {
        statusBadge = `<span class="badge-tag" style="border-color:#ff4444;color:#ff4444;">[ FAILED ]</span>`;
      }

      let errorHtml = '';
      if (job.error) {
        errorHtml = `<div class="render-card-error" title="${escapeHtml(job.error)}">${escapeHtml(job.error)}</div>`;
      }

      card.innerHTML = `
        <div class="render-card-thumb">${mediaHtml}</div>
        <div style="font-family:var(--font-mono);font-weight:700;font-size:12px;color:var(--fg-primary);">${escapeHtml(job.workflow)}</div>
        <div style="font-family:var(--font-body);font-size:11.5px;color:var(--fg-muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(job.prompt)}">${escapeHtml(job.prompt)}</div>
        ${errorHtml}
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:auto;padding-top:6px;border-top:var(--border-hairline);">
          <div style="display:flex;align-items:center;gap:6px;">
            ${statusBadge}
            ${isSuccess ? `<button class="btn-sm use-render-btn" title="Use as input media for next render">[ USE ]</button>` : ''}
          </div>
          <div style="display:flex;gap:4px;">
            ${imgFile ? `<button class="btn-sm edit-image-btn" title="Open in miniPaint Image Studio">[ EDIT ]</button>` : ''}
            ${has3D ? `<button class="btn-sm inspect-3d-btn">[ INSPECT 3D ]</button>` : ''}
          </div>
        </div>
      `;

      if (isSuccess) {
        const useBtn = card.querySelector('.use-render-btn');
        if (useBtn) {
          useBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            useRender(job);
          });
        }
      }

      if (imgFile) {
        const editBtn = card.querySelector('.edit-image-btn');
        if (editBtn) {
          editBtn.addEventListener('click', () => {
            const editorTab = document.querySelector('[data-tab="tab-editors"]');
            if (editorTab) editorTab.click();
            if (window.setMediaEditorMode) window.setMediaEditorMode('image');
          });
        }
      }

      if (has3D) {
        const btn = card.querySelector('.inspect-3d-btn');
        btn.addEventListener('click', () => {
          document.querySelector('[data-tab="tab-m3ds"]').click();
          inspectJob3D(job);
        });
      }

      grid.appendChild(card);
    });

    // Schedule next poll if any job is queued or running
    clearTimeout(renderPollTimer);
    if (hasPending) {
      renderPollTimer = setTimeout(loadRenders, 2500);
    }
  } catch (err) {
    console.error('Error loading renders:', err);
  }
}

async function inspectJob3D(job) {
  if (!job) return;

  // Clear previous models in 3D viewer
  if (window.viewer && window.viewer.clearModel) {
    window.viewer.clearModel();
  }

  // 1. Gather all completed M3DS assets for this job
  let completeAssets = (job.m3ds_assets || []).filter(a => a && a.complete && a.extracted_filename);

  // 2. If no completed assets yet, try server auto-assembly for multi-chunk containers
  if (completeAssets.length === 0 && job.id) {
    updateViewportStatus(`Assembling 3D chunks for ${job.workflow || 'render'}...`);
    try {
      const res = await fetch(`/api/render/${encodeURIComponent(job.id)}/assemble-3d`, { method: 'POST' });
      if (res.ok) {
        const updatedJob = await res.json();
        if (updatedJob && updatedJob.m3ds_assets) {
          job.m3ds_assets = updatedJob.m3ds_assets;
          completeAssets = updatedJob.m3ds_assets.filter(a => a && a.complete && a.extracted_filename);
        }
      }
    } catch (e) {
      console.warn('Auto-assemble request failed:', e);
    }
  }

  // 3. Fallback: Check if job has direct .glb or .ply files in output_files
  if (completeAssets.length === 0 && job.output_files && job.output_files.length > 0) {
    const direct3D = job.output_files.filter(f => {
      const lower = f.toLowerCase();
      return lower.endsWith('.glb') || lower.endsWith('.ply');
    });
    for (const f of direct3D) {
      const fname = f.split(/[/\\]/).pop();
      completeAssets.push({
        is_m3ds: true,
        complete: true,
        extracted_filename: fname,
        extracted_path: f,
        size_bytes: 0,
        media_type: fname.toLowerCase().endsWith('.ply') ? 'model/ply' : 'model/gltf-binary',
        category: fname.toLowerCase().endsWith('.ply') ? '3d_pointcloud' : '3d_mesh'
      });
    }
  }

  // 4. If we have completed 3D asset(s), open ALL of them into the 3D scene!
  if (completeAssets.length > 0) {
    completeAssets.forEach((asset) => {
      handleM3DSResult(asset);
    });
    if (completeAssets.length > 1) {
      updateViewportStatus(`Loaded ${completeAssets.length} 3D assets for ${job.workflow || 'render'}`);
    }
    return;
  }

  // 5. If still incomplete (e.g. only 1 of 2 chunks arrived so far)
  if (job.m3ds_assets && job.m3ds_assets.length > 0) {
    const latest = job.m3ds_assets[job.m3ds_assets.length - 1];
    handleM3DSResult(latest);
  } else {
    updateViewportStatus(`No 3D meshes or Gaussian Splats found in this render.`);
  }
}

// ── Render Input Media Staging & Chaining Handlers ─────────────────────────
function stageInputMedia({ type, value, url, filename, source, is3D }) {
  const initImgInput = document.getElementById('render-init-image');
  const initVidInput = document.getElementById('render-init-video');
  const initAudInput = document.getElementById('render-init-audio');
  const card = document.getElementById('render-input-preview-card');
  const thumb = document.getElementById('render-input-thumb-container');
  const typeBadge = document.getElementById('render-input-type-badge');
  const sourceTag = document.getElementById('render-input-source-tag');
  const fnameEl = document.getElementById('render-input-filename');
  const hintEl = document.getElementById('render-input-hint');
  const clearBtn = document.getElementById('clear-input-media-btn');

  // Clear existing inputs first
  if (initImgInput) initImgInput.value = '';
  if (initVidInput) initVidInput.value = '';
  if (initAudInput) initAudInput.value = '';

  let badgeText = '[ INIT_IMAGE ]';
  let hintText = 'Supplied as /init_image (--init-image) to Graydient';

  if (type === 'init_video') {
    if (initVidInput) initVidInput.value = value;
    badgeText = '[ INIT_VIDEO ]';
    hintText = 'Supplied as /init_video (--init-video) to Graydient';
    if (thumb) {
      thumb.innerHTML = `<video src="${url || value}" autoplay loop muted playsinline style="width:100%;height:100%;object-fit:cover;"></video>`;
    }
  } else if (type === 'init_audio') {
    if (initAudInput) initAudInput.value = value;
    badgeText = '[ INIT_AUDIO ]';
    hintText = 'Supplied as /init_audio (--init-audio) to Graydient';
    if (thumb) {
      thumb.innerHTML = `<span style="font-family:var(--font-mono);font-size:10px;font-weight:700;color:var(--fg-primary);">[ AUDIO ]</span>`;
    }
  } else {
    // init_image (standard image or 3D mesh auto-converted to M3DS PNG)
    if (initImgInput) initImgInput.value = value;
    if (is3D) {
      badgeText = '[ INIT_IMAGE: 3D M3DS ]';
      hintText = '3D mesh encapsulated in M3DS PNG for Graydient transport';
      if (thumb) {
        if (url && /\.(png|jpe?g|webp)$/i.test(url)) {
          thumb.innerHTML = `<img src="${url}" style="width:100%;height:100%;object-fit:cover;">`;
        } else {
          thumb.innerHTML = `<span style="font-family:var(--font-mono);font-size:10px;font-weight:700;color:var(--fg-primary);">[ 3D M3DS ]</span>`;
        }
      }
    } else {
      badgeText = '[ INIT_IMAGE ]';
      hintText = 'Supplied as /init_image (--init-image) to Graydient';
      if (thumb) {
        thumb.innerHTML = `<img src="${url || value}" style="width:100%;height:100%;object-fit:cover;">`;
      }
    }
  }

  if (typeBadge) typeBadge.textContent = badgeText;
  if (sourceTag) sourceTag.textContent = source || 'STAGED';
  if (fnameEl) {
    fnameEl.textContent = filename || (value ? value.split(/[/\\]/).pop() : 'input_media');
    fnameEl.title = value || '';
  }
  if (hintEl) hintEl.textContent = hintText;

  if (card) {
    card.style.display = 'flex';
    card.style.borderColor = 'var(--fg-primary)';
    card.style.boxShadow = '0 0 8px rgba(255,255,255,0.2)';
    setTimeout(() => {
      card.style.borderColor = 'var(--border-thin)';
      card.style.boxShadow = 'none';
    }, 1200);
  }
  if (clearBtn) clearBtn.style.display = 'inline-block';
}

function clearInputMedia() {
  const initImgInput = document.getElementById('render-init-image');
  const initVidInput = document.getElementById('render-init-video');
  const initAudInput = document.getElementById('render-init-audio');
  const card = document.getElementById('render-input-preview-card');
  const clearBtn = document.getElementById('clear-input-media-btn');
  const filePicker = document.getElementById('render-input-file-picker');

  if (initImgInput) initImgInput.value = '';
  if (initVidInput) initVidInput.value = '';
  if (initAudInput) initAudInput.value = '';
  if (card) card.style.display = 'none';
  if (clearBtn) clearBtn.style.display = 'none';
  if (filePicker) filePicker.value = '';
}

async function uploadInputMediaFile(file) {
  if (!file) return;
  const dropzone = document.getElementById('render-input-dropzone');
  const originalText = dropzone ? dropzone.innerHTML : '';
  if (dropzone) {
    dropzone.innerHTML = `<span style="font-family:var(--font-mono);font-size:11px;font-weight:700;color:var(--fg-primary);">[ UPLOADING &amp; STAGING ${escapeHtml(file.name)}... ]</span>`;
  }

  try {
    const fd = new FormData();
    fd.append('file', file);
    const res = await fetch('/api/render/upload-input', {
      method: 'POST',
      body: fd
    });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.detail || 'Upload failed');
    }
    const data = await res.json();
    stageInputMedia({
      type: data.init_type,
      value: data.init_value,
      url: data.preview_url,
      filename: data.filename,
      source: data.media_type === '3d' ? '3D MESH \u2192 M3DS' : 'LOCAL FILE',
      is3D: data.media_type === '3d'
    });
    const slugInput = document.getElementById('render-slug');
    if ((data.media_type === '3d' || data.media_type === 'image') && slugInput && !slugInput.value) {
      slugInput.value = 'trellis2-native';
    }
  } catch (err) {
    alert('Failed to stage input media: ' + err.message);
  } finally {
    if (dropzone) dropzone.innerHTML = originalText;
  }
}

function useRender(job) {
  if (!job) return;
  const outputs = job.output_files || [];
  const imgFile = outputs.find(f => /\.(png|jpe?g|webp|gif)$/i.test(f));
  const vidFile = outputs.find(f => /\.(mp4|webm)$/i.test(f));
  const audFile = outputs.find(f => /\.(mp3|wav|ogg|flac)$/i.test(f));
  const glbFile = outputs.find(f => /\.(glb|ply)$/i.test(f));
  const has3D = (job.m3ds_assets && job.m3ds_assets.length > 0) || !!glbFile;

  // Switch to Render Studio tab if user was in another tab
  const renderTab = document.querySelector('[data-tab="tab-renders"]');
  if (renderTab && !renderTab.classList.contains('active')) {
    renderTab.click();
  }

  const slugInput = document.getElementById('render-slug');
  const submitBtn = document.getElementById('submit-render-btn');

  if (has3D) {
    const m3dsAsset = job.m3ds_assets && job.m3ds_assets[0];
    const targetFile = (m3dsAsset && m3dsAsset.original_png) || imgFile || glbFile;
    const fname = targetFile ? targetFile.split(/[/\\]/).pop() : 'mesh.m3ds.png';
    const url = `/files/${encodeURIComponent(job.id + '/' + fname)}`;

    stageInputMedia({
      type: 'init_image',
      value: targetFile,
      url: url,
      filename: fname,
      source: 'JOB ' + (job.workflow || '3D'),
      is3D: true
    });
  } else if (vidFile) {
    const fname = vidFile.split(/[/\\]/).pop();
    const url = `/files/${encodeURIComponent(job.id + '/' + fname)}`;
    stageInputMedia({
      type: 'init_video',
      value: vidFile,
      url: url,
      filename: fname,
      source: 'JOB ' + (job.workflow || 'VIDEO'),
      is3D: false
    });
    if (slugInput && (slugInput.value.includes('trellis') || slugInput.value.includes('moss'))) {
      slugInput.value = 'fastwan';
      if (submitBtn) submitBtn.textContent = '[ DISPATCH VIDEO TO GRAYDIENT ]';
    }
  } else if (imgFile) {
    const fname = imgFile.split(/[/\\]/).pop();
    const url = `/files/${encodeURIComponent(job.id + '/' + fname)}`;
    stageInputMedia({
      type: 'init_image',
      value: imgFile,
      url: url,
      filename: fname,
      source: 'JOB ' + (job.workflow || 'IMAGE'),
      is3D: false
    });
    // Pipeline chaining: If user generated with turbo-moss or txt2img,
    // prepare for trellis2-native (turn 2D image into 3D mesh)!
    if (slugInput && slugInput.value === 'turbo-moss') {
      slugInput.value = 'trellis2-native';
      if (submitBtn) submitBtn.textContent = '[ DISPATCH 3D MESH TO GRAYDIENT ]';
      const promptEl = document.getElementById('render-prompt');
      if (promptEl && !promptEl.value.includes('3D')) {
        promptEl.value = `${promptEl.value.trim()}, 3D model, textured asset`;
      }
    }
  } else if (audFile) {
    const fname = audFile.split(/[/\\]/).pop();
    const url = `/files/${encodeURIComponent(job.id + '/' + fname)}`;
    stageInputMedia({
      type: 'init_audio',
      value: audFile,
      url: url,
      filename: fname,
      source: 'JOB ' + (job.workflow || 'AUDIO'),
      is3D: false
    });
  }

  // Smooth scroll to render form
  const formEl = document.getElementById('render-form');
  if (formEl) {
    formEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

// ── 6. Media Editors (miniPaint Image Studio & MasterSelects Video Studio) ───
let currentEditorMode = 'video';
let studioConfig = null;

const DEFAULT_VIDEO_MAGIC = 'https://capxkya125x.graydient.ai/login/2/EVxQWy/IA2G1VY1';
const DEFAULT_IMAGE_MAGIC = 'https://capxkya125x.graydient.ai/login/2/7rqRvP/QKY5TV8A';

function initMediaEditors() {
  const btnEditorVideo = document.getElementById('btn-editor-video');
  const btnEditorImage = document.getElementById('btn-editor-image');
  const btnEditorPopout = document.getElementById('btn-editor-popout');
  const btnEditorToggleHub = document.getElementById('btn-editor-toggle-hub');
  const sessionStatus = document.getElementById('editor-session-status');

  const editorHub = document.getElementById('editor-hub');
  const editorFrameContainer = document.getElementById('editor-frame-container');
  const editorIframe = document.getElementById('editor-iframe');
  const frameStatusLabel = document.getElementById('frame-status-label');
  const btnFramePopoutActive = document.getElementById('btn-frame-popout-active');
  const btnCloseEmbed = document.getElementById('btn-close-embed');

  const quickPasteInput = document.getElementById('quick-paste-input');
  const btnParsePaste = document.getElementById('btn-parse-paste');
  const videoMagicInput = document.getElementById('video-magic-input');
  const imageMagicInput = document.getElementById('image-magic-input');
  const btnLaunchVideoTab = document.getElementById('btn-launch-video-tab');
  const btnLaunchImageTab = document.getElementById('btn-launch-image-tab');
  const btnEmbedVideoFrame = document.getElementById('btn-embed-video-frame');
  const btnEmbedImageFrame = document.getElementById('btn-embed-image-frame');

  function getVideoLink() {
    return (videoMagicInput && videoMagicInput.value.trim()) ||
      localStorage.getItem('graydient_magic_video') ||
      (studioConfig && studioConfig.video_magic_url) ||
      DEFAULT_VIDEO_MAGIC;
  }

  function getImageLink() {
    return (imageMagicInput && imageMagicInput.value.trim()) ||
      localStorage.getItem('graydient_magic_image') ||
      (studioConfig && studioConfig.image_magic_url) ||
      DEFAULT_IMAGE_MAGIC;
  }

  function getActiveLink() {
    return currentEditorMode === 'video' ? getVideoLink() : getImageLink();
  }

  function syncInputs() {
    const v = localStorage.getItem('graydient_magic_video') || (studioConfig && studioConfig.video_magic_url) || DEFAULT_VIDEO_MAGIC;
    const i = localStorage.getItem('graydient_magic_image') || (studioConfig && studioConfig.image_magic_url) || DEFAULT_IMAGE_MAGIC;
    if (videoMagicInput && !videoMagicInput.value) videoMagicInput.value = v;
    if (imageMagicInput && !imageMagicInput.value) imageMagicInput.value = i;
  }

  function saveLinks(vLink, iLink) {
    if (vLink) localStorage.setItem('graydient_magic_video', vLink);
    if (iLink) localStorage.setItem('graydient_magic_image', iLink);
    fetch('/api/studio/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video_magic: vLink || undefined, image_magic: iLink || undefined })
    }).catch(err => console.warn('Could not sync links with backend:', err));
  }

  function setEditorMode(mode) {
    currentEditorMode = mode;
    window.currentMediaEditorMode = mode;
    if (btnEditorVideo) btnEditorVideo.classList.toggle('active', mode === 'video');
    if (btnEditorImage) btnEditorImage.classList.toggle('active', mode === 'image');

    // Only update iframe if embedded view is currently open
    if (editorFrameContainer && editorFrameContainer.style.display === 'flex' && editorIframe) {
      const activeLink = getActiveLink();
      if (editorIframe.src !== activeLink) {
        editorIframe.src = activeLink;
      }
      if (frameStatusLabel) {
        frameStatusLabel.textContent = mode === 'video'
          ? '[ EMBEDDED: MASTERSELECTS VIDEO STUDIO ]'
          : '[ EMBEDDED: MINIPAINT IMAGE STUDIO ]';
      }
    }
  }

  window.setMediaEditorMode = setEditorMode;

  function showEmbed(mode) {
    setEditorMode(mode);
    if (editorHub) editorHub.style.display = 'none';
    if (editorFrameContainer) editorFrameContainer.style.display = 'flex';
    if (editorIframe) {
      const activeLink = getActiveLink();
      editorIframe.src = activeLink;
    }
    if (frameStatusLabel) {
      frameStatusLabel.textContent = mode === 'video'
        ? '[ EMBEDDED: MASTERSELECTS VIDEO STUDIO ]'
        : '[ EMBEDDED: MINIPAINT IMAGE STUDIO ]';
    }
  }

  function showHub() {
    if (editorFrameContainer) editorFrameContainer.style.display = 'none';
    if (editorHub) editorHub.style.display = 'block';
    if (editorIframe) editorIframe.src = 'about:blank';
  }

  // Fetch status
  fetch('/api/studio/status')
    .then(r => r.json())
    .then(data => {
      studioConfig = data;
      syncInputs();
      if (sessionStatus) {
        if (data.has_session) {
          sessionStatus.className = 'badge-tag active';
          sessionStatus.textContent = `[ ONLINE: ${data.user || 'CONNECTED'} ]`;
        } else {
          sessionStatus.className = 'badge-tag active';
          sessionStatus.textContent = '[ READY ]';
        }
      }
    })
    .catch(err => console.error('Error fetching studio status:', err));

  syncInputs();

  // Mode toggles
  if (btnEditorVideo) btnEditorVideo.addEventListener('click', () => setEditorMode('video'));
  if (btnEditorImage) btnEditorImage.addEventListener('click', () => setEditorMode('image'));

  // Standalone Popout Buttons (window.open natively bypasses iframe cookies and launches directly)
  if (btnEditorPopout) {
    btnEditorPopout.addEventListener('click', () => {
      window.open(getActiveLink(), '_blank');
    });
  }
  if (btnFramePopoutActive) {
    btnFramePopoutActive.addEventListener('click', () => {
      window.open(getActiveLink(), '_blank');
    });
  }
  if (btnLaunchVideoTab) {
    btnLaunchVideoTab.addEventListener('click', () => {
      window.open(getVideoLink(), '_blank');
    });
  }
  if (btnLaunchImageTab) {
    btnLaunchImageTab.addEventListener('click', () => {
      window.open(getImageLink(), '_blank');
    });
  }

  // Embed Buttons
  if (btnEmbedVideoFrame) {
    btnEmbedVideoFrame.addEventListener('click', () => showEmbed('video'));
  }
  if (btnEmbedImageFrame) {
    btnEmbedImageFrame.addEventListener('click', () => showEmbed('image'));
  }
  if (btnCloseEmbed) {
    btnCloseEmbed.addEventListener('click', () => showHub());
  }
  if (btnEditorToggleHub) {
    btnEditorToggleHub.addEventListener('click', () => {
      if (editorFrameContainer && editorFrameContainer.style.display === 'flex') {
        showHub();
      } else {
        showEmbed(currentEditorMode);
      }
    });
  }

  // Input change listeners
  if (videoMagicInput) {
    videoMagicInput.addEventListener('change', () => {
      const val = videoMagicInput.value.trim();
      if (val) saveLinks(val, null);
    });
  }
  if (imageMagicInput) {
    imageMagicInput.addEventListener('change', () => {
      const val = imageMagicInput.value.trim();
      if (val) saveLinks(null, val);
    });
  }

  // Quick-Paste Telegram /studio output parser
  function handleQuickPaste() {
    if (!quickPasteInput) return;
    const text = quickPasteInput.value.trim();
    if (!text) return;

    // Match all URLs
    const urlMatches = text.match(/https?:\/\/[^\s)\]>"']+/g) || [];
    if (urlMatches.length === 0) {
      alert('No valid URLs found in pasted text. Please paste the links from Telegram /studio.');
      return;
    }

    let parsedVideo = '';
    let parsedImage = '';

    const lines = text.split('\n');
    lines.forEach(line => {
      const m = line.match(/https?:\/\/[^\s)\]>"']+/);
      if (!m) return;
      const url = m[0];
      const lower = line.toLowerCase();
      if (lower.includes('video') || lower.includes('masterselects') || lower.includes('/video')) {
        parsedVideo = url;
      } else if (lower.includes('image') || lower.includes('minipaint') || lower.includes('/image')) {
        parsedImage = url;
      }
    });

    if (!parsedVideo && !parsedImage) {
      if (urlMatches.length >= 2) {
        parsedVideo = urlMatches[0];
        parsedImage = urlMatches[1];
      } else if (urlMatches.length === 1) {
        if (currentEditorMode === 'video') parsedVideo = urlMatches[0];
        else parsedImage = urlMatches[0];
      }
    }

    if (parsedVideo && videoMagicInput) videoMagicInput.value = parsedVideo;
    if (parsedImage && imageMagicInput) imageMagicInput.value = parsedImage;

    saveLinks(parsedVideo, parsedImage);

    if (btnParsePaste) {
      const origText = btnParsePaste.textContent;
      btnParsePaste.textContent = '[ SAVED & CONFIGURED ]';
      btnParsePaste.classList.add('btn-primary');
      setTimeout(() => {
        btnParsePaste.textContent = origText;
      }, 2000);
    }
  }

  if (btnParsePaste) btnParsePaste.addEventListener('click', handleQuickPaste);
  if (quickPasteInput) {
    quickPasteInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        handleQuickPaste();
      }
    });
  }
}

// ── 7. Linter & Templates ─────────────────────────────────────────────────
function initLinter() {
  const tplList = document.getElementById('template-list');
  const editor = document.getElementById('code-editor');
  const runLintBtn = document.getElementById('run-linter-btn');
  const statusBadge = document.getElementById('linter-status-badge');
  const resultsArea = document.getElementById('linter-results-area');
  const issuesList = document.getElementById('linter-issues-list');

  // Load templates
  fetch('/api/templates')
    .then(r => r.json())
    .then(data => {
      if (!tplList) return;
      tplList.innerHTML = '';
      data.templates.forEach((tpl, idx) => {
        const item = document.createElement('div');
        item.className = 'template-item' + (idx === 0 ? ' active' : '');
        item.textContent = tpl.name;
        item.addEventListener('click', () => {
          document.querySelectorAll('.template-item').forEach(i => i.classList.remove('active'));
          item.classList.add('active');
          fetch(`/api/template/${tpl.name}`)
            .then(r => r.json())
            .then(d => { editor.value = d.content; });
        });
        tplList.appendChild(item);
      });

      // Load first template by default
      if (data.templates.length > 0 && editor) {
        fetch(`/api/template/${data.templates[0].name}`)
          .then(r => r.json())
          .then(d => { editor.value = d.content; });
      }
    });

  if (runLintBtn) {
    runLintBtn.addEventListener('click', async () => {
      const code = editor.value;
      statusBadge.textContent = 'LINTING...';
      try {
        const res = await fetch('/api/agent/lint', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code })
        });
        const data = await res.json();
        resultsArea.style.display = 'block';

        if (data.is_valid) {
          statusBadge.textContent = 'PASS (0 ERRORS)';
          statusBadge.className = 'badge-tag active';
          issuesList.innerHTML = '<div style="font-family:var(--font-mono);font-size:12px;padding:8px 0;font-weight:700;">[ ALL 25+ PRE-FLIGHT CHECKS PASSED — GRAPH CONFORMS TO KI STANDARDS ]</div>';
        } else {
          statusBadge.textContent = `${data.error_count || 1} ERRORS`;
          statusBadge.className = 'badge-tag badge-err';
          issuesList.innerHTML = '';
          if (data.issues) {
            data.issues.forEach(iss => {
              const el = document.createElement('div');
              el.style.cssText = 'padding:6px;border-bottom:1px solid #E5E5E5;font-size:11.5px;font-family:var(--font-mono);';
              el.innerHTML = `<span style="font-weight:700;">[${escapeHtml(iss.rule)}]</span> ${escapeHtml(iss.message)}`;
              issuesList.appendChild(el);
            });
          }
        }
      } catch (err) {
        alert('Lint error: ' + err.message);
      }
    });
  }
}

// ── 7. Diagnostics ────────────────────────────────────────────────────────
function initDiagnostics() {
  const runBtn = document.getElementById('run-diagnose-btn');
  const input = document.getElementById('diagnose-input');
  const resultCard = document.getElementById('diagnose-result');
  const bodyEl = document.getElementById('diag-body');

  if (runBtn) {
    runBtn.addEventListener('click', async () => {
      const text = input.value.trim();
      if (!text) {
        alert('Please paste a log to diagnose.');
        return;
      }

      try {
        const res = await fetch('/api/agent/diagnose', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ log_text: text })
        });
        const data = await res.json();
        resultCard.style.display = 'block';
        bodyEl.innerHTML = `
          <div style="font-weight:700;font-family:var(--font-mono);text-transform:uppercase;margin-bottom:6px;">${escapeHtml(data.summary || 'Graveyard Diagnostic Match')}</div>
          <div style="color:var(--fg-primary);font-size:12px;margin-bottom:8px;">${escapeHtml(data.root_cause || data.analysis || 'Identified pattern.')}</div>
          <div style="background:var(--bg-secondary);border:var(--border-thin);padding:10px;font-size:12px;">
            <strong>RECOMMENDED FIX:</strong> ${escapeHtml(data.recommendation || data.fix || 'Check container requirements.')}
          </div>
        `;
      } catch (err) {
        alert('Diagnosis failed: ' + err.message);
      }
    });
  }
}

// ── 8. Settings Modal ─────────────────────────────────────────────────────
function initSettings() {
  const modal = document.getElementById('settings-modal');
  const openBtn = document.getElementById('open-settings-btn');
  const closeBtn = document.getElementById('close-settings-btn');
  const saveBtn = document.getElementById('save-key-btn');
  const keyInput = document.getElementById('settings-key-input');

  if (openBtn) openBtn.addEventListener('click', () => { modal.style.display = 'flex'; });
  if (closeBtn) closeBtn.addEventListener('click', () => { modal.style.display = 'none'; });
  if (modal) {
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.style.display = 'none';
    });
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      const key = keyInput.value.trim();
      if (!key) return;

      try {
        await fetch('/api/settings/key', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: key })
        });
        modal.style.display = 'none';
        checkStatus();
        alert('Gemini API Key saved successfully.');
      } catch (err) {
        alert('Failed to save key: ' + err.message);
      }
    });
  }
}

async function checkStatus() {
  try {
    const res = await fetch('/api/status');
    const data = await res.json();
    const pill = document.getElementById('pill-ai');
    const text = document.getElementById('ai-status-text');

    if (pill && text) {
      if (data.has_gemini_key) {
        text.textContent = 'ACTIVE (1M)';
        pill.classList.add('active');
        pill.classList.remove('offline');
      } else {
        text.textContent = 'KEY NEEDED';
        pill.classList.remove('active');
        pill.classList.add('offline');
      }
    }
  } catch (err) {
    console.error('Status check error:', err);
  }
}

// ── 9. Game Dev Agent (VAIL + Godot MCP + Unity Bridge) ────────────────────
function initGameDev() {
  const vailBadge = document.getElementById('vail-deck-badge');
  const godotBadge = document.getElementById('godot-deck-badge');
  const unityBadge = document.getElementById('unity-deck-badge');

  const probeVailBtn = document.getElementById('probe-vail-btn');
  const probeGodotBtn = document.getElementById('probe-godot-btn');
  const probeUnityBtn = document.getElementById('probe-unity-btn');

  const vailCmdSelect = document.getElementById('vail-cmd-select');
  const vailCmdArgs = document.getElementById('vail-cmd-args');
  const dispatchVailBtn = document.getElementById('dispatch-vail-btn');

  const godotToolSelect = document.getElementById('godot-tool-select');
  const godotToolArgs = document.getElementById('godot-tool-args');
  const dispatchGodotBtn = document.getElementById('dispatch-godot-btn');

  const unityCmdSelect = document.getElementById('unity-cmd-select');
  const unityCmdArgs = document.getElementById('unity-cmd-args');
  const dispatchUnityBtn = document.getElementById('dispatch-unity-btn');

  const bridgeDeployBtn = document.getElementById('bridge-deploy-btn');
  const bridgeEngineSelect = document.getElementById('bridge-engine-select');
  const bridgeStatusNote = document.getElementById('bridge-status-note');

  const gdInput = document.getElementById('gamedev-input');
  const gdSendBtn = document.getElementById('gamedev-send-btn');

  // Probe all engines
  async function probeEngines() {
    try {
      const res = await fetch('/api/gamedev/status');
      const data = await res.json();

      // Unreal Engine VAIL
      const pillVail = document.getElementById('pill-vail');
      const vailText = document.getElementById('vail-status-text');
      if (data.vail && data.vail.online) {
        if (vailBadge) {
          vailBadge.textContent = 'ONLINE (55557)';
          vailBadge.className = 'badge-tag active';
        }
        if (pillVail) {
          pillVail.classList.add('active');
          pillVail.classList.remove('offline');
        }
        if (vailText) vailText.textContent = 'ONLINE';
      } else {
        if (vailBadge) {
          vailBadge.textContent = 'OFFLINE';
          vailBadge.className = 'badge-tag badge-err';
        }
        if (pillVail) {
          pillVail.classList.remove('active');
          pillVail.classList.add('offline');
        }
        if (vailText) vailText.textContent = 'OFFLINE';
      }

      // Godot MCP
      const pillGodot = document.getElementById('pill-godot');
      const godotText = document.getElementById('godot-status-text');
      if (data.godot && data.godot.online) {
        if (godotBadge) {
          godotBadge.textContent = `ONLINE (${data.godot.version || '4.6.1'})`;
          godotBadge.className = 'badge-tag active';
        }
        if (pillGodot) {
          pillGodot.classList.add('active');
          pillGodot.classList.remove('offline');
        }
        if (godotText) godotText.textContent = `${data.godot.version || '4.6.1'}`;
      } else {
        if (godotBadge) {
          godotBadge.textContent = 'OFFLINE';
          godotBadge.className = 'badge-tag badge-err';
        }
        if (pillGodot) {
          pillGodot.classList.remove('active');
          pillGodot.classList.add('offline');
        }
        if (godotText) godotText.textContent = 'OFFLINE';
      }

      // Unity Engine
      const pillUnity = document.getElementById('pill-unity');
      const unityText = document.getElementById('unity-status-text');
      if (data.unity && data.unity.online) {
        if (unityBadge) {
          unityBadge.textContent = 'ONLINE (55558)';
          unityBadge.className = 'badge-tag active';
        }
        if (pillUnity) {
          pillUnity.classList.add('active');
          pillUnity.classList.remove('offline');
        }
        if (unityText) unityText.textContent = 'ONLINE';
      } else {
        if (unityBadge) {
          unityBadge.textContent = 'OFFLINE';
          unityBadge.className = 'badge-tag badge-err';
        }
        if (pillUnity) {
          pillUnity.classList.remove('active');
          pillUnity.classList.add('offline');
        }
        if (unityText) unityText.textContent = 'OFFLINE';
      }
    } catch (err) {
      console.error('Failed to probe engines:', err);
    }
  }

  window.probeGameDevEngines = probeEngines;
  if (probeVailBtn) probeVailBtn.addEventListener('click', probeEngines);
  if (probeGodotBtn) probeGodotBtn.addEventListener('click', probeEngines);
  if (probeUnityBtn) probeUnityBtn.addEventListener('click', probeEngines);

  // Dispatch VAIL command
  if (dispatchVailBtn) {
    dispatchVailBtn.addEventListener('click', async () => {
      const cmd = vailCmdSelect.value;
      let params = {};
      try {
        if (vailCmdArgs.value.trim()) params = JSON.parse(vailCmdArgs.value.trim());
      } catch (err) {
        alert('Invalid JSON in arguments: ' + err.message);
        return;
      }

      appendGameDevMessage('user', `Dispatch VAIL Command: <code>${escapeHtml(cmd)}</code>`);
      const bubble = appendGameDevMessage('assistant', `Dispatching <code>${escapeHtml(cmd)}</code> to Unreal Engine (TCP 55557)...`);

      try {
        const res = await fetch('/api/gamedev/vail/exec', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: cmd, params })
        });
        const data = await res.json();
        bubble.innerHTML = formatMarkdown(`**VAIL Response for \`${cmd}\`:**\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``);
      } catch (err) {
        bubble.innerHTML = `<span>[ VAIL Error: ${escapeHtml(err.message)} ]</span>`;
      }
    });
  }

  // Dispatch Godot MCP Tool
  if (dispatchGodotBtn) {
    dispatchGodotBtn.addEventListener('click', async () => {
      const tool = godotToolSelect.value;
      let params = {};
      try {
        if (godotToolArgs.value.trim()) params = JSON.parse(godotToolArgs.value.trim());
      } catch (err) {
        alert('Invalid JSON in arguments: ' + err.message);
        return;
      }

      appendGameDevMessage('user', `Run Godot MCP Tool: <code>${escapeHtml(tool)}</code>`);
      const bubble = appendGameDevMessage('assistant', `Executing Godot MCP Tool <code>${escapeHtml(tool)}</code>...`);

      try {
        const res = await fetch('/api/gamedev/godot/exec', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tool_name: tool, params })
        });
        const data = await res.json();
        bubble.innerHTML = formatMarkdown(`**Godot MCP Tool Result for \`${tool}\`:**\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``);
      } catch (err) {
        bubble.innerHTML = `<span>[ Godot MCP Error: ${escapeHtml(err.message)} ]</span>`;
      }
    });
  }

  // Dispatch Unity Command
  if (unityCmdSelect && unityCmdArgs) {
    const examples = {
      get_scene_summary: '',
      get_scene_hierarchy: '',
      refresh_assets: '',
      create_primitive: JSON.stringify({ name: "Altar_Table", type: "cube", position: [0, 0.4, 0], scale: [2, 0.8, 1], color: [0.4, 0.25, 0.15] }, null, 2),
      instantiate_mesh: JSON.stringify({ asset_path: "viking_axe.glb", name: "VikingAxe_01", position: [0, 0.85, 0], rotation: [0, 45, 0], scale: [1, 1, 1] }, null, 2),
      set_transform: JSON.stringify({ name: "VikingAxe_01", position: [0, 1.2, 0], rotation: [0, 90, 0] }, null, 2),
      add_component: JSON.stringify({ name: "VikingAxe_01", component_type: "BoxCollider", is_trigger: false }, null, 2),
      snap_to_ground: JSON.stringify({ name: "VikingAxe_01" }, null, 2),
      create_gameobject: "PirateUI_Entity",
      delete_gameobject: JSON.stringify({ name: "VikingAxe_01" }, null, 2),
      get_status: '',
      ping: ''
    };
    unityCmdSelect.addEventListener('change', () => {
      const v = unityCmdSelect.value;
      unityCmdArgs.value = examples[v] !== undefined ? examples[v] : '';
    });
  }

  if (dispatchUnityBtn) {
    dispatchUnityBtn.addEventListener('click', async () => {
      const cmd = unityCmdSelect.value;
      let params = {};
      try {
        if (unityCmdArgs.value.trim()) params = JSON.parse(unityCmdArgs.value.trim());
      } catch (err) {
        alert('Invalid JSON in arguments: ' + err.message);
        return;
      }

      appendGameDevMessage('user', `Dispatch Unity Command: <code>${escapeHtml(cmd)}</code>`);
      const bubble = appendGameDevMessage('assistant', `Dispatching <code>${escapeHtml(cmd)}</code> to Unity Editor (HTTP 127.0.0.1:55558)...`);

      try {
        const res = await fetch('/api/gamedev/unity/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ command: cmd, payload: params })
        });
        const data = await res.json();
        bubble.innerHTML = formatMarkdown(`**Unity Response for \`${cmd}\`:**\n\`\`\`json\n${JSON.stringify(data, null, 2)}\n\`\`\``);
      } catch (err) {
        bubble.innerHTML = `<span>[ Unity Error: ${escapeHtml(err.message)} ]</span>`;
      }
    });
  }

  // Asset Bridge Deploy
  if (bridgeDeployBtn) {
    bridgeDeployBtn.addEventListener('click', async () => {
      if (!currentExtractedAsset || !currentExtractedAsset.extracted_filename) {
        alert('No 3D asset currently loaded or decoded. Extract an M3DS image in 3D Viewer first.');
        return;
      }
      const engine = bridgeEngineSelect.value;
      bridgeStatusNote.textContent = `Deploying ${currentExtractedAsset.extracted_filename} to ${engine}...`;

      try {
        const res = await fetch('/api/gamedev/deploy-asset', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mesh_path: currentExtractedAsset.extracted_filename,
            target_engine: engine
          })
        });
        const data = await res.json();
        if (data.status === 'success') {
          bridgeStatusNote.innerHTML = `<span style="font-weight:700;">[ DEPLOYED TO ${escapeHtml(data.destination)} ]</span>`;
          appendGameDevMessage('assistant', `**ASSET DEPLOYED**\nCopied \`${currentExtractedAsset.extracted_filename}\` to **${engine.toUpperCase()}** at:\n\`${data.destination}\``);
        } else {
          bridgeStatusNote.innerHTML = `<span style="font-weight:700;">[ DEPLOY FAILED: ${escapeHtml(data.message)} ]</span>`;
        }
      } catch (err) {
        bridgeStatusNote.textContent = 'Deploy failed: ' + err.message;
      }
    });
  }

  // Game Dev Agent Chat
  async function sendGameDevChat(text) {
    const msg = text || gdInput.value.trim();
    if (!msg) return;

    appendGameDevMessage('user', msg);
    if (!text) gdInput.value = '';

    const typingMsg = appendGameDevMessage('assistant', 'Game Dev Agent thinking (Gemini Flash)...');

    try {
      const res = await fetch('/api/gamedev/agent/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg })
      });
      const data = await res.json();
      let fullText = '';
      if (data.responses) {
        data.responses.forEach(chunk => {
          if (chunk.text) fullText += chunk.text;
          if (chunk.message) fullText += `\n*${chunk.message}*\n`;
        });
      }
      typingMsg.innerHTML = formatMarkdown(fullText || 'No response returned.');
    } catch (err) {
      typingMsg.innerHTML = `<span>[ Game Dev Agent error: ${escapeHtml(err.message)} ]</span>`;
    }
  }

  if (gdSendBtn) gdSendBtn.addEventListener('click', () => sendGameDevChat());
  if (gdInput) {
    gdInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendGameDevChat();
      }
    });
  }

  // Suggestion chips
  document.querySelectorAll('.chip-suggestion-gd').forEach(chip => {
    chip.addEventListener('click', () => {
      const prompt = chip.getAttribute('data-prompt');
      sendGameDevChat(prompt);
    });
  });

  // Initial probe
  probeEngines();
}

function appendGameDevMessage(role, text) {
  const messages = document.getElementById('gamedev-messages');
  if (!messages) return null;
  const msgEl = document.createElement('div');
  msgEl.className = `message msg-${role}`;
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  bubble.innerHTML = formatMarkdown(text);
  msgEl.appendChild(bubble);
  messages.appendChild(msgEl);
  messages.scrollTop = messages.scrollHeight;
  return bubble;
}
