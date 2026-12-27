'use strict';
const fs = require('node:fs');
const path = require('node:path');

function createMemoryService(wsDb, deps) {
  const { db, ftsEnabled, uid, audit } = wsDb;
  const { dataDir } = deps;

  function syncFts(id, title, content, tags, category) {
    if (!ftsEnabled) return;
    try {
      db.prepare(`DELETE FROM ws_memories_fts WHERE memory_id = ?`).run(id);
      db.prepare(`INSERT INTO ws_memories_fts(memory_id, title, content, tags, category) VALUES (?, ?, ?, ?, ?)`).run(id, title, content, tags, category);
    } catch {}
  }

  function add({ scope = 'global', scopeId = '', category = 'general', title = '', content, tags = '', pinned = false, source = 'user' }) {
    const cleanContent = String(content || '').trim();
    if (!cleanContent) throw new Error('Memory content is required.');
    const sc = ['global', 'project', 'agent'].includes(scope) ? scope : 'global';
    const id = uid('mem');
    const now = Date.now();
    const t = String(title || cleanContent.slice(0, 48)).trim().slice(0, 120);
    const tg = String(tags || '').slice(0, 240);
    const cat = String(category || 'general').slice(0, 48);
    db.prepare(`
      INSERT INTO ws_memories(id, scope, scope_id, category, title, content, tags, pinned, source, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, sc, String(scopeId || ''), cat, t, cleanContent.slice(0, 4000), tg, pinned ? 1 : 0, String(source || 'user'), now, now);
    syncFts(id, t, cleanContent, tg, cat);
    audit({ actor: source, action: 'memory.add', target: `${sc}:${cat}`, risk: 'low', outcome: 'ok' });
    return get(id);
  }

  function get(id) {
    const r = db.prepare(`SELECT * FROM ws_memories WHERE id = ?`).get(id);
    if (!r) return null;
    return { id: r.id, scope: r.scope, scopeId: r.scope_id, category: r.category, title: r.title, content: r.content, tags: r.tags, pinned: Boolean(r.pinned), source: r.source, createdAt: r.created_at, updatedAt: r.updated_at };
  }

  function update(id, patch = {}) {
    const cur = get(id);
    if (!cur) throw new Error('Memory not found.');
    const title = patch.title !== undefined ? String(patch.title).slice(0, 120) : cur.title;
    const content = patch.content !== undefined ? String(patch.content).slice(0, 4000) : cur.content;
    const tags = patch.tags !== undefined ? String(patch.tags).slice(0, 240) : cur.tags;
    const category = patch.category !== undefined ? String(patch.category).slice(0, 48) : cur.category;
    const pinned = patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : (cur.pinned ? 1 : 0);
    db.prepare(`UPDATE ws_memories SET title=?, content=?, tags=?, category=?, pinned=?, updated_at=? WHERE id=?`).run(title, content, tags, category, pinned, Date.now(), id);
    syncFts(id, title, content, tags, category);
    audit({ action: 'memory.update', target: id });
    return get(id);
  }

  function remove(id) {
    db.prepare(`DELETE FROM ws_memories WHERE id = ?`).run(id);
    if (ftsEnabled) {
      try { db.prepare(`DELETE FROM ws_memories_fts WHERE memory_id = ?`).run(id); } catch {}
    }
    audit({ action: 'memory.delete', target: id });
    return { ok: true };
  }

  function list({ scope = '', scopeId = '', limit = 80 } = {}) {
    const lim = Math.max(1, Math.min(300, Number(limit) || 80));
    let rows;
    if (scope && scopeId) {
      rows = db.prepare(`SELECT * FROM ws_memories WHERE scope = ? AND scope_id = ? ORDER BY pinned DESC, updated_at DESC LIMIT ?`).all(scope, scopeId, lim);
    } else if (scope) {
      rows = db.prepare(`SELECT * FROM ws_memories WHERE scope = ? ORDER BY pinned DESC, updated_at DESC LIMIT ?`).all(scope, lim);
    } else {
      rows = db.prepare(`SELECT * FROM ws_memories ORDER BY pinned DESC, updated_at DESC LIMIT ?`).all(lim);
    }
    return rows.map((r) => ({ id: r.id, scope: r.scope, scopeId: r.scope_id, category: r.category, title: r.title, content: r.content, tags: r.tags, pinned: Boolean(r.pinned), source: r.source, createdAt: r.created_at, updatedAt: r.updated_at }));
  }

  // Relevance-only retrieval! NEVER dumps the entire memory DB into a prompt.
  function retrieveRelevant(query, { scope = 'global', scopeId = '', includeGlobal = true, limit = 6 } = {}) {
    const lim = Math.max(1, Math.min(15, Number(limit) || 6));
    const qTokens = String(query || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((t) => t.length >= 3).slice(0, 8);
    if (!qTokens.length) {
      return list({ scope: includeGlobal ? '' : scope, scopeId: includeGlobal ? '' : scopeId, limit: lim }).filter((m) => m.pinned || (m.scope === 'global' && includeGlobal) || (m.scope === scope && m.scopeId === scopeId)).slice(0, lim);
    }
    let matchedIds = [];
    if (ftsEnabled) {
      const ftsQ = qTokens.map((t) => `"${t}"*`).join(' OR ');
      try {
        matchedIds = db.prepare(`SELECT memory_id FROM ws_memories_fts WHERE ws_memories_fts MATCH ? LIMIT 40`).all(ftsQ).map((r) => r.memory_id);
      } catch {}
    }
    if (!matchedIds.length) {
      const likePat = `%${qTokens[0]}%`;
      matchedIds = db.prepare(`SELECT id FROM ws_memories WHERE title LIKE ? OR content LIKE ? OR tags LIKE ? ORDER BY pinned DESC, updated_at DESC LIMIT 30`).all(likePat, likePat, likePat).map((r) => r.id);
    }
    const items = matchedIds.map(get).filter(Boolean).filter((m) => {
      if (m.scope === 'global' && includeGlobal) return true;
      if (m.scope === scope && m.scopeId === scopeId) return true;
      return false;
    });
    // Include up to 2 pinned memories strictly inside allowed scope
    const pinned = db.prepare(`SELECT * FROM ws_memories WHERE pinned = 1 ORDER BY updated_at DESC LIMIT 6`).all()
      .map((r) => get(r.id))
      .filter((m) => m && ((m.scope === 'global' && includeGlobal) || (m.scope === scope && m.scopeId === scopeId)) && !items.some((x) => x.id === m.id))
      .slice(0, 2);
    return [...pinned, ...items].slice(0, lim);
  }

  // One-time non-destructive migration of existing memories.json -> SQLite FTS5
  function migrateLegacyOnce() {
    const flag = db.prepare(`SELECT value FROM ws_meta WHERE key = 'legacy_mem_imported'`).get();
    if (flag?.value === '1') return;
    let imported = 0;
    try {
      const memFile = path.join(dataDir, 'memories.json');
      if (fs.existsSync(memFile)) {
        const arr = JSON.parse(fs.readFileSync(memFile, 'utf8'));
        if (Array.isArray(arr)) {
          for (const m of arr.slice(0, 200)) {
            const text = String(m?.text || m?.content || '').trim();
            if (!text) continue;
            add({ scope: 'global', category: m?.category || 'preference', title: text.slice(0, 48), content: text, source: 'legacy_import' });
            imported += 1;
          }
        }
      }
    } catch {}
    db.prepare(`INSERT INTO ws_meta(key, value) VALUES ('legacy_mem_imported', '1') ON CONFLICT(key) DO UPDATE SET value='1'`).run();
    if (imported) audit({ action: 'memory.migrate_legacy', detail: { imported } });
  }
  migrateLegacyOnce();

  return { add, get, update, remove, list, retrieveRelevant, ftsEnabled };
}

module.exports = { createMemoryService };
