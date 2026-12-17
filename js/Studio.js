import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { rigMesh, addBoneHelper } from './Features.js?v=6';
import {
  buildHumanoid,
  createMaterialPreset,
  DEFAULT_CHARACTER_PARAMS,
} from './Character.js?v=6';

let _primCounter = 0;
const STORAGE_KEY = 'titan-studio-scene-v6';

export class Studio {
  constructor(viewportEl) {
    this.viewportEl = viewportEl;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    viewportEl.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x14161d);
    this.scene.fog = new THREE.Fog(0x14161d, 28, 90);

    this._setupEnvironment();

    this.content = new THREE.Group();
    this.content.name = 'TITAN_Content';
    this.scene.add(this.content);

    this.staticHelpers = new THREE.Group();
    this.staticHelpers.name = 'TITAN_StaticHelpers';
    this.scene.add(this.staticHelpers);

    this.helpers = new THREE.Group();
    this.helpers.name = 'TITAN_BoneHelpers';
    this.scene.add(this.helpers);

    this._setupLights();

    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 500);
    this.camera.position.set(4, 3.5, 4);
    this.camera.lookAt(0, 0, 0);

    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.1;
    this.orbitControls.minDistance = 0.5;
    this.orbitControls.maxDistance = 50;
    this.orbitControls.target.set(0, 0, 0);
    this.orbitControls.maxPolarAngle = Math.PI * 0.495;
    this.orbitControls.update();

    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setSize(0.9);
    this.transformControls.addEventListener('dragging-changed', (e) => {
      this.orbitControls.enabled = !e.value;
      if (!e.value) {
        this.saveState();
        if (this.onSceneChanged) this.onSceneChanged();
      }
    });
    this.staticHelpers.add(this.transformControls);

    const grid = new THREE.GridHelper(20, 20, 0x555566, 0x2a2a33);
    this.staticHelpers.add(grid);

    const axes = new THREE.AxesHelper(1);
    this.staticHelpers.add(axes);

    const shadowPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 50),
      new THREE.ShadowMaterial({ opacity: 0.35 })
    );
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -0.002;
    shadowPlane.receiveShadow = true;
    this.staticHelpers.add(shadowPlane);

    this.objects = [];
    this.selected = null;
    this.importedClips = [];
    this.mixer = null;
    this.onSelectionChange = null;
    this.onSceneChanged = null;

    this._undoStack = [];
    this._restoring = false;

    this.raycaster = new THREE.Raycaster();
    this._pointerDownPos = null;

    this._setupPointerEvents();
    this._setupResize();
    this._startLoop();

    requestAnimationFrame(() => this.resize());
    setTimeout(() => this.resize(), 80);
    setTimeout(() => this.resize(), 300);
  }

  _setupEnvironment() {
    try {
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const envScene = new RoomEnvironment(this.renderer);
      const envTex = pmrem.fromScene(envScene, 0.04).texture;
      this.scene.environment = envTex;
      if (envScene && envScene.dispose) envScene.dispose();
      pmrem.dispose();
    } catch (e) {
      console.warn('Environment konnte nicht geladen werden:', e);
    }
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0xbcd4f0, 0x2a2820, 0.55);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xffffff, 2.4);
    dir.position.set(6, 11, 7);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.left = -12;
    dir.shadow.camera.right = 12;
    dir.shadow.camera.top = 12;
    dir.shadow.camera.bottom = -12;
    dir.shadow.camera.near = 0.5;
    dir.shadow.camera.far = 45;
    dir.shadow.bias = -0.0005;
    dir.shadow.normalBias = 0.02;
    this.scene.add(dir);
    this.scene.add(dir.target);

    const rim = new THREE.DirectionalLight(0x88bbff, 1.1);
    rim.position.set(-6, 6, -7);
    this.scene.add(rim);

    const point = new THREE.PointLight(0xffaa77, 18, 30, 2);
    point.position.set(-3, 2.5, 3);
    this.scene.add(point);
  }

  _setupPointerEvents() {
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', (e) => {
      if (this.transformControls.dragging) return;
      this._pointerDownPos = { x: e.clientX, y: e.clientY, id: e.pointerId };
    });
    el.addEventListener('pointerup', (e) => {
      if (!this._pointerDownPos) return;
      if (e.pointerId !== this._pointerDownPos.id) return;
      const dx = e.clientX - this._pointerDownPos.x;
      const dy = e.clientY - this._pointerDownPos.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      this._pointerDownPos = null;
      if (dist > 6) return;
      this._handleClick(e);
    });
    el.addEventListener('pointercancel', () => { this._pointerDownPos = null; });
  }

  _handleClick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera({ x, y }, this.camera);

    const boneHelpers = [];
    this.helpers.traverse((o) => {
      if (o.userData && o.userData.isBoneHelper) boneHelpers.push(o);
    });
    let hits = this.raycaster.intersectObjects(boneHelpers, false);
    if (hits.length > 0) {
      this.select(hits[0].object.userData.bone);
      return;
    }

    hits = this.raycaster.intersectObjects(this.content.children, true);
    for (const hit of hits) {
      if (hit.object.userData && hit.object.userData.isFaceFeature) {
        // Face feature → select the parent character
        let cur = hit.object;
        while (cur && !(cur.userData && cur.userData.isCharacter)) {
          cur = cur.parent;
        }
        if (cur) { this.select(cur); return; }
      }
      let target = hit.object;
      while (target.parent && target.parent !== this.content) {
        if (target.parent.isBone) { target = target.parent; break; }
        target = target.parent;
      }
      if (this.objects.includes(target) || target.isBone) {
        this.select(target);
        return;
      }
    }
    this.select(null);
  }

  select(obj) {
    this.transformControls.detach();
    this.selected = obj;
    if (obj && obj.isBone) {
      this.transformControls.setMode('rotate');
      this.transformControls.attach(obj);
    } else if (obj) {
      this.transformControls.attach(obj);
    }
    if (this.onSelectionChange) this.onSelectionChange(obj);
  }

  setTransformMode(mode) {
    this.transformControls.setMode(mode);
  }

  /**
   * Setzt die Kamera auf eine Standard-Ansicht.
   */
  setCameraView(view = 'iso') {
    const target = new THREE.Vector3(0, 0.9, 0);
    if (this.selected) {
      this.selected.getWorldPosition(target);
      if (this.selected.userData && this.selected.userData.isCharacter) {
        const params = this.selected.userData.humanoidParams || {};
        const h = params.height || 1.8;
        target.y += h * 0.5;
      }
    }

    const distance = 4.5;
    let offset;
    switch (view) {
      case 'front':
        offset = new THREE.Vector3(0, 0, distance);
        break;
      case 'side':
        offset = new THREE.Vector3(distance, 0, 0);
        break;
      case 'back':
        offset = new THREE.Vector3(0, 0, -distance);
        break;
      case 'top':
        offset = new THREE.Vector3(0.001, distance, 0.001);
        break;
      case 'iso':
      default:
        offset = new THREE.Vector3(distance * 0.8, distance * 0.7, distance * 0.8);
    }

    this.camera.position.copy(target).add(offset);
    this.orbitControls.target.copy(target);
    this.orbitControls.update();
    this.resize();
  }

  addPrimitive(type) {
    if (type === 'character') {
      this.addCharacter();
      return null;
    }
    this.pushUndo();
    const geo = this._createGeometry(type);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x99a0b0, metalness: 0.1, roughness: 0.6,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `${type}_${++_primCounter}`;
    mesh.userData.primType = type;

    if (type === 'plane') {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, 0.01, 0);
    } else {
      geo.computeBoundingBox();
      const h = geo.boundingBox.max.y - geo.boundingBox.min.y;
      mesh.position.set(0, h / 2, 0);
    }

    this.content.add(mesh);
    this.objects.push(mesh);
    this.select(mesh);
    this.saveState();
    return mesh;
  }

  addCharacter(params = null) {
    this.pushUndo();
    const existingCount = this.objects.filter(o => o.userData && o.userData.isCharacter).length;
    const prefix = existingCount > 0 ? `C${existingCount + 1}` : '';
    const char = buildHumanoid(params || DEFAULT_CHARACTER_PARAMS, prefix);
    this.content.add(char);
    this.objects.push(char);
    this._addBoneHelpersFor(char);
    this.select(char);
    this.saveState();
    return char;
  }

  rebuildCharacter(oldChar, newParams) {
    if (!oldChar || !oldChar.userData || !oldChar.userData.isCharacter) return;
    this.pushUndo();
    const name = oldChar.name;
    const pos = oldChar.position.clone();
    const quat = oldChar.quaternion.clone();
    const scale = oldChar.scale.clone();
    const prefix = oldChar.userData.bonePrefix || '';

    this._removeObject(oldChar);

    const char = buildHumanoid(newParams, prefix);
    char.name = name;
    char.position.copy(pos);
    char.quaternion.copy(quat);
    char.scale.copy(scale);

    this.content.add(char);
    this.objects.push(char);
    this._addBoneHelpersFor(char);
    this.select(char);
    this.saveState();
    return char;
  }

  _addBoneHelpersFor(obj) {
    if (obj.isSkinnedMesh && obj.skeleton) {
      for (const bone of obj.skeleton.bones) {
        if (!bone.userData.restPos) {
          bone.userData.restPos = bone.position.clone();
          bone.userData.restQuat = bone.quaternion.clone();
          bone.userData.restScale = bone.scale.clone();
        }
        addBoneHelper(this, bone);
      }
    }
  }

  _createGeometry(type) {
    switch (type) {
      case 'box': return new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
      case 'sphere': return new THREE.SphereGeometry(0.5, 32, 20);
      case 'cylinder': return new THREE.CylinderGeometry(0.5, 0.5, 1, 32, 4);
      case 'cone': return new THREE.ConeGeometry(0.5, 1, 32, 4);
      case 'plane': return new THREE.PlaneGeometry(2, 2, 4, 4);
      case 'torus': return new THREE.TorusGeometry(0.5, 0.2, 24, 48);
      case 'capsule': return new THREE.CapsuleGeometry(0.3, 0.6, 8, 24);
      default: return new THREE.BoxGeometry(1, 1, 1, 4, 4, 4);
    }
  }

  rigSelected(boneCount) {
    if (!this.selected || !this.selected.isMesh || this.selected.isSkinnedMesh) return;
    this.pushUndo();
    rigMesh(this, this.selected, boneCount);
    this.saveState();
  }

  deleteSelected() {
    if (!this.selected) return;
    this.pushUndo();
    const obj = this.selected;

    if (obj.isBone) {
      let root = obj;
      while (root.parent && root.parent.isBone) root = root.parent;
      const owner = root.parent;
      if (owner && owner.isSkinnedMesh) {
        this._removeObject(owner);
      }
      this.saveState();
      return;
    }

    this._removeObject(obj);
    this.saveState();
  }

  _removeObject(obj) {
    const helpersToRemove = [];
    this.helpers.traverse((h) => {
      if (h.userData && (h.userData.isBoneHelper || h.userData.isBoneParentLine) && h.userData.bone) {
        let cur = h.userData.bone;
        let belongs = false;
        while (cur) {
          if (cur === obj) { belongs = true; break; }
          cur = cur.parent;
        }
        if (belongs) helpersToRemove.push(h);
      }
    });
    for (const h of helpersToRemove) {
      if (h.parent) h.parent.remove(h);
    }

    if (obj.parent) obj.parent.remove(obj);
    const idx = this.objects.indexOf(obj);
    if (idx >= 0) this.objects.splice(idx, 1);

    if (this.selected === obj || (this.selected && this.selected.isBone)) {
      this.select(null);
    }
  }

  resetPose() {
    this.content.traverse((o) => {
      if (o.isBone && o.userData && o.userData.restPos) {
        o.position.copy(o.userData.restPos);
        o.quaternion.copy(o.userData.restQuat);
        o.scale.copy(o.userData.restScale);
      }
    });
    this.scene.updateMatrixWorld(true);
  }

  applyMaterialPreset(obj, preset) {
    if (!obj || !obj.material) return;
    this.pushUndo();
    const mat = createMaterialPreset(preset);
    obj.material = mat;
    if (obj.userData && obj.userData.isCharacter && obj.userData.humanoidParams) {
      obj.userData.humanoidParams.preset = preset;
    }
    this.saveState();
  }

  smoothMesh(obj) {
    if (!obj || !obj.geometry) return;
    this.pushUndo();
    if (obj.material) {
      obj.material.flatShading = false;
      obj.material.needsUpdate = true;
    }
    obj.geometry.computeVertexNormals();
    this.saveState();
  }

  serializeObject(obj) {
    const base = {
      name: obj.name,
      position: obj.position.toArray(),
      rotation: [obj.rotation.x, obj.rotation.y, obj.rotation.z],
      scale: obj.scale.toArray(),
    };

    if (obj.userData && obj.userData.isCharacter) {
      return {
        ...base,
        type: 'character',
        params: { ...obj.userData.humanoidParams },
        bonePrefix: obj.userData.bonePrefix || '',
      };
    }

    const color = obj.material && obj.material.color
      ? '#' + obj.material.color.getHexString()
      : '#99a0b0';
    const metalness = obj.material && 'metalness' in obj.material ? obj.material.metalness : 0.1;
    const roughness = obj.material && 'roughness' in obj.material ? obj.material.roughness : 0.6;

    if (obj.isSkinnedMesh && obj.userData && obj.userData.rigBoneCount) {
      return {
        ...base,
        type: 'primitive',
        prim: obj.userData.primType || 'box',
        rigBones: obj.userData.rigBoneCount,
        color, metalness, roughness,
      };
    }

    return {
      ...base,
      type: 'primitive',
      prim: (obj.userData && obj.userData.primType) || 'box',
      color, metalness, roughness,
    };
  }

  serializeScene() {
    return {
      version: 6,
      objects: this.objects.map((o) => this.serializeObject(o)),
    };
  }

  saveState() {
    if (this._restoring) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.serializeScene()));
    } catch (e) {}
  }

  tryLoadSavedScene() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const data = JSON.parse(raw);
      if (!data || !Array.isArray(data.objects) || data.objects.length === 0) return false;
      this._deserializeScene(data);
      return true;
    } catch (e) {
      console.warn('Gespeicherte Szene konnte nicht geladen werden:', e);
      return false;
    }
  }

  _deserializeScene(data) {
    this._restoring = true;
    this.select(null);

    while (this.helpers.children.length > 0) {
      this.helpers.remove(this.helpers.children[0]);
    }
    while (this.content.children.length > 0) {
      this.content.remove(this.content.children[0]);
    }
    this.objects = [];

    for (const item of (data.objects || [])) {
      if (item.type === 'character') {
        const prefix = item.bonePrefix || '';
        const char = buildHumanoid(item.params, prefix);
        if (item.name) char.name = item.name;
        if (item.position) char.position.fromArray(item.position);
        if (item.rotation) char.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
        if (item.scale) char.scale.fromArray(item.scale);
        this.content.add(char);
        this.objects.push(char);
        this._addBoneHelpersFor(char);
      } else if (item.type === 'primitive') {
        const prim = item.prim || 'box';
        const geo = this._createGeometry(prim);
        const mat = new THREE.MeshStandardMaterial({
          color: item.color || 0x99a0b0,
          metalness: item.metalness != null ? item.metalness : 0.1,
          roughness: item.roughness != null ? item.roughness : 0.6,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.name = item.name || `${prim}_${++_primCounter}`;
        mesh.userData.primType = prim;
        if (item.position) mesh.position.fromArray(item.position);
        if (item.rotation) mesh.rotation.set(item.rotation[0], item.rotation[1], item.rotation[2]);
        if (item.scale) mesh.scale.fromArray(item.scale);
        this.content.add(mesh);
        this.objects.push(mesh);

        if (item.rigBones) {
          rigMesh(this, mesh, item.rigBones, false);
        }
      }
    }

    this._restoring = false;
    this.select(null);
    this.saveState();
    if (this.onSceneChanged) this.onSceneChanged();
  }

  pushUndo() {
    if (this._restoring) return;
    if (!this._undoStack) this._undoStack = [];
    try {
      this._undoStack.push(JSON.stringify(this.serializeScene()));
      if (this._undoStack.length > 20) this._undoStack.shift();
    } catch (e) {}
  }

  undo() {
    if (!this._undoStack || this._undoStack.length === 0) return false;
    const raw = this._undoStack.pop();
    try {
      this._deserializeScene(JSON.parse(raw));
      return true;
    } catch (e) {
      console.error('Undo fehlgeschlagen:', e);
      return false;
    }
  }

  _setupResize() {
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);
    window.addEventListener('orientationchange', this._onResize);
    if (typeof ResizeObserver !== 'undefined') {
      this._ro = new ResizeObserver(() => this.resize());
      this._ro.observe(this.viewportEl);
    }
    this.resize();
  }

  resize() {
    const w = Math.max(1, this.viewportEl.clientWidth);
    const h = Math.max(1, this.viewportEl.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _startLoop() {
    const clock = new THREE.Clock();
    const tmpV = new THREE.Vector3();
    const tmpP = new THREE.Vector3();

    const loop = () => {
      const dt = clock.getDelta();
      if (this.mixer) this.mixer.update(dt);
      this.orbitControls.update();
      this.scene.updateMatrixWorld(true);

      this.helpers.traverse((o) => {
        if (o.userData && o.userData.isBoneHelper && o.userData.bone) {
          o.userData.bone.getWorldPosition(tmpV);
          o.position.copy(tmpV);
        } else if (o.userData && o.userData.isBoneParentLine && o.userData.bone) {
          const b = o.userData.bone;
          if (b.parent && b.parent.isBone) {
            b.getWorldPosition(tmpV);
            b.parent.getWorldPosition(tmpP);
            const arr = o.geometry.attributes.position;
            arr.setXYZ(0, tmpV.x, tmpV.y, tmpV.z);
            arr.setXYZ(1, tmpP.x, tmpP.y, tmpP.z);
            arr.needsUpdate = true;
          }
        }
      });

      this.renderer.render(this.scene, this.camera);
      if (this.onFrame) this.onFrame(dt);
      requestAnimationFrame(loop);
    };
    requestAnimatio
