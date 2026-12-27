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
  },
  {
    id: 'openai',
    displayName: 'OpenAI (Compatible)',
    apiType: 'openai-compatible',
    baseUrl: 'https://api.openai.com/v1',
    secretName: 'provider:openai',
    locality: 'cloud',
    enabled: true,
    capabilities: ['text', 'vision', 'audio', 'image']
  },
  {
    id: 'anthropic',
    displayName: 'Anthropic Claude',
    apiType: 'anthropic-compatible',
    baseUrl: 'https://api.anthropic.com/v1',
    secretName: 'provider:anthropic',
    locality: 'cloud',
    enabled: true,
    capabilities: ['text', 'vision']
  },
  {
    id: 'openrouter',
    displayName: 'OpenRouter',
    apiType: 'openai-compatible',
    baseUrl: 'https://openrouter.ai/api/v1',
    secretName: 'provider:openrouter',
    locality: 'cloud',
    enabled: true,
    capabilities: ['text', 'vision']
  },
  {
    id: 'ollama',
    displayName: 'Ollama (Local)',
    apiType: 'openai-compatible',
    baseUrl: 'http://127.0.0.1:11434/v1',
    secretName: '',
    locality: 'local',
    enabled: false,
    capabilities: ['text', 'vision']
  },
  {
    id: 'lmstudio',
    displayName: 'LM Studio (Local)',
    apiType: 'openai-compatible',
    baseUrl: 'http://127.0.0.1:1234/v1',
    secretName: '',
    locality: 'local',
    enabled: false,
    capabilities: ['text', 'vision']
  }
];

const DEFAULT_MODELS = [
  { id: 'gemini:gemini-3.5-flash-lite', providerId: 'gemini', modelId: 'gemini-3.5-flash-lite', displayName: 'Gemini 3.5 Flash-Lite', modalities: ['text', 'vision', 'audio'], contextLimit: 1048576, maxOutput: 8192, tier: 'fast', supportsStreaming: true, supportsTools: true },
  { id: 'gemini:gemini-3.8-flash', providerId: 'gemini', modelId: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash', modalities: ['text', 'vision', 'audio'], contextLimit: 1048576, maxOutput: 8192, tier: 'balanced', supportsStreaming: true, supportsTools: true },
  { id: 'gemini:gemini-3.6-flash', providerId: 'gemini', modelId: 'gemini-3.6-flash', displayName: 'Gemini 3.6 Flash', modalities: ['text', 'vision', 'audio'], contextLimit: 1048576, maxOutput: 8192, tier: 'balanced', supportsStreaming: true, supportsTools: true },
  { id: 'gemini:imagen-3.0-generate-002', providerId: 'gemini', modelId: 'imagen-3.0-generate-002', displayName: 'Imagen 3', modalities: ['image'], contextLimit: 4096, maxOutput: 0, tier: 'balanced', supportsStreaming: false, supportsTools: false },
  { id: 'gemini:veo-2.0-generate-001', providerId: 'gemini', modelId: 'veo-2.0-generate-001', displayName: 'Veo 2', modalities: ['video'], contextLimit: 4096, maxOutput: 0, tier: 'deep', supportsStreaming: false, supportsTools: false },
  { id: 'openai:gpt-4.1-mini', providerId: 'openai', modelId: 'gpt-4.1-mini', displayName: 'GPT-4.1 Mini', modalities: ['text', 'vision'], contextLimit: 1047576, maxOutput: 32768, tier: 'fast', supportsStreaming: true, supportsTools: true },
  { id: 'openai:gpt-4.1', providerId: 'openai', modelId: 'gpt-4.1', displayName: 'GPT-4.1', modalities: ['text', 'vision'], contextLimit: 1047576, maxOutput: 32768, tier: 'deep', supportsStreaming: true, supportsTools: true },
  { id: 'openai:gpt-image-1', providerId: 'openai', modelId: 'gpt-image-1', displayName: 'GPT Image 1', modalities: ['image'], contextLimit: 4096, maxOutput: 0, tier: 'balanced', supportsStreaming: false, supportsTools: false },
  { id: 'anthropic:claude-sonnet-4-20250514', providerId: 'anthropic', modelId: 'claude-sonnet-4-20250514', displayName: 'Claude Sonnet 4', modalities: ['text', 'vision'], contextLimit: 200000, maxOutput: 8192, tier: 'deep', supportsStreaming: true, supportsTools: true },
  { id: 'openrouter:meta-llama/llama-4-maverick', providerId: 'openrouter', modelId: 'meta-llama/llama-4-maverick', displayName: 'Llama 4 Maverick', modalities: ['text', 'vision'], contextLimit: 131072, maxOutput: 8192, tier: 'balanced', supportsStreaming: true, supportsTools: true },
  { id: 'ollama:qwen2.5:7b', providerId: 'ollama', modelId: 'qwen2.5:7b', displayName: 'Qwen 2.5 7B (Local)', modalities: ['text'], contextLimit: 32768, maxOutput: 4096, tier: 'fast', supportsStreaming: true, supportsTools: true },
  { id: 'lmstudio:local-model', providerId: 'lmstudio', modelId: 'local-model', displayName: 'LM Studio Active Model', modalities: ['text', 'vision'], contextLimit: 32768, maxOutput: 4096, tier: 'balanced', supportsStreaming: true, supportsTools: true }
];

const DEFAULT_ROUTING = {
  chat: ['gemini:gemini-3.5-flash-lite', ['gemini:gemini-3.8-flash', 'openai:gpt-4.1-mini', 'anthropic:claude-sonnet-4-20250514', 'ollama:qwen2.5:7b']],
  vision: ['gemini:gemini-3.5-flash-lite', ['gemini:gemini-3.8-flash', 'openai:gpt-4.1-mini', 'anthropic:claude-sonnet-4-20250514']],
  coding: ['anthropic:claude-sonnet-4-20250514', ['openai:gpt-4.1', 'gemini:gemini-3.8-flash', 'gemini:gemini-3.5-flash-lite']],
  planning: ['gemini:gemini-3.8-flash', ['openai:gpt-4.1', 'anthropic:claude-sonnet-4-20250514', 'gemini:gemini-3.5-flash-lite']],
  image: ['gemini:imagen-3.0-generate-002', ['openai:gpt-image-1']],
  video: ['gemini:veo-2.0-generate-001', []],
  '3d': ['', []]
};

function normalizeApiError(providerId, modelId, err) {
  const raw = String(err?.message || err || 'Unknown error');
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

function maskKey(k) {
  const s = String(k || '').trim();
  if (!s) return '';
  return s.length <= 6 ? '••••' : `••••${s.slice(-4)}`;
}

function sanitizeBaseUrl(url) {
  const s = String(url || '').trim().replace(/\/+$/, '');
  if (!s) return '';
  const u = new URL(s);
  if (!['http:', 'https:'].includes(u.protocol)) throw new Error('Base URL must use http:// or https://');
  return u.toString().replace(/\/+$/, '');
}

function createModelEngine(wsDb, deps) {
  const { db, uid, safeJsonParse, audit } = wsDb;
  const { getGeminiApiKey, GoogleGenAI, runtime } = deps;

  // Reuse existing DPAPI-encrypted secrets.v2.json store inside Chibi!
  function getSecret(name) {
    if (!name) return '';
    if (name === 'provider:gemini') return String(getGeminiApiKey?.() || process.env.GEMINI_API_KEY || '');
    try {
      const fromRuntime = runtime?.options?.getSecret?.(name);
      if (fromRuntime) return String(fromRuntime);
    } catch {}
    const envName = name.replace(/^provider:/i, '').toUpperCase().replace(/[^A-Z0-9]/g, '_') + '_API_KEY';
    return String(process.env[envName] || '');
  }

  function setSecret(name, value) {
    if (!name) throw new Error('Provider has no secret slot.');
    const v = String(value || '').trim();
    if (runtime?.options?.setSecret) {
      runtime.options.setSecret(name, v);
      return true;
    }
    throw new Error('Secure secret store is unavailable.');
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

  function rowToProvider(r) {
    const secretVal = getSecret(r.secret_name);
    const hasKey = r.locality === 'local' ? true : Boolean(secretVal);
    return {
      id: r.id,
      displayName: r.display_name,
      apiType: r.api_type,
      baseUrl: r.base_url,
      secretName: r.secret_name,
      locality: r.locality,
      enabled: Boolean(r.enabled),
      capabilities: safeJsonParse(r.capabilities_json, ['text']),
      hasKey,
      keyHint: r.locality === 'local' ? 'local' : maskKey(secretVal),
      updatedAt: r.updated_at
    };
  }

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

  function listProviders() {
    return db.prepare(`SELECT * FROM ws_providers ORDER BY locality ASC, display_name ASC`).all().map(rowToProvider);
  }
  function getProvider(id) {
    const r = db.prepare(`SELECT * FROM ws_providers WHERE id = ?`).get(id);
    return r ? rowToProvider(r) : null;
  }
  function listModels(filter = {}) {
    const rows = db.prepare(`SELECT * FROM ws_models ORDER BY provider_id ASC, tier ASC, display_name ASC`).all().map(rowToModel);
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
    const p = getProvider(m.providerId);
    return { ...m, provider: p, available: Boolean(p && p.enabled && p.hasKey && m.enabled) };
  }
  function getRouting() {
    const rows = db.prepare(`SELECT * FROM ws_routing ORDER BY task_key ASC`).all();
    const out = {};
    for (const r of rows) {
      out[r.task_key] = { primary: r.primary_model_id, fallback: safeJsonParse(r.fallback_json, []), updatedAt: r.updated_at };
    }
    return out;
  }
  function setRouting(taskKey, primary, fallback = []) {
    const k = String(taskKey || '').trim().toLowerCase();
    if (!k) throw new Error('taskKey is required');
    const fb = Array.isArray(fallback) ? fallback.map(String).filter(Boolean).slice(0, 6) : [];
    db.prepare(`
      INSERT INTO ws_routing(task_key, primary_model_id, fallback_json, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(task_key) DO UPDATE SET primary_model_id = excluded.primary_model_id, fallback_json = excluded.fallback_json, updated_at = excluded.updated_at
    `).run(k, String(primary || ''), JSON.stringify(fb), Date.now());
    audit({ action: 'models.routing.update', target: k, detail: { primary, fallback: fb } });
    return getRouting();
  }

  function upsertProvider(input) {
    const rawId = String(input.id || input.displayName || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 40);
    if (!rawId) throw new Error('Provider ID or name is required.');
    const apiType = ['gemini', 'openai-compatible', 'anthropic-compatible'].includes(input.apiType) ? input.apiType : 'openai-compatible';
    const baseUrl = input.baseUrl ? sanitizeBaseUrl(input.baseUrl) : (apiType === 'gemini' ? 'https://generativelanguage.googleapis.com' : '');
    if (apiType !== 'gemini' && !baseUrl) throw new Error('baseUrl is required for OpenAI/Anthropic-compatible providers.');
    const locality = /^https?:\/\/(127\.0\.0\.1|localhost|\:\:1)(:\d+)?(\/|$)/i.test(baseUrl) ? 'local' : (input.locality === 'local' ? 'local' : 'cloud');
    const secretName = locality === 'local' && !input.apiKey ? (input.secretName || '') : (input.secretName || `provider:${rawId}`);
    const capabilities = Array.isArray(input.capabilities) && input.capabilities.length ? input.capabilities.map(String) : ['text'];
    const now = Date.now();
    const enabled = input.enabled === undefined ? 1 : (input.enabled ? 1 : 0);
    db.prepare(`
      INSERT INTO ws_providers(id, display_name, api_type, base_url, secret_name, locality, enabled, capabilities_json, headers_json, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        display_name = excluded.display_name,
        api_type = excluded.api_type,
        base_url = excluded.base_url,
        secret_name = excluded.secret_name,
        locality = excluded.locality,
        enabled = excluded.enabled,
        capabilities_json = excluded.capabilities_json,
        updated_at = excluded.updated_at
    `).run(rawId, String(input.displayName || rawId).slice(0, 80), apiType, baseUrl, secretName, locality, enabled, JSON.stringify(capabilities), now, now);

    if (typeof input.apiKey === 'string' && input.apiKey.trim()) {
      setSecret(secretName || `provider:${rawId}`, input.apiKey.trim());
    }
    audit({ action: 'models.provider.upsert', target: rawId, detail: { apiType, baseUrl, locality, enabled: Boolean(enabled) } });
    return getProvider(rawId);
  }

  function deleteProvider(id) {
    if (['gemini', 'openai', 'anthropic', 'openrouter', 'ollama', 'lmstudio'].includes(id)) {
      throw new Error('Built-in providers cannot be deleted — disable them instead.');
    }
    db.prepare(`DELETE FROM ws_providers WHERE id = ?`).run(id);
    audit({ action: 'models.provider.delete', target: id });
    return { ok: true };
  }

  function upsertModel(input) {
    const providerId = String(input.providerId || '').trim();
    const modelId = String(input.modelId || '').trim();
    if (!providerId || !modelId) throw new Error('providerId and modelId are required.');
    if (!getProvider(providerId)) throw new Error(`Unknown provider: ${providerId}`);
    const id = String(input.id || `${providerId}:${modelId}`).slice(0, 120);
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
    db.prepare(`DELETE FROM ws_models WHERE id = ?`).run(id);
    audit({ action: 'models.model.delete', target: id });
    return { ok: true };
  }

  function resolveCandidates(taskKey = 'chat', preferredModelId = '', requiredModality = 'text') {
    const routing = getRouting();
    const r = routing[taskKey] || routing.chat || { primary: '', fallback: [] };
    const orderedIds = [];
    if (preferredModelId) orderedIds.push(preferredModelId);
    if (r.primary && !orderedIds.includes(r.primary)) orderedIds.push(r.primary);
    for (const fb of (r.fallback || [])) {
      if (fb && !orderedIds.includes(fb)) orderedIds.push(fb);
    }
    const all = listModels({ modality: requiredModality, onlyAvailable: true });
    for (const m of all) {
      if (!orderedIds.includes(m.id)) orderedIds.push(m.id);
    }
    return orderedIds.map((id) => getModel(id)).filter((m) => m && m.available && m.modalities.includes(requiredModality));
  }

  // Real provider discovery for OpenAI-compatible endpoints (Ollama, LM Studio, OpenRouter, custom!)
  async function discoverProviderModels(providerId) {
    const p = getProvider(providerId);
    if (!p) throw new Error(`Unknown provider: ${providerId}`);
    if (p.apiType !== 'openai-compatible') {
      return { ok: true, providerId, models: listModels({ providerId }), note: 'Manual catalog used for this API type.' };
    }
    const headers = { 'Accept': 'application/json' };
    const key = getSecret(p.secretName);
    if (key) headers.Authorization = `Bearer ${key}`;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    try {
      const resp = await fetch(`${p.baseUrl}/models`, { headers, signal: ctrl.signal });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = await resp.json();
      const items = Array.isArray(json?.data) ? json.data : [];
      const added = [];
      for (const item of items.slice(0, 60)) {
        const mid = String(item?.id || '').trim();
        if (!mid) continue;
        const m = upsertModel({
          providerId,
          modelId: mid,
          displayName: item?.name || mid,
          modalities: /vision|vl|gpt-4|gemini|claude|llava|pixtral|qwen.*vl/i.test(mid) ? ['text', 'vision'] : ['text'],
          contextLimit: Number(item?.context_length || item?.context_window || 32768),
          tier: /mini|lite|flash|haiku|small|7b|8b|3b/i.test(mid) ? 'fast' : /pro|opus|70b|405b|reasoning|o3/i.test(mid) ? 'deep' : 'balanced'
        });
        added.push(m);
      }
      return { ok: true, providerId, discovered: added.length, models: added };
    } finally {
      clearTimeout(t);
    }
  }

  // Unified non-streaming & streaming invocation across Gemini, OpenAI-compatible, and Anthropic-compatible!
  async function invokeSingleModel(model, { system = '', messages = [], temperature = 0.4, maxTokens = 2048, signal, onDelta }) {
    const p = model.provider;
    const key = getSecret(p.secretName);
    if (p.locality !== 'local' && !key) {
      throw Object.assign(new Error(`Missing API key for ${p.displayName}`), { status: 401 });
    }
    const timeoutMs = 45000;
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
        if (onDelta && model.supportsStreaming) {
          const stream = await ai.models.generateContentStream({
            model: model.modelId,
            contents,
            config: {
              ...(system ? { systemInstruction: system } : {}),
              temperature,
              maxOutputTokens: Math.min(maxTokens, model.maxOutput || 8192)
            }
          });
          let full = '';
          for await (const chunk of stream) {
            if (ctrl.signal.aborted) break;
            const txt = chunk?.text || '';
            if (txt) { full += txt; onDelta(txt); }
          }
          return { text: full, usage: null };
        }
        const out = await ai.models.generateContent({
          model: model.modelId,
          contents,
          config: {
            ...(system ? { systemInstruction: system } : {}),
            temperature,
            maxOutputTokens: Math.min(maxTokens, model.maxOutput || 8192)
          }
        });
        const text = String(out?.text || '');
        if (onDelta && text) onDelta(text);
        return { text, usage: out?.usageMetadata || null };
      }

      if (p.apiType === 'anthropic-compatible') {
        const body = {
          model: model.modelId,
          max_tokens: Math.min(maxTokens, model.maxOutput || 4096),
          temperature,
          ...(system ? { system } : {}),
          stream: Boolean(onDelta && model.supportsStreaming),
          messages: messages.map((m) => ({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: m.imageBase64
              ? [
                  { type: 'image', source: { type: 'base64', media_type: m.imageMime || 'image/png', data: m.imageBase64 } },
                  { type: 'text', text: String(m.content || '') }
                ]
              : String(m.content || '')
          }))
        };
        const resp = await fetch(`${p.baseUrl}/messages`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': key,
            'anthropic-version': '2023-06-01'
          },
          body: JSON.stringify(body),
          signal: ctrl.signal
        });
        if (!resp.ok) {
          const errTxt = await resp.text().catch(() => '');
          throw Object.assign(new Error(errTxt || `HTTP ${resp.status}`), { status: resp.status });
        }
        if (body.stream && resp.body) {
          return await readSseText(resp.body, (j) => (j?.type === 'content_block_delta' ? (j?.delta?.text || '') : ''), onDelta, ctrl.signal);
        }
        const json = await resp.json();
        const text = Array.isArray(json?.content) ? json.content.map((c) => c.text || '').join('') : '';
        if (onDelta && text) onDelta(text);
        return { text, usage: json?.usage || null };
      }

      // OpenAI-compatible (OpenAI, OpenRouter, Ollama, LM Studio, vLLM, Groq, DeepSeek, custom base URL!)
      const oaiMessages = [];
      if (system) oaiMessages.push({ role: 'system', content: system });
      for (const m of messages) {
        if (m.imageBase64) {
          oaiMessages.push({
            role: m.role === 'assistant' ? 'assistant' : 'user',
            content: [
              { type: 'text', text: String(m.content || '') },
              { type: 'image_url', image_url: { url: `data:${m.imageMime || 'image/png'};base64,${m.imageBase64}` } }
            ]
          });
        } else {
          oaiMessages.push({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '') });
        }
      }
      const headers = { 'Content-Type': 'application/json' };
      if (key) headers.Authorization = `Bearer ${key}`;
      const body = {
        model: model.modelId,
        messages: oaiMessages,
        temperature,
        max_tokens: Math.min(maxTokens, model.maxOutput || 4096),
        stream: Boolean(onDelta && model.supportsStreaming)
      };
      const resp = await fetch(`${p.baseUrl}/chat/completions`, {
        method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal
      });
      if (!resp.ok) {
        const errTxt = await resp.text().catch(() => '');
        throw Object.assign(new Error(errTxt || `HTTP ${resp.status}`), { status: resp.status });
      }
      if (body.stream && resp.body) {
        return await readSseText(resp.body, (j) => j?.choices?.[0]?.delta?.content || '', onDelta, ctrl.signal);
      }
      const json = await resp.json();
      const text = String(json?.choices?.[0]?.message?.content || '');
      if (onDelta && text) onDelta(text);
      return { text, usage: json?.usage || null };
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener?.('abort', abortLink);
    }
  }

  async function readSseText(streamBody, extractDelta, onDelta, signal) {
    const reader = streamBody.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    let full = '';
    while (!signal?.aborted) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/);
      buf = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        try {
          const j = JSON.parse(data);
          const delta = extractDelta(j);
          if (delta) { full += delta; onDelta?.(delta); }
        } catch {}
      }
    }
    return { text: full, usage: null };
  }

  // Unified generate with automatic provider fallback & structured attempt trace!
  async function generate({ task = 'chat', modelId = '', modality = 'text', system = '', messages = [], temperature = 0.4, maxTokens = 2048, allowFallback = true, signal, onDelta, onAttempt }) {
    const hasImg = messages.some((m) => Boolean(m.imageBase64));
    const reqModality = hasImg ? 'vision' : modality;
    const candidates = resolveCandidates(task, modelId, reqModality);
    if (!candidates.length) {
      throw new Error(`No enabled & configured model supports "${reqModality}". Add an API key or enable a local provider in Models.`);
    }
    const tryList = allowFallback ? candidates : [candidates[0]];
    const trace = [];
    for (const model of tryList) {
      if (signal?.aborted) throw new Error('Cancelled');
      const t0 = Date.now();
      let emitted = false;
      const wrappedDelta = onDelta ? (chunk) => { emitted = true; onDelta(chunk, model); } : undefined;
      try {
        const out = await invokeSingleModel(model, { system, messages, temperature, maxTokens, signal, onDelta: wrappedDelta });
        const entry = { providerId: model.providerId, modelId: model.id, ok: true, latencyMs: Date.now() - t0 };
        trace.push(entry);
        onAttempt?.(entry);
        return { ok: true, text: out.text, usage: out.usage, modelId: model.id, providerId: model.providerId, displayName: model.displayName, trace };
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
