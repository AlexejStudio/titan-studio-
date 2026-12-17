import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

let _charCounter = 0;

export const DEFAULT_CHARACTER_PARAMS = {
  height: 1.8,
  shoulderWidth: 1.0,
  armLength: 1.0,
  legLength: 1.0,
  headSize: 1.0,
  thickness: 1.0,
  preset: 'skin',
};

export function createMaterialPreset(preset, colorOverride = null) {
  switch (preset) {
    case 'skin':
      return new THREE.MeshPhysicalMaterial({
        color: colorOverride != null ? colorOverride : 0xe0ac8b,
        roughness: 0.55,
        metalness: 0.0,
        clearcoat: 0.15,
        clearcoatRoughness: 0.6,
        sheen: 0.35,
        sheenColor: new THREE.Color(0xffaa88),
      });
    case 'cloth':
      return new THREE.MeshStandardMaterial({
        color: colorOverride != null ? colorOverride : 0x444c66,
        roughness: 0.9,
        metalness: 0.0,
      });
    case 'metal':
      return new THREE.MeshStandardMaterial({
        color: colorOverride != null ? colorOverride : 0xd0d5dd,
        roughness: 0.22,
        metalness: 0.95,
        envMapIntensity: 1.3,
      });
    case 'plastic':
      return new THREE.MeshStandardMaterial({
        color: colorOverride != null ? colorOverride : 0x3a8ee6,
        roughness: 0.4,
        metalness: 0.05,
      });
    case 'stone':
      return new THREE.MeshStandardMaterial({
        color: colorOverride != null ? colorOverride : 0x88929c,
        roughness: 0.96,
        metalness: 0.0,
      });
    case 'glass':
      return new THREE.MeshPhysicalMaterial({
        color: colorOverride != null ? colorOverride : 0xffffff,
        roughness: 0.05,
        metalness: 0.0,
        transmission: 0.88,
        thickness: 0.5,
        ior: 1.5,
        transparent: true,
      });
    default:
      return new THREE.MeshStandardMaterial({
        color: colorOverride != null ? colorOverride : 0x99a0b0,
        roughness: 0.6,
        metalness: 0.1,
      });
  }
}

export function buildHumanoid(paramsInput = {}, namePrefix = '') {
  const p = {
    ...DEFAULT_CHARACTER_PARAMS,
    ...paramsInput,
  };

  // Werte begrenzen, damit 0, NaN oder extreme Eingaben keine
  // ungültige Geometrie erzeugen.
  p.height = THREE.MathUtils.clamp(Number(p.height) || 1.8, 1.2, 2.4);
  p.shoulderWidth = THREE.MathUtils.clamp(Number(p.shoulderWidth) || 1, 0.7, 1.5);
  p.armLength = THREE.MathUtils.clamp(Number(p.armLength) || 1, 0.7, 1.5);
  p.legLength = THREE.MathUtils.clamp(Number(p.legLength) || 1, 0.7, 1.5);
  p.headSize = THREE.MathUtils.clamp(Number(p.headSize) || 1, 0.7, 1.5);
  p.thickness = THREE.MathUtils.clamp(Number(p.thickness) || 1, 0.7, 1.5);

  const s = p.height / 1.8;
  const sw = p.shoulderWidth;
  const armL = p.armLength;
  const legL = p.legLength;
  const headS = p.headSize;
  const th = p.thickness;

  const footH = 0.08 * s;
  const upperLegLen = 0.42 * s * legL;
  const lowerLegLen = 0.40 * s * legL;
  const hipY = footH + upperLegLen + lowerLegLen;

  const hipWidth = 0.105 * s * sw;
  const spineY = hipY + 0.17 * s;
  const chestY = spineY + 0.21 * s;
  const neckY = chestY + 0.17 * s;
  const headY = neckY + 0.11 * s * headS;

  const shoulderX = 0.185 * s * sw;
  const shoulderY = chestY + 0.055 * s;
  const upperArmLen = 0.255 * s * armL;
  const lowerArmLen = 0.245 * s * armL;

  const W = {
    Hips: new THREE.Vector3(0, hipY, 0),
    Spine: new THREE.Vector3(0, spineY, 0),
    Chest: new THREE.Vector3(0, chestY, 0),
    Neck: new THREE.Vector3(0, neckY, 0),
    Head: new THREE.Vector3(0, headY, 0),
    L_UpperArm: new THREE.Vector3(shoulderX, shoulderY, 0),
    L_LowerArm: new THREE.Vector3(shoulderX + upperArmLen, shoulderY, 0),
    L_Hand: new THREE.Vector3(shoulderX + upperArmLen + lowerArmLen, shoulderY, 0),
    R_UpperArm: new THREE.Vector3(-shoulderX, shoulderY, 0),
    R_LowerArm: new THREE.Vector3(-shoulderX - upperArmLen, shoulderY, 0),
    R_Hand: new THREE.Vector3(-shoulderX - upperArmLen - lowerArmLen, shoulderY, 0),
    L_UpperLeg: new THREE.Vector3(hipWidth, hipY, 0),
    L_LowerLeg: new THREE.Vector3(hipWidth, hipY - upperLegLen, 0),
    L_Foot: new THREE.Vector3(hipWidth, footH, 0),
    R_UpperLeg: new THREE.Vector3(-hipWidth, hipY, 0),
    R_LowerLeg: new THREE.Vector3(-hipWidth, hipY - upperLegLen, 0),
    R_Foot: new THREE.Vector3(-hipWidth, footH, 0),
  };

  const Tails = {
    Hips: W.Spine,
    Spine: W.Chest,
    Chest: W.Neck,
    Neck: W.Head,
    Head: new THREE.Vector3(0, headY + 0.17 * s * headS, 0),
    L_UpperArm: W.L_LowerArm,
    L_LowerArm: W.L_Hand,
    L_Hand: new THREE.Vector3(W.L_Hand.x + 0.09 * s, W.L_Hand.y, 0),
    R_UpperArm: W.R_LowerArm,
    R_LowerArm: W.R_Hand,
    R_Hand: new THREE.Vector3(W.R_Hand.x - 0.09 * s, W.R_Hand.y, 0),
    L_UpperLeg: W.L_LowerLeg,
    L_LowerLeg: W.L_Foot,
    L_Foot: new THREE.Vector3(W.L_Foot.x, W.L_Foot.y, 0.14 * s),
    R_UpperLeg: W.R_LowerLeg,
    R_LowerLeg: W.R_Foot,
    R_Foot: new THREE.Vector3(W.R.Foot.x, W.R_Foot.y, 0.14 * s),
  };

  const order = [
    ['Hips', null],
    ['Spine', 'Hips'],
    ['Chest', 'Spine'],
    ['Neck', 'Chest'],
    ['Head', 'Neck'],
    ['L_UpperArm', 'Chest'],
    ['L_LowerArm', 'L_UpperArm'],
    ['L_Hand', 'L_LowerArm'],
    ['R_UpperArm', 'Chest'],
    ['R_LowerArm', 'R_UpperArm'],
    ['R_Hand', 'R_LowerArm'],
    ['L_UpperLeg', 'Hips'],
    ['L_LowerLeg', 'L_UpperLeg'],
    ['L_Foot', 'L_LowerLeg'],
    ['R_UpperLeg', 'Hips'],
    ['R_LowerLeg', 'R_UpperLeg'],
    ['R_Foot', 'R_LowerLeg'],
  ];

  const geos = [];

  const addGeo = (
    geo,
    pos,
    rot = { x: 0, y: 0, z: 0 },
    scale = { x: 1, y: 1, z: 1 }
  ) => {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(rot.x, rot.y, rot.z)
    );
    matrix.compose(
      pos,
      quaternion,
      new THREE.Vector3(scale.x, scale.y, scale.z)
    );
    geo.applyMatrix4(matrix);
    geos.push(geo);
  };

  addGeo(
    new THREE.SphereGeometry(1, 20, 14),
    new THREE.Vector3(0, hipY, 0),
    { x: 0, y: 0, z: 0 },
    { x: 0.15 * s * sw * th, y: 0.11 * s, z: 0.105 * s * th }
  );

  addGeo(
    new THREE.CapsuleGeometry(0.105 * s * th, 0.14 * s, 6, 16),
    new THREE.Vector3(0, (hipY + chestY) / 2, 0),
    { x: 0, y: 0, z: 0 },
    { x: sw * 0.92, y: 1, z: 1 }
  );

  addGeo(
    new THREE.SphereGeometry(1, 22, 16),
    new THREE.Vector3(0, chestY + 0.015 * s, 0),
    { x: 0, y: 0, z: 0 },
    { x: 0.185 * s * sw * th, y: 0.145 * s, z: 0.12 * s * th }
  );

  for (const sign of [1, -1]) {
    addGeo(
      new THREE.SphereGeometry(0.068 * s * th, 16, 12),
      new THREE.Vector3(sign * (shoulderX - 0.015 * s), shoulderY, 0)
    );
  }

  addGeo(
    new THREE.CylinderGeometry(0.042 * s * th, 0.052 * s * th, 0.12 * s, 16),
    new THREE.Vector3(0, neckY + 0.02 * s, 0)
  );

  addGeo(
    new THREE.SphereGeometry(0.11 * s * headS, 24, 18),
    new THREE.Vector3(0, headY + 0.105 * s * headS, 0),
    { x: 0, y: 0, z: 0 },
    { x: 0.92, y: 1.12, z: 1.0 }
  );

  for (const sign of [1, -1]) {
    const rotZ = sign > 0 ? -Math.PI / 2 : Math.PI / 2;

    addGeo(
      new THREE.CapsuleGeometry(0.046 * s * th, upperArmLen * 0.82, 8, 16),
      new THREE.Vector3(sign * (shoulderX + upperArmLen / 2), shoulderY, 0),
      { x: 0, y: 0, z: rotZ }
    );

    addGeo(
      new THREE.CapsuleGeometry(0.038 * s * th, lowerArmLen * 0.82, 8, 16),
      new THREE.Vector3(
        sign * (shoulderX + upperArmLen + lowerArmLen / 2),
        shoulderY,
        0
      ),
      { x: 0, y: 0, z: rotZ }
    );

    addGeo(
      new THREE.SphereGeometry(0.052 * s * th, 16, 12),
      new THREE.Vector3(
        sign * (shoulderX + upperArmLen + lowerArmLen + 0.02 * s),
        shoulderY,
        0
      ),
      { x: 0, y: 0, z: 0 },
      { x: 1.15, y: 0.85, z: 0.8 }
    );
  }

  for (const sign of [1, -1]) {
    addGeo(
      new THREE.CapsuleGeometry(0.062 * s * th, upperLegLen * 0.82, 8, 16),
      new THREE.Vector3(sign * hipWidth, hipY - upperLegLen / 2, 0)
    );

    addGeo(
      new THREE.CapsuleGeometry(0.048 * s * th, lowerLegLen * 0.82, 8, 16),
      new THREE.Vector3(
        sign * hipWidth,
        hipY - upperLegLen - lowerLegLen / 2,
        0
      )
    );

    addGeo(
      new THREE.BoxGeometry(0.085 * s * th, 0.065 * s, 0.20 * s),
      new THREE.Vector3(sign * hipWidth, 0.0325 * s, 0.045 * s)
    );
  }

  let merged;
  try {
    merged = mergeGeometries(geos, false);
  } catch (error) {
    throw new Error(
      'Charakter-Geometrie konnte nicht zusammengeführt werden: ' +
      error.message
    );
  }

  if (!merged) {
    throw new Error('Charakter-Geometrie konnte nicht zusammengeführt werden.');
  }

  for (const geometry of geos) geometry.dispose();

  const segments = order.map(([name]) => {
    const start = W[name].clone();
    const end = Tails[name].clone();
    const direction = end.clone().sub(start);
    return {
      start,
      direction,
      directionLengthSquared: Math.max(direction.lengthSq(), 1e-8),
    };
  });

  const positionAttribute = merged.getAttribute('position');
  const vertexCount = positionAttribute.count;
  const skinIndices = new Uint16Array(vertexCount * 4);
  const skinWeights = new Float32Array(vertexCount * 4);
  const epsilon = 0.0005;

  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const px = positionAttribute.getX(vertex);
    const py = positionAttribute.getY(vertex);
    const pz = positionAttribute.getZ(vertex);

    let weight0 = 0;
    let weight1 = 0;
    let weight2 = 0;
    let weight3 = 0;
    let index0 = 0;
    let index1 = 0;
    let index2 = 0;
    let index3 = 0;

    for (let segmentIndex = 0; segmentIndex < segments.length; segmentIndex++) {
      const segment = segments[segmentIndex];
      const relativeX = px - segment.start.x;
      const relativeY = py - segment.start.y;
      const relativeZ = pz - segment.start.z;

      let t =
        (relativeX * segment.direction.x +
          relativeY * segment.direction.y +
          relativeZ * segment.direction.z) /
        segment.directionLengthSquared;

      t = THREE.MathUtils.clamp(t, 0, 1);

      const closestX = segment.start.x + segment.direction.x * t;
      const closestY = segment.start.y + segment.direction.y * t;
      const closestZ = segment.start.z + segment.direction.z * t;

      const dx = px - closestX;
      const dy = py - closestY;
      const dz = pz - closestZ;
      const distanceSquared = dx * dx + dy * dy + dz * dz + epsilon;
      const weight = 1 / (distanceSquared * distanceSquared);

      if (weight > weight0) {
        weight3 = weight2;
        index3 = index2;
        weight2 = weight1;
        index2 = index1;
        weight1 = weight0;
        index1 = index0;
        weight0 = weight;
        index0 = segmentIndex;
      } else if (weight > weight1) {
        weight3 = weight2;
        index3 = index2;
        weight2 = weight1;
        index2 = index1;
        weight1 = weight;
        index1 = segmentIndex;
      } else if (weight > weight2) {
        weight3 = weight2;
        index3 = index2;
        weight2 = weight;
        index2 = segmentIndex;
      } else if (weight > weight3) {
        weight3 = weight;
        index3 = segmentIndex;
      }
    }

    const sum =
      weight0 + weight1 + weight2 + weight3 || 1;
    const offset = vertex * 4;

    skinIndices[offset] = index0;
    skinIndices[offset + 1] = index1;
    skinIndices[offset + 2] = index2;
    skinIndices[offset + 3] = index3;

    skinWeights[offset] = weight0 / sum;
    skinWeights[offset + 1] = weight1 / sum;
    skinWeights[offset + 2] = weight2 / sum;
    skinWeights[offset + 3] = weight3 / sum;
  }

  merged.setAttribute(
    'skinIndex',
    new THREE.BufferAttribute(skinIndices, 4)
  );
  merged.setAttribute(
    'skinWeight',
    new THREE.BufferAttribute(skinWeights, 4)
  );
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  const bones = [];
  const bonesByName = {};

  for (const [name, parentName] of order) {
    const bone = new THREE.Bone();
    bone.name = namePrefix ? `${namePrefix}_${name}` : name;

    if (parentName) {
      bone.position.copy(W[name]).sub(W[parentName]);
      bonesByName[parentName].add(bone);
    } else {
      // Root-Bone muss in einem SkinnedMesh auf der lokalen
      // Ursprungposition bleiben. Die Geometrie enthält bereits
      // absolute lokale Positionen.
      bone.position.set(0, 0, 0);
    }

    bone.userData.restPos = bone.position.clone();
    bone.userData.restQuat = bone.quaternion.clone();
    bone.userData.restScale = bone.scale.clone();

    bonesByName[name] = bone;
    bones.push(bone);
  }

  const material = createMaterialPreset(p.preset);
  const skinnedMesh = new THREE.SkinnedMesh(merged, material);

  skinnedMesh.name = `Character_${++_charCounter}`;
  skinnedMesh.castShadow = true;
  skinnedMesh.receiveShadow = true;
  skinnedMesh.frustumCulled = false;
  skinnedMesh.userData.isCharacter = true;
  skinnedMesh.userData.humanoidParams = { ...p };
  skinnedMesh.userData.bonePrefix = namePrefix;

  skinnedMesh.add(bones[0]);
  skinnedMesh.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(bones);
  skinnedMesh.bind(skeleton);

  return skinnedMesh;
      }
