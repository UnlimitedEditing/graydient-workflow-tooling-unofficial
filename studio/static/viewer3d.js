import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PLYLoader } from 'three/addons/loaders/PLYLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export class StudioViewer3D {
  constructor(containerId) {
    this.container = document.getElementById(containerId);
    if (!this.container) return;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;
    this.transformControls = null;
    this.selectionBox = null;
    this.assets = [];          // Array of { id, name, object, type }
    this.selectedAsset = null;
    this.currentModel = null;
    this.animId = null;

    this.snapValue = null;     // null, 0.1, 0.5, 1.0
    this._pointerDownPos = null;
    this._dragStartState = null;
    this._inspectorStartState = null;

    // Undo / Redo History Stack
    this.undoStack = [];
    this.redoStack = [];
    this.maxHistory = 60;

    // Callbacks for UI synchronization
    this.onAssetSelected = null;
    this.onTransformChanged = null;
    this.onModeChanged = null;
    this.onAssetDeleted = null;
    this.onAssetRestored = null;
    this.onAssetAdded = null;
    this.onHistoryChanged = null;
    this.onHistoryAction = null;

    this.init();
  }

  init() {
    const width = this.container.clientWidth || 600;
    const height = this.container.clientHeight || 450;

    // 1. Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xF9F9F9);

    // 3. PBR Environment & Grid (hairline monochrome)
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

    const grid = new THREE.GridHelper(30, 60, 0x000000, 0xE0E0E0);
    grid.position.y = -0.001;
    this.scene.add(grid);

    // 4. Key/Fill/Rim Lighting
    const hemiLight = new THREE.HemisphereLight(0xffffff, 0xf0f0f0, 1.0);
    this.scene.add(hemiLight);

    const dirLight = new THREE.DirectionalLight(0xffffff, 2.0);
    dirLight.position.set(10, 16, 12);
    this.scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0xffffff, 0.7);
    fillLight.position.set(-10, 8, -10);
    this.scene.add(fillLight);

    // 5. Camera
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 1000);
    this.camera.position.set(1.8, 1.5, 3.2);

    // 6. Orbit Controls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.target.set(0, 0.5, 0);

    // 7. Transform Controls (Gizmo)
    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.size = 0.85;
    this.transformControls.space = 'world';

    // In Three.js r163+, getHelper() returns the Object3D that must be added to the scene
    const gizmoHelper = this.transformControls.getHelper();
    this.scene.add(gizmoHelper);

    this.transformControls.addEventListener('dragging-changed', (e) => {
      this.controls.enabled = !e.value;
      if (e.value) {
        // Drag began - snapshot starting transform
        if (this.selectedAsset && this.selectedAsset.object) {
          this._dragStartState = this.captureTransformState(this.selectedAsset.object);
        }
      } else {
        // Drag finished - compare and push undo step
        if (this._dragStartState && this.selectedAsset && this.selectedAsset.object) {
          const endState = this.captureTransformState(this.selectedAsset.object);
          if (!this.areTransformsEqual(this._dragStartState, endState)) {
            const mode = (this.transformControls.mode || 'transform').toUpperCase();
            this.pushHistory({
              type: 'transform',
              description: `${mode} ${this.selectedAsset.name}`,
              assetId: this.selectedAsset.id,
              before: this._dragStartState,
              after: endState
            });
          }
          this._dragStartState = null;
        }
      }
    });

    this.transformControls.addEventListener('change', () => {
      if (this.selectionBox && this.selectionBox.visible) {
        this.selectionBox.update();
      }
      this.notifyTransformChange();
    });

    // 8. 3D Selection Bounding Box Helper (Crisp black wireframe outline)
    this.selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0x000000);
    this.selectionBox.material.depthTest = false;
    this.selectionBox.material.transparent = true;
    this.selectionBox.material.opacity = 0.85;
    this.selectionBox.material.linewidth = 2;
    this.selectionBox.renderOrder = 999;
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);

    // 9. Viewport Click Raycasting (Click object to select)
    this.renderer.domElement.addEventListener('pointerdown', (e) => {
      this._pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    this.renderer.domElement.addEventListener('pointerup', (e) => {
      if (!this._pointerDownPos) return;
      const dx = Math.abs(e.clientX - this._pointerDownPos.x);
      const dy = Math.abs(e.clientY - this._pointerDownPos.y);
      this._pointerDownPos = null;

      // Ignore if user was orbiting camera or dragging gizmo
      if (dx > 4 || dy > 4) return;
      if (this.transformControls && this.transformControls.dragging) return;

      const rect = this.renderer.domElement.getBoundingClientRect();
      const mouse = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );

      this.raycastSelect(mouse);
    });

    // 10. Hotkeys for 3D Viewport Interaction (Undo/Redo, Duplicate, Modes, Framing)
    window.addEventListener('keydown', (e) => {
      const isInput = ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) ||
                      (e.target && e.target.isContentEditable);
      if (isInput) return;

      const isCtrl = e.ctrlKey || e.metaKey;

      // Ctrl+Z = Undo
      if (isCtrl && (e.key === 'z' || e.key === 'Z') && !e.shiftKey) {
        e.preventDefault();
        this.undo();
        return;
      }

      // Ctrl+Y or Ctrl+Shift+Z = Redo
      if (isCtrl && (((e.key === 'z' || e.key === 'Z') && e.shiftKey) || e.key === 'y' || e.key === 'Y')) {
        e.preventDefault();
        this.redo();
        return;
      }

      // Ctrl+D = Duplicate
      if (isCtrl && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        this.duplicateSelectedAsset();
        return;
      }

      const k = e.key.toLowerCase();
      if (k === 'w') {
        this.setGizmoMode('translate');
        if (this.onModeChanged) this.onModeChanged('translate');
      } else if (k === 'e') {
        this.setGizmoMode('rotate');
        if (this.onModeChanged) this.onModeChanged('rotate');
      } else if (k === 'r') {
        this.setGizmoMode('scale');
        if (this.onModeChanged) this.onModeChanged('scale');
      } else if (k === 'f') {
        this.frameObject();
      } else if (k === 'g') {
        this.snapToGround();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (this.selectedAsset) {
          this.deleteSelectedAsset();
        }
      } else if (e.key === 'Escape') {
        this.selectAsset(null);
        if (this.onAssetSelected) this.onAssetSelected(null);
      }
    });

    // Resize listener
    window.addEventListener('resize', () => this.onResize());

    // Animation Loop
    this.animate();
  }

  // ── History & Undo/Redo Engine ───────────────────────────────────────────

  captureTransformState(obj) {
    if (!obj) return null;
    return {
      position: { x: obj.position.x, y: obj.position.y, z: obj.position.z },
      rotation: { x: obj.rotation.x, y: obj.rotation.y, z: obj.rotation.z },
      scale: { x: obj.scale.x, y: obj.scale.y, z: obj.scale.z }
    };
  }

  applyTransformState(obj, state) {
    if (!obj || !state) return;
    obj.position.set(state.position.x, state.position.y, state.position.z);
    obj.rotation.set(state.rotation.x, state.rotation.y, state.rotation.z);
    obj.scale.set(state.scale.x, state.scale.y, state.scale.z);
    if (this.transformControls) this.transformControls.updateMatrixWorld();
    if (this.selectionBox && this.selectionBox.visible) this.selectionBox.update();
    this.notifyTransformChange();
  }

  areTransformsEqual(a, b, epsilon = 0.0001) {
    if (!a || !b) return false;
    return (
      Math.abs(a.position.x - b.position.x) < epsilon &&
      Math.abs(a.position.y - b.position.y) < epsilon &&
      Math.abs(a.position.z - b.position.z) < epsilon &&
      Math.abs(a.rotation.x - b.rotation.x) < epsilon &&
      Math.abs(a.rotation.y - b.rotation.y) < epsilon &&
      Math.abs(a.rotation.z - b.rotation.z) < epsilon &&
      Math.abs(a.scale.x - b.scale.x) < epsilon &&
      Math.abs(a.scale.y - b.scale.y) < epsilon &&
      Math.abs(a.scale.z - b.scale.z) < epsilon
    );
  }

  pushHistory(entry) {
    this.undoStack.push(entry);
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
    this.notifyHistoryChange();
  }

  undo() {
    if (this.undoStack.length === 0) return null;
    const action = this.undoStack.pop();

    if (action.type === 'transform') {
      const asset = this.assets.find(a => a.id === action.assetId);
      if (asset) {
        this.selectAsset(action.assetId);
        this.applyTransformState(asset.object, action.before);
      }
    } else if (action.type === 'delete') {
      this.scene.add(action.asset.object);
      this.assets.push(action.asset);
      this.selectAsset(action.asset.id);
      if (this.onAssetRestored) this.onAssetRestored(action.asset);
    } else if (action.type === 'add') {
      this.transformControls.detach();
      if (this.selectionBox) this.selectionBox.visible = false;
      this.scene.remove(action.asset.object);
      this.assets = this.assets.filter(a => a.id !== action.asset.id);
      if (this.selectedAsset && this.selectedAsset.id === action.asset.id) {
        this.selectedAsset = null;
      }
      this.notifyTransformChange();
      if (this.onAssetDeleted) this.onAssetDeleted();
    }

    this.redoStack.push(action);
    this.notifyHistoryChange();
    if (this.onHistoryAction) this.onHistoryAction('undo', action.description);
    return action.description;
  }

  redo() {
    if (this.redoStack.length === 0) return null;
    const action = this.redoStack.pop();

    if (action.type === 'transform') {
      const asset = this.assets.find(a => a.id === action.assetId);
      if (asset) {
        this.selectAsset(action.assetId);
        this.applyTransformState(asset.object, action.after);
      }
    } else if (action.type === 'delete') {
      this.transformControls.detach();
      if (this.selectionBox) this.selectionBox.visible = false;
      this.scene.remove(action.asset.object);
      this.assets = this.assets.filter(a => a.id !== action.asset.id);
      if (this.selectedAsset && this.selectedAsset.id === action.asset.id) {
        this.selectedAsset = null;
      }
      this.notifyTransformChange();
      if (this.onAssetDeleted) this.onAssetDeleted();
    } else if (action.type === 'add') {
      this.scene.add(action.asset.object);
      this.assets.push(action.asset);
      this.selectAsset(action.asset.id);
      if (this.onAssetRestored) this.onAssetRestored(action.asset);
    }

    this.undoStack.push(action);
    this.notifyHistoryChange();
    if (this.onHistoryAction) this.onHistoryAction('redo', action.description);
    return action.description;
  }

  notifyHistoryChange() {
    if (!this.onHistoryChanged) return;
    this.onHistoryChanged({
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      undoCount: this.undoStack.length,
      redoCount: this.redoStack.length,
      lastUndoDesc: this.undoStack[this.undoStack.length - 1]?.description || null,
      lastRedoDesc: this.redoStack[this.redoStack.length - 1]?.description || null,
    });
  }

  beginInspectorEdit() {
    if (this.selectedAsset && this.selectedAsset.object) {
      this._inspectorStartState = this.captureTransformState(this.selectedAsset.object);
    }
  }

  endInspectorEdit(fieldLabel = 'Edit') {
    if (this._inspectorStartState && this.selectedAsset && this.selectedAsset.object) {
      const endState = this.captureTransformState(this.selectedAsset.object);
      if (!this.areTransformsEqual(this._inspectorStartState, endState)) {
        this.pushHistory({
          type: 'transform',
          description: `${fieldLabel} ${this.selectedAsset.name}`,
          assetId: this.selectedAsset.id,
          before: this._inspectorStartState,
          after: endState
        });
      }
      this._inspectorStartState = null;
    }
  }

  // ── Asset Management & Manipulation ───────────────────────────────────────

  raycastSelect(mouse) {
    if (this.assets.length === 0) return;
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(mouse, this.camera);

    const objects = this.assets.map(a => a.object);
    const hits = raycaster.intersectObjects(objects, true);

    if (hits.length > 0) {
      let cur = hits[0].object;
      while (cur && !cur.userData.assetId && cur.parent) {
        cur = cur.parent;
      }
      const assetId = cur && cur.userData.assetId;
      if (assetId) {
        this.selectAsset(assetId);
        if (this.onAssetSelected) this.onAssetSelected(assetId);
      }
    }
  }

  setGizmoMode(mode) {
    if (this.transformControls) {
      this.transformControls.setMode(mode);
      this.notifyTransformChange();
    }
  }

  toggleSpace() {
    if (!this.transformControls) return 'WORLD';
    const current = this.transformControls.space || 'world';
    const next = current === 'world' ? 'local' : 'world';
    this.transformControls.setSpace(next);
    return next.toUpperCase();
  }

  cycleSnapping() {
    const snaps = [null, 0.1, 0.5, 1.0];
    const labels = ['OFF', '0.1M', '0.5M', '1.0M'];
    const curIdx = snaps.indexOf(this.snapValue);
    const nextIdx = (curIdx + 1) % snaps.length;
    this.snapValue = snaps[nextIdx];
    this.transformControls.setTranslationSnap(this.snapValue);
    this.transformControls.setRotationSnap(this.snapValue ? (Math.PI / 12) : null); // 15°
    this.transformControls.setScaleSnap(this.snapValue);
    return labels[nextIdx];
  }

  addGLBToScene(url, name = 'Asset', onProgress, onError) {
    const loader = new GLTFLoader();
    loader.load(
      url,
      (gltf) => {
        const obj = gltf.scene;
        const id = 'asset_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
        obj.userData.assetId = id;
        this.scene.add(obj);

        const assetEntry = { id, name, object: obj, type: 'glb' };
        this.assets.push(assetEntry);

        // Center on grid bottom if first asset
        if (this.assets.length === 1) {
          const box = new THREE.Box3().setFromObject(obj);
          const center = box.getCenter(new THREE.Vector3());
          obj.position.x = -center.x;
          obj.position.y = -box.min.y;
          obj.position.z = -center.z;
        }

        this.selectAsset(id);
        this.frameObject(obj);

        this.pushHistory({
          type: 'add',
          description: `Import ${name}`,
          asset: assetEntry
        });

        if (this.onAssetAdded) this.onAssetAdded(assetEntry);
        if (onProgress) onProgress(100, assetEntry);
      },
      (xhr) => {
        if (onProgress && xhr.total) {
          onProgress(Math.round((xhr.loaded / xhr.total) * 100));
        }
      },
      onError
    );
  }

  selectAsset(id) {
    const asset = this.assets.find(a => a.id === id);
    if (asset) {
      this.selectedAsset = asset;
      this.transformControls.attach(asset.object);
      if (this.selectionBox) {
        this.selectionBox.setFromObject(asset.object);
        this.selectionBox.visible = true;
      }
      this.notifyTransformChange();
    } else {
      this.selectedAsset = null;
      this.transformControls.detach();
      if (this.selectionBox) {
        this.selectionBox.visible = false;
      }
      this.notifyTransformChange();
    }
  }

  duplicateSelectedAsset() {
    if (!this.selectedAsset || !this.selectedAsset.object) return null;
    const orig = this.selectedAsset;
    const clonedObj = orig.object.clone(true);
    const newId = 'asset_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4);
    clonedObj.userData.assetId = newId;

    // Offset position slightly so it doesn't overlap perfectly
    clonedObj.position.x += 0.4;
    clonedObj.position.z += 0.4;

    const newEntry = {
      id: newId,
      name: `${orig.name} (Copy)`,
      object: clonedObj,
      type: orig.type
    };

    this.scene.add(clonedObj);
    this.assets.push(newEntry);
    this.selectAsset(newId);

    this.pushHistory({
      type: 'add',
      description: `Duplicate ${orig.name}`,
      asset: newEntry
    });

    if (this.onAssetRestored) this.onAssetRestored(newEntry);
    return newEntry;
  }

  snapToGround() {
    if (!this.selectedAsset || !this.selectedAsset.object) return;
    const obj = this.selectedAsset.object;
    const before = this.captureTransformState(obj);
    const box = new THREE.Box3().setFromObject(obj);
    obj.position.y -= box.min.y;
    this.transformControls.updateMatrixWorld();
    if (this.selectionBox) this.selectionBox.update();
    const after = this.captureTransformState(obj);

    if (!this.areTransformsEqual(before, after)) {
      this.pushHistory({
        type: 'transform',
        description: `Ground ${this.selectedAsset.name}`,
        assetId: this.selectedAsset.id,
        before,
        after
      });
    }
    this.notifyTransformChange();
  }

  centerAtOrigin() {
    if (!this.selectedAsset || !this.selectedAsset.object) return;
    const obj = this.selectedAsset.object;
    const before = this.captureTransformState(obj);
    const box = new THREE.Box3().setFromObject(obj);
    const center = box.getCenter(new THREE.Vector3());
    obj.position.x -= center.x;
    obj.position.y -= box.min.y;
    obj.position.z -= center.z;
    this.transformControls.updateMatrixWorld();
    if (this.selectionBox) this.selectionBox.update();
    const after = this.captureTransformState(obj);

    if (!this.areTransformsEqual(before, after)) {
      this.pushHistory({
        type: 'transform',
        description: `Center ${this.selectedAsset.name}`,
        assetId: this.selectedAsset.id,
        before,
        after
      });
    }
    this.notifyTransformChange();
  }

  resetRotation() {
    if (!this.selectedAsset || !this.selectedAsset.object) return;
    const obj = this.selectedAsset.object;
    const before = this.captureTransformState(obj);
    obj.rotation.set(0, 0, 0);
    this.transformControls.updateMatrixWorld();
    if (this.selectionBox) this.selectionBox.update();
    const after = this.captureTransformState(obj);

    if (!this.areTransformsEqual(before, after)) {
      this.pushHistory({
        type: 'transform',
        description: `Reset Rot ${this.selectedAsset.name}`,
        assetId: this.selectedAsset.id,
        before,
        after
      });
    }
    this.notifyTransformChange();
  }

  resetScale() {
    if (!this.selectedAsset || !this.selectedAsset.object) return;
    const obj = this.selectedAsset.object;
    const before = this.captureTransformState(obj);
    obj.scale.set(1, 1, 1);
    this.transformControls.updateMatrixWorld();
    if (this.selectionBox) this.selectionBox.update();
    const after = this.captureTransformState(obj);

    if (!this.areTransformsEqual(before, after)) {
      this.pushHistory({
        type: 'transform',
        description: `Reset Scale ${this.selectedAsset.name}`,
        assetId: this.selectedAsset.id,
        before,
        after
      });
    }
    this.notifyTransformChange();
  }

  setPropPosition(x, y, z) {
    if (!this.selectedAsset || !this.selectedAsset.object) return;
    const obj = this.selectedAsset.object;
    if (x !== undefined && !isNaN(x)) obj.position.x = Number(x);
    if (y !== undefined && !isNaN(y)) obj.position.y = Number(y);
    if (z !== undefined && !isNaN(z)) obj.position.z = Number(z);
    this.transformControls.updateMatrixWorld();
    if (this.selectionBox) this.selectionBox.update();
  }

  setPropRotationDegrees(xDeg, yDeg, zDeg) {
    if (!this.selectedAsset || !this.selectedAsset.object) return;
    const obj = this.selectedAsset.object;
    const deg2rad = Math.PI / 180;
    if (xDeg !== undefined && !isNaN(xDeg)) obj.rotation.x = Number(xDeg) * deg2rad;
    if (yDeg !== undefined && !isNaN(yDeg)) obj.rotation.y = Number(yDeg) * deg2rad;
    if (zDeg !== undefined && !isNaN(zDeg)) obj.rotation.z = Number(zDeg) * deg2rad;
    this.transformControls.updateMatrixWorld();
    if (this.selectionBox) this.selectionBox.update();
  }

  setPropScale(x, y, z) {
    if (!this.selectedAsset || !this.selectedAsset.object) return;
    const obj = this.selectedAsset.object;
    if (x !== undefined && !isNaN(x) && Number(x) > 0.001) obj.scale.x = Number(x);
    if (y !== undefined && !isNaN(y) && Number(y) > 0.001) obj.scale.y = Number(y);
    if (z !== undefined && !isNaN(z) && Number(z) > 0.001) obj.scale.z = Number(z);
    this.transformControls.updateMatrixWorld();
    if (this.selectionBox) this.selectionBox.update();
  }

  notifyTransformChange() {
    if (!this.onTransformChanged) return;
    if (!this.selectedAsset || !this.selectedAsset.object) {
      this.onTransformChanged(null);
      return;
    }
    const obj = this.selectedAsset.object;
    const box = new THREE.Box3().setFromObject(obj);
    const size = box.getSize(new THREE.Vector3());
    const rad2deg = 180 / Math.PI;

    this.onTransformChanged({
      id: this.selectedAsset.id,
      name: this.selectedAsset.name,
      mode: this.transformControls ? this.transformControls.mode : 'translate',
      space: this.transformControls ? this.transformControls.space : 'world',
      position: { x: obj.position.x, y: obj.position.y, z: obj.position.z },
      rotationDeg: {
        x: obj.rotation.x * rad2deg,
        y: obj.rotation.y * rad2deg,
        z: obj.rotation.z * rad2deg,
      },
      scale: { x: obj.scale.x, y: obj.scale.y, z: obj.scale.z },
      dimensions: { width: size.x, height: size.y, depth: size.z }
    });
  }

  deleteSelectedAsset() {
    if (!this.selectedAsset) return;
    const toDelete = this.selectedAsset;
    this.transformControls.detach();
    if (this.selectionBox) this.selectionBox.visible = false;
    this.scene.remove(toDelete.object);
    this.assets = this.assets.filter(a => a.id !== toDelete.id);
    this.selectedAsset = null;

    this.pushHistory({
      type: 'delete',
      description: `Delete ${toDelete.name}`,
      asset: toDelete
    });

    this.notifyTransformChange();
    if (this.onAssetDeleted) this.onAssetDeleted();
  }

  exportCombinedScene(filename = 'staged_environment.glb') {
    const exporter = new GLTFExporter();
    const exportGroup = new THREE.Group();
    this.assets.forEach(a => {
      exportGroup.add(a.object.clone());
    });

    exporter.parse(
      exportGroup,
      (gltf) => {
        const blob = new Blob([gltf], { type: 'model/gltf-binary' });
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = filename;
        link.click();
      },
      (error) => {
        console.error('GLTF Export error:', error);
      },
      { binary: true }
    );
  }

  onResize() {
    if (!this.container || !this.renderer || !this.camera) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }

  animate() {
    this.animId = requestAnimationFrame(() => this.animate());
    if (this.controls) this.controls.update();
    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }

  loadGLB(url, onProgress, onError) {
    this.clearModel();
    this.addGLBToScene(url, 'Primary Mesh', onProgress, onError);
  }

  loadPLY(url, onProgress, onError) {
    this.clearModel();
    const loader = new PLYLoader();
    loader.load(
      url,
      (geometry) => {
        geometry.computeVertexNormals();
        let material;
        if (geometry.hasAttribute('color')) {
          material = new THREE.PointsMaterial({ size: 0.015, vertexColors: true });
        } else {
          material = new THREE.PointsMaterial({ size: 0.015, color: 0x000000 });
        }
        this.currentModel = new THREE.Points(geometry, material);
        this.scene.add(this.currentModel);
        this.frameObject(this.currentModel);

        const assetEntry = {
          id: 'ply_' + Date.now(),
          name: 'Gaussian Splat',
          object: this.currentModel,
          type: 'ply'
        };
        this.assets.push(assetEntry);
        this.selectAsset(assetEntry.id);

        this.pushHistory({
          type: 'add',
          description: 'Import Gaussian Splat',
          asset: assetEntry
        });

        if (this.onAssetAdded) this.onAssetAdded(assetEntry);
        if (onProgress) onProgress(100);
      },
      (xhr) => {
        if (onProgress && xhr.total) {
          onProgress(Math.round((xhr.loaded / xhr.total) * 100));
        }
      },
      (err) => {
        console.error('Error loading PLY:', err);
        if (onError) onError(err);
      }
    );
  }

  frameObject(targetObj = null) {
    const obj = targetObj || (this.selectedAsset ? this.selectedAsset.object : (this.assets[0] ? this.assets[0].object : null));
    if (!obj) return;

    const box = new THREE.Box3().setFromObject(obj);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());

    const maxDim = Math.max(size.x, size.y, size.z, 0.2);
    const fov = this.camera.fov * (Math.PI / 180);
    let cameraZ = Math.abs(maxDim / 2 / Math.tan(fov / 2)) * 1.6;
    cameraZ = Math.max(cameraZ, 1.2);

    this.camera.position.set(center.x + cameraZ * 0.7, center.y + cameraZ * 0.5, center.z + cameraZ);
    this.controls.target.copy(center);
    this.camera.lookAt(center);
    this.controls.update();
  }

  clearModel() {
    if (this.transformControls) this.transformControls.detach();
    if (this.selectionBox) this.selectionBox.visible = false;
    this.assets.forEach(a => this.scene.remove(a.object));
    this.assets = [];
    this.selectedAsset = null;
    this.undoStack = [];
    this.redoStack = [];
    this.notifyHistoryChange();
    if (this.currentModel) {
      this.scene.remove(this.currentModel);
      this.currentModel = null;
    }
    this.notifyTransformChange();
  }

  toggleWireframe(enabled) {
    if (this.currentModel) {
      this.currentModel.traverse((child) => {
        if (child.isMesh && child.material) {
          child.material.wireframe = enabled;
        }
      });
    }
    this.assets.forEach(a => {
      if (a.object) {
        a.object.traverse((child) => {
          if (child.isMesh && child.material) {
            child.material.wireframe = enabled;
          }
        });
      }
    });
  }
}
