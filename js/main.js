import { Studio } from './Studio.js?v=6';
import { AnimationRecorder, exportGLB, exportGLTF, importGLTF, downloadBlob } from './Features.js?v=6';
import { DEFAULT_CHARACTER_PARAMS } from './Character.js?v=6';

const $ = (id) => document.getElementById(id);

let studio = null;
let recorder = null;
let _timelineScrubbing = false;

const charSliderDefs = {
  height: { input: 'char-height', label: 'val-height', fixed: 2 },
  shoulderWidth: { input: 'char-shoulder', label: 'val-shoulder', fixed: 2 },
  armLength: { input: 'char-arm', label: 'val-arm', fixed: 2 },
  legLength: { input: 'char-leg', label: 'val-leg', fixed: 2 },
  headSize: { input: 'char-head', label: 'val-head', fixed: 2 },
  thickness: { input: 'char-thick', label: 'val-thick', fixed: 2 },
};

function boot() {
  try {
    studio = new Studio($('viewport'));
    recorder = new AnimationRecorder(studio);

    studio.onSelectionChange = () => {
      refreshAll();
      const mode = studio.transformControls.mode;
      document.querySelectorAll('.seg-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.mode === mode);
      });
    };

    studio.onSceneChanged = () => {
      refreshAll();
    };

    // Timeline-Slider live mit Animation mitlaufen lassen
    studio.onFrame = () => {
      if (_timelineScrubbing) return;
      const t = recorder.getCurrentTime();
      const slider = $('anim-timeline');
      if (slider) {
        slider.value = t;
        $('anim-current').textContent = t.toFixed(2);
      }
    };

    bindUI();
    refreshAll();

    const loaded = studio.tryLoadSavedScene();
    if (loaded) {
      refreshAll();
    } else if (!localStorage.getItem('titan-studio-welcomed-v6')) {
      $('welcome').classList.remove('hidden');
    }
  } catch (err) {
    document.body.innerHTML = '<div style="padding:20px;color:#f66;font-family:monospace">' +
      '<h2>Startfehler</h2><pre>' + (err && err.message ? err.message : err) + '</pre>' +
      '<p style="color:#aaa;margin-top:12px">Tipp: Aktuelles Chrome (≥111) mit WebGL2 erforderlich.</p></div>';
    console.error(err);
  }
}

function switchTab(name) {
  document.querySelectorAll('.tab').forEach(t => {
    t.classList.toggle('active', t.dataset.tab === name);
  });
  document.querySelectorAll('.panel').forEach(p => {
    p.classList.toggle('active', p.dataset.panel === name);
  });
}

function bindUI() {
  document.querySelectorAll('.prim-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.dataset.prim === 'character') {
        studio.addCharacter();
        refreshAll();
        switchTab('character');
      } else {
        studio.addPrimitive(btn.dataset.prim);
      }
    });
  });

  document.querySelectorAll('.seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      studio.setTransformMode(btn.dataset.mode);
    });
  });

  // Kamera-Ansichten
  $('view-select').addEventListener('change', (e) => {
    studio.setCameraView(e.target.value);
  });

  $('btn-rest-pose').addEventListener('click', () => {
    recorder.stop(false);
    studio.resetPose();
    buildInspector();
  });

  $('btn-undo').addEventListener('click', () => {
    if (studio.undo()) {
      recorder.clear();
      refreshAll();
    }
  });

  $('btn-rig').addEventListener('click', () => {
    const obj = studio.selected;
    if (!obj) { alert('Erst ein Mesh auswählen.'); return; }
    if (!obj.isMesh || obj.isSkinnedMesh) { alert('Nur ungeriggte Meshes.'); return; }
    const countStr = prompt('Anzahl Bones (2–6):', '3');
    if (!countStr) return;
    const count = parseInt(countStr, 10);
    if (isNaN(count) || count < 2 || count > 6) { alert('2 bis 6 Bones.'); return; }
    studio.rigSelected(count);
    refreshAll();
  });

  $('btn-delete').addEventListener('click', () => {
    if (!studio.selected) { alert('Nichts ausgewählt.'); return; }
    if (!confirm('Objekt löschen?')) return;
    studio.deleteSelected();
    refreshAll();
  });

  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => switchTab(tab.dataset.tab));
  });

  // Charakter-Regler
  for (const [key, def] of Object.entries(charSliderDefs)) {
    const inp = $(def.input);
    const lab = $(def.label);
    inp.addEventListener('input', () => {
      lab.textContent = parseFloat(inp.value).toFixed(def.fixed);
    });
    inp.addEventListener('change', () => {
      applyCharacterParams();
    });
  }
  $('char-hair').addEventListener('change', () => applyCharacterParams());
  $('char-hair-color').addEventListener('change', () => applyCharacterParams());
  $('char-eye-color').addEventListener('change', () => applyCharacterParams());
  $('char-preset').addEventListener('change', () => applyCharacterParams());
  $('char-apply').addEventListener('click', () => applyCharacterParams());
  $('char-reset').addEventListener('click', () => {
    setCharacterSliders(DEFAULT_CHARACTER_PARAMS);
    applyCharacterParams();
  });

  // Export
  $('btn-export').addEventListener('click', async () => {
    const useGLB = confirm('OK = GLB (binär)\nAbbrechen = GLTF (Text)');
    try {
      const clip = recorder.buildClip();
      const animations = clip ? [clip] : [];
      const stamp = Date.now();
      if (useGLB) {
        const data = await exportGLB(studio, animations);
        downloadBlob(data, `titan-${stamp}.glb`, 'model/gltf-binary');
      } else {
        const data = await exportGLTF(studio, animations);
        downloadBlob(JSON.stringify(data, null, 2), `titan-${stamp}.gltf`, 'model/gltf+json');
      }
    } catch (e) {
      alert('Export-Fehler:\n' + (e && e.message ? e.message : String(e)));
      console.error(e);
    }
  });

  // Import
  $('btn-import').addEventListener('click', () => $('file-input').click());
  $('file-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      await importGLTF(studio, file);
      studio.saveState();
      refreshAll();
    } catch (err) {
      alert('Import-Fehler:\n' + (err && err.message ? err.message : String(err)));
      console.error(err);
    }
    e.target.value = '';
  });

  // Animation
  $('anim-key').addEventListener('click', () => {
    recorder.recordKeyframe();
    refreshAnimInfo();
  });
  $('anim-play').addEventListener('click', () => {
    if (!recorder.play()) alert('Keine Keyframes vorhanden.');
  });
  $('anim-stop').addEventListener('click', () => {
    recorder.stop();
    buildInspector();
    refreshAnimInfo();
  });
  $('anim-clear').addEventListener('click', () => {
    if (!confirm('Alle Keyframes löschen?')) return;
    recorder.clear();
    refreshAnimInfo();
  });

  // Timeline-Slider
  const timeline = $('anim-timeline');
  timeline.addEventListener('input', () => {
    _timelineScrubbing = true;
    const t = parseFloat(timeline.value);
    $('anim-current').textContent = t.toFixed(2);
    recorder.scrubTo(t);
  });
  timeline.addEventListener('change', () => {
    _timelineScrubbing = false;
  });
  timeline.addEventListener('pointerup', () => {
    _timelineScrubbing = false;
  });

  $('welcome-close').addEventListener('click', () => {
    $('welcome').classList.add('hidden');
    localStorage.setItem('titan-studio-welcomed-v6', '1');
  });
}

function getActiveCharacter() {
  if (studio.selected && studio.selected.userData && studio.selected.userData.isCharacter) {
    return studio.selected;
  }
  if (studio.selected && studio.selected.isBone) {
    let cur = studio.selected;
    while (cur) {
      if (cur.userData && cur.userData.isCharacter) return cur;
      cur = cur.parent;
    }
  }
  return studio.objects.find(o => o.userData && o.userData.isCharacter) || null;
}

function setCharacterSliders(params) {
  for (const [key, def] of Object.entries(charSliderDefs)) {
    const val = params[key] != null ? params[key] : DEFAULT_CHARACTER_PARAMS[key];
    const inp = $(def.input);
    const lab = $(def.label);
    inp.value = val;
    lab.textContent = parseFloat(val).toFixed(def.fixed);
  }
  $('char-hair').value = params.hair || 'short';
  $('char-hair-color').value = params.hairColor || '#3a2818';
  $('char-eye-color').value = params.eyeColor || '#1a1a1a';
  $('char-preset').value = params.preset || 'skin';
}

function applyCharacterParams() {
  const char = getActiveCharacter();
  if (!char) return;
  const params = {
    height: parseFloat($('char-height').value),
    shoulderWidth: parseFloat($('char-shoulder').value),
    armLength: parseFloat($('char-arm').value),
    legLength: parseFloat($('char-leg').value),
    headSize: parseFloat($('char-head').value),
    thickness: parseFloat($('char-thick').value),
    preset: $('char-preset').value,
    hair: $('char-hair').value,
    hairColor: $('char-hair-color').value,
    eyeColor: $('char-eye-color').value,
  };
  studio.rebuildCharacter(char, params);
  refreshAll();
}

function refreshCharacterPanel() {
  const char = getActiveCharacter();
  if (!char) {
    $('char-empty').classList.remove('hidden');
    $('char-controls').classList.add('hidden');
    return;
  }
  $('char-empty').classList.add('hidden');
  $('char-controls').classList.remove('hidden');
  setCharacterSliders(char.userData.humanoidParams || DEFAULT_CHARACTER_PARAMS);
}

function refreshObjectList() {
  const list = $('object-list');
  list.innerHTML = '';
  if (studio.objects.length === 0) {
    list.innerHTML = '<li class="muted">Noch keine Objekte.</li>';
    return;
  }

  const addItem = (obj, isBone) => {
    const li = document.createElement('li');
    const tag = document.createElement('span');
    tag.className = 'obj-tag ' + (isBone ? 'bone' : 'mesh');
    let tagText = 'MESH';
    if (isBone) tagText = 'BONE';
    else if (obj.isSkinnedMesh) tagText = 'SKIN';
    tag.textContent = tagText;

    const name = document.createElement('span');
    name.className = 'obj-name';
    name.textContent = obj.name || '(unbenannt)';

    li.appendChild(tag);
    li.appendChild(name);
    if (studio.selected === obj) li.classList.add('selected');
    li.addEventListener('click', () => studio.select(obj));
    list.appendChild(li);
  };

  for (const obj of studio.objects) {
    addItem(obj, false);
    if (obj.isSkinnedMesh && obj.skeleton) {
      for (const bone of obj.skeleton.bones) {
        addItem(bone, true);
      }
    }
  }
}

function buildInspector() {
  const body = $('inspector-body');
  const obj = studio.selected;
  if (!obj) {
    body.innerHTML = '<p class="muted">Kein Objekt ausgewählt</p>';
    return;
  }
  body.innerHTML = '';

  addField(body, 'Name', () => {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.value = obj.name || '';
    inp.addEventListener('input', () => {
      obj.name = inp.value;
      refreshObjectList();
    });
    inp.addEventListener('change', () => studio.saveState());
    return inp;
  });

  addTriplet(body, 'Position', obj.position);
  addTriplet(body, 'Rotation', obj.rotation);
  addTriplet(body, 'Scale', obj.scale);

  if (!obj.isBone && obj.material) {
    addField(body, 'Material-Preset', () => {
      const sel = document.createElement('select');
      sel.className = 'select-input';
      const presets = [
        ['skin', 'Haut'],
        ['cloth', 'Stoff / Rüstung'],
        ['metal', 'Metall'],
        ['plastic', 'Kunststoff'],
        ['stone', 'Stein'],
        ['glass', 'Glas'],
      ];
      let current = 'cloth';
      if (obj.userData && obj.userData.isCharacter && obj.userData.humanoidParams) {
        current = obj.userData.humanoidParams.preset;
      } else if (obj.material && obj.material.metalness != null && obj.material.metalness > 0.7) {
        current = 'metal';
      } else if (obj.material && obj.material.transmission > 0.5) {
        current = 'glass';
      }
      for (const [val, label] of presets) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = label;
        if (val === current) opt.selected = true;
        sel.appendChild(opt);
      }
      sel.addEventListener('change', () => {
        studio.applyMaterialPreset(obj, sel.value);
        buildInspector();
      });
      return sel;
    });

    if (obj.material.color) {
      addField(body, 'Farbe', () => {
        const inp = document.createElement('input');
        inp.type = 'color';
        inp.value = '#' + obj.material.color.getHexString();
        inp.addEventListener('input', () => obj.material.color.set(inp.value));
        inp.addEventListener('change', () => studio.saveState());
        return inp;
      });
    }
    if ('metalness' in obj.material) {
      addField(body, 'Metallisch', () => {
        const inp = document.createElement('input');
        inp.type = 'range'; inp.min = 0; inp.max = 1; inp.step = 0.01;
        inp.value = obj.material.metalness;
        inp.className = 'slider';
        inp.addEventListener('input', () => obj.material.metalness = parseFloat(inp.value));
        inp.addEventListener('change', () => studio.saveState());
        return inp;
      });
    }
    if ('roughness' in obj.material) {
      addField(body, 'Rauheit', () => {
        const inp = document.createElement('input');
        inp.type = 'range'; inp.min = 0; inp.max = 1; inp.step = 0.01;
        inp.value = obj.material.roughness;
        inp.className = 'slider';
        inp.addEventListener('input', () => obj.material.roughness = parseFloat(inp.value));
        inp.addEventListener('change', () => studio.saveState());
        return inp;
      });
    }

    addField(body, 'Glätten', () => {
      const btn = document.createElement('button');
      btn.className = 'btn';
      btn.textContent = 'Normalen glätten';
      btn.addEventListener('click', () => {
        studio.smoothMesh(obj);
        buildInspector();
      });
      return btn;
    });
  }
}

function addField(parent, label, factory) {
  const f = document.createElement('div');
  f.className = 'field';
  const l = document.createElement('label');
  l.className = 'field-label';
  l.textContent = label;
  f.appendChild(l);
  f.appendChild(factory());
  parent.appendChild(f);
}

function addTriplet(parent, label, vec) {
  const f = document.createElement('div');
  f.className = 'field';
  const l = document.createElement('label');
  l.className = 'field-label';
  l.textContent = label;
  f.appendChild(l);
  const row = document.createElement('div');
  row.className = 'field-row';
  for (const axis of ['x', 'y', 'z']) {
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.step = '0.1';
    inp.value = vec[axis].toFixed(2);
    inp.addEventListener('change', () => {
      vec[axis] = parseFloat(inp.value) || 0;
      studio.saveState();
    });
    row.appendChild(inp);
  }
  f.appendChild(row);
  parent.appendChild(f);
}

function refreshAnimInfo() {
  const timeline = $('anim-timeline');
  timeline.max = Math.max(0, recorder.duration).toString();
  $('anim-total').textContent = recorder.duration.toFixed(2);
  $('anim-info').textContent = `${recorder.keyframeCount} Keyframe(s)`;
}

function refreshAll() {
  refreshObjectList();
  buildInspector();
  refreshCharacterPanel();
  refreshAnimInfo();
}

boot();
