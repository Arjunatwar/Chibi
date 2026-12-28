'use strict';

const DEFAULT_PROVIDERS = [
  {
    id: 'gemini',
    displayName: 'Google Gemini',
    apiType: 'gemini',
    baseUrl: 'https://generativelanguage.googleapis.com',
    secretName: 'provider:gemini',
    locality: 'cloud',
    enabled: true,
    capabilities: ['text', 'vision', 'audio', 'image', 'video']
  }
];
const DEFAULT_MODELS = [
  { id: 'gemini:gemini-3.1-flash-lite', providerId: 'gemini', modelId: 'gemini-3.1-flash-lite', displayName: 'Gemini 3.1 Flash Lite', modalities: ['text', 'vision', 'audio'], contextLimit: 1048576, maxOutput: 8192, tier: 'fast', supportsStreaming: true, supportsTools: true },
  { id: 'gemini:gemini-3.8-flash', providerId: 'gemini', modelId: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', modalities: ['text', 'vision', 'audio'], contextLimit: 1048576, maxOutput: 8192, tier: 'balanced', supportsStreaming: true, supportsTools: true },
  { id: 'gemini:gemini-3.6-flash', providerId: 'gemini', modelId: 'gemini-3.6-flash', displayName: 'Gemini 3.6 Flash', modalities: ['text', 'vision', 'audio'], contextLimit: 1048576, maxOutput: 8192, tier: 'balanced', supportsStreaming: true, supportsTools: true },
];
const ids = DEFAULT_MODELS.map(m => m.id);
const DEFAULT_ROUTING = Object.fromEntries(['chat', 'vision', 'audio', 'coding', 'planning'].map(k => [k, [ids[0], ids.slice(1)]]));
const geminiId = id => /^gemini:gemini-[a-z0-9.-]+$/.test(id);
function locked() { throw new Error('Only Google Gemini is enabled. Manage the Gemini key in Settings.'); }

function normalizeApiError(providerId, modelId, err) {
  const raw = require('./db.cjs').redactSecrets(String(err?.message || err || 'Unknown error'));
  const status = Number(err?.status || err?.statusCode || (raw.match(/\b(401|403|404|408|429|500|502|503|504)\b/) || [])[1] || 0);
  if (status === 401 || /api[_\s-]?key|unauthorized|invalid.*key/i.test(raw)) {
    return { code: 'AUTH_ERROR', status: 401, retryable: false, message: `${providerId} rejected the API key. Update it in Models.` };
  }
  if (status === 403 || /permission|forbidden/i.test(raw)) {
    return { code: 'FORBIDDEN', status: 403, retryable: false, message: `${providerId} denied access to ${modelId}. Check billing or model permissions.` };
  }
  if (status === 404 || /not[_\s-]?found|deprecated|does not exist/i.test(raw)) {
    return { code: 'MODEL_NOT_FOUND', status: 404, retryable: true, message: `Model "${modelId}" was not found on ${providerId} (it may be retired or misnamed).` };
  }
  if (status === 429 || /quota|rate[_\s-]?limit|resource[_\s-]?exhausted/i.test(raw)) {
    return { code: 'RATE_LIMIT', status: 429, retryable: true, message: `${providerId} quota or rate limit reached for ${modelId}. Trying fallback if configured.` };
  }
  if (status === 503 || status === 502 || status === 504 || /overloaded|unavailable|timeout|abort|econnrefused|fetch failed/i.test(raw)) {
    return { code: 'UPSTREAM_UNAVAILABLE', status: status || 503, retryable: true, message: `${providerId} is temporarily unreachable for ${modelId}.` };
  }
  return { code: 'PROVIDER_ERROR', status: status || 500, retryable: true, message: `${providerId}/${modelId}: ${raw.slice(0, 220)}` };
}

function createModelEngine(wsDb, deps) {
  const { db, uid, safeJsonParse, audit } = wsDb;
  const { getGeminiApiKey, GoogleGenAI } = deps;
  function getSecret(name) {
    if (name !== 'provider:gemini') return locked();
    return String(getGeminiApiKey?.() || process.env.GEMINI_API_KEY || '');
  }

  // Idempotent seed of defaults
  function seed() {
    const now = Date.now();
    const insP = db.prepare(`
      INSERT OR IGNORE INTO ws_providers(id, display_name, api_type, base_url, secret_name, locality, enabled, capabilities_json, headers_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?)
    `);
    for (const p of DEFAULT_PROVIDERS) {
      insP.run(p.id, p.displayName, p.apiType, p.baseUrl, p.secretName, p.locality, p.enabled ? 1 : 0, JSON.stringify(p.capabilities), now, now);
    }
    const insM = db.prepare(`
      INSERT OR IGNORE INTO ws_models(id, provider_id, model_id, display_name, modalities_json, context_limit, max_output, tier, supports_streaming, supports_tools, enabled, meta_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, '{}', ?)
    `);
    for (const m of DEFAULT_MODELS) {
      insM.run(m.id, m.providerId, m.modelId, m.displayName, JSON.stringify(m.modalities), m.contextLimit, m.maxOutput, m.tier, m.supportsStreaming ? 1 : 0, m.supportsTools ? 1 : 0, now);
    }
    const insR = db.prepare(`INSERT OR IGNORE INTO ws_routing(task_key, primary_model_id, fallback_json, updated_at) VALUES (?, ?, ?, ?)`);
    for (const [k, [prim, fb]] of Object.entries(DEFAULT_ROUTING)) {
      insR.run(k, prim, JSON.stringify(fb), now);
    }
  }
  seed();
  // Retain older catalog entries on disk without routing work to retired or unlisted IDs.
  db.prepare("UPDATE ws_models SET modalities_json=? WHERE id=?").run(JSON.stringify(DEFAULT_MODELS[0].modalities),ids[0]);
  db.prepare("UPDATE ws_routing SET primary_model_id=? WHERE primary_model_id='gemini:gemini-3.5-flash-lite'").run(ids[0]);

  function rowToModel(r) {
    return {
      id: r.id,
      providerId: r.provider_id,
      modelId: r.model_id,
      displayName: r.display_name,
      modalities: safeJsonParse(r.modalities_json, ['text']),
      contextLimit: Number(r.context_limit || 32768),
      maxOutput: Number(r.max_output || 4096),
      tier: r.tier,
      supportsStreaming: Boolean(r.supports_streaming),
      supportsTools: Boolean(r.supports_tools),
      enabled: Boolean(r.enabled),
      meta: safeJsonParse(r.meta_json, {})
    };
  }

  // Old provider rows stay on disk. Never use a database-supplied endpoint or secret slot.
  function listProviders() {
    return [{ ...DEFAULT_PROVIDERS[0], hasKey: Boolean(getSecret('provider:gemini')) }];
  }
  function getProvider(id) { return id === 'gemini' ? listProviders()[0] : null; }
  const permitted = m => m.modelId !== 'gemini-3.5-flash-lite' && !/transcribe|computer-use|image|omni|embedding|tts|live/.test(m.modelId) && m.providerId === 'gemini' && geminiId(m.id) && m.id === 'gemini:' + m.modelId;
  function listModels(filter = {}) {
    const rows = db.prepare(`SELECT * FROM ws_models ORDER BY provider_id ASC, tier ASC, display_name ASC`).all().map(rowToModel).filter(permitted);
    const provMap = new Map(listProviders().map((p) => [p.id, p]));
    return rows.map((m) => {
      const p = provMap.get(m.providerId);
      return { ...m, providerName: p?.displayName || m.providerId, available: Boolean(p && p.enabled && p.hasKey && m.enabled), locality: p?.locality || 'cloud' };
    }).filter((m) => {
      if (filter.providerId && m.providerId !== filter.providerId) return false;
      if (filter.modality && !m.modalities.includes(filter.modality)) return false;
      if (filter.onlyAvailable && !m.available) return false;
      return true;
    });
  }
  function getModel(id) {
    const r = db.prepare(`SELECT * FROM ws_models WHERE id = ?`).get(id);
    if (!r) return null;
    const m = rowToModel(r);
    if (!permitted(m)) return null;
    const p = getProvider(m.providerId);
    return { ...m, provider: p, available: Boolean(p && p.enabled && p.hasKey && m.enabled) };
  }
  function getRouting() {
    const rows = db.prepare(`SELECT * FROM ws_routing ORDER BY task_key ASC`).all();
    const out = {};
    for (const r of rows) {
      const choices = [r.primary_model_id, ...safeJsonParse(r.fallback_json, [])].filter(id => getModel(id));
      if (choices.length) out[r.task_key] = { primary: choices[0], fallback: choices.slice(1), updatedAt: r.updated_at };
    }
    return out;
  }
  function setRouting(taskKey, primary, fallback = []) {
    const k = String(taskKey || '').trim().toLowerCase();
    if (!k) throw new Error('taskKey is required');
    const fb = Array.isArray(fallback) ? fallback.map(String).filter(Boolean).slice(0, 6) : [];
    if (!primary || ![primary, ...fb].every(id => getModel(id))) return locked();
    db.prepare(`
      INSERT INTO ws_routing(task_key, primary_model_id, fallback_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(task_key) DO UPDATE SET primary_model_id = excluded.primary_model_id, fallback_json = excluded.fallback_json, updated_at = excluded.updated_at
    `).run(k, String(primary || ''), JSON.stringify(fb), Date.now());
    audit({ action: 'models.routing.update', target: k, detail: { primary, fallback: fb } });
    return getRouting();
  }

  const upsertProvider = locked, deleteProvider = locked, setSecret = locked;

  function upsertModel(input) {
    const providerId = String(input.providerId || '').trim();
    const modelId = String(input.modelId || '').trim();
    if (!providerId || !modelId) throw new Error('providerId and modelId are required.');
    if (!getProvider(providerId)) throw new Error(`Unknown provider: ${providerId}`);
    const id = String(input.id || `${providerId}:${modelId}`).slice(0, 120);
    if (!permitted({ id, providerId, modelId })) return locked();
    const modalities = Array.isArray(input.modalities) && input.modalities.length ? input.modalities.map(String) : ['text'];
    const contextLimit = Math.max(512, Math.min(4000000, Number(input.contextLimit) || 32768));
    const maxOutput = Math.max(0, Math.min(262144, Number(input.maxOutput) || 4096));
    const tier = ['fast', 'balanced', 'deep'].includes(input.tier) ? input.tier : 'balanced';
    db.prepare(`
      INSERT INTO ws_models(id, provider_id, model_id, display_name, modalities_json, context_limit, max_output, tier, supports_streaming, supports_tools, enabled, meta_json, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        display_name = excluded.display_name,
        modalities_json = excluded.modalities_json,
        context_limit = excluded.context_limit,
        max_output = excluded.max_output,
        tier = excluded.tier,
        supports_streaming = excluded.supports_streaming,
        supports_tools = excluded.supports_tools,
        enabled = excluded.enabled,
        meta_json = excluded.meta_json
    `).run(
      id, providerId, modelId,
      String(input.displayName || modelId).slice(0, 96),
      JSON.stringify(modalities), contextLimit, maxOutput, tier,
      input.supportsStreaming === false ? 0 : 1,
      input.supportsTools === false ? 0 : 1,
      input.enabled === false ? 0 : 1,
      JSON.stringify(input.meta || {}),
      Date.now()
    );
    audit({ action: 'models.model.upsert', target: id, detail: { modalities, contextLimit, tier } });
    return getModel(id);
  }

  function deleteModel(id) {
    if (!getModel(id)) return locked();
    db.prepare(`DELETE FROM ws_models WHERE id = ?`).run(id);
    audit({ action: 'models.model.delete', target: id });
    return { ok: true };
  }

  function resolveCandidates(taskKey = 'chat', preferredModelId = '', requiredModality = 'text') {
    if (preferredModelId && !getModel(preferredModelId)) return locked();
    const routing = getRouting();
    const r = routing[taskKey] || routing.chat || { primary: '', fallback: [] };
    const orderedIds = [];
    if (preferredModelId) orderedIds.push(preferredModelId);
    if (r.primary && !orderedIds.includes(r.primary)) orderedIds.push(r.primary);
    for (const fb of (r.fallback || [])) {
      if (fb && !orderedIds.includes(fb)) orderedIds.push(fb);
    }
    const all = listModels({ modality: requiredModality, onlyAvailable: true });
    if (!orderedIds.length) for (const m of all) {
      if (!orderedIds.includes(m.id)) orderedIds.push(m.id);
    }
    return orderedIds.map((id) => getModel(id)).filter((m) => m && m.available && m.modalities.includes(requiredModality));
  }

  async function discoverProviderModels(providerId) {
    if (providerId !== 'gemini') return locked();
    const apiKey = getSecret('provider:gemini');
    if (!apiKey) throw new Error('Add a Gemini key in Settings.');
    const pager = await new GoogleGenAI({ apiKey }).models.list();
    const added = [];
    for await (const entry of pager) {
      const modelId = String(entry.name || '').replace(/^models\//, '');
      if (!geminiId('gemini:' + modelId) || !entry.supportedActions?.includes('generateContent') ||
          /audio|image|robotics|live|omni|tts|embedding|transcribe|computer-use|3\.5-flash-lite/.test(modelId)) continue;
      if (!getModel('gemini:' + modelId)) added.push(upsertModel({ providerId, modelId, displayName: entry.displayName,
        contextLimit: entry.inputTokenLimit, maxOutput: entry.outputTokenLimit, modalities: ['text'] }));
    }
    return { ok: true, discovered: added.length, models: listModels() };
  }

  async function invokeSingleModel(model, { search=false, system = '', messages = [], temperature = 0.4, maxTokens = 2048, signal, onDelta }) {
    const p = model.provider;
    const key = getSecret(p.secretName);
    if (p.locality !== 'local' && !key) {
      throw Object.assign(new Error(`Missing API key for ${p.displayName}`), { status: 401 });
    }
    const timeoutMs = 22000;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const abortLink = () => ctrl.abort();
    signal?.addEventListener?.('abort', abortLink, { once: true });

    try {
      if (p.apiType === 'gemini') {
        const ai = new GoogleGenAI({ apiKey: key });
        const contents = messages.map((m) => {
          const parts = [];
          if (m.imageBase64) {
            parts.push({ inlineData: { mimeType: m.imageMime || 'image/png', data: m.imageBase64 } });
          }
          parts.push({ text: String(m.content || '') });
          return { role: m.role === 'assistant' ? 'model' : 'user', parts };
        });
        if (!search && onDelta && model.supportsStreaming) {
          const stream = await ai.models.generateContentStream({
            model: model.modelId,
            contents,
            config: {
              abortSignal: ctrl.signal, ...(system ? { systemInstruction: system } : {}),
              temperature,
              maxOutputTokens: Math.min(maxTokens, model.maxOutput || 8192)
            }
          });
          let full = '';
          for await (const chunk of stream) {
            ctrl.signal.throwIfAborted();
            const txt = chunk?.text || '';
            if (txt) { full += txt; onDelta(txt); }
          }
          return { text: full, usage: null };
        }
        const out = await ai.models.generateContent({
          model: model.modelId,
          contents,
          config: {
            ...(search?{tools:[{googleSearch:{}}]}:{}),
            abortSignal: ctrl.signal, ...(system ? { systemInstruction: system } : {}),
            temperature,
            maxOutputTokens: Math.min(maxTokens, model.maxOutput || 8192)
          }
        });
        const text = String(out?.text || '');
        if (onDelta && text) onDelta(text);
        const sources=(out?.candidates?.[0]?.groundingMetadata?.groundingChunks||[]).map(c=>c.web)
          .filter(web=>web && /^https:\/\//i.test(web.uri)).slice(0,20).map(web=>({title:web.title,uri:web.uri}));
        return { text, sources, usage: out?.usageMetadata || null };
      }

      return locked();
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', abortLink);
    }
  }

  async function generate({ search=false, task = 'chat', modelId = '', modality = 'text', system = '', messages = [], temperature = 0.4, maxTokens = 2048, allowFallback = true, signal, onDelta, onAttempt }) {
    const hasImg = messages.some((m) => Boolean(m.imageBase64));
    const reqModality = hasImg ? 'vision' : modality;
    const candidates = resolveCandidates(task, modelId, reqModality);
    if (!allowFallback && modelId && candidates[0]?.id!==modelId) return locked();
    if (!candidates.length) {
      throw new Error(`No enabled & configured model supports "${reqModality}". Add your Gemini key in Settings.`);
    }
    const tryList = allowFallback ? candidates.slice(0,3) : [candidates[0]];
    const trace = [];
    for (const model of tryList) {
      if (signal?.aborted) throw new Error('Cancelled');
      const t0 = Date.now();
      let emitted = false;
      const wrappedDelta = onDelta ? (chunk) => { emitted = true; onDelta(chunk, model); } : undefined;
      try {
        const out = await invokeSingleModel(model, { search, system, messages, temperature, maxTokens, signal, onDelta: wrappedDelta });
        if (!out.text?.trim()) throw new Error('Gemini returned no content.');
        const entry = { providerId: model.providerId, modelId: model.id, ok: true, latencyMs: Date.now() - t0 };
        trace.push(entry);
        onAttempt?.(entry);
        return { ok: true, text: out.text, sources:out.sources, usage: out.usage, modelId: model.id, providerId: model.providerId, displayName: model.displayName, trace };
      } catch (err) {
        const norm = normalizeApiError(model.providerId, model.modelId, err);
        const entry = { providerId: model.providerId, modelId: model.id, ok: false, latencyMs: Date.now() - t0, error: norm };
        trace.push(entry);
        onAttempt?.(entry);
        if (emitted || !norm.retryable || !allowFallback) {
          return { ok: false, error: norm, trace };
        }
      }
    }
    const lastErr = trace[trace.length - 1]?.error || { code: 'ALL_FAILED', message: 'All configured models failed.' };
    return { ok: false, error: lastErr, trace };
  }

  // Multi-model collaboration (parallel drafts + optional synthesizer)
  async function collaborate({ prompt, modelIds = [], synthesizerModelId = '', system = '' }) {
    const chosen = (Array.isArray(modelIds) ? modelIds : []).filter(Boolean).slice(0, 4);
    const pool = chosen.length ? chosen : resolveCandidates('chat', '', 'text').slice(0, 2).map((m) => m.id);
    if (!pool.length) return { ok: false, error: 'No available models for collaboration.' };
    const results = await Promise.all(pool.map((mid) => generate({
      task: 'chat', modelId: mid, allowFallback: false, system,
      messages: [{ role: 'user', content: prompt }]
    }).then((r) => ({ modelId: mid, ...r }))));
    const good = results.filter((r) => r.ok && r.text);
    if (!good.length) return { ok: false, error: 'All selected models failed.', contributions: results };
    if (good.length === 1) return { ok: true, finalText: good[0].text, synthesizerModelId: good[0].modelId, contributions: results };
    const synthPrompt = [
      `Original task:\n${prompt}`,
      '',
      ...good.map((g, i) => `--- Response ${i + 1} (${g.displayName || g.modelId}) ---\n${g.text.slice(0, 4000)}`),
      '',
      'Combine the strongest verified points, resolve contradictions honestly, and produce one clear final answer.'
    ].join('\n');
    const synth = await generate({
      task: 'planning', modelId: synthesizerModelId || good[0].modelId,
      system: 'You are an expert multi-model synthesizer.',
      messages: [{ role: 'user', content: synthPrompt }]
    });
    return {
      ok: synth.ok,
      finalText: synth.ok ? synth.text : good[0].text,
      synthesizerModelId: synth.modelId || good[0].modelId,
      contributions: results,
      error: synth.ok ? null : synth.error
    };
  }

  async function testModel(id) {
    return generate({
      task: 'chat', modelId: id, allowFallback: false, maxTokens: 48, temperature: 0,
      messages: [{ role: 'user', content: 'Reply with exactly: OK' }]
    });
  }

  return {
    listProviders, getProvider, upsertProvider, deleteProvider,
    listModels, getModel, upsertModel, deleteModel,
    getRouting, setRouting, resolveCandidates,
    discoverProviderModels, generate, collaborate, testModel,
    setSecret, getSecret, normalizeApiError
  };
}

module.exports = { createModelEngine, DEFAULT_PROVIDERS, DEFAULT_MODELS };
