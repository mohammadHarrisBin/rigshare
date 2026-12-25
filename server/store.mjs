// SQLite storage built on Node's own node:sqlite module (Node 22.5+).
// No native build step and no extra database server to run.

import { DatabaseSync } from 'node:sqlite';
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_RATE } from './ledger.mjs';
import { ONLINE_WINDOW_MS } from './matching.mjs';
import { seedDemoData } from './seed.mjs';

const NODE_FIELDS = new Set([
  'name', 'kind', 'is_demo', 'token_hash', 'gpu_name', 'gpu_count', 'vram_gb', 'cpu_cores', 'cpu_name',
  'ram_gb', 'os', 'city', 'country', 'lat', 'lon', 'dry_run', 'jobs_enabled', 'last_seen', 'joined_at',
  'uptime_seconds', 'jobs_done', 'jobs_failed', 'rating_sum', 'rating_count', 'transport', 'offline_notified',
  'mining_enabled', 'reserve_cpu_cores', 'reserve_vram_gb', 'mining_pending_credits', 'mining_credited_credits', 'mining_seconds',
]);

const JOB_FIELDS = new Set([
  'title', 'model', 'vram_gb', 'gpu_hours', 'status', 'is_demo', 'requester', 'node_id', 'result_hash',
  'price_per_gpu_hour', 'credits', 'rating', 'run_ms', 'error', 'created_at', 'started_at', 'finished_at',
]);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS nodes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'browser',
  is_demo INTEGER NOT NULL DEFAULT 0,
  token_hash TEXT UNIQUE,
  gpu_name TEXT NOT NULL DEFAULT '',
  gpu_count INTEGER NOT NULL DEFAULT 0,
  vram_gb REAL NOT NULL DEFAULT 0,
  cpu_cores INTEGER NOT NULL DEFAULT 0,
  cpu_name TEXT NOT NULL DEFAULT '',
  ram_gb REAL NOT NULL DEFAULT 0,
  os TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT 'Unknown',
  country TEXT NOT NULL DEFAULT '',
  lat REAL,
  lon REAL,
  dry_run INTEGER NOT NULL DEFAULT 0,
  jobs_enabled INTEGER NOT NULL DEFAULT 1,
  last_seen INTEGER NOT NULL,
  joined_at INTEGER NOT NULL,
  uptime_seconds REAL NOT NULL DEFAULT 0,
  jobs_done INTEGER NOT NULL DEFAULT 0,
  jobs_failed INTEGER NOT NULL DEFAULT 0,
  rating_sum REAL NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0,
  transport TEXT NOT NULL DEFAULT 'browser',
  offline_notified INTEGER NOT NULL DEFAULT 0,
  mining_enabled INTEGER NOT NULL DEFAULT 0,
  reserve_cpu_cores INTEGER NOT NULL DEFAULT 0,
  reserve_vram_gb REAL NOT NULL DEFAULT 0,
  mining_pending_credits REAL NOT NULL DEFAULT 0,
  mining_credited_credits INTEGER NOT NULL DEFAULT 0,
  mining_seconds REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  model TEXT NOT NULL DEFAULT '',
  vram_gb REAL NOT NULL,
  gpu_hours REAL NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'queued',
  is_demo INTEGER NOT NULL DEFAULT 0,
  requester TEXT NOT NULL DEFAULT 'Guest',
  node_id TEXT,
  result_hash TEXT,
  price_per_gpu_hour INTEGER NOT NULL,
  credits INTEGER NOT NULL DEFAULT 0,
  rating REAL,
  run_ms INTEGER NOT NULL DEFAULT 6000,
  error TEXT,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER
);
CREATE TABLE IF NOT EXISTS ledger (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  job_id TEXT NOT NULL,
  node_id TEXT,
  account_type TEXT NOT NULL,
  amount_credits INTEGER NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'job',
  created_at INTEGER NOT NULL,
  UNIQUE(job_id, account_type)
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  node_id TEXT,
  job_id TEXT,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS heartbeats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  node_id TEXT NOT NULL,
  seen_at INTEGER NOT NULL,
  transport TEXT NOT NULL DEFAULT 'browser'
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status, is_demo, created_at);
CREATE INDEX IF NOT EXISTS idx_jobs_node ON jobs(node_id, status);
CREATE INDEX IF NOT EXISTS idx_ledger_node ON ledger(node_id);
CREATE INDEX IF NOT EXISTS idx_ledger_demo ON ledger(is_demo, created_at);
CREATE INDEX IF NOT EXISTS idx_events_created ON events(created_at, id);
CREATE INDEX IF NOT EXISTS idx_heartbeats_node ON heartbeats(node_id, seen_at);
`;

export function hashToken(token) {
  return createHash('sha256').update(String(token)).digest('hex');
}

export function makeId(prefix, bytes = 5) {
  return `${prefix}_${randomBytes(bytes).toString('hex')}`;
}

export function newAgentToken() {
  return `rig_${randomBytes(18).toString('hex')}`;
}

function bindable(value) {
  if (value === undefined) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  return value;
}

export class Store {
  constructor(dbPath, { seed = true, now = Date.now() } = {}) {
    if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;');
    this.db.exec(SCHEMA);
    this.migrate();
    this.db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').run('price_per_gpu_hour', String(DEFAULT_RATE));
    this.txDepth = 0;
    this.savepointSeq = 0;
    if (seed) this.seedDemoIfEmpty(now);
  }

  // Add round-2 columns to databases created before background mining existed.
  migrate() {
    const nodeCols = new Set(this.db.prepare('PRAGMA table_info(nodes)').all().map((c) => c.name));
    const nodeAdds = [
      ['mining_enabled', 'INTEGER NOT NULL DEFAULT 0'],
      ['reserve_cpu_cores', 'INTEGER NOT NULL DEFAULT 0'],
      ['reserve_vram_gb', 'REAL NOT NULL DEFAULT 0'],
      ['mining_pending_credits', 'REAL NOT NULL DEFAULT 0'],
      ['mining_credited_credits', 'INTEGER NOT NULL DEFAULT 0'],
      ['mining_seconds', 'REAL NOT NULL DEFAULT 0'],
    ];
    for (const [name, def] of nodeAdds) {
      if (!nodeCols.has(name)) this.db.exec(`ALTER TABLE nodes ADD COLUMN ${name} ${def}`);
    }
    const ledgerCols = new Set(this.db.prepare('PRAGMA table_info(ledger)').all().map((c) => c.name));
    if (!ledgerCols.has('source')) this.db.exec("ALTER TABLE ledger ADD COLUMN source TEXT NOT NULL DEFAULT 'job'");
  }

  // Supports nesting: an inner tx() becomes a savepoint, so seeding helpers can
  // be called both on their own and inside resetDemo().
  tx(fn) {
    if (this.txDepth > 0) {
      const savepoint = `sp_${++this.savepointSeq}`;
      this.db.exec(`SAVEPOINT ${savepoint}`);
      this.txDepth += 1;
      try {
        const result = fn();
        this.db.exec(`RELEASE ${savepoint}`);
        return result;
      } catch (error) {
        try { this.db.exec(`ROLLBACK TO ${savepoint}`); this.db.exec(`RELEASE ${savepoint}`); } catch { /* ignore */ }
        throw error;
      } finally {
        this.txDepth -= 1;
      }
    }
    this.db.exec('BEGIN IMMEDIATE');
    this.txDepth = 1;
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try { this.db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw error;
    } finally {
      this.txDepth = 0;
    }
  }

  close() {
    this.db.close();
  }

  // ---------- settings ----------
  getSetting(key, fallback = null) {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
    return row ? row.value : fallback;
  }

  setSetting(key, value) {
    this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, String(value));
  }

  getRate() {
    return Number(this.getSetting('price_per_gpu_hour', DEFAULT_RATE)) || DEFAULT_RATE;
  }

  // ---------- nodes ----------
  getNode(id) {
    return this.db.prepare('SELECT * FROM nodes WHERE id = ?').get(id) || null;
  }

  getNodeByToken(token) {
    return this.db.prepare('SELECT * FROM nodes WHERE token_hash = ?').get(hashToken(token)) || null;
  }

  listNodes({ includeDemo = true } = {}) {
    if (includeDemo) return this.db.prepare('SELECT * FROM nodes ORDER BY joined_at ASC, id ASC').all();
    return this.db.prepare('SELECT * FROM nodes WHERE is_demo = 0 ORDER BY joined_at ASC, id ASC').all();
  }

  createNode(data) {
    const now = data.last_seen ?? Date.now();
    const node = {
      id: data.id || makeId('nd'),
      name: data.name || 'My rig',
      kind: data.kind || 'browser',
      is_demo: Boolean(data.is_demo),
      token_hash: data.token ? hashToken(data.token) : (data.token_hash || null),
      gpu_name: data.gpu_name || '',
      gpu_count: data.gpu_count || 0,
      vram_gb: data.vram_gb || 0,
      cpu_cores: data.cpu_cores || 0,
      cpu_name: data.cpu_name || '',
      ram_gb: data.ram_gb || 0,
      os: data.os || '',
      city: data.city || 'Unknown',
      country: data.country || '',
      lat: data.lat ?? null,
      lon: data.lon ?? null,
      dry_run: Boolean(data.dry_run),
      jobs_enabled: data.jobs_enabled ?? true,
      last_seen: now,
      joined_at: data.joined_at ?? now,
      uptime_seconds: data.uptime_seconds || 0,
      jobs_done: data.jobs_done || 0,
      jobs_failed: data.jobs_failed || 0,
      rating_sum: data.rating_sum || 0,
      rating_count: data.rating_count || 0,
      transport: data.transport || 'browser',
      offline_notified: Boolean(data.offline_notified),
      mining_enabled: Boolean(data.mining_enabled),
      reserve_cpu_cores: data.reserve_cpu_cores ?? Math.max(1, Math.floor((data.cpu_cores || 1) / 4)),
      reserve_vram_gb: data.reserve_vram_gb ?? 0,
      mining_pending_credits: data.mining_pending_credits || 0,
      mining_credited_credits: data.mining_credited_credits || 0,
      mining_seconds: data.mining_seconds || 0,
    };
    const keys = Object.keys(node);
    this.db.prepare(`INSERT INTO nodes (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map((k) => bindable(node[k])));
    return this.getNode(node.id);
  }

  updateNode(id, patch) {
    const keys = Object.keys(patch).filter((k) => NODE_FIELDS.has(k) && k !== 'token_hash');
    if (!keys.length) return this.getNode(id);
    this.db.prepare(`UPDATE nodes SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => bindable(patch[k])), id);
    return this.getNode(id);
  }

  // Register or refresh an agent. An existing token (for example from a
  // browser node) upgrades that node to an agent; a new token makes a node.
  upsertAgentNode({ token, hardware, location, dryRun = false, agentName = '', now = Date.now() }) {
    const tokenHash = hashToken(token);
    const existing = this.db.prepare('SELECT * FROM nodes WHERE token_hash = ?').get(tokenHash);
    const hw = {
      gpu_name: hardware.gpuName || '',
      gpu_count: hardware.gpuCount || 0,
      vram_gb: hardware.vramGb || 0,
      cpu_cores: hardware.cpuCores || 0,
      cpu_name: hardware.cpuName || '',
      ram_gb: hardware.ramGb || 0,
      os: hardware.os || '',
    };
    const loc = location || {};
    if (existing) {
      const wasOnline = now - existing.last_seen <= ONLINE_WINDOW_MS;
      const add = wasOnline ? Math.min(Math.max(now - existing.last_seen, 0), 60_000) / 1000 : 0;
      const updated = this.updateNode(existing.id, {
        ...hw,
        kind: 'agent',
        transport: 'agent',
        dry_run: Boolean(dryRun),
        jobs_enabled: true,
        last_seen: now,
        offline_notified: false,
        uptime_seconds: (existing.uptime_seconds || 0) + add,
        ...(loc.city ? { city: loc.city, country: loc.country || '', lat: loc.lat ?? null, lon: loc.lon ?? null } : {}),
      });
      return { node: updated, created: false, upgraded: existing.kind !== 'agent' };
    }
    const id = makeId('nd');
    const cleanName = String(agentName || '').trim().slice(0, 40) || `agent-${id.slice(-4)}`;
    const node = this.createNode({
      id, name: cleanName, kind: 'agent', token_hash: tokenHash, is_demo: false, ...hw,
      city: loc.city || 'Unknown', country: loc.country || '', lat: loc.lat ?? null, lon: loc.lon ?? null,
      dry_run: Boolean(dryRun), last_seen: now, joined_at: now, transport: 'agent',
    });
    return { node, created: true, upgraded: false };
  }

  // Heartbeat from a browser tab or agent. Counts uptime only when the
  // previous heartbeat was inside the online window.
  touchNode(id, now, transport = 'browser') {
    const node = this.getNode(id);
    if (!node) return null;
    const wasOnline = now - node.last_seen <= ONLINE_WINDOW_MS;
    const add = wasOnline ? Math.min(Math.max(now - node.last_seen, 0), 60_000) / 1000 : 0;
    this.db.prepare('UPDATE nodes SET last_seen = ?, uptime_seconds = uptime_seconds + ?, offline_notified = 0 WHERE id = ?').run(now, add, id);
    if (transport !== 'demo') {
      const last = this.db.prepare('SELECT seen_at FROM heartbeats WHERE node_id = ? ORDER BY seen_at DESC LIMIT 1').get(id);
      if (!last || now - last.seen_at >= 8_000) {
        this.db.prepare('INSERT INTO heartbeats (node_id, seen_at, transport) VALUES (?, ?, ?)').run(id, now, transport);
        this.db.prepare('DELETE FROM heartbeats WHERE seen_at < ?').run(now - 7 * 24 * 3600 * 1000);
      }
    }
    return { node: this.getNode(id), wasOnline };
  }

  touchDemoNodes(now, deltaSeconds) {
    this.db.prepare('UPDATE nodes SET last_seen = ?, uptime_seconds = uptime_seconds + ? WHERE is_demo = 1').run(now, deltaSeconds);
  }

  markOffline(id) {
    this.db.prepare('UPDATE nodes SET offline_notified = 1 WHERE id = ?').run(id);
  }

  // ---------- jobs ----------
  getJob(id) {
    return this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id) || null;
  }

  insertJob(data) {
    const now = Date.now();
    const job = {
      id: data.id || makeId('job'),
      title: data.title,
      model: data.model || 'Custom workload',
      vram_gb: data.vram_gb,
      gpu_hours: data.gpu_hours ?? 1,
      status: data.status || 'queued',
      is_demo: Boolean(data.is_demo),
      requester: data.requester || 'Guest',
      node_id: data.node_id ?? null,
      result_hash: data.result_hash ?? null,
      price_per_gpu_hour: data.price_per_gpu_hour,
      credits: data.credits || 0,
      rating: data.rating ?? null,
      run_ms: data.run_ms || 6000,
      error: data.error ?? null,
      created_at: data.created_at ?? now,
      started_at: data.started_at ?? null,
      finished_at: data.finished_at ?? null,
    };
    const keys = Object.keys(job);
    this.db.prepare(`INSERT INTO jobs (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`).run(...keys.map((k) => bindable(job[k])));
    return this.getJob(job.id);
  }

  updateJob(id, patch) {
    const keys = Object.keys(patch).filter((k) => JOB_FIELDS.has(k));
    if (!keys.length) return this.getJob(id);
    this.db.prepare(`UPDATE jobs SET ${keys.map((k) => `${k} = ?`).join(', ')} WHERE id = ?`).run(...keys.map((k) => bindable(patch[k])), id);
    return this.getJob(id);
  }

  listQueuedJobs({ includeDemo = true } = {}) {
    const sql = includeDemo
      ? "SELECT * FROM jobs WHERE status = 'queued' ORDER BY created_at ASC, id ASC"
      : "SELECT * FROM jobs WHERE status = 'queued' AND is_demo = 0 ORDER BY created_at ASC, id ASC";
    return this.db.prepare(sql).all();
  }

  listRunningJobs() {
    return this.db.prepare("SELECT * FROM jobs WHERE status = 'running' ORDER BY started_at ASC, id ASC").all();
  }

  getNextJobForNode(nodeId) {
    return this.db.prepare("SELECT * FROM jobs WHERE node_id = ? AND status = 'running' ORDER BY started_at ASC LIMIT 1").get(nodeId) || null;
  }

  listJobs({ includeDemo = true, limit = 100 } = {}) {
    const sql = includeDemo
      ? 'SELECT * FROM jobs ORDER BY created_at DESC, id DESC LIMIT ?'
      : 'SELECT * FROM jobs WHERE is_demo = 0 ORDER BY created_at DESC, id DESC LIMIT ?';
    return this.db.prepare(sql).all(limit);
  }

  // ---------- earnings ledger ----------
  insertLedger({ jobId, nodeId = null, accountType, amountCredits, isDemo = false, source = 'job', createdAt = Date.now() }) {
    const result = this.db.prepare(
      'INSERT INTO ledger (job_id, node_id, account_type, amount_credits, is_demo, source, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(jobId, nodeId, accountType, Math.round(amountCredits), isDemo ? 1 : 0, source, createdAt);
    return Number(result.lastInsertRowid);
  }

  listLedger({ includeDemo = true } = {}) {
    const sql = includeDemo
      ? 'SELECT * FROM ledger ORDER BY created_at DESC, id DESC'
      : 'SELECT * FROM ledger WHERE is_demo = 0 ORDER BY created_at DESC, id DESC';
    return this.db.prepare(sql).all();
  }

  // ---------- events ----------
  insertEvent({ type, message, nodeId = null, jobId = null, isDemo = false, createdAt = Date.now() }) {
    const result = this.db.prepare(
      'INSERT INTO events (type, message, node_id, job_id, is_demo, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(type, message, nodeId, jobId, isDemo ? 1 : 0, createdAt);
    return { id: Number(result.lastInsertRowid), type, message, node_id: nodeId, job_id: jobId, is_demo: isDemo ? 1 : 0, created_at: createdAt };
  }

  listEvents({ includeDemo = true, limit = 80 } = {}) {
    const sql = includeDemo
      ? 'SELECT * FROM events ORDER BY created_at DESC, id DESC LIMIT ?'
      : 'SELECT * FROM events WHERE is_demo = 0 ORDER BY created_at DESC, id DESC LIMIT ?';
    return this.db.prepare(sql).all(limit);
  }

  prune(now = Date.now()) {
    this.db.prepare('DELETE FROM events WHERE id NOT IN (SELECT id FROM events ORDER BY created_at DESC, id DESC LIMIT 600)').run();
    this.db.prepare('DELETE FROM heartbeats WHERE seen_at < ?').run(now - 7 * 24 * 3600 * 1000);
  }

  // ---------- demo data ----------
  seedDemoIfEmpty(now = Date.now()) {
    const row = this.db.prepare('SELECT COUNT(*) AS n FROM nodes WHERE is_demo = 1').get();
    if (!row || Number(row.n) === 0) seedDemoData(this, now);
  }

  resetDemo(now = Date.now()) {
    this.tx(() => {
      this.db.prepare('DELETE FROM ledger WHERE is_demo = 1').run();
      this.db.prepare('DELETE FROM events WHERE is_demo = 1').run();
      this.db.prepare('DELETE FROM jobs WHERE is_demo = 1').run();
      this.db.prepare("DELETE FROM heartbeats WHERE node_id IN (SELECT id FROM nodes WHERE is_demo = 1)").run();
      this.db.prepare('DELETE FROM nodes WHERE is_demo = 1').run();
      seedDemoData(this, now);
    });
  }
}

export function openStore(dbPath, options = {}) {
  return new Store(dbPath, options);
}
