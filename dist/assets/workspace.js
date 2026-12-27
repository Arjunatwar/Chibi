// Chibi AI Workspace — Modular Desktop-First UI (lazy-loads Canvas & Three.js 3D Studio)
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const contentEl = $('#ws-content');
const titleEl = $('#ws-page-title');
const globalModelSel = $('#ws-global-model');
const shareBadge = $('#ws-share-indicator');
const toastEl = $('#ws-toast');

let state = {
  tab: 'chat',
  models: [],
  providers: [],
  routing: {},
  activeModelId: '',
  activeConvId: '',
  voiceSpeed: 1.0,
  voiceName: '',
  streamAbort: null,
  liveScreenTimer: null
};

function toast(msg, ms = 2800) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => toastEl.classList.remove('show'), ms);
}

async function api(url, opts = {}) {
  const resp = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) },
    ...opts
  });
  return resp.json().catch(() => ({ ok: false, error: `HTTP ${resp.status}` }));
}

function syncThemeBtn() {
  const dark = document.documentElement.getAttribute('data-theme') === 'dark';
  $('#ws-theme-btn').textContent = dark ? 'Light' : 'Dark';
}
syncThemeBtn();
$('#ws-theme-btn').addEventListener('click', () => {
  const nextDark = document.documentElement.getAttribute('data-theme') !== 'dark';
  if (nextDark) document.documentElement.setAttribute('data-theme', 'dark');
  else document.documentElement.removeAttribute('data-theme');
  try { localStorage.setItem('chibi_theme', nextDark ? 'dark' : 'light'); } catch {}
  syncThemeBtn();
});

// Resizable sidebar
(() => {
  const sb = $('#ws-sidebar');
  const rz = $('#ws-resizer');
  let down = false;
  rz.addEventListener('pointerdown', () => { down = true; });
  window.addEventListener('pointermove', (e) => {
    if (!down) return;
    sb.style.width = `${Math.max(170, Math.min(340, e.clientX))}px`;
  });
  window.addEventListener('pointerup', () => { down = false; });
})();

// Global Emergency Stop (Esc)
async function triggerEmergencyStop() {
  try { state.streamAbort?.abort(); } catch {}
  if (state.liveScreenTimer) { clearInterval(state.liveScreenTimer); state.liveScreenTimer = null; }
  await api('/api/workspace/desktop/emergency-stop', { method: 'POST', body: JSON.stringify({ reason: 'Emergency stop (Esc)' }) });
  shareBadge.textContent = 'STOPPED';
  shareBadge.dataset.state = 'stop';
  toast('Emergency stop triggered.');
}
$('#ws-stop-btn').addEventListener('click', triggerEmergencyStop);
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') triggerEmergencyStop();
});

async function refreshModels() {
  const [mRes, pRes] = await Promise.all([api('/api/workspace/models'), api('/api/workspace/providers')]);
  state.models = mRes.models || [];
  state.routing = mRes.routing || {};
  state.providers = pRes.providers || [];
  globalModelSel.innerHTML = state.models
    .filter((m) => m.modalities.includes('text'))
    .map((m) => `<option value="${esc(m.id)}">${esc(m.displayName)} (${m.providerId}${m.available ? '' : ' - no key'})</option>`)
    .join('');
  if (!state.activeModelId || !state.models.some((m) => m.id === state.activeModelId)) {
    const avail = state.models.find((m) => m.available && m.modalities.includes('text'));
    state.activeModelId = avail?.id || state.models[0]?.id || '';
  }
  if (state.activeModelId) globalModelSel.value = state.activeModelId;
}
globalModelSel.addEventListener('change', () => { state.activeModelId = globalModelSel.value; });

async function refreshDesktopBadge() {
  const d = await api('/api/workspace/desktop/status');
  if (d.emergencyStopped) { shareBadge.textContent = 'STOPPED'; shareBadge.dataset.state = 'stop'; }
  else if (d.sharingActive && !d.sharingPaused) { shareBadge.textContent = `Screen: On (${d.sentFrames} sent / ${d.skippedFrames} skipped)`; shareBadge.dataset.state = 'on'; }
  else { shareBadge.textContent = 'Screen: Off'; shareBadge.dataset.state = 'off'; }
}

const TITLES = {
  chat: 'Chat', agents: 'Agents & Tasks', computer: 'Computer Control',
  browser: 'Browser Automation', canvas: 'Spatial Canvas', image: 'Image Studio',
  video: 'Video Studio', studio3d: '3D Studio', models: 'Models & Providers', memory: 'Memory, Files & Security'
};

async function openTab(tab) {
  if (state.liveScreenTimer) { clearInterval(state.liveScreenTimer); state.liveScreenTimer = null; }
  state.tab = tab;
  titleEl.textContent = TITLES[tab] || tab;
  document.querySelectorAll('#ws-nav button').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
  contentEl.innerHTML = '<div class="ws-empty">Loading...</div>';
  try {
    if (tab === 'chat') await renderChat();
    else if (tab === 'agents') await renderAgents();
    else if (tab === 'computer') await renderComputer();
    else if (tab === 'browser') await renderBrowser();
    else if (tab === 'canvas') {
      const mod = await import('/assets/ws-canvas.js');
      await mod.mountCanvasTab(contentEl, { api, toast, getActiveModel: () => state.activeModelId });
    } else if (tab === 'image') await renderImageStudio();
    else if (tab === 'video') await renderVideoStudio();
    else if (tab === 'studio3d') {
      const mod = await import('/assets/ws-studio3d.js');
      await mod.mountStudio3D(contentEl, { api, toast });
    } else if (tab === 'models') await renderModels();
    else if (tab === 'memory') await renderMemoryAndFiles();
  } catch (err) {
    contentEl.innerHTML = `<div class="ws-panel"><div class="ws-tag err">Error</div><div class="ws-mono">${esc(err?.message || err)}</div></div>`;
  }
}

document.querySelectorAll('#ws-nav button').forEach((btn) => {
  btn.addEventListener('click', () => openTab(btn.dataset.tab));
});

// ================= TAB 1: CHAT (SSE streaming + fallback trace + Voice PTT/Barge-in) =================
async function renderChat() {
  const convRes = await api('/api/workspace/conversations');
  const convs = convRes.conversations || [];
  if (!state.activeConvId && convs.length) state.activeConvId = convs[0].id;

  contentEl.innerHTML = `
    <div class="ws-chat-wrap">
      <div class="ws-panel" style="min-height:0;">
        <div class="ws-row" style="justify-content:space-between;">
          <h2>Threads</h2>
          <button class="ws-btn ws-btn-primary" id="ch-new" type="button">+ New</button>
        </div>
        <div class="ws-conv-list" id="ch-convs"></div>
        <hr style="border:none;border-top:1px solid var(--border);margin:4px 0;" />
        <h3>Voice Controls</h3>
        <div class="ws-row">
          <button class="ws-btn" id="ch-ptt" type="button">Push to Talk</button>
          <button class="ws-btn ws-btn-danger" id="ch-barge" type="button">Interrupt</button>
        </div>
        <label class="ws-muted">Speech speed: <span id="ch-spd-v">${state.voiceSpeed.toFixed(1)}x</span></label>
        <input id="ch-spd" type="range" min="0.7" max="1.6" step="0.1" value="${state.voiceSpeed}" />
        <label class="ws-row ws-muted"><input type="checkbox" id="ch-tts" /> Speak replies</label>
      </div>
      <div class="ws-panel" style="min-height:0; display:flex; flex-direction:column;">
        <div class="ws-msgs" id="ch-msgs"><div class="ws-empty">Send a message to stream from your selected model with automatic provider fallback.</div></div>
        <div class="ws-row" style="align-items:flex-end;">
          <textarea id="ch-input" rows="2" style="flex:1;" placeholder="Ask anything, attach an image, or speak with Push to Talk..."></textarea>
          <input id="ch-img" type="file" accept="image/*" style="max-width:130px;" title="Attach image for vision model" />
          <button class="ws-btn ws-btn-primary" id="ch-send" type="button">Send</button>
        </div>
        <div class="ws-muted" id="ch-trace"></div>
      </div>
    </div>
  `;

  const convList = $('#ch-convs');
  const msgsEl = $('#ch-msgs');
  const traceEl = $('#ch-trace');

  function paintConvs() {
    convList.innerHTML = convs.map((c) => `<button type="button" class="ws-conv-item ${c.id === state.activeConvId ? 'is-active' : ''}" data-id="${c.id}">${esc(c.title || 'Chat')}</button>`).join('') || '<div class="ws-muted">No threads yet.</div>';
    convList.querySelectorAll('.ws-conv-item').forEach((b) => b.addEventListener('click', () => { state.activeConvId = b.dataset.id; renderChat(); }));
  }
  async function loadMsgs() {
    if (!state.activeConvId) return;
    const r = await api(`/api/workspace/conversations/${state.activeConvId}/messages`);
    const list = r.messages || [];
    if (!list.length) return;
    msgsEl.innerHTML = list.map((m) => `
      <div class="ws-msg ${m.role}">
        ${m.model_id ? `<div class="ws-msg-meta">${esc(m.provider_id)} / ${esc(m.model_id)}</div>` : ''}
        <div>${esc(m.content)}</div>
      </div>
    `).join('');
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }
  paintConvs();
  await loadMsgs();

  $('#ch-new').addEventListener('click', async () => {
    const r = await api('/api/workspace/conversations', { method: 'POST', body: JSON.stringify({ title: 'New Chat', modelId: state.activeModelId }) });
    state.activeConvId = r.conversation?.id || '';
    renderChat();
  });
  $('#ch-spd').addEventListener('input', (e) => { state.voiceSpeed = Number(e.target.value); $('#ch-spd-v').textContent = `${state.voiceSpeed.toFixed(1)}x`; });

  let attachedBase64 = '', attachedMime = 'image/png';
  $('#ch-img').addEventListener('change', async (e) => {
    const f = e.target.files?.[0]; if (!f) { attachedBase64 = ''; return; }
    attachedMime = f.type || 'image/png';
    const arr = new Uint8Array(await f.arrayBuffer());
    let bin = ''; for (const b of arr) bin += String.fromCharCode(b);
    attachedBase64 = btoa(bin);
    toast(`Attached ${f.name}`);
  });

  async function sendMsg(textOverride = '') {
    const text = (textOverride || $('#ch-input').value).trim();
    if (!text) return;
    $('#ch-input').value = '';
    if (msgsEl.querySelector('.ws-empty')) msgsEl.innerHTML = '';
    const userDiv = document.createElement('div'); userDiv.className = 'ws-msg user'; userDiv.textContent = text;
    msgsEl.appendChild(userDiv);
    const botDiv = document.createElement('div'); botDiv.className = 'ws-msg assistant';
    botDiv.innerHTML = '<div class="ws-msg-meta">Streaming...</div><div></div>';
    const bodyDiv = botDiv.querySelectorAll('div')[1];
    const metaDiv = botDiv.querySelector('.ws-msg-meta');
    msgsEl.appendChild(botDiv);
    msgsEl.scrollTop = msgsEl.scrollHeight;

    state.streamAbort = new AbortController();
    let full = '';
    const resp = await fetch('/api/workspace/chat/stream', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      signal: state.streamAbort.signal,
      body: JSON.stringify({ conversationId: state.activeConvId, message: text, modelId: state.activeModelId, imageBase64: attachedBase64, imageMime: attachedMime })
    });
    attachedBase64 = '';
    const reader = resp.body.getReader(); const dec = new TextDecoder(); let buf = '';
    while (true) {
      const { value, done } = await reader.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/); buf = lines.pop() || '';
      for (const l of lines) {
        if (!l.startsWith('data:')) continue;
        try {
          const ev = JSON.parse(l.slice(5));
          if (ev.type === 'meta' && ev.conversationId) state.activeConvId = ev.conversationId;
          if (ev.type === 'delta') { full += ev.text; bodyDiv.textContent = full; metaDiv.textContent = `${ev.providerId} / ${ev.modelId}`; msgsEl.scrollTop = msgsEl.scrollHeight; }
          if (ev.type === 'attempt' && !ev.attempt.ok) { traceEl.textContent = `Fallback: ${ev.attempt.modelId} failed (${ev.attempt.error?.message || 'error'})`; }
          if (ev.type === 'done') {
            traceEl.textContent = (ev.trace || []).map((t) => `${t.modelId}: ${t.ok ? `${t.latencyMs}ms` : t.error?.code}`).join(' -> ');
            if ($('#ch-tts').checked && 'speechSynthesis' in window) {
              window.speechSynthesis.cancel();
              const u = new SpeechSynthesisUtterance(full.slice(0, 600));
              u.rate = state.voiceSpeed;
              window.speechSynthesis.speak(u);
            }
          }
          if (ev.type === 'error') { bodyDiv.textContent = ev.error?.message || 'Request failed'; metaDiv.textContent = 'Error'; }
        } catch {}
      }
    }
  }
  $('#ch-send').addEventListener('click', () => sendMsg());
  $('#ch-input').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMsg(); } });

  // Live voice Push-to-Talk & Barge-in
  $('#ch-barge').addEventListener('click', async () => {
    try { state.streamAbort?.abort(); } catch {}
    try { window.speechSynthesis?.cancel(); } catch {}
    await api('/api/workspace/voice/interrupt', { method: 'POST', body: JSON.stringify({ newInstruction: 'User interrupted via voice button' }) });
    toast('Interrupted active task and speech.');
  });
  $('#ch-ptt').addEventListener('click', () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('Web Speech recognition unavailable in this browser.'); return; }
    const rec = new SR();
    rec.lang = 'en-US';
    rec.interimResults = false;
    toast('Listening... speak now');
    rec.onresult = (ev) => {
      const heard = ev.results?.[0]?.[0]?.transcript || '';
      if (heard) {
        api('/api/workspace/voice/interrupt', { method: 'POST', body: JSON.stringify({ newInstruction: heard }) });
        sendMsg(heard);
      }
    };
    rec.onerror = () => toast('Microphone capture stopped or denied.');
    rec.start();
  });
}

// ================= TAB 2: AGENTS & TASKS =================
async function renderAgents() {
  const [aRes, tRes] = await Promise.all([api('/api/workspace/agents'), api('/api/workspace/tasks')]);
  const agents = aRes.agents || [];
  const tasks = tRes.tasks || [];
  contentEl.innerHTML = `
    <div class="ws-grid-2">
      <div class="ws-panel">
        <h2>New Autonomous Task</h2>
        <textarea id="ag-obj" rows="3" placeholder="e.g. Research five gaming laptops under 80,000 INR, compare specs, and draft a summary table"></textarea>
        <div class="ws-row">
          <button class="ws-btn ws-btn-primary" id="ag-run" type="button">Plan &amp; Run Task</button>
          <button class="ws-btn" id="ag-refresh" type="button">Refresh</button>
        </div>
        <h3>Persistent Tasks (resumable across restarts)</h3>
        <div id="ag-tasks" class="ws-col"></div>
      </div>
      <div class="ws-panel">
        <h2>Specialized Agents (${agents.length})</h2>
        <div class="ws-muted">Each agent runs with its own instructions, tool allowlist, permission boundary, and isolated memory scope.</div>
        <div id="ag-list" class="ws-col"></div>
      </div>
    </div>
  `;
  $('#ag-tasks').innerHTML = tasks.length ? tasks.map((t) => `
    <div class="ws-panel" style="padding:10px; background:var(--surface-alt);">
      <div class="ws-row" style="justify-content:space-between;">
        <strong>${esc(t.title)}</strong>
        <span class="ws-tag ${t.status === 'done' ? 'ok' : t.status === 'failed' ? 'err' : 'warn'}">${esc(t.status)}</span>
      </div>
      <div class="ws-muted">${t.steps.map((s) => `[${s.status}] ${esc(s.title)}`).join(' · ')}</div>
      ${t.error ? `<div class="ws-mono" style="color:var(--danger);">${esc(t.error)}</div>` : ''}
      ${t.summary ? `<details><summary class="ws-muted" style="cursor:pointer;">View output</summary><pre class="ws-mono" style="white-space:pre-wrap;margin-top:6px;">${esc(t.summary.slice(0, 2500))}</pre></details>` : ''}
      <div class="ws-row">
        ${t.status !== 'running' && t.status !== 'done' ? `<button class="ws-btn" data-run="${t.id}">Resume</button>` : ''}
        ${t.status === 'running' ? `<button class="ws-btn ws-btn-danger" data-cancel="${t.id}">Cancel</button>` : ''}
        <button class="ws-btn" data-del="${t.id}">Delete</button>
      </div>
    </div>
  `).join('') : '<div class="ws-empty">No autonomous tasks yet.</div>';

  $('#ag-list').innerHTML = agents.map((a) => `
    <div class="ws-panel" style="padding:10px; background:var(--surface-alt);">
      <div class="ws-row" style="justify-content:space-between;">
        <strong>${esc(a.name)}</strong>
        <span class="ws-tag">${esc(a.role)}</span>
      </div>
      <div class="ws-muted">Tools: ${esc((a.tools || []).join(', ') || 'none')} | Perms: ${esc(Object.entries(a.permissions || {}).filter(([, v]) => v).map(([k]) => k).join(', ') || 'chat only')}</div>
    </div>
  `).join('');

  $('#ag-run').addEventListener('click', async () => {
    const objective = $('#ag-obj').value.trim();
    if (!objective) { toast('Describe the task objective first.'); return; }
    await api('/api/workspace/tasks', { method: 'POST', body: JSON.stringify({ objective, modelId: state.activeModelId, autoRun: true }) });
    toast('Task planned and started.');
    setTimeout(() => { if (state.tab === 'agents') renderAgents(); }, 600);
  });
  $('#ag-refresh').addEventListener('click', renderAgents);
  contentEl.querySelectorAll('[data-run]').forEach((b) => b.addEventListener('click', async () => { await api(`/api/workspace/tasks/${b.dataset.run}/run`, { method: 'POST' }); renderAgents(); }));
  contentEl.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', async () => { await api(`/api/workspace/tasks/${b.dataset.cancel}/cancel`, { method: 'POST' }); renderAgents(); }));
  contentEl.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', async () => { await api(`/api/workspace/tasks/${b.dataset.del}`, { method: 'DELETE' }); renderAgents(); }));
}

// ================= TAB 3: COMPUTER CONTROL & SCREEN INTELLIGENCE =================
async function renderComputer() {
  const [st, mons] = await Promise.all([api('/api/workspace/desktop/status'), api('/api/workspace/desktop/monitors')]);
  await refreshDesktopBadge();
  contentEl.innerHTML = `
    <div class="ws-grid-2">
      <div class="ws-panel">
        <h2>Screen Sharing &amp; Permissions</h2>
        <div class="ws-row">
          <label class="ws-row"><input type="checkbox" id="cp-perm" ${st.screenPermissionGranted ? 'checked' : ''} /> Allow screen capture</label>
          <button class="ws-btn ws-btn-primary" id="cp-cap" type="button">Capture Frame</button>
          <button class="ws-btn" id="cp-live" type="button">Start Adaptive Live</button>
          <button class="ws-btn" id="cp-resume" type="button">Resume</button>
        </div>
        <div class="ws-row">
          <select id="cp-mon">${(mons.monitors || []).map((m, i) => `<option value="${i}">${esc(m.name)} (${m.w}x${m.h})</option>`).join('')}</select>
          <span class="ws-muted" id="cp-stats">Sent: ${st.sentFrames} | Skipped identical: ${st.skippedFrames}</span>
        </div>
        <div id="cp-preview"><div class="ws-empty">Grant screen permission and click Capture Frame.</div></div>
      </div>
      <div class="ws-panel">
        <h2>Real Desktop Control</h2>
        <div class="ws-row">
          <input id="cp-app" placeholder="App name (e.g. Notepad, Chrome)" style="flex:1;" />
          <button class="ws-btn ws-btn-primary" id="cp-launch" type="button">Launch</button>
        </div>
        <div class="ws-row">
          <input id="cp-type" placeholder="Type text into active window..." style="flex:1;" />
          <button class="ws-btn" id="cp-type-btn" type="button">Type</button>
        </div>
        <div class="ws-row">
          <input id="cp-hotkey" placeholder="Hotkey (e.g. Ctrl+L)" style="width:160px;" />
          <button class="ws-btn" id="cp-hotkey-btn" type="button">Send</button>
          <button class="ws-btn" id="cp-hl-btn" type="button">Test Overlay Highlight</button>
        </div>
        <div class="ws-row">
          <button class="ws-btn" id="cp-wins-btn" type="button">List Windows</button>
          <button class="ws-btn" id="cp-org-plan" type="button">Preview Organize Downloads</button>
        </div>
        <div id="cp-out" class="ws-mono" style="white-space:pre-wrap; max-height:220px; overflow:auto; padding:8px; background:var(--surface-alt); border:1px solid var(--border); border-radius:5px;"></div>
      </div>
    </div>
  `;
  const out = $('#cp-out');
  $('#cp-perm').addEventListener('change', async (e) => {
    await api('/api/workspace/desktop/permissions', { method: 'POST', body: JSON.stringify({ screen: e.target.checked, sharingActive: e.target.checked }) });
    refreshDesktopBadge();
  });
  $('#cp-resume').addEventListener('click', async () => { await api('/api/workspace/desktop/resume', { method: 'POST' }); refreshDesktopBadge(); toast('Resumed.'); });
  async function grab(force = false) {
    const r = await api('/api/workspace/desktop/capture', { method: 'POST', body: JSON.stringify({ force }) });
    if (!r.ok) { toast(r.error || 'Capture failed'); return; }
    $('#cp-stats').textContent = `Sent: ${r.sentFrames} | Skipped identical: ${r.skippedFrames}`;
    if (!r.skipped && r.imageBase64) {
      $('#cp-preview').innerHTML = `<img class="ws-preview-img" src="data:${r.mimeType};base64,${r.imageBase64}" alt="Live screen capture" />`;
    }
    refreshDesktopBadge();
  }
  $('#cp-cap').addEventListener('click', () => grab(true));
  $('#cp-live').addEventListener('click', () => {
    if (state.liveScreenTimer) { clearInterval(state.liveScreenTimer); state.liveScreenTimer = null; $('#cp-live').textContent = 'Start Adaptive Live'; return; }
    $('#cp-live').textContent = 'Stop Live';
    state.liveScreenTimer = setInterval(() => grab(false), 2000);
  });
  $('#cp-launch').addEventListener('click', async () => { out.textContent = JSON.stringify(await api('/api/workspace/desktop/action', { method: 'POST', body: JSON.stringify({ action: 'app.launch', args: { name: $('#cp-app').value } }) }), null, 2); });
  $('#cp-type-btn').addEventListener('click', async () => { out.textContent = JSON.stringify(await api('/api/workspace/desktop/action', { method: 'POST', body: JSON.stringify({ action: 'keyboard.type', args: { text: $('#cp-type').value } }) }), null, 2); });
  $('#cp-hotkey-btn').addEventListener('click', async () => { out.textContent = JSON.stringify(await api('/api/workspace/desktop/action', { method: 'POST', body: JSON.stringify({ action: 'keyboard.hotkey', args: { keys: $('#cp-hotkey').value } }) }), null, 2); });
  $('#cp-wins-btn').addEventListener('click', async () => { out.textContent = JSON.stringify(await api('/api/workspace/desktop/windows'), null, 2); });
  $('#cp-hl-btn').addEventListener('click', async () => {
    await api('/api/workspace/overlay/push', { method: 'POST', body: JSON.stringify({ type: 'highlight', x: 260, y: 180, w: 140, h: 44, label: 'Target Button' }) });
    toast('Pushed target highlight to Overlay HUD.');
  });
  $('#cp-org-plan').addEventListener('click', async () => {
    const plan = await api('/api/workspace/files/organize/plan', { method: 'POST', body: '{}' });
    if (!plan.ok) { out.textContent = plan.error; return; }
    out.textContent = `Plan (${plan.count} files):\n` + plan.moves.slice(0, 30).map((m) => `  ${m.file} -> ${m.category}/`).join('\n');
    if (plan.count && confirm(`Move ${plan.count} file(s) in Downloads into typed folders?`)) {
      const done = await api('/api/workspace/files/organize/apply', { method: 'POST', body: JSON.stringify({ confirmed: true }) });
      out.textContent += `\n\nApplied: moved ${done.moved} file(s).`;
    }
  });
}

// ================= TAB 4: BROWSER AUTOMATION =================
async function renderBrowser() {
  const st = await api('/api/workspace/browser/status');
  contentEl.innerHTML = `
    <div class="ws-panel">
      <div class="ws-row" style="justify-content:space-between;">
        <h2>Browser Automation</h2>
        <span class="ws-tag ${st.obscuraAvailable ? 'ok' : 'warn'}">Obscura: ${st.obscuraAvailable ? 'Ready' : 'Fallback fetch'} | Playwright: ${st.playwrightAvailable ? 'Ready' : 'Optional'}</span>
      </div>
      <div class="ws-row">
        <input id="br-url" placeholder="https://example.com" style="flex:1;" value="https://example.com" />
        <button class="ws-btn ws-btn-primary" id="br-go" type="button">Fetch &amp; Extract</button>
      </div>
      <div class="ws-muted">Fetched web content is automatically wrapped in prompt-injection guard tags before reaching any AI agent.</div>
      <pre id="br-out" class="ws-mono" style="white-space:pre-wrap; max-height:420px; overflow:auto; padding:10px; background:var(--surface-alt); border:1px solid var(--border); border-radius:5px;">Enter a URL and click Fetch &amp; Extract.</pre>
    </div>
  `;
  $('#br-go').addEventListener('click', async () => {
    $('#br-out').textContent = 'Loading page...';
    const r = await api('/api/workspace/browser/browse', { method: 'POST', body: JSON.stringify({ url: $('#br-url').value }) });
    $('#br-out').textContent = r.ok ? `Engine: ${r.engine} | Chars: ${r.text.length} | Links: ${r.links.length}\n\n${r.text.slice(0, 6000)}` : `Error: ${r.error}`;
  });
}

// ================= TAB 6: IMAGE STUDIO =================
async function renderImageStudio() {
  const [caps, jobs] = await Promise.all([api('/api/workspace/studios/capabilities'), api('/api/workspace/studios/jobs?kind=image')]);
  contentEl.innerHTML = `
    <div class="ws-grid-2" style="grid-template-columns: 360px 1fr;">
      <div class="ws-panel">
        <h2>Image Generation</h2>
        <select id="im-prov">${(caps.image || []).map((c) => `<option value="${c.provider}">${c.provider} (${c.model})${c.configured ? '' : ' - add key'}</option>`).join('')}</select>
        <textarea id="im-prompt" rows="3" placeholder="Describe the image clearly..."></textarea>
        <input id="im-neg" placeholder="Negative prompt (if supported)" />
        <div class="ws-row">
          <select id="im-ratio"><option value="1:1">1:1</option><option value="16:9">16:9</option><option value="9:16">9:16</option><option value="4:3">4:3</option></select>
          <button class="ws-btn ws-btn-primary" id="im-go" type="button">Generate</button>
        </div>
        <div id="im-msg" class="ws-muted"></div>
      </div>
      <div class="ws-panel">
        <h2>History (${(jobs.jobs || []).length})</h2>
        <div class="ws-grid-2">${(jobs.jobs || []).map((j) => `
          <div class="ws-panel" style="padding:8px; background:var(--surface-alt);">
            ${j.outputUrl ? `<img class="ws-preview-img" src="${esc(j.outputUrl)}" alt="${esc(j.prompt)}" />` : `<div class="ws-tag ${j.status === 'failed' ? 'err' : 'warn'}">${esc(j.status)}</div>`}
            <div class="ws-muted">${esc(j.prompt.slice(0, 90))}</div>
            ${j.error ? `<div class="ws-mono" style="color:var(--danger);">${esc(j.error)}</div>` : ''}
          </div>`).join('') || '<div class="ws-empty">No generated images yet.</div>'}
        </div>
      </div>
    </div>
  `;
  $('#im-go').addEventListener('click', async () => {
    $('#im-msg').textContent = 'Generating...';
    const r = await api('/api/workspace/studios/image', {
      method: 'POST', body: JSON.stringify({ providerId: $('#im-prov').value, prompt: $('#im-prompt').value, negativePrompt: $('#im-neg').value, aspectRatio: $('#im-ratio').value })
    });
    if (r.ok) { toast('Image generated.'); renderImageStudio(); }
    else $('#im-msg').textContent = r.error || 'Generation failed.';
  });
}

// ================= TAB 7: VIDEO STUDIO =================
async function renderVideoStudio() {
  const [caps, jobs] = await Promise.all([api('/api/workspace/studios/capabilities'), api('/api/workspace/studios/jobs?kind=video')]);
  contentEl.innerHTML = `
    <div class="ws-grid-2" style="grid-template-columns: 360px 1fr;">
      <div class="ws-panel">
        <h2>Video Generation</h2>
        <div class="ws-muted">Only real API-supported controls are shown per provider.</div>
        <select id="vd-prov">${(caps.video || []).map((c) => `<option value="${c.provider}">${c.provider} (${c.model})${c.configured ? '' : ' - add key'}</option>`).join('')}</select>
        <textarea id="vd-prompt" rows="3" placeholder="Describe subject, motion, and lighting..."></textarea>
        <input id="vd-cam" placeholder="Camera move (e.g. slow dolly in)" />
        <div class="ws-row">
          <select id="vd-ratio"><option value="16:9">16:9</option><option value="9:16">9:16</option></select>
          <select id="vd-dur"><option value="5">5s</option><option value="6">6s</option><option value="8">8s</option></select>
          <button class="ws-btn ws-btn-primary" id="vd-go" type="button">Submit Job</button>
        </div>
        <div id="vd-msg" class="ws-muted"></div>
      </div>
      <div class="ws-panel">
        <h2>Video Jobs (${(jobs.jobs || []).length})</h2>
        ${(jobs.jobs || []).map((j) => `<div class="ws-panel" style="padding:8px;background:var(--surface-alt);"><div class="ws-row" style="justify-content:space-between;"><strong>${esc(j.modelId)}</strong><span class="ws-tag">${esc(j.status)}</span></div><div class="ws-muted">${esc(j.prompt)}</div>${j.error ? `<div class="ws-mono" style="color:var(--danger);">${esc(j.error)}</div>` : ''}</div>`).join('') || '<div class="ws-empty">No video jobs yet.</div>'}
      </div>
    </div>
  `;
  $('#vd-go').addEventListener('click', async () => {
    const r = await api('/api/workspace/studios/video', { method: 'POST', body: JSON.stringify({ providerId: $('#vd-prov').value, prompt: $('#vd-prompt').value, cameraMove: $('#vd-cam').value, aspectRatio: $('#vd-ratio').value, durationSec: Number($('#vd-dur').value) }) });
    $('#vd-msg').textContent = r.ok ? r.message : r.error;
    if (r.ok) renderVideoStudio();
  });
}

// ================= TAB 9: CENTRALIZED MODELS & PROVIDERS =================
async function renderModels() {
  await refreshModels();
  contentEl.innerHTML = `
    <div class="ws-panel" style="margin-bottom:12px;">
      <div class="ws-row" style="justify-content:space-between;">
        <h2>Providers &amp; Custom OpenAI-Compatible Endpoints</h2>
      </div>
      <table class="ws-table">
        <thead><tr><th>Provider</th><th>Type</th><th>Base URL</th><th>Key</th><th>Actions</th></tr></thead>
        <tbody>${state.providers.map((p) => `
          <tr>
            <td><strong>${esc(p.displayName)}</strong><div class="ws-muted">${esc(p.id)} · ${esc(p.locality)}</div></td>
            <td class="ws-mono">${esc(p.apiType)}</td>
            <td class="ws-mono">${esc(p.baseUrl)}</td>
            <td><span class="ws-tag ${p.hasKey ? 'ok' : 'warn'}">${p.hasKey ? esc(p.keyHint || 'ready') : 'missing'}</span></td>
            <td>
              <div class="ws-row">
                <button class="ws-btn" data-setkey="${p.id}">Set Key</button>
                ${p.apiType === 'openai-compatible' ? `<button class="ws-btn" data-disc="${p.id}">Discover</button>` : ''}
                <button class="ws-btn" data-toggle="${p.id}" data-en="${p.enabled ? 0 : 1}">${p.enabled ? 'Disable' : 'Enable'}</button>
              </div>
            </td>
          </tr>`).join('')}
        </tbody>
      </table>
      <h3>Add Custom Provider (OpenRouter / Groq / DeepSeek / Ollama / Custom Base URL / 3D)</h3>
      <div class="ws-row">
        <input id="mp-name" placeholder="Name (e.g. Groq)" />
        <input id="mp-url" placeholder="https://api.groq.com/openai/v1" style="flex:1;" />
        <input id="mp-key" type="password" placeholder="API Key (optional for local)" />
        <button class="ws-btn ws-btn-primary" id="mp-add" type="button">Add Provider</button>
      </div>
    </div>

    <div class="ws-grid-2">
      <div class="ws-panel">
        <h2>Model Registry (${state.models.length})</h2>
        <table class="ws-table">
          <thead><tr><th>Model</th><th>Modalities</th><th>Context</th><th>Status</th><th></th></tr></thead>
          <tbody>${state.models.map((m) => `
            <tr>
              <td><strong>${esc(m.displayName)}</strong><div class="ws-mono ws-muted">${esc(m.id)}</div></td>
              <td>${esc(m.modalities.join(', '))}</td>
              <td class="ws-mono">${Math.round(m.contextLimit / 1000)}k</td>
              <td><span class="ws-tag ${m.available ? 'ok' : 'warn'}">${m.available ? 'ready' : 'unavailable'}</span></td>
              <td><button class="ws-btn" data-test="${esc(m.id)}">Test</button></td>
            </tr>`).join('')}
          </tbody>
        </table>
      </div>
      <div class="ws-panel">
        <h2>Multi-Model Collaborate</h2>
        <div class="ws-muted">Runs your prompt across multiple available models and synthesizes one answer.</div>
        <textarea id="col-prompt" rows="3" placeholder="Ask a hard architecture or research question..."></textarea>
        <button class="ws-btn ws-btn-primary" id="col-go" type="button">Run Collaboration</button>
        <pre id="col-out" class="ws-mono" style="white-space:pre-wrap;max-height:280px;overflow:auto;"></pre>
      </div>
    </div>
  `;
  contentEl.querySelectorAll('[data-setkey]').forEach((b) => b.addEventListener('click', async () => {
    const key = prompt(`Enter API key for ${b.dataset.setkey}:`);
    if (key === null) return;
    await api(`/api/workspace/providers/${b.dataset.setkey}/key`, { method: 'POST', body: JSON.stringify({ apiKey: key }) });
    toast('API key saved securely.'); renderModels();
  }));
  contentEl.querySelectorAll('[data-disc]').forEach((b) => b.addEventListener('click', async () => {
    const r = await api(`/api/workspace/providers/${b.dataset.disc}/discover`, { method: 'POST' });
    toast(r.ok ? `Discovered ${r.discovered || 0} model(s).` : (r.error || 'Discovery failed')); renderModels();
  }));
  contentEl.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', async () => {
    const p = state.providers.find((x) => x.id === b.dataset.toggle);
    await api('/api/workspace/providers', { method: 'POST', body: JSON.stringify({ ...p, enabled: b.dataset.en === '1' }) });
    renderModels();
  }));
  contentEl.querySelectorAll('[data-test]').forEach((b) => b.addEventListener('click', async () => {
    toast(`Testing ${b.dataset.test}...`);
    const r = await api('/api/workspace/models/test', { method: 'POST', body: JSON.stringify({ modelId: b.dataset.test }) });
    toast(r.ok ? `OK (${r.trace?.[0]?.latencyMs || 0}ms)` : (r.error?.message || 'Test failed'), 4000);
  }));
  $('#mp-add').addEventListener('click', async () => {
    const r = await api('/api/workspace/providers', { method: 'POST', body: JSON.stringify({ displayName: $('#mp-name').value, baseUrl: $('#mp-url').value, apiKey: $('#mp-key').value, apiType: 'openai-compatible' }) });
    if (r.ok) { toast('Provider added.'); renderModels(); } else toast(r.error || 'Failed adding provider');
  });
  $('#col-go').addEventListener('click', async () => {
    $('#col-out').textContent = 'Running across models...';
    const r = await api('/api/workspace/models/collaborate', { method: 'POST', body: JSON.stringify({ prompt: $('#col-prompt').value }) });
    $('#col-out').textContent = r.ok ? r.finalText : (r.error?.message || r.error || 'Failed');
  });
}

// ================= TAB 10: MEMORY FTS5, FILES & AUDIT =================
async function renderMemoryAndFiles() {
  const [memRes, fileRes, audRes] = await Promise.all([api('/api/workspace/memories'), api('/api/workspace/files'), api('/api/workspace/audit?limit=40')]);
  contentEl.innerHTML = `
    <div class="ws-grid-2">
      <div class="ws-panel">
        <h2>Memory (SQLite ${memRes.ftsEnabled ? 'FTS5' : 'LIKE'})</h2>
        <div class="ws-row">
          <input id="mm-q" placeholder="Search memories..." style="flex:1;" />
          <button class="ws-btn" id="mm-search" type="button">Search</button>
        </div>
        <div class="ws-row">
          <input id="mm-text" placeholder="Add new memory..." style="flex:1;" />
          <button class="ws-btn ws-btn-primary" id="mm-add" type="button">Save</button>
        </div>
        <div id="mm-list" class="ws-col" style="max-height:280px;overflow:auto;"></div>
      </div>
      <div class="ws-panel">
        <h2>Sandboxed Files</h2>
        <div class="ws-muted">${esc(fileRes.folder || '')}</div>
        <div style="max-height:260px;overflow:auto;">
          <table class="ws-table"><thead><tr><th>Name</th><th>Size</th></tr></thead><tbody>
          ${(fileRes.entries || []).slice(0, 60).map((e) => `<tr><td>${e.isDir ? '[DIR] ' : ''}${esc(e.name)}</td><td class="ws-mono">${e.isDir ? '-' : `${Math.round(e.size / 1024)} KB`}</td></tr>`).join('')}
          </tbody></table>
        </div>
      </div>
    </div>
    <div class="ws-panel" style="margin-top:12px;">
      <h2>Security Audit Log (redacted)</h2>
      <table class="ws-table"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Outcome</th></tr></thead><tbody>
        ${(audRes.entries || []).map((a) => `<tr><td class="ws-mono">${new Date(a.createdAt).toLocaleTimeString()}</td><td>${esc(a.actor)}</td><td class="ws-mono">${esc(a.action)}</td><td class="ws-mono">${esc(a.target)}</td><td><span class="ws-tag ${a.outcome === 'ok' ? 'ok' : 'err'}">${esc(a.outcome)}</span></td></tr>`).join('') || '<tr><td colspan="5" class="ws-muted">No audit events yet.</td></tr>'}
      </tbody></table>
    </div>
  `;
  function paintMems(list) {
    $('#mm-list').innerHTML = list.map((m) => `
      <div class="ws-row" style="justify-content:space-between;padding:6px 8px;border:1px solid var(--border);border-radius:4px;background:var(--surface-alt);">
        <div style="flex:1;"><span class="ws-tag">${esc(m.scope)}</span> ${esc(m.content)}</div>
        <button class="ws-btn" data-delm="${m.id}">Delete</button>
      </div>`).join('') || '<div class="ws-muted">No matching memories.</div>';
    $('#mm-list').querySelectorAll('[data-delm]').forEach((b) => b.addEventListener('click', async () => { await api(`/api/workspace/memories/${b.dataset.delm}`, { method: 'DELETE' }); renderMemoryAndFiles(); }));
  }
  paintMems(memRes.memories || []);
  $('#mm-search').addEventListener('click', async () => { const r = await api(`/api/workspace/memories?q=${encodeURIComponent($('#mm-q').value)}`); paintMems(r.memories || []); });
  $('#mm-add').addEventListener('click', async () => { if (!$('#mm-text').value.trim()) return; await api('/api/workspace/memories', { method: 'POST', body: JSON.stringify({ content: $('#mm-text').value }) }); renderMemoryAndFiles(); });
}

// Boot
(async function boot() {
  await refreshModels();
  await refreshDesktopBadge();
  await openTab('chat');
})();
