'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

let DatabaseSync = null;
try {
  ({ DatabaseSync } = require('node:sqlite'));
} catch {
  DatabaseSync = null;
}

function uid(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function safeJsonParse(raw, fallback) {
  try { return JSON.parse(raw); } catch { return fallback; }
}

function redactSecrets(value) {
  const s = typeof value === 'string' ? value : JSON.stringify(value ?? '');
  return s
    .replace(/AIzaSy[A-Za-z0-9_-]{20,}/g, '[REDACTED_GEMINI_KEY]')
    .replace(/sk-[A-Za-z0-9_-]{18,}/g, '[REDACTED_API_KEY]')
    .replace(/sk-ant-[A-Za-z0-9_-]{18,}/g, '[REDACTED_ANTHROPIC_KEY]')
    .replace(/re_[A-Za-z0-9]{6,}_[A-Za-z0-9]{18,}/g, '[REDACTED_RESEND_KEY]')
    .replace(/ghp_[A-Za-z0-9]{20,}/g, '[REDACTED_GITHUB_TOKEN]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{18,}/gi, 'Bearer [REDACTED]');
}

function createWorkspaceDb(dataDir) {
  const wsDir = path.join(dataDir, 'workspace');
  fs.mkdirSync(wsDir, { recursive: true });
  const dbPath = path.join(wsDir, 'workspace.db');
  if (!DatabaseSync) {
    throw new Error('node:sqlite DatabaseSync is unavailable in this Node runtime (requires Node 22.5+).');
  }

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  let ftsEnabled = false;
  db.exec(`
    CREATE TABLE IF NOT EXISTS ws_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ws_providers (
      id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      api_type TEXT NOT NULL,
      base_url TEXT NOT NULL DEFAULT '',
      secret_name TEXT NOT NULL DEFAULT '',
      locality TEXT NOT NULL DEFAULT 'cloud',
      enabled INTEGER NOT NULL DEFAULT 1,
      capabilities_json TEXT NOT NULL DEFAULT '["text"]',
      headers_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ws_models (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      model_id TEXT NOT NULL,
      display_name TEXT NOT NULL,
      modalities_json TEXT NOT NULL DEFAULT '["text"]',
      context_limit INTEGER NOT NULL DEFAULT 32768,
      max_output INTEGER NOT NULL DEFAULT 4096,
      tier TEXT NOT NULL DEFAULT 'balanced',
      supports_streaming INTEGER NOT NULL DEFAULT 1,
      supports_tools INTEGER NOT NULL DEFAULT 1,
      enabled INTEGER NOT NULL DEFAULT 1,
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (provider_id) REFERENCES ws_providers(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ws_routing (
      task_key TEXT PRIMARY KEY,
      primary_model_id TEXT NOT NULL,
      fallback_json TEXT NOT NULL DEFAULT '[]',
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ws_projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      root_path TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ws_memories (
      id TEXT PRIMARY KEY,
      scope TEXT NOT NULL DEFAULT 'global',
      scope_id TEXT NOT NULL DEFAULT '',
      category TEXT NOT NULL DEFAULT 'general',
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL,
      tags TEXT NOT NULL DEFAULT '',
      pinned INTEGER NOT NULL DEFAULT 0,
      source TEXT NOT NULL DEFAULT 'user',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ws_conversations (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL DEFAULT 'New Chat',
      project_id TEXT NOT NULL DEFAULT '',
      model_id TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ws_messages (
      id TEXT PRIMARY KEY,
      conversation_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      model_id TEXT NOT NULL DEFAULT '',
      provider_id TEXT NOT NULL DEFAULT '',
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES ws_conversations(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ws_agents (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      role TEXT NOT NULL,
      instructions TEXT NOT NULL,
      model_id TEXT NOT NULL DEFAULT '',
      tools_json TEXT NOT NULL DEFAULT '[]',
      permissions_json TEXT NOT NULL DEFAULT '{}',
      memory_scope TEXT NOT NULL DEFAULT 'agent',
      builtin INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ws_tasks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      objective TEXT NOT NULL,
      project_id TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'queued',
      priority TEXT NOT NULL DEFAULT 'normal',
      orchestrator_model_id TEXT NOT NULL DEFAULT '',
      summary TEXT NOT NULL DEFAULT '',
      error TEXT NOT NULL DEFAULT '',
      logs_json TEXT NOT NULL DEFAULT '[]',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ws_task_steps (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL,
      step_order INTEGER NOT NULL,
      parallel_group INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL,
      agent_id TEXT NOT NULL DEFAULT '',
      tool_name TEXT NOT NULL DEFAULT '',
      input_json TEXT NOT NULL DEFAULT '{}',
      output_text TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      error TEXT NOT NULL DEFAULT '',
      started_at INTEGER,
      finished_at INTEGER,
      FOREIGN KEY (task_id) REFERENCES ws_tasks(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ws_boards (
      id TEXT PRIMARY KEY,
      project_id TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL,
      viewport_json TEXT NOT NULL DEFAULT '{"x":0,"y":0,"zoom":1}',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ws_canvas_nodes (
      id TEXT PRIMARY KEY,
      board_id TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'text',
      title TEXT NOT NULL DEFAULT '',
      content TEXT NOT NULL DEFAULT '',
      x REAL NOT NULL DEFAULT 100,
      y REAL NOT NULL DEFAULT 100,
      w REAL NOT NULL DEFAULT 260,
      h REAL NOT NULL DEFAULT 160,
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (board_id) REFERENCES ws_boards(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ws_canvas_edges (
      id TEXT PRIMARY KEY,
      board_id TEXT NOT NULL,
      from_node_id TEXT NOT NULL,
      to_node_id TEXT NOT NULL,
      label TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (board_id) REFERENCES ws_boards(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS ws_media_jobs (
      id TEXT PRIMARY KEY,
      kind TEXT NOT NULL,
      provider_id TEXT NOT NULL DEFAULT '',
      model_id TEXT NOT NULL DEFAULT '',
      project_id TEXT NOT NULL DEFAULT '',
      prompt TEXT NOT NULL,
      params_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'pending',
      output_path TEXT NOT NULL DEFAULT '',
      output_url TEXT NOT NULL DEFAULT '',
      error TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS ws_audit (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target TEXT NOT NULL DEFAULT '',
      risk TEXT NOT NULL DEFAULT 'low',
      outcome TEXT NOT NULL DEFAULT 'ok',
      detail_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_ws_messages_conv ON ws_messages(conversation_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_ws_memories_scope ON ws_memories(scope, scope_id);
    CREATE INDEX IF NOT EXISTS idx_ws_steps_task ON ws_task_steps(task_id, step_order);
    CREATE INDEX IF NOT EXISTS idx_ws_nodes_board ON ws_canvas_nodes(board_id);
    CREATE INDEX IF NOT EXISTS idx_ws_edges_board ON ws_canvas_edges(board_id);
    CREATE INDEX IF NOT EXISTS idx_ws_audit_time ON ws_audit(created_at DESC);
  `);

  try {
    db.exec(`
      CREATE VIRTUAL TABLE IF NOT EXISTS ws_memories_fts USING fts5(
        memory_id UNINDEXED,
        title,
        content,
        tags,
        category
      );
    `);
    ftsEnabled = true;
  } catch {
    ftsEnabled = false;
  }

  db.prepare(`INSERT INTO ws_meta(key, value) VALUES ('schema_version', '1') ON CONFLICT(key) DO UPDATE SET value = '1'`).run();

  function audit({ actor = 'workspace', action, target = '', risk = 'low', outcome = 'ok', detail = {} }) {
    try {
      const safeDetail = redactSecrets(JSON.stringify(detail || {})).slice(0, 2000);
      db.prepare(`
        INSERT INTO ws_audit(id, actor, action, target, risk, outcome, detail_json, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(uid('aud'), String(actor).slice(0, 64), String(action).slice(0, 96), redactSecrets(String(target)).slice(0, 240), risk, outcome, safeDetail, Date.now());
    } catch {}
  }

  function listAudit(limit = 100) {
    const n = Math.max(1, Math.min(500, Number(limit) || 100));
    return db.prepare(`SELECT * FROM ws_audit ORDER BY created_at DESC LIMIT ?`).all(n).map((r) => ({
      id: r.id,
      actor: r.actor,
      action: r.action,
      target: r.target,
      risk: r.risk,
      outcome: r.outcome,
      detail: safeJsonParse(r.detail_json, {}),
      createdAt: r.created_at
    }));
  }

  return { db, wsDir, dbPath, ftsEnabled, uid, safeJsonParse, redactSecrets, audit, listAudit };
}

module.exports = { createWorkspaceDb, uid, safeJsonParse, redactSecrets };
