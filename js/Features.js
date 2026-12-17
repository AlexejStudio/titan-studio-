import * as THREE from 'three';

let _boneCounter = 0;

export function rigMesh(studio, mesh, boneCount = 3, autoSelect = true) {
  const geometry = mesh.geometry.clone();
  geometry.computeBoundingBox();
  const bbox = geometry.boundingBox;
  const size = new THREE.Vector3();
  bbox.getSize(size);

  let axisIdx = 1;
  let axis = 'y';
  if (size.x >= size.y && size.x >= size.z) { axisIdx = 0; axis = 'x'; }
  else if (size.z >= size.x && size.z >= size.y) { axisIdx = 2; axis = 'z'; }

  const minV = bbox.min[axis];
  const maxV = bbox.max[axis];
  const length = maxV - minV;
  if (length < 0.0001) return null;

  const bones = [];
  const spacing = length / Math.max(boneCount - 1, 1);
  for (let i = 0; i < boneCount; i++) {
    const bone = new THREE.Bone();
    bone.name = `Bone_${++_boneCounter}`;
    if (i === 0) {
      bone.position[axis] = minV;
      bones.push(bone);
    } else {
      bone.position[axis] = spacing;
      bones[i - 1].add(bone);
      bones.push(bone);
    }
    bone.userData.restPos = bone.position.clone();
    bone.userData.restQuat = bone.quaternion.clone();
    bone.userData.restScale = bone.scale.clone();
  }

  const posAttr = geometry.attributes.position;
  const skinIndexArr = new Uint16Array(posAttr.count * 4);
  const skinWeightArr = new Float32Array(posAttr.count * 4);
  const array = posAttr.array;
  const stride = posAttr.itemSize;

  for (let i = 0; i < posAttr.count; i++) {
    const val = array[i * stride + axisIdx];
    const t = ((val - minV) / length) * (boneCount - 1);
    const clampedT = Math.max(0, Math.min(t, boneCount - 1));
    const bA = Math.min(Math.floor(clampedT), boneCount - 1);
    const bB = Math.min(bA + 1, boneCount - 1);
    const frac = clampedT - bA;

    skinIndexArr[i * 4] = bA;
    skinIndexArr[i * 4 + 1] = bB;
    skinIndexArr[i * 4 + 2] = 0;
    skinIndexArr[i * 4 + 3] = 0;

    if (bA === bB) {
      skinWeightArr[i * 4] = 1;
      skinWeightArr[i * 4 + 1] = 0;
    } else {
      skinWeightArr[i * 4] = 1 - frac;
      skinWeightArr[i * 4 + 1] = frac;
    }
    skinWeightArr[i * 4 + 2] = 0;
    skinWeightArr[i * 4 + 3] = 0;
  }

  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndexArr, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeightArr, 4));

  const skeleton = new THREE.Skeleton(bones);
  const skinnedMesh = new THREE.SkinnedMesh(geometry, mesh.material);
  skinnedMesh.name = mesh.name + '_rigged';
  skinnedMesh.position.copy(mesh.position);
  skinnedMesh.rotation.copy(mesh.rotation);
  skinnedMesh.scale.copy(mesh.scale);
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  skinnedMesh.userData.rigBoneCount = boneCount;
  if (mesh.userData && mesh.userData.primType) {
    skinnedMesh.userData.primType = mesh.userData.primType;
  }

  skinnedMesh.add(bones[0]);
  const parent = mesh.parent;
  if (!parent) return null;
  parent.add(skinnedMesh);
  parent.remove(mesh);

  studio.scene.updateMatrixWorld(true);
  skinnedMesh.bind(skeleton);

  const idx = studio.objects.indexOf(mesh);
  if (idx >= 0) studio.objects[idx] = skinnedMesh;

  for (const bone of bones) {
    addBoneHelper(studio, bone);
  }

  if (autoSelect) studio.select(bones[0]);

  return { skinnedMesh, bones, skeleton };
}

export function addBoneHelper(studio, bone) {
  const geo = new THREE.SphereGeometry(0.055, 10, 8);
  const mat = new THREE.MeshBasicMaterial({
    color: 0x00ff66,
    depthTest: false,
    transparent: true,
    opacity: 0.95,
  });
  const helper = new THREE.Mesh(geo, mat);
  helper.userData.isBoneHelper = true;
  helper.userData.bone = bone;
  helper.renderOrder = 999;
  studio.helpers.add(helper);

  if (bone.parent && bone.parent.isBone) {
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
    const lineMat = new THREE.LineBasicMaterial({
      color: 0x00cc66,
      depthTest: false,
      transparent: true,
      opacity: 0.85,
    });
    const line = new THREE.Line(lineGeo, lineMat);
    line.frustumCulled = false;
    line.renderOrder = 998;
    line.userData.isBoneParentLine = true;
    line.userData.bone = bone;
    studio.helpers.add(line);
  }

  return helper;
}

export class AnimationRecorder {
  constructor(studio) {
    this.studio = studio;
    this.keyframes = [];
    this.currentTime = 0;
    this.duration = 0;
    this.clip = null;
    this._initialTransforms = null;
    this._playing = false;
    this._currentScrubTime = 0;
    this.onTick = null;
  }

  get keyframeCount() {
    if (this.keyframes.length === 0) return 0;
    return new Set(this.keyframes.map(k => k.time)).size;
  }

  _collectAnimatable() {
    const list = [];
    this.studio.content.traverse((obj) => {
      if (obj.userData && obj.userData.isFaceFeature) return;
      if ((obj.isMesh || obj.isBone) && obj.name) list.push(obj);
    });
    return list;
  }

  recordKeyframe() {
    const objects = this._collectAnimatable();
    if (objects.length === 0) return 0;

    if (!this._initialTransforms) {
      this._initialTransforms = new Map();
      for (const obj of objects) {
        this._initialTransforms.set(obj.uuid, {
          position: obj.position.clone(),
          quaternion: obj.quaternion.clone(),
          scale: obj.scale.clone(),
        });
      }
    }

    for (const obj of objects) {
      this.keyframes.push({
        time: this.currentTime,
        name: obj.name,
        position: obj.position.toArray(),
        quaternion: obj.quaternion.toArray(),
        scale: obj.scale.toArray(),
      });
    }

    this.currentTime += 1.0;
    this.duration = this.currentTime;
    return objects.length;
  }

  buildClip() {
    if (this.keyframes.length === 0) return null;

    const byName = new Map();
    for (const kf of this.keyframes) {
      if (!byName.has(kf.name)) byName.set(kf.name, []);
      byName.get(kf.name).push(kf);
    }

    const tracks = [];
    for (const [name, kfs] of byName) {
      kfs.sort((a, b) => a.time - b.time);
      const times = [];
      const posValues = [];
      const quatValues = [];
      const scaleValues = [];
      for (const k of kfs) {
        times.push(k.time);
        posValues.push(...k.position);
        quatValues.push(...k.quaternion);
        scaleValues.push(...k.scale);
      }
      tracks.push(new THREE.VectorKeyframeTrack(`${name}.position`, times, posValues));
      tracks.push(new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, quatValues));
      tracks.push(new THREE.VectorKeyframeTrack(`${name}.scale`, times, scaleValues));
    }

    return new THREE.AnimationClip('TITANAnimation', this.duration, tracks);
  }

  play() {
    const clip = this.buildClip();
    if (!clip) return false;

    this.stop(false);
    this.clip = clip;
    this.studio.mixer = new THREE.AnimationMixer(this.studio.scene);
    const action = this.studio.mixer.clipAction(clip);
    action.loop = THREE.LoopRepeat;
    action.play();
    this._playing = true;
    return true;
  }

  stop(resetPose = true) {
    if (this.studio.mixer) {
      this.studio.mixer.stopAllAction();
      this.studio.mixer = null;
    }
    this._playing = false;
    if (resetPose && this._initialTransforms) {
      this.studio.content.traverse((obj) => {
        const t = this._initialTransforms.get(obj.uuid);
        if (t) {
          obj.position.copy(t.position);
          obj.quaternion.copy(t.quaternion);
          obj.scale.copy(t.scale);
        }
      });
    }
    this._currentScrubTime = 0;
  }

  /**
   * Spult die Animation auf eine bestimmte Zeit (in Sekunden) und zeigt die Pose.
   */
  scrubTo(time) {
    const clip = this.buildClip();
    if (!clip) return false;

    this._playing = false;
    if (this.studio.mixer) {
      this.studio.mixer.stopAllAction();
    }
    this.clip = clip;
    this.studio.mixer = new THREE.AnimationMixer(this.studio.scene);
    const action = this.studio.mixer.clipAction(clip);
    action.loop = THREE.LoopOnce;
    action.clampWhenFinished = true;
    action.play();
    action.time = Math.max(0, Math.min(time, this.duration));
    this.studio.mixer.update(0);
    this._currentScrubTime = time;
    return true;
  }

  /**
   * Wird von der Render-Schleife aufgerufen, um den Slider zu aktualisieren.
   */
  getCurrentTime() {
    if (this._playing && this.clip) {
      const t = this.studio.mixer ? this.studio.mixer.time : 0;
      return t % this.duration;
    }
    return this._currentScrubTime;
  }

  clear() {
    this.stop(true);
    this.keyframes = [];
    this.currentTime = 0;
    this.duration = 0;
    this.clip = null;
    this._initialTransforms = null;
    this._currentScrubTime = 0;
  }
}

export async function exportGLB(studio, animations = []) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    studio.transformControls.detach();
    exporter.parse(
      studio.content,
      (result) => resolve(result),
      (error) => reject(error),
      { binary: true, animations: animations.length > 0 ? animations : undefined }
    );
  });
}

export async function exportGLTF(studio, animations = []) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js');
  return new Promise((resolve, reject) => {
    const exporter = new GLTFExporter();
    studio.transformControls.detach();
    exporter.parse(
      studio.content,
      (result) => resolve(result),
      (error) => reject(error),
      { binary: false, animations: animations.length > 0 ? animations : undefined, prettyPrint: false }
    );
  });
}

export async function importGLTF(studio, file) {
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const loader = new GLTFLoader();
      loader.parse(
        e.target.result,
        '',
        (gltf) => {
          try {
            const loadedScene = gltf.scene || (gltf.scenes && gltf.scenes[0]);
            if (!loadedScene) { reject(new Error('Keine Szene in Datei')); return; }

            studio.content.add(loadedScene);

            loadedScene.traverse((obj) => {
              if (obj.isSkinnedMesh) {
                obj.frustumCulled = false;
                studio.objects.push(obj);
                if (obj.skeleton) {
                  for (const bone of obj.skeleton.bones) {
                    if (bone.userData && !bone.userData.restPos) {
                      bone.userData.restPos = bone.position.clone();
                      bone.userData.restQuat = bone.quaternion.clone();
                      bone.userData.restScale = bone.scale.clone();
                    }
                    addBoneHelper(studio, bone);
                  }
                }
              } else if (obj.isMesh && obj.parent === loadedScene) {
                studio.objects.push(obj);
              }
            });

            if (gltf.animations && gltf.animations.length > 0) {
              studio.importedClips = studio.importedClips || [];
              studio.importedClips.push(...gltf.animations);
            }

            resolve(gltf);
          } catch (innerErr) {
            reject(innerErr);
          }
        },
        (error) => reject(error)
      );
    };
    reader.onerror = () => reject(new Error('Datei konnte nicht gelesen werden'));
    reader.readAsArrayBuffer(file);
  });
}

export function downloadBlob(data, filename, mimeType = 'application/octet-stream') {
  const blob = new Blob([data], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }, 100);
                        }
