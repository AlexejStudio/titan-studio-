import { Studio } from './Studio.js';
import { AnimationRecorder, exportGLB, exportGLTF, importGLTF, downloadBlob } from './Features.js';

const $ = (id) => document.getElementById(id);

let studio = null;
let recorder = null;

function boot() {
  try {
    studio = new Studio($('viewport'));
    recorder = new AnimationRecorder(studio);

    // Selection → UI refresh
    studio.onSelectionChange = () => {
      refreshObjectList();
      buildInspector();
      if (studio.selected && studio.selected.isBone) {
        // Auto-switch to rotate mode for bones
        document.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
        document.querySelector('.seg-btn[data-mode="rotate"]').classList.add('active');
      }
    };

    bindUI();
    refreshObjectList();

    // Welcome on first visit
    if (!localStorage.getItem('titan-studio-welcomed')) {
      $('welcome').classList.remove('hidden');
    }
  } catch (err) {
    document.body.innerHTML = '<div style="padding:20px;color:#f66;font-family:monospace">' +
      '<h2>Startfehler</h2><pre>' + (err && err.message ? err.message : err) + '</pre>' +
      '<p style="color:#aaa;margin-top:12px">Tipp: Aktuelles Chrome (≥111) mit WebGL2 erforderlich.</p></div>';
    console.error(err);
  }
}

function bindUI() {
  // Primitives
  document.querySelectorAll('.prim-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      studio.addPrimitive(btn.dataset.prim);
    });
  });

  // Transform mode
  document.querySelectorAll('.seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      studio.setTransformMode(btn.dataset.mode);
    });
  });

  // Rig
  $('btn-rig').addEventListener('click', () => {
    const obj = studio.selected;
    if (!obj) { alert('Erst ein Mesh auswählen.'); return; }
    if (!obj.isMesh || obj.isSkinnedMesh) { alert('Nur ungeriggte Meshes.'); return; }
    const countStr = prompt('Anzahl Bones (2–6):', '3');
    if (!countStr) return;
    const count = parseInt(countStr, 10);
    if (isNaN(count) || count < 2 || count > 6) { alert('2 bis 6 Bones.'); return; }
    studio.rigSelected(count);
  });

  // Delete
  $('btn-delete').addEventListener('click', () => {
    if (!studio.selected) { alert('Nichts ausgewählt.'); return; }
    if (!confirm('Objekt löschen?')) return;
    studio.deleteSelected();
  });

  // Tabs
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      document.querySelector(`.panel[data-panel="${tab.dataset.tab}"]`).classList.add('active');
    });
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
      refreshObjectList();
      buildInspector();
    } catch (err) {
      alert('Import-Fehler:\n' + (err && err.message ? err.message : String(err)));
      console.error(err);
    }
    e.target.value = '';
  });

  // Animation
  $('anim-key').addEventListener('click', () => {
    const n = recorder.recordKeyframe();
    refreshAnimInfo();
  });
  $('anim-play').addEventListener('click', () => {
    if (!recorder.play()) alert('Keine Keyframes vorhanden.');
  });
  $('anim-stop').addEventListener('click', () => {
    recorder.stop();
  });
  $('anim-clear').addEventListener('click', () => {
    if (!confirm('Alle Keyframes löschen?')) return;
    recorder.clear();
    refreshAnimInfo();
  });

  // Welcome
  $('welcome-close').addEventListener('click', () => {
    $('welcome').classList.add('hidden');
    localStorage.setItem('titan-studio-welcomed', '1');
  });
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
    tag.textContent = isBone ? 'BONE' : (obj.isSkinnedMesh ? 'SKIN' : 'MESH');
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

  // Name
  addField(body, 'Name', () => {
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.value = obj.name || '';
    inp.addEventListener('input', () => {
      obj.name = inp.value;
      refreshObjectList();
    });
    return inp;
  });

  addTriplet(body, 'Position', obj.position);
  addTriplet(body, 'Rotation', obj.rotation);
  addTriplet(body, 'Scale', obj.scale);

  // Material
  if (obj.material && obj.material.color) {
    addField(body, 'Farbe', () => {
      const inp = document.createElement('input');
      inp.type = 'color';
      inp.value = '#' + obj.material.color.getHexString();
      inp.addEventListener('input', () => obj.material.color.set(inp.value));
      return inp;
    });
    if ('metalness' in obj.material) {
      addField(body, 'Metallisch', () => {
        const inp = document.createElement('input');
        inp.type = 'range'; inp.min = 0; inp.max = 1; inp.step = 0.01;
        inp.value = obj.material.metalness;
        inp.className = 'slider';
        inp.addEventListener('input', () => obj.material.metalness = parseFloat(inp.value));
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
        return inp;
      });
    }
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
    });
    row.appendChild(inp);
  }
  f.appendChild(row);
  parent.appendChild(f);
}

function refreshAnimInfo() {
  $('anim-info').textContent =
    `${recorder.keyframeCount} Keyframe(s) · ${recorder.duration.toFixed(1)}s`;
}

boot();
