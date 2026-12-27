'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Honest capability matrix per provider — NEVER pretend an API supports something it doesn't!
const STUDIO_CAPABILITIES = {
  image: {
    gemini: { provider: 'gemini', model: 'imagen-3.0-generate-002', aspectRatios: ['1:1', '16:9', '9:16', '4:3', '3:4'], negativePrompt: true, imageToImage: false, variations: true, inpainting: false, maxOutputs: 4 },
    openai: { provider: 'openai', model: 'gpt-image-1', aspectRatios: ['1:1', '3:2', '2:3'], negativePrompt: false, imageToImage: true, variations: false, inpainting: true, maxOutputs: 4 }
  },
  video: {
    gemini: { provider: 'gemini', model: 'veo-2.0-generate-001', textToVideo: true, imageToVideo: true, firstLastFrame: false, aspectRatios: ['16:9', '9:16'], durations: [5, 6, 8], cameraInstructions: true }
  },
  '3d': {
    custom: { provider: 'custom', textTo3D: true, imageTo3D: true, formats: ['glb', 'gltf', 'obj'], note: 'Add a custom Text/Image-to-3D endpoint (Tripo3D, Meshy, or self-hosted) + API key in Models.' }
  }
};

function createStudioService(wsDb, models) {
  const { db, wsDir, uid, safeJsonParse, audit } = wsDb;
  const mediaDir = path.join(wsDir, 'media');
  fs.mkdirSync(mediaDir, { recursive: true });

  function saveBinary(ext, buf) {
    const fileName = `gen_${Date.now()}_${uid('m')}.${ext}`;
    const full = path.join(mediaDir, fileName);
    fs.writeFileSync(full, buf);
    return { filePath: full, url: `/api/workspace/media/${fileName}` };
  }

  function listJobs(kind = '', limit = 40) {
    const lim = Math.max(1, Math.min(200, Number(limit) || 40));
    const rows = kind
      ? db.prepare(`SELECT * FROM ws_media_jobs WHERE kind = ? ORDER BY created_at DESC LIMIT ?`).all(kind, lim)
      : db.prepare(`SELECT * FROM ws_media_jobs ORDER BY created_at DESC LIMIT ?`).all(lim);
    return rows.map((r) => ({
      id: r.id, kind: r.kind, providerId: r.provider_id, modelId: r.model_id,
      projectId: r.project_id, prompt: r.prompt, params: safeJsonParse(r.params_json, {}),
      status: r.status, outputPath: r.output_path, outputUrl: r.output_url,
      error: r.error, createdAt: r.created_at, updatedAt: r.updated_at
    }));
  }

  function createJob({ kind, providerId, modelId, projectId = '', prompt, params = {} }) {
    const id = uid('job');
    const now = Date.now();
    db.prepare(`
      INSERT INTO ws_media_jobs(id, kind, provider_id, model_id, project_id, prompt, params_json, status, output_path, output_url, error, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'running', '', '', '', ?, ?)
    `).run(id, kind, providerId || '', modelId || '', projectId || '', String(prompt || ''), JSON.stringify(params || {}), now, now);
    return id;
  }

  function finishJob(id, status, { outputPath = '', outputUrl = '', error = '' } = {}) {
    db.prepare(`UPDATE ws_media_jobs SET status=?, output_path=?, output_url=?, error=?, updated_at=? WHERE id=?`).run(status, outputPath, outputUrl, error, Date.now(), id);
    return listJobs('', 1).find((j) => j.id === id) || db.prepare(`SELECT * FROM ws_media_jobs WHERE id=?`).get(id);
  }

  function getCapabilities() {
    const providers = models.listProviders();
    const hasKey = (id) => Boolean(providers.find((p) => p.id === id && p.enabled && p.hasKey));
    return {
      ok: true,
      image: Object.entries(STUDIO_CAPABILITIES.image).map(([id, c]) => ({ ...c, configured: hasKey(id) })),
      video: Object.entries(STUDIO_CAPABILITIES.video).map(([id, c]) => ({ ...c, configured: hasKey(id) })),
      '3d': providers.filter((p) => (p.capabilities || []).includes('3d')).map((p) => ({
        provider: p.id, displayName: p.displayName, configured: p.enabled && p.hasKey,
        formats: ['glb', 'gltf', 'obj'], textTo3D: true, imageTo3D: true
      }))
    };
  }

  async function generateImage({ providerId = 'gemini', modelId = '', prompt, aspectRatio = '1:1', negativePrompt = '', count = 1, projectId = '' }) {
    const cleanPrompt = String(prompt || '').trim();
    if (!cleanPrompt) return { ok: false, error: 'Prompt is required.' };
    const p = models.getProvider(providerId);
    if (!p) return { ok: false, error: `Unknown provider: ${providerId}` };
    const key = models.getSecret(p.secretName);
    if (!key && p.locality !== 'local') {
      return { ok: false, error: `No API key configured for ${p.displayName}. Add it in Models.` };
    }
    const jobId = createJob({ kind: 'image', providerId, modelId: modelId || STUDIO_CAPABILITIES.image[providerId]?.model || '', projectId, prompt: cleanPrompt, params: { aspectRatio, negativePrompt, count } });

    try {
      if (providerId === 'gemini') {
        const m = modelId || 'imagen-3.0-generate-002';
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:predict?key=${encodeURIComponent(key)}`;
        const resp = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            instances: [{ prompt: cleanPrompt }],
            parameters: { sampleCount: Math.max(1, Math.min(4, Number(count) || 1)), aspectRatio, ...(negativePrompt ? { negativePrompt } : {}) }
          })
        });
        const json = await resp.json().catch(() => ({}));
        if (!resp.ok) throw new Error(json?.error?.message || `HTTP ${resp.status}`);
        const preds = Array.isArray(json?.predictions) ? json.predictions : [];
        const b64 = preds[0]?.bytesBase64Encoded;
        if (!b64) throw new Error('Provider returned no image bytes.');
        const saved = saveBinary('png', Buffer.from(b64, 'base64'));
        const job = finishJob(jobId, 'done', { outputPath: saved.filePath, outputUrl: saved.url });
        audit({ actor: 'studio.image', action: 'image.generate', target: m, risk: 'low', outcome: 'ok' });
        return { ok: true, job, outputUrl: saved.url };
      }

      // OpenAI / OpenAI-compatible /images/generations
      const sizeMap = { '1:1': '1024x1024', '3:2': '1536x1024', '2:3': '1024x1536', '16:9': '1536x1024', '9:16': '1024x1536' };
      const resp = await fetch(`${p.baseUrl}/images/generations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ model: modelId || 'gpt-image-1', prompt: cleanPrompt, n: Math.max(1, Math.min(4, Number(count) || 1)), size: sizeMap[aspectRatio] || '1024x1024' })
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error?.message || `HTTP ${resp.status}`);
      const b64 = json?.data?.[0]?.b64_json;
      const remoteUrl = json?.data?.[0]?.url;
      let saved = { filePath: '', url: remoteUrl || '' };
      if (b64) saved = saveBinary('png', Buffer.from(b64, 'base64'));
      else if (!remoteUrl) throw new Error('Provider returned no image data.');
      const job = finishJob(jobId, 'done', { outputPath: saved.filePath, outputUrl: saved.url });
      audit({ actor: 'studio.image', action: 'image.generate', target: providerId, risk: 'low', outcome: 'ok' });
      return { ok: true, job, outputUrl: saved.url };
    } catch (err) {
      const msg = String(err?.message || err);
      finishJob(jobId, 'failed', { error: msg });
      return { ok: false, error: models.normalizeApiError(providerId, modelId || 'image', err).message };
    }
  }

  async function generateVideo({ providerId = 'gemini', modelId = '', prompt, aspectRatio = '16:9', durationSec = 5, cameraMove = '', projectId = '' }) {
    const cleanPrompt = String(prompt || '').trim();
    if (!cleanPrompt) return { ok: false, error: 'Prompt is required.' };
    const p = models.getProvider(providerId);
    if (!p) return { ok: false, error: `Unknown provider: ${providerId}` };
    const key = models.getSecret(p.secretName);
    if (!key) return { ok: false, error: `No API key configured for ${p.displayName}. Add it in Models.` };
    const fullPrompt = cameraMove ? `${cleanPrompt}. Camera movement: ${cameraMove}.` : cleanPrompt;
    const jobId = createJob({ kind: 'video', providerId, modelId: modelId || 'veo-2.0-generate-001', projectId, prompt: fullPrompt, params: { aspectRatio, durationSec, cameraMove } });
    try {
      const m = modelId || 'veo-2.0-generate-001';
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(m)}:predictLongRunning?key=${encodeURIComponent(key)}`;
      const resp = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          instances: [{ prompt: fullPrompt }],
          parameters: { aspectRatio, durationSeconds: Math.max(5, Math.min(8, Number(durationSec) || 5)) }
        })
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error?.message || `HTTP ${resp.status}`);
      const opName = json?.name || '';
      db.prepare(`UPDATE ws_media_jobs SET status='queued', params_json=?, updated_at=? WHERE id=?`)
        .run(JSON.stringify({ aspectRatio, durationSec, cameraMove, operationName: opName }), Date.now(), jobId);
      audit({ actor: 'studio.video', action: 'video.generate.queued', target: m, risk: 'low', outcome: 'ok' });
      return { ok: true, jobId, status: 'queued', operationName: opName, message: 'Video job submitted to provider.' };
    } catch (err) {
      const msg = String(err?.message || err);
      finishJob(jobId, 'failed', { error: msg });
      return { ok: false, error: models.normalizeApiError(providerId, modelId || 'veo', err).message };
    }
  }

  async function generate3D({ providerId = '', prompt = '', format = 'glb', projectId = '' }) {
    const provs = models.listProviders().filter((p) => (p.capabilities || []).includes('3d') && p.enabled && p.hasKey);
    const chosen = providerId ? models.getProvider(providerId) : provs[0];
    if (!chosen || !chosen.hasKey) {
      return {
        ok: false,
        error: 'No 3D generation provider configured yet. Add a custom Text/Image-to-3D API endpoint (with capability "3d") in Models, or drop any local .glb / .gltf / .obj file into the 3D viewport to inspect & export.'
      };
    }
    const jobId = createJob({ kind: '3d', providerId: chosen.id, modelId: 'custom-3d', projectId, prompt, params: { format } });
    try {
      const key = models.getSecret(chosen.secretName);
      const resp = await fetch(`${chosen.baseUrl}/3d/generations`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(key ? { Authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ prompt, format })
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(json?.error?.message || `HTTP ${resp.status}`);
      const outUrl = json?.model_url || json?.url || '';
      const job = finishJob(jobId, outUrl ? 'done' : 'queued', { outputUrl: outUrl });
      return { ok: true, job, outputUrl: outUrl };
    } catch (err) {
      finishJob(jobId, 'failed', { error: String(err?.message || err) });
      return { ok: false, error: String(err?.message || err) };
    }
  }

  function resolveMediaFile(fileName) {
    const base = path.basename(String(fileName || ''));
    const full = path.join(mediaDir, base);
    if (!full.startsWith(mediaDir + path.sep) || !fs.existsSync(full)) return null;
    return full;
  }

  return { getCapabilities, listJobs, generateImage, generateVideo, generate3D, resolveMediaFile, mediaDir };
}

module.exports = { createStudioService, STUDIO_CAPABILITIES };
