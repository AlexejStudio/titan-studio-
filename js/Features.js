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
    this.onTick
