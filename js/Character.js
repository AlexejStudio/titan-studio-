import * as THREE from 'three';

let _charCounter = 0;

export const DEFAULT_CHARACTER_PARAMS = {
  height: 1.8,
  shoulderWidth: 1.0,
  armLength: 1.0,
  legLength: 1.0,
  headSize: 1.0,
  thickness: 1.0,
  preset: 'skin',
  hair: 'short',
  hairColor: '#3a2818',
  eyeColor: '#1a1a1a',
};

export function createMaterialPreset(preset, colorOverride = null) {
  switch (preset) {
    case 'skin':
      return new THREE.MeshPhysicalMaterial({
        color: colorOverride != null ? colorOverride : 0xe0ac8b,
        roughness: 0.55,
        metalness: 0.0,
        clearcoat: 0.12,
        clearcoatRoughness: 0.6,
        sheen: 0.3,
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
  const p = { ...DEFAULT_CHARACTER_PARAMS, ...paramsInput };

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
    Hips: [0, hipY, 0],
    Spine: [0, spineY, 0],
    Chest: [0, chestY, 0],
    Neck: [0, neckY, 0],
    Head: [0, headY, 0],

    L_UpperArm: [shoulderX, shoulderY, 0],
    L_LowerArm: [shoulderX + upperArmLen, shoulderY, 0],
    L_Hand: [shoulderX + upperArmLen + lowerArmLen, shoulderY, 0],

    R_UpperArm: [-shoulderX, shoulderY, 0],
    R_LowerArm: [-shoulderX - upperArmLen, shoulderY, 0],
    R_Hand: [-shoulderX - upperArmLen - lowerArmLen, shoulderY, 0],

    L_UpperLeg: [hipWidth, hipY, 0],
    L_LowerLeg: [hipWidth, hipY - upperLegLen, 0],
    L_Foot: [hipWidth, footH, 0],

    R_UpperLeg: [-hipWidth, hipY, 0],
    R_LowerLeg: [-hipWidth, hipY - upperLegLen, 0],
    R_Foot: [-hipWidth, footH, 0],
  };

  const Tails = {
    Hips: W.Spine,
    Spine: W.Chest,
    Chest: W.Neck,
    Neck: W.Head,
    Head: [0, headY + 0.17 * s * headS, 0],

    L_UpperArm: W.L_LowerArm,
    L_LowerArm: W.L_Hand,
    L_Hand: [W.L_Hand[0] + 0.09 * s, W.L_Hand[1], 0],

    R_UpperArm: W.R_LowerArm,
    R_LowerArm: W.R_Hand,
    R_Hand: [W.R_Hand[0] - 0.09 * s, W.R_Hand[1], 0],

    L_UpperLeg: W.L_LowerLeg,
    L_LowerLeg: W.L_Foot,
    L_Foot: [W.L_Foot[0], W.L_Foot[1], 0.14 * s],

    R_UpperLeg: W.R_LowerLeg,
    R_LowerLeg: W.R_Foot,
    R_Foot: [W.R_Foot[0], W.R_Foot[1], 0.14 * s],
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
  const addGeo = (geo, pos, rot = { x: 0, y: 0, z: 0 }, scale = { x: 1, y: 1, z: 1 }) => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rot.x, rot.y, rot.z));
    const sc = new THREE.Vector3(scale.x, scale.y, scale.z);
    m.compose(pos, q, sc);
    geo.applyMatrix4(m);
    geos.push(geo);
  };

  // Becken
  addGeo(
    new THREE.SphereGeometry(1, 20, 14),
    new THREE.Vector3(0, hipY, 0),
    { x: 0, y: 0, z: 0 },
    { x: 0.15 * s * sw * th, y: 0.11 * s, z: 0.105 * s * th }
  );

  // Bauch
  addGeo(
    new THREE.CapsuleGeometry(0.105 * s * th, 0.14 * s, 6, 16),
    new THREE.Vector3(0, (hipY + chestY) / 2, 0),
    { x: 0, y: 0, z: 0 },
    { x: sw * 0.92, y: 1, z: 1 }
  );

  // Brust
  addGeo(
    new THREE.SphereGeometry(1, 22, 16),
    new THREE.Vector3(0, chestY + 0.015 * s, 0),
    { x: 0, y: 0, z: 0 },
    { x: 0.185 * s * sw * th, y: 0.145 * s, z: 0.12 * s * th }
  );

  // Schultern
  for (const sign of [1, -1]) {
    addGeo(
      new THREE.SphereGeometry(0.068 * s * th, 16, 12),
      new THREE.Vector3(sign * (shoulderX - 0.015 * s), shoulderY, 0)
    );
  }

  // Hals
  addGeo(
    new THREE.CylinderGeometry(0.042 * s * th, 0.052 * s * th, 0.12 * s, 16),
    new THREE.Vector3(0, neckY + 0.02 * s, 0)
  );

  // Kopf
  addGeo(
    new THREE.SphereGeometry(0.11 * s * headS, 24, 18),
    new THREE.Vector3(0, headY + 0.105 * s * headS, 0),
    { x: 0, y: 0, z: 0 },
    { x: 0.92, y: 1.12, z: 1.0 }
  );

  // Arme + Hände
  for (const sign of [1, -1]) {
    const rotZ = sign > 0 ? -Math.PI / 2 : Math.PI / 2;

    addGeo(
      new THREE.CapsuleGeometry(0.046 * s * th, upperArmLen * 0.82, 8, 16),
      new THREE.Vector3(sign * (shoulderX + upperArmLen / 2), shoulderY, 0),
      { x: 0, y: 0, z: rotZ }
    );

    addGeo(
      new THREE.CapsuleGeometry(0.038 * s * th, lowerArmLen * 0.82, 8, 16),
      new THREE.Vector3(sign * (shoulderX + upperArmLen + lowerArmLen / 2), shoulderY, 0),
      { x: 0, y: 0, z: rotZ }
    );

    addGeo(
      new THREE.SphereGeometry(0.052 * s * th, 16, 12),
      new THREE.Vector3(sign * (shoulderX + upperArmLen + lowerArmLen + 0.02 * s), shoulderY, 0),
      { x: 0, y: 0, z: 0 },
      { x: 1.15, y: 0.85, z: 0.8 }
    );
  }

  // Beine + Füße
  for (const sign of [1, -1]) {
    addGeo(
      new THREE.CapsuleGeometry(0.062 * s * th, upperLegLen * 0.82, 8, 16),
      new THREE.Vector3(sign * hipWidth, hipY - upperLegLen / 2, 0)
    );

    addGeo(
      new THREE.CapsuleGeometry(0.048 * s * th, lowerLegLen * 0.82, 8, 16),
      new THREE.Vector3(sign * hipWidth, hipY - upperLegLen - lowerLegLen / 2, 0)
    );

    addGeo(
      new THREE.BoxGeometry(0.085 * s * th, 0.065 * s, 0.20 * s),
      new THREE.Vector3(sign * hipWidth, 0.0325 * s, 0.045 * s)
    );
  }

  const merged = mergeGeometriesSimple(geos);
  for (const g of geos) g.dispose();

  // Automatische Knochengewichte
  const segments = order.map(([name], index) => {
    const a = W[name];
    const b = Tails[name];
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const abz = b[2] - a[2];
    const lenSq = Math.max(abx * abx + aby * aby + abz * abz, 1e-8);
    return { index, a, abx, aby, abz, lenSq };
  });

  const posAttr = merged.getAttribute('position');
  const vCount = posAttr.count;
  const skinIndices = new Uint16Array(vCount * 4);
  const skinWeights = new Float32Array(vCount * 4);
  const eps = 0.0005;

  for (let v = 0; v < vCount; v++) {
    const px = posAttr.getX(v);
    const py = posAttr.getY(v);
    const pz = posAttr.getZ(v);

    let w0 = 0, w1 = 0, w2 = 0, w3 = 0;
    let i0 = 0, i1 = 0, i2 = 0, i3 = 0;

    for (let sIdx = 0; sIdx < segments.length; sIdx++) {
      const seg = segments[sIdx];
      const apx = px - seg.a[0];
      const apy = py - seg.a[1];
      const apz = pz - seg.a[2];

      let t = (apx * seg.abx + apy * seg.aby + apz * seg.abz) / seg.lenSq;
      if (t < 0) t = 0;
      else if (t > 1) t = 1;

      const cx = seg.a[0] + seg.abx * t;
      const cy = seg.a[1] + seg.aby * t;
      const cz = seg.a[2] + seg.abz * t;

      const dx = px - cx;
      const dy = py - cy;
      const dz = pz - cz;
      const d2 = dx * dx + dy * dy + dz * dz + eps;
      const w = 1 / (d2 * d2);

      if (w > w0) {
        w3 = w2; i3 = i2;
        w2 = w1; i2 = i1;
        w1 = w0; i1 = i0;
        w0 = w; i0 = sIdx;
      } else if (w > w1) {
        w3 = w2; i3 = i2;
        w2 = w1; i2 = i1;
        w1 = w; i1 = sIdx;
      } else if (w > w2) {
        w3 = w2; i3 = i2;
        w2 = w; i2 = sIdx;
      } else if (w > w3) {
        w3 = w; i3 = sIdx;
      }
    }

    const sum = (w0 + w1 + w2 + w3) || 1;
    const o = v * 4;
    skinIndices[o] = i0;
    skinIndices[o + 1] = i1;
    skinIndices[o + 2] = i2;
    skinIndices[o + 3] = i3;
    skinWeights[o] = w0 / sum;
    skinWeights[o + 1] = w1 / sum;
    skinWeights[o + 2] = w2 / sum;
    skinWeights[o + 3] = w3 / sum;
  }

  merged.setAttribute('skinIndex', new THREE.BufferAttribute(skinIndices, 4));
  merged.setAttribute('skinWeight', new THREE.BufferAttribute(skinWeights, 4));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();

  // Knochen-Hierarchie
  const bones = [];
  const bonesByName = {};

  for (const [name, parentName] of order) {
    const bone = new THREE.Bone();
    bone.name = namePrefix ? `${namePrefix}_${name}` : name;

    const wp = W[name];
    if (parentName) {
      const pp = W[parentName];
      bone.position.set(wp[0] - pp[0], wp[1] - pp[1], wp[2] - pp[2]);
      bonesByName[parentName].add(bone);
    } else {
      bone.position.set(wp[0], wp[1], wp[2]);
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

  // Gesicht + Haare als Kinder des Kopf-Knochens (folgen der Kopfdrehung)
  const headBone = bonesByName['Head'];
  if (headBone) {
    addFaceAndHair(headBone, p, s, headS);
  }

  return skinnedMesh;
}

function addFaceAndHair(headBone, p, s, headS) {
  const faceGroup = new THREE.Group();
  faceGroup.name = 'Face';

  const baseY = 0.105 * s * headS; // Kopf-Kugel-Mittelpunkt relativ zum Head-Bone

  // --- Augen ---
  const eyeColor = new THREE.Color(p.eyeColor || '#1a1a1a');
  const eyeMat = new THREE.MeshStandardMaterial({
    color: eyeColor,
    roughness: 0.25,
    metalness: 0.0,
  });
  const eyeR = 0.017 * s * headS;
  const eyeGeo = new THREE.SphereGeometry(eyeR, 14, 10);

  for (const sign of [-1, 1]) {
    const eye = new THREE.Mesh(eyeGeo, eyeMat);
    eye.position.set(sign * 0.038 * s * headS, baseY + 0.025 * s * headS, 0.092 * s * headS);
    eye.name = sign < 0 ? 'Eye_R' : 'Eye_L';
    eye.userData.isFaceFeature = true;
    eye.renderOrder = 1;
    faceGroup.add(eye);
  }

  // --- Augenbrauen ---
  const browMat = new THREE.MeshStandardMaterial({ color: 0x2a1a0a, roughness: 0.9 });
  const browGeo = new THREE.BoxGeometry(0.038 * s * headS, 0.006 * s * headS, 0.012 * s * headS);
  for (const sign of [-1, 1]) {
    const brow = new THREE.Mesh(browGeo, browMat);
    brow.position.set(sign * 0.038 * s * headS, baseY + 0.058 * s * headS, 0.092 * s * headS);
    brow.rotation.z = sign * 0.12;
    brow.userData.isFaceFeature = true;
    faceGroup.add(brow);
  }

  // --- Mund ---
  const mouthMat = new THREE.MeshStandardMaterial({ color: 0x8a3a3a, roughness: 0.7 });
  const mouthGeo = new THREE.BoxGeometry(0.045 * s * headS, 0.008 * s * headS, 0.012 * s * headS);
  const mouth = new THREE.Mesh(mouthGeo, mouthMat);
  mouth.position.set(0, baseY - 0.045 * s * headS, 0.098 * s * headS);
  mouth.userData.isFaceFeature = true;
  faceGroup.add(mouth);

  // --- Ohren ---
  const earMat = new THREE.MeshStandardMaterial({ color: 0xe0ac8b, roughness: 0.6 });
  const earGeo = new THREE.SphereGeometry(0.025 * s * headS, 10, 8);
  for (const sign of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, earMat);
    ear.position.set(sign * 0.105 * s * headS, baseY + 0.005 * s * headS, 0);
    ear.scale.set(0.4, 1.0, 0.8);
    ear.userData.isFaceFeature = true;
    faceGroup.add(ear);
  }

  // --- Haare ---
  const hairStyle = p.hair || 'short';
  if (hairStyle !== 'none') {
    const hairColor = new THREE.Color(p.hairColor || '#3a2818');
    const hairMat = new THREE.MeshStandardMaterial({
      color: hairColor,
      roughness: 0.85,
      metalness: 0.0,
    });

    // Haarkappe (obere Halbkugel)
    const capRadius = 0.120 * s * headS;
    const capGeo = new THREE.SphereGeometry(
      capRadius, 24, 14,
      0, Math.PI * 2,        // phi
      0, Math.PI * 0.58      // theta: obere ~58%
    );
    capGeo.scale(0.97, 0.95, 1.05);
    const cap = new THREE.Mesh(capGeo, hairMat);
    cap.position.set(0, baseY + 0.04 * s * headS, -0.01 * s * headS);
    cap.userData.isFaceFeature = true;
    faceGroup.add(cap);

    if (hairStyle === 'long') {
      // Hintere Haare: Kapsel am Hinterkopf bis Nacken
      const backGeo = new THREE.CapsuleGeometry(0.09 * s * headS, 0.15 * s * headS, 6, 14);
      backGeo.scale(1.0, 1.0, 0.55);
      const back = new THREE.Mesh(backGeo, hairMat);
      back.position.set(0, baseY - 0.04 * s * headS, -0.07 * s * headS);
      back.userData.isFaceFeature = true;
      faceGroup.add(back);

      // Seitliche Strähnen
      const sideGeo = new THREE.CapsuleGeometry(0.032 * s * headS, 0.11 * s * headS, 6, 10);
      for (const sign of [-1, 1]) {
        const side = new THREE.Mesh(sideGeo, hairMat);
        side.position.set(sign * 0.105 * s * headS, baseY - 0.03 * s * headS, 0.01 * s * headS);
        side.userData.isFaceFeature = true;
        faceGroup.add(side);
      }
    }
  }

  headBone.add(faceGroup);
}

function mergeGeometriesSimple(geos) {
  let totalVerts = 0;
  let totalIndices = 0;
  for (let g of geos) {
    if (!g.index) g = g.toNonIndexed();
    totalVerts += g.attributes.position.count;
    if (g.index) totalIndices += g.index.count;
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint32Array(totalIndices);

  let vOffset = 0;
  let iOffset = 0;

  for (let g of geos) {
    if (!g.index) g = g.toNonIndexed();
    const pos = g.attributes.position;
    if (!g.attributes.normal) g.computeVertexNormals();
    const norm = g.attributes.normal;
    const idx = g.index;

    for (let i = 0; i < pos.count; i++) {
      positions[(vOffset + i) * 3] = pos.getX(i);
      positions[(vOffset + i) * 3 + 1] = pos.getY(i);
      positions[(vOffset + i) * 3 + 2] = pos.getZ(i);

      normals[(vOffset + i) * 3] = norm.getX(i);
      normals[(vOffset + i) * 3 + 1] = norm.getY(i);
      normals[(vOffset + i) * 3 + 2] = norm.getZ(i);
    }

    for (let i = 0; i < idx.count; i++) {
      indices[iOffset + i] = idx.getX(i) + vOffset;
    }

    vOffset += pos.count;
    iOffset += idx.count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  return merged;
}
