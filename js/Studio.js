import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { rigMesh } from './Features.js';

let _primCounter = 0;

export class Studio {
  constructor(viewportEl) {
    this.viewportEl = viewportEl;

    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    viewportEl.appendChild(this.renderer.domElement);

    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a1a22);
    this.scene.fog = new THREE.Fog(0x1a1a22, 25, 80);

    // Content group (exportable)
    this.content = new THREE.Group();
    this.content.name = 'TITAN_Content';
    this.scene.add(this.content);

    // Helper group (not exported)
    this.helpers = new THREE.Group();
    this.helpers.name = 'TITAN_Helpers';
    this.scene.add(this.helpers);

    this._setupLights();

    // Camera — exakt auf Gittermitte ausgerichtet
    this.camera = new THREE.PerspectiveCamera(50, 1, 0.01, 500);
    this.camera.position.set(4, 3.5, 4);
    this.camera.lookAt(0, 0, 0);

    // Orbit controls — Ziel = Gittermitte (0,0,0)
    this.orbitControls = new OrbitControls(this.camera, this.renderer.domElement);
    this.orbitControls.enableDamping = true;
    this.orbitControls.dampingFactor = 0.1;
    this.orbitControls.minDistance = 0.5;
    this.orbitControls.maxDistance = 50;
    this.orbitControls.target.set(0, 0, 0);
    this.orbitControls.maxPolarAngle = Math.PI * 0.495;
    this.orbitControls.update();

    // Transform gizmo
    this.transformControls = new TransformControls(this.camera, this.renderer.domElement);
    this.transformControls.setSize(0.9);
    this.transformControls.addEventListener('dragging-changed', (e) => {
      this.orbitControls.enabled = !e.value;
    });
    this.helpers.add(this.transformControls);

    // Grid + Axes — Gitter liegt bei y = 0 und ist auf (0,0,0) zentriert
    const grid = new THREE.GridHelper(20, 20, 0x555566, 0x2a2a33);
    grid.position.set(0, 0, 0);
    this.helpers.add(grid);
    const axes = new THREE.AxesHelper(1);
    this.helpers.add(axes);

    // State
    this.objects = [];
    this.selected = null;
    this.importedClips = [];
    this.mixer = null;
    this.onSelectionChange = null;

    // Raycast
    this.raycaster = new THREE.Raycaster();
    this._pointerDownPos = null;

    this._setupPointerEvents();
    this._setupResize();
    this._startLoop();

    // Sicherstellen, dass nach dem ersten Layout (mobile Browser) korrekt geresized wird
    requestAnimationFrame(() => this.resize());
    setTimeout(() => this.resize(), 80);
    setTimeout(() => this.resize(), 300);
  }

  _setupLights() {
    const hemi = new THREE.HemisphereLight(0x8899bb, 0x282820, 0.5);
    this.scene.add(hemi);

    const dir = new THREE.DirectionalLight(0xffffff, 2.0);
    dir.position.set(5, 10, 7);
    dir.castShadow = true;
    dir.shadow.mapSize.set(2048, 2048);
    dir.shadow.camera.left = -10;
    dir.shadow.camera.right = 10;
    dir.shadow.camera.top = 10;
    dir.shadow.camera.bottom = -10;
    dir.shadow.camera.near = 0.5;
    dir.shadow.camera.far = 40;
    dir.shadow.bias = -0.0005;
    this.scene.add(dir);
    this.scene.add(dir.target);

    const point = new THREE.PointLight(0xff9966, 18, 30, 2);
    point.position.set(-3, 2, 2);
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
      if (dist > 6) return; // war ein Drag (Kamera), kein Tap
      this._handleClick(e);
    });
    el.addEventListener('pointercancel', () => { this._pointerDownPos = null; });
  }

  _handleClick(e) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera({ x, y }, this.camera);

    // 1) Bone helpers zuerst
    const boneHelpers = [];
    this.helpers.traverse((o) => {
      if (o.userData && o.userData.isBoneHelper) boneHelpers.push(o);
    });
    let hits = this.raycaster.intersectObjects(boneHelpers, false);
    if (hits.length > 0) {
      this.select(hits[0].object.userData.bone);
      return;
    }

    // 2) Content meshes
    hits = this.raycaster.intersectObjects(this.content.children, true);
    for (const hit of hits) {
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
   * Kamera exakt auf die Gittermitte (0,0,0) zurücksetzen.
   */
  resetCamera() {
    this.camera.position.set(4, 3.5, 4);
    this.orbitControls.target.set(0, 0, 0);
    this.orbitControls.update();
  }

  addPrimitive(type) {
    const geo = this._createGeometry(type);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x99a0b0, metalness: 0.1, roughness: 0.6,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.name = `${type}_${++_primCounter}`;

    // Sauber auf Gitterboden setzen (Mitte x/z = 0)
    if (type === 'plane') {
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(0, 0.01, 0); // minimal über dem Gitter gegen Z-Fighting
    } else {
      geo.computeBoundingBox();
      const h = geo.boundingBox.max.y - geo.boundingBox.min.y;
      mesh.position.set(0, h / 2, 0);
    }

    this.content.add(mesh);
    this.objects.push(mesh);
    this.select(mesh);
    return mesh;
  }

  _createGeometry(type) {
    switch (type) {
      case 'box': return new THREE.BoxGeometry(1, 1, 1);
      case 'sphere': return new THREE.SphereGeometry(0.5, 32, 16);
      case 'cylinder': return new THREE.CylinderGeometry(0.5, 0.5, 1, 32);
      case 'cone': return new THREE.ConeGeometry(0.5, 1, 32);
      case 'plane': return new THREE.PlaneGeometry(2, 2);
      case 'torus': return new THREE.TorusGeometry(0.5, 0.2, 16, 32);
      case 'capsule': return new THREE.CapsuleGeometry(0.3, 0.6, 8, 16);
      default: return new THREE.BoxGeometry(1, 1, 1);
    }
  }

  rigSelected(boneCount) {
    if (!this.selected || !this.selected.isMesh || this.selected.isSkinnedMesh) return;
    rigMesh(this, this.selected, boneCount);
  }

  deleteSelected() {
    if (!this.selected) return;
    const obj = this.selected;

    if (obj.isBone) {
      let root = obj;
      while (root.parent && root.parent.isBone) root = root.parent;
      const owner = root.parent;
      if (owner && owner.isSkinnedMesh) {
        this._removeObject(owner);
      }
      return;
    }

    this._removeObject(obj);
  }

  _removeObject(obj) {
    const helpersToRemove = [];
    this.helpers.traverse((h) => {
      if (h.userData && h.userData.isBoneHelper && h.userData.bone) {
        let cur = h.userData.bone;
        let belongs = false;
        while (cur) {
          if (cur === obj) { belongs = true; break; }
          cur = cur.parent;
        }
        if (belongs) helpersToRemove.push(h);
      }
    });
    for (const h of helpersToRemove) h.parent.remove(h);

    if (obj.parent) obj.parent.remove(obj);
    const idx = this.objects.indexOf(obj);
    if (idx >= 0) this.objects.splice(idx, 1);

    if (this.selected === obj || (this.selected && this.selected.isBone)) {
      this.select(null);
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
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _startLoop() {
    const clock = new THREE.Clock();
    const tmpV = new THREE.Vector3();
    const loop = () => {
      const dt = clock.getDelta();
      if (this.mixer) this.mixer.update(dt);
      this.orbitControls.update();
      this.scene.updateMatrixWorld(true);
      this.helpers.traverse((o) => {
        if (o.userData && o.userData.isBoneHelper && o.userData.bone) {
          o.userData.bone.getWorldPosition(tmpV);
          o.position.copy(tmpV);
        }
      });
      this.renderer.render(this.scene, this.camera);
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
    }
