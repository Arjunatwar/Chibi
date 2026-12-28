// Lazy-loaded Three.js 3D Studio (uses Chibi's bundled three.module.min.js — zero CDN dependency!)
export async function mountStudio3D(root, { api, toast }) {
  const THREE = await import('/assets/three.module.min.js');

  root.innerHTML = `
    <div class="ws-split-studio">
      <div class="ws-panel">
        <h2>3D Generation</h2>
        <div class="ws-muted" id="s3d-caps">Checking configured 3D providers...</div>
        <div class="ws-col">
          <label class="ws-muted">Prompt (Text-to-3D)</label>
          <textarea id="s3d-prompt" rows="3" placeholder="e.g. Low-poly ceramic desk lamp with warm brass trim"></textarea>
        </div>
        <div class="ws-row">
          <input type="file" id="s3d-ref" accept="image/jpeg,image/png,image/webp" aria-label="Optional reference image">
                    <button class="ws-btn ws-btn-primary" id="s3d-gen" type="button">Generate 3D</button>
        </div>
        <hr style="border:none;border-top:1px solid var(--border);margin:4px 0;" />
        <h2>Viewport Controls</h2>
        <div class="ws-row">
          <button class="ws-btn" id="s3d-wire" type="button">Wireframe</button>
          <button class="ws-btn" id="s3d-reset" type="button">Reset View</button>
          <button class="ws-btn" id="s3d-export-obj" type="button">Export OBJ</button>
        </div>
        <div class="ws-col">
          <label class="ws-muted">Preview Primitive / Drop Local .OBJ</label>
          <div class="ws-row">
            <select id="s3d-prim">
              <option value="torus">Torus Knot</option>
              <option value="cube">Beveled Box</option>
              <option value="sphere">Icosahedron</option>
            </select>
            <input id="s3d-file" type="file" accept=".obj" style="max-width:170px;" />
          </div>
        </div>
        <div id="s3d-msg" class="ws-muted"></div>
      </div>
      <div class="ws-panel">
        <div class="ws-row" style="justify-content:space-between;">
          <h2>Interactive Three.js Viewport</h2>
          <span class="ws-muted">Drag to orbit, scroll to zoom</span>
        </div>
        <div class="ws-3d-wrap" id="s3d-view"></div>
      </div>
    </div>
  `;

  const wrap = root.querySelector('#s3d-view');
  const msgEl = root.querySelector('#s3d-msg');
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14171c);

  const camera = new THREE.PerspectiveCamera(42, Math.max(1, wrap.clientWidth) / Math.max(1, wrap.clientHeight), 0.1, 100);
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(wrap.clientWidth || 640, wrap.clientHeight || 440);
  wrap.appendChild(renderer.domElement);
  const ro = new ResizeObserver(() => {
    const w = wrap.clientWidth, h = wrap.clientHeight;
    if (w > 40 && h > 40) { camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h); }
  });
  ro.observe(wrap);

  const grid = new THREE.GridHelper(10, 20, 0x2dd4bf, 0x262b33);
  scene.add(grid);
  scene.add(new THREE.AmbientLight(0xffffff, 0.55));
  const key = new THREE.DirectionalLight(0xffffff, 1.35);
  key.position.set(4, 6, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x2dd4bf, 0.65);
  rim.position.set(-4, 3, -3);
  scene.add(rim);

  let wire = false;
  let activeMesh = null;
  function makeMesh(kind = 'torus') {
    if (activeMesh) { scene.remove(activeMesh); activeMesh.geometry?.dispose?.(); }
    let geo;
    if (kind === 'cube') geo = new THREE.BoxGeometry(1.4, 1.4, 1.4);
    else if (kind === 'sphere') geo = new THREE.IcosahedronGeometry(1.0, 2);
    else geo = new THREE.TorusKnotGeometry(0.75, 0.24, 96, 16);
    const mat = new THREE.MeshStandardMaterial({ color: 0x2dd4bf, roughness: 0.34, metalness: 0.25, wireframe: wire });
    activeMesh = new THREE.Mesh(geo, mat);
    activeMesh.position.y = 1.15;
    scene.add(activeMesh);
  }
  makeMesh('torus');

  // Lightweight orbit camera controls (zero external OrbitControls dependency!)
  let yaw = 0.65, pitch = 0.42, radius = 4.6, dragging = false, lx = 0, ly = 0;
  function updateCam() {
    camera.position.set(
      Math.sin(yaw) * Math.cos(pitch) * radius,
      Math.sin(pitch) * radius + 0.9,
      Math.cos(yaw) * Math.cos(pitch) * radius
    );
    camera.lookAt(0, 1.0, 0);
  }
  updateCam();
  renderer.domElement.addEventListener('pointerdown', (e) => { renderer.domElement.setPointerCapture(e.pointerId); dragging = true; lx = e.clientX; ly = e.clientY; });
  renderer.domElement.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    yaw -= (e.clientX - lx) * 0.008;
    pitch = Math.max(-0.4, Math.min(1.4, pitch + (e.clientY - ly) * 0.008));
    lx = e.clientX; ly = e.clientY; updateCam();
  });
  renderer.domElement.addEventListener('pointerup', () => { dragging = false; });
  renderer.domElement.addEventListener('wheel', (e) => {
    e.preventDefault();
    radius = Math.max(1.8, Math.min(12, radius + e.deltaY * 0.003));
    updateCam();
  }, { passive: false });

  // Clean animation loop disposed when tab changes
  let raf = 0;
  function loop() {
    if (!document.body.contains(wrap)) { ro.disconnect(); scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose?.();}); renderer.dispose();renderer.forceContextLoss();return; }
    raf = requestAnimationFrame(loop);
    if (activeMesh && !dragging) activeMesh.rotation.y += 0.005;
    renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(loop);

  root.querySelector('#s3d-prim').addEventListener('change', (e) => makeMesh(e.target.value));
  root.querySelector('#s3d-wire').addEventListener('click', () => {
    wire = !wire;
    if (activeMesh?.material) activeMesh.material.wireframe = wire;
  });
  root.querySelector('#s3d-reset').addEventListener('click', () => { yaw = 0.65; pitch = 0.42; radius = 4.6; updateCam(); });

  // Minimal real OBJ parser for local .obj files
  root.querySelector('#s3d-file').addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    displayObj(await f.text(),f.name);
  });
  function displayObj(text,name) {
    const verts = []; const pos = [];
    for (const line of text.split(/\r?\n/)) {
      const p = line.trim().split(/\s+/);
      if (p[0] === 'v' && p.length >= 4) verts.push([Number(p[1]), Number(p[2]), Number(p[3])]);
      else if (p[0] === 'f' && p.length >= 4) {
        const idx = p.slice(1).map((tok) => parseInt(tok.split('/')[0], 10) - 1);
        for (let i = 1; i < idx.length - 1; i++) {
          for (const k of [idx[0], idx[i], idx[i + 1]]) {
            const v = verts[k]; if (v) pos.push(v[0], v[1], v[2]);
          }
        }
      }
    }
    if (!pos.length) { toast('No geometry found in OBJ file.'); return; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    geo.center(); geo.computeBoundingBox();
    const size=geo.boundingBox.getSize(new THREE.Vector3());
    const scale=1.95/Math.max(.001,size.x,size.y,size.z);
    geo.scale(scale,scale,scale);
    if (activeMesh) { scene.remove(activeMesh); activeMesh.geometry?.dispose?.(); }
    activeMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.45, metalness: 0.15, wireframe: wire }));
    activeMesh.position.y = 1.0;
    scene.add(activeMesh);
    msgEl.textContent = 'Loaded '+name+' ('+Math.round(pos.length/9)+' triangles).';
  }

  // Real OBJ exporter for current viewport mesh
  root.querySelector('#s3d-export-obj').addEventListener('click', () => {
    if (!activeMesh?.geometry) return;
    const g = activeMesh.geometry;
    const pos = g.attributes.position;
    const idx = g.index;
    const lines = ['# Exported from Chibi 3D Studio'];
    for (let i = 0; i < pos.count; i++) {
      lines.push(`v ${pos.getX(i).toFixed(4)} ${pos.getY(i).toFixed(4)} ${pos.getZ(i).toFixed(4)}`);
    }
    if (idx) {
      for (let i = 0; i < idx.count; i += 3) {
        lines.push(`f ${idx.getX(i) + 1} ${idx.getX(i + 1) + 1} ${idx.getX(i + 2) + 1}`);
      }
    } else {
      for (let i = 0; i < pos.count; i += 3) {
        lines.push(`f ${i + 1} ${i + 2} ${i + 3}`);
      }
    }
    const blob = new Blob([lines.join('\n')], { type: 'text/plain' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'chibi-model.obj'; a.click();
    toast('Exported chibi-model.obj');
  });

  // Honest provider capabilities & generation call
  const caps = await api('/api/workspace/studios/capabilities');
  const list = caps['3d'] || [];
  root.querySelector('#s3d-caps').textContent='Gemini creates low-poly OBJ geometry from text or a reference image. '+(list[0]?.configured?'':'Add your Gemini key in Settings.');
  root.querySelector('#s3d-gen').addEventListener('click', async () => {
    const prompt = root.querySelector('#s3d-prompt').value.trim();
    if (!prompt) { toast('Enter a 3D prompt first.'); return; }
    const file=root.querySelector('#s3d-ref').files[0];
    if (file?.size>2600000) return toast('Choose an image under 2.6 MB.');
    const references=file?[{mime_type:file.type,data:await new Promise((resolve,reject)=>{
      const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]); r.onerror=reject;r.readAsDataURL(file);
    })}]:[];
    msgEl.textContent='Generating geometry…';
    const r = await api('/api/workspace/studios/3d', { method:'POST', body:JSON.stringify({prompt,references}) });
    if (r.ok && r.outputUrl) displayObj(await (await fetch(r.outputUrl)).text(),'Gemini OBJ');
    else msgEl.textContent=r.error;
    toast(r.ok?'Mesh ready.':'Generation failed.');
  });
}
