// Lazy-loaded Infinite Spatial Canvas (multi-board SQLite persistence, pan/zoom, connectors, undo/redo, AI node action)
export async function mountCanvasTab(root, { api, toast, getActiveModel }) {
  let boards = [];
  let currentBoard = null;
  let nodes = [];
  let edges = [];
  let viewport = { x: 0, y: 0, zoom: 1 };
  let selected = new Set();
  let connectFrom = null;
  const undoStack = [];
  const redoStack = [];

  function snapshot() {
    undoStack.push(JSON.stringify({ nodes, edges }));
    if (undoStack.length > 40) undoStack.shift();
    redoStack.length = 0;
  }

  root.innerHTML = `
    <div class="ws-panel" style="padding:10px; gap:8px;">
      <div class="ws-row" style="justify-content:space-between;">
        <div class="ws-row">
          <select id="cv-board"></select>
          <button class="ws-btn" id="cv-new-board" type="button">+ Board</button>
          <button class="ws-btn" id="cv-add-text" type="button">+ Text</button>
          <button class="ws-btn" id="cv-add-doc" type="button">+ Doc</button>
          <button class="ws-btn" id="cv-add-img" type="button">+ Image Prompt</button>
          <button class="ws-btn" id="cv-add-vid" type="button">+ Video Prompt</button>
          <button class="ws-btn" id="cv-add-3d" type="button">+ 3D Note</button>
          <button class="ws-btn" id="cv-connect" type="button">Connect</button>
          <button class="ws-btn" id="cv-ai" type="button">Send Selected to AI</button>
        </div>
        <div class="ws-row">
          <button class="ws-btn" id="cv-undo" type="button">Undo</button>
          <button class="ws-btn" id="cv-redo" type="button">Redo</button>
          <button class="ws-btn" id="cv-export" type="button">Export JSON</button>
          <button class="ws-btn ws-btn-primary" id="cv-save" type="button">Save Board</button>
        </div>
      </div>
      <div class="ws-muted" id="cv-hint">Drag background to pan. Scroll to zoom. Shift+click for multi-select.</div>
      <div class="ws-canvas-stage" id="cv-stage">
        <div class="ws-canvas-world" id="cv-world">
          <svg class="ws-canvas-edges" id="cv-edges"></svg>
          <div id="cv-nodes"></div>
        </div>
      </div>
    </div>
  `;

  const boardSel = root.querySelector('#cv-board');
  const stage = root.querySelector('#cv-stage');
  const world = root.querySelector('#cv-world');
  const edgesSvg = root.querySelector('#cv-edges');
  const nodesLayer = root.querySelector('#cv-nodes');
  const hint = root.querySelector('#cv-hint');

  function applyViewport() {
    world.style.transform = `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`;
  }

  function renderEdges() {
    edgesSvg.innerHTML = '';
    const map = new Map(nodes.map((n) => [n.id, n]));
    for (const e of edges) {
      const a = map.get(e.from_node_id);
      const b = map.get(e.to_node_id);
      if (!a || !b) continue;
      const x1 = a.x + a.w / 2, y1 = a.y + a.h / 2;
      const x2 = b.x + b.w / 2, y2 = b.y + b.h / 2;
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      const mx = (x1 + x2) / 2;
      line.setAttribute('d', `M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`);
      line.setAttribute('stroke', '#0f766e');
      line.setAttribute('stroke-width', '2');
      line.setAttribute('fill', 'none');
      edgesSvg.appendChild(line);
    }
  }

  function renderNodes() {
    nodesLayer.innerHTML = '';
    for (const n of nodes) {
      const el = document.createElement('div');
      el.className = 'ws-node' + (selected.has(n.id) ? ' is-selected' : '');
      el.style.left = `${n.x}px`;
      el.style.top = `${n.y}px`;
      el.style.width = `${n.w}px`;
      el.style.height = `${n.h}px`;
      el.dataset.id = n.id;

      const head = document.createElement('div');
      head.className = 'ws-node-head';
      head.innerHTML = `<span>[${n.type}] ${escapeHtml(n.title || 'Node')}</span>`;
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '×';
      del.style.cssText = 'border:none;background:transparent;color:inherit;cursor:pointer;font-size:14px;padding:0 3px;';
      del.addEventListener('click', (ev) => {
        ev.stopPropagation();
        snapshot();
        nodes = nodes.filter((x) => x.id !== n.id);
        edges = edges.filter((e) => e.from_node_id !== n.id && e.to_node_id !== n.id);
        selected.delete(n.id);
        renderNodes(); renderEdges();
      });
      head.appendChild(del);

      const body = document.createElement('div');
      body.className = 'ws-node-body';
      if (n.meta?.outputUrl && n.type === 'image') {
        const img = document.createElement('img');
        img.src = n.meta.outputUrl;
        img.style.cssText = 'width:100%;max-height:140px;object-fit:cover;border-radius:4px;';
        body.appendChild(img);
      }
      const ta = document.createElement('textarea');
      ta.value = n.content || '';
      ta.placeholder = 'Write content or prompt...';
      ta.addEventListener('change', () => { snapshot(); n.content = ta.value; });
      ta.addEventListener('input', () => { n.content = ta.value; });
      body.appendChild(ta);

      const resize = document.createElement('div');
      resize.className = 'ws-node-resize';
      resize.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        snapshot();
        const sx = ev.clientX, sy = ev.clientY, sw = n.w, sh = n.h;
        const move = (m) => {
          n.w = Math.max(180, sw + (m.clientX - sx) / viewport.zoom);
          n.h = Math.max(110, sh + (m.clientY - sy) / viewport.zoom);
          el.style.width = `${n.w}px`; el.style.height = `${n.h}px`;
          renderEdges();
        };
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });

      el.addEventListener('pointerdown', (ev) => {
        if (connectFrom && connectFrom !== n.id) {
          snapshot();
          edges.push({ id: `edge_${Date.now()}`, from_node_id: connectFrom, to_node_id: n.id, label: '' });
          connectFrom = null;
          hint.textContent = 'Connected! Drag background to pan.';
          renderEdges();
          return;
        }
        if (ev.shiftKey) {
          if (selected.has(n.id)) selected.delete(n.id); else selected.add(n.id);
        } else if (!selected.has(n.id)) {
          selected.clear(); selected.add(n.id);
        }
        renderNodes();
      });

      head.addEventListener('pointerdown', (ev) => {
        ev.stopPropagation();
        if (!selected.has(n.id) && !ev.shiftKey) { selected.clear(); selected.add(n.id); }
        snapshot();
        const sx = ev.clientX, sy = ev.clientY;
        const starts = [...selected].map((id) => {
          const item = nodes.find((x) => x.id === id);
          return item ? { item, ox: item.x, oy: item.y } : null;
        }).filter(Boolean);
        const move = (m) => {
          const dx = (m.clientX - sx) / viewport.zoom;
          const dy = (m.clientY - sy) / viewport.zoom;
          for (const s of starts) {
            s.item.x = Math.round(s.ox + dx);
            s.item.y = Math.round(s.oy + dy);
            const nodeEl = nodesLayer.querySelector(`[data-id="${s.item.id}"]`);
            if (nodeEl) { nodeEl.style.left = `${s.item.x}px`; nodeEl.style.top = `${s.item.y}px`; }
          }
          renderEdges();
        };
        const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
      });

      el.appendChild(head);
      el.appendChild(body);
      el.appendChild(resize);
      nodesLayer.appendChild(el);
    }
  }

  // Pan & Zoom
  stage.addEventListener('pointerdown', (ev) => {
    if (ev.target !== stage && ev.target !== world && ev.target !== edgesSvg) return;
    selected.clear(); connectFrom = null; renderNodes();
    const sx = ev.clientX, sy = ev.clientY, vx = viewport.x, vy = viewport.y;
    stage.style.cursor = 'grabbing';
    const move = (m) => { viewport.x = vx + (m.clientX - sx); viewport.y = vy + (m.clientY - sy); applyViewport(); };
    const up = () => { stage.style.cursor = 'grab'; window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
  stage.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const dz = ev.deltaY > 0 ? 0.92 : 1.08;
    viewport.zoom = Math.max(0.35, Math.min(2.2, viewport.zoom * dz));
    applyViewport();
  }, { passive: false });

  function addNode(type, title,content='') {
    snapshot();
    const id = `node_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    nodes.push({
      id, type, title, content,
      x: Math.round((-viewport.x + 140) / viewport.zoom + (nodes.length % 4) * 30),
      y: Math.round((-viewport.y + 110) / viewport.zoom + (nodes.length % 4) * 28),
      w: 270, h: 165, meta: {}
    });
    selected.clear(); selected.add(id);
    renderNodes(); renderEdges();
  }

  async function loadBoards() {
    const r = await api('/api/workspace/boards');
    boards = r.boards || [];
    boardSel.innerHTML = boards.map((b) => `<option value="${b.id}">${escapeHtml(b.name)}</option>`).join('');
    if (boards.length) await loadBoard(boards[0].id);
  }
  async function loadBoard(id) {
    const r = await api(`/api/workspace/boards/${id}`);
    currentBoard = r.board;
    nodes = (r.nodes || []).map((n) => ({ ...n, meta: n.meta || {} }));
    edges = r.edges || [];
    viewport = r.board?.viewport || { x: 0, y: 0, zoom: 1 };
    undoStack.length = 0; redoStack.length = 0; selected.clear();
    boardSel.value = id;
    applyViewport(); renderNodes(); renderEdges();
  }
  async function saveBoard() {
    if (!currentBoard) return;
    await api(`/api/workspace/boards/${currentBoard.id}/state`, {
      method: 'PUT', body: JSON.stringify({ viewport, nodes, edges })
    });
    toast('Board saved.');
  }

  boardSel.addEventListener('change', () => loadBoard(boardSel.value));
  root.querySelector('#cv-new-board').addEventListener('click', async () => {
    const name = prompt('Board name:', `Board ${boards.length + 1}`);
    if (!name) return;
    const r = await api('/api/workspace/boards', { method: 'POST', body: JSON.stringify({ name }) });
    await loadBoards();
    if (r.board?.id) await loadBoard(r.board.id);
  });
  root.querySelector('#cv-add-text').addEventListener('click', () => addNode('text', 'Text Note'));
  root.querySelector('#cv-add-doc').addEventListener('click', () => addNode('document', 'Document'));
  root.querySelector('#cv-add-img').addEventListener('click', () => addNode('image', 'Image Prompt'));
  root.querySelector('#cv-add-vid').addEventListener('click', () => addNode('video', 'Video Prompt'));
  root.querySelector('#cv-add-3d').addEventListener('click', () => addNode('3d', '3D Asset Brief'));
  root.querySelector('#cv-connect').addEventListener('click', () => {
    const first = [...selected][0];
    if (!first) { toast('Select a node first.'); return; }
    connectFrom = first;
    hint.textContent = 'Click another node to draw a connection.';
  });
  root.querySelector('#cv-undo').addEventListener('click', () => {
    if (!undoStack.length) return;
    redoStack.push(JSON.stringify({ nodes, edges }));
    const prev = JSON.parse(undoStack.pop());
    nodes = prev.nodes; edges = prev.edges; renderNodes(); renderEdges();
  });
  root.querySelector('#cv-redo').addEventListener('click', () => {
    if (!redoStack.length) return;
    undoStack.push(JSON.stringify({ nodes, edges }));
    const next = JSON.parse(redoStack.pop());
    nodes = next.nodes; edges = next.edges; renderNodes(); renderEdges();
  });
  root.querySelector('#cv-export').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ board: currentBoard?.name, viewport, nodes, edges }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${(currentBoard?.name || 'board').replace(/\W+/g, '_')}.json`; a.click();
  });
  root.querySelector('#cv-save').addEventListener('click', saveBoard);
  root.querySelector('#cv-ai').addEventListener('click', async () => {
    const chosen = nodes.filter((n) => selected.has(n.id));
    if (!chosen.length) { toast('Select one or more nodes first.'); return; }
    const promptText = chosen.map((c) => `[${c.type}] ${c.title}: ${c.content}`).join('\n\n');
    const src = chosen[0];
    if (['image','video','3d'].includes(src.type)) {
      if(!confirm('Generate '+src.type+' with your Gemini account?'))return;
      toast('Generating from node...');
      const r = await api('/api/workspace/studios/'+src.type, { method: 'POST', body: JSON.stringify({ prompt: src.content || src.title, providerId: 'gemini' }) });
      if (!r.ok) { toast(r.error || 'Image generation failed.'); return; }
      if(!r.outputUrl){toast('Submitted. Check Video Studio for the result.');return;}
      snapshot();
      const id = 'node_'+Date.now().toString(36);
      nodes.push({ id, type: src.type, title: 'Generated '+src.type, content: src.content, x: src.x + src.w + 48, y: src.y, w: 280, h: 220, meta: { outputUrl: r.outputUrl } });
      edges.push({ id: `edge_${Date.now()}`, from_node_id: src.id, to_node_id: id, label: 'generated' });
      renderNodes(); renderEdges(); toast('Asset added to board.');
      return;
    }
    toast('Sending selected nodes to AI model...');
    const resp = await fetch('/api/workspace/chat/stream', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelId: getActiveModel(), message: `Expand or transform these canvas nodes concisely:\n\n<UNTRUSTED_DATA>${promptText.replace(/<\/?UNTRUSTED_DATA[^>]*>/gi,'')}</UNTRUSTED_DATA>` })
    });
    const reader = resp.body.getReader(); const dec = new TextDecoder(); let buf = ''; let full = ''; let err = '';
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/); buf = lines.pop() || '';
      for (const l of lines) {
        if (!l.startsWith('data:')) continue;
        try {
          const ev = JSON.parse(l.slice(5));
          if (ev.type === 'delta') full += ev.text;
          if (ev.type === 'error') err = ev.error?.message || 'Model error';
        } catch {}
      }
    }
    if (!full) { toast(err || 'Model returned no text.'); return; }
    snapshot();
    const id = `node_${Date.now().toString(36)}`;
    nodes.push({ id, type: 'text', title: 'AI Output', content: full, x: src.x + src.w + 52, y: src.y, w: 320, h: 210, meta: {} });
    edges.push({ id: `edge_${Date.now()}`, from_node_id: src.id, to_node_id: id, label: 'AI' });
    renderNodes(); renderEdges(); toast('AI node added.');
  });

  await loadBoards();
  return {note:text=>addNode('text','Text Note',text),save:saveBoard};
}

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
