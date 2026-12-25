import express from 'express';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openStore, hashToken, newAgentToken } from './store.mjs';
import { PoolEngine } from './engine.mjs';
import { buildState } from './state.mjs';
import { creditsToUsd, normalizeRate, DEFAULT_RATE } from './ledger.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 8787;
const HOST = process.env.HOST || '0.0.0.0';
const DB_PATH = process.env.RIGSHARE_DB ? path.resolve(process.env.RIGSHARE_DB) : path.join(ROOT, 'data', 'rigshare.db');
const OFFLINE_MS = Number(process.env.OFFLINE_MS) || 45_000;
const DIST = path.join(ROOT, 'web', 'dist');

const store = openStore(DB_PATH);

// ---------- small validation helpers ----------
function cleanText(value, maxLength, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return clean ? clean.slice(0, maxLength) : fallback;
}

function boundedNumber(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(max, Math.max(min, n));
}

function round(value, places = 1) {
  const m = 10 ** places;
  return Math.round(Number(value) * m) / m;
}

function readHardware(input) {
  if (!input || typeof input !== 'object') throw new Error('Hardware details are missing');
  let gpuCount = Math.round(boundedNumber(input.gpuCount ?? input.gpu_count, 0, 16) ?? 0);
  let vramGb = round(boundedNumber(input.vramGb ?? input.vram_gb, 0, 2048) ?? 0, 1);
  const cpuCores = Math.round(boundedNumber(input.cpuCores ?? input.cpu_cores, 0, 512) ?? 0);
  const ramGb = round(boundedNumber(input.ramGb ?? input.ram_gb, 0, 8192) ?? 0, 1);
  if (cpuCores < 1) throw new Error('A node must share at least one CPU core');
  if (ramGb <= 0) throw new Error('A node must share at least some RAM');
  if (vramGb > 0 && gpuCount === 0) gpuCount = 1;
  if (gpuCount > 0 && vramGb <= 0) gpuCount = 0;
  const gpuName = cleanText(input.gpuName ?? input.gpu_name, 80, '') || (gpuCount > 0 ? 'GPU' : 'No GPU detected');
  return {
    gpuName, gpuCount, vramGb, cpuCores,
    cpuName: cleanText(input.cpuName ?? input.cpu_name, 80, 'Unknown CPU') || 'Unknown CPU',
    ramGb,
    os: cleanText(input.os, 80, 'Unknown OS') || 'Unknown OS',
  };
}

function readLocation(input) {
  const src = input && typeof input === 'object' ? input : {};
  const city = cleanText(src.city, 60, 'Unknown') || 'Unknown';
  const country = cleanText(src.country, 60, '');
  const lat = boundedNumber(src.lat, -90, 90);
  const lon = boundedNumber(src.lon, -180, 180);
  return { city, country, lat: lat === null ? null : round(lat, 4), lon: lon === null ? null : round(lon, 4) };
}

function bearer(req) {
  const header = req.headers.authorization || '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  return match ? match[1].trim() : '';
}

function jobWire(job) {
  if (!job) return null;
  return {
    id: job.id, title: job.title, model: job.model, vramGb: job.vram_gb, gpuHours: job.gpu_hours,
    runMs: job.run_ms, startedAt: job.started_at, simulated: true,
  };
}

// ---------- HTTP ----------
const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

app.get('/api/health', (req, res) => {
  res.json({ ok: true, name: 'RigShare', time: Date.now(), demoData: true });
});

app.get('/api/state', (req, res) => {
  const includeDemo = req.query.demo !== '0';
  res.setHeader('Cache-Control', 'no-store');
  res.json(buildState(store, { includeDemo, now: Date.now(), offlineMs: OFFLINE_MS }));
});

app.post('/api/nodes/join', (req, res) => {
  try {
    const body = req.body || {};
    const name = cleanText(body.name, 40, 'My rig');
    if (name.length < 2) return res.status(400).json({ error: 'Give your machine a name with at least 2 characters' });
    const hw = readHardware(body.hardware);
    const loc = readLocation(body.location);
    const now = Date.now();
    const token = newAgentToken();
    const node = store.createNode({
      name, kind: 'browser', token, is_demo: false,
      gpu_name: hw.gpuName, gpu_count: hw.gpuCount, vram_gb: hw.vramGb,
      cpu_cores: hw.cpuCores, cpu_name: hw.cpuName, ram_gb: hw.ramGb, os: hw.os,
      city: loc.city, country: loc.country, lat: loc.lat, lon: loc.lon,
      last_seen: now, joined_at: now, transport: 'browser',
    });
    store.insertEvent({
      type: 'node_joined',
      message: `${name} joined the pool · ${loc.city}${loc.country ? `, ${loc.country}` : ''}`,
      nodeId: node.id, isDemo: false, createdAt: now,
    });
    engine.notify();
    engine.tryMatch(now);
    const dto = buildState(store, { includeDemo: true, now, offlineMs: OFFLINE_MS }).nodes.find((n) => n.id === node.id);
    res.status(201).json({ node: dto, token });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Could not join the pool' });
  }
});

app.post('/api/nodes/link', (req, res) => {
  const token = cleanText(req.body?.token, 200, '');
  if (token.length < 8) return res.status(400).json({ error: 'Paste a full agent token' });
  const node = store.getNodeByToken(token);
  if (!node) return res.status(404).json({ error: 'No node uses that token on this server' });
  const dto = buildState(store, { includeDemo: true, now: Date.now(), offlineMs: OFFLINE_MS }).nodes.find((n) => n.id === node.id);
  res.json({ node: dto, token });
});

// Browser tabs call this as a heartbeat and to pick up their next job.
app.post('/api/nodes/:id/poll', (req, res) => {
  const token = bearer(req);
  const node = store.getNode(req.params.id);
  if (!token || !node || node.token_hash !== hashToken(token)) return res.status(403).json({ error: 'Invalid node token' });
  if (node.kind !== 'browser') return res.status(409).json({ error: 'This node is managed by the agent', nodeId: node.id });
  const result = engine.pollBrowser(node, Date.now());
  res.json({
    node: { id: result.node.id, name: result.node.name, online: true },
    job: jobWire(result.job),
  });
});

// Browser tabs send the hashed result of a simulated job here.
app.post('/api/nodes/:id/jobs/:jobId/result', (req, res) => {
  const token = bearer(req);
  const node = store.getNode(req.params.id);
  if (!token || !node || node.token_hash !== hashToken(token)) return res.status(403).json({ error: 'Invalid node token' });
  const resultHash = String(req.body?.resultHash || '').toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(resultHash)) return res.status(400).json({ error: 'resultHash must be a sha256 hex string' });
  const outcome = engine.completeJob(req.params.jobId, resultHash, { now: Date.now(), expectedNodeId: node.id });
  if (outcome.changed || outcome.alreadyDone) return res.json({ ok: true, job: { id: req.params.jobId, status: 'done' } });
  const status = outcome.error === 'not_found' ? 404 : 409;
  res.status(status).json({ error: outcome.error || 'Job cannot be completed' });
});

// Owner opts a node in or out of background mining and sets the buyer reserve.
app.post('/api/nodes/:id/mining', (req, res) => {
  const token = bearer(req);
  const node = store.getNode(req.params.id);
  if (!token || !node || node.token_hash !== hashToken(token)) return res.status(403).json({ error: 'Invalid node token' });
  const body = req.body || {};
  const outcome = engine.setMining(node.id, {
    enabled: body.enabled === true,
    reserveCpuCores: body.reserveCpuCores,
    reserveVramGb: body.reserveVramGb,
  }, Date.now());
  if (!outcome.ok) return res.status(400).json({ error: outcome.error || 'Could not save mining settings' });
  res.json({ ok: true, nodeId: node.id });
});

app.post('/api/jobs', (req, res) => {
  const body = req.body || {};
  const title = cleanText(body.title, 80, '');
  if (title.length < 2) return res.status(400).json({ error: 'Give the job a name with at least 2 characters' });
  const vramRaw = boundedNumber(body.vramGb, 1, 512);
  if (vramRaw === null) return res.status(400).json({ error: 'VRAM need must be between 1 and 512 GB' });
  const hoursRaw = boundedNumber(body.gpuHours, 0.1, 24);
  if (hoursRaw === null) return res.status(400).json({ error: 'GPU time must be between 0.1 and 24 hours' });
  const isDemo = body.demo === true;
  const requester = cleanText(body.requester, 40, isDemo ? 'Demo user' : 'Guest');
  const now = Date.now();
  const job = engine.submitJob({
    title,
    model: cleanText(body.model, 100, 'Custom workload') || 'Custom workload',
    vramGb: round(vramRaw, 1),
    gpuHours: round(hoursRaw, 2),
    isDemo,
    requester,
  }, now);
  const dto = buildState(store, { includeDemo: true, now: Date.now(), offlineMs: OFFLINE_MS }).jobs.find((j) => j.id === job.id);
  res.status(201).json({ job: dto });
});

app.patch('/api/settings', (req, res) => {
  try {
    const rate = normalizeRate(req.body?.pricePerGpuHour);
    store.setSetting('price_per_gpu_hour', rate);
    engine.notify();
    res.json({ pricePerGpuHour: rate, pricePerGpuHourUsd: creditsToUsd(rate) });
  } catch (error) {
    res.status(400).json({ error: error.message || 'Invalid rate' });
  }
});

app.post('/api/demo/reset', (req, res) => {
  engine.resetDemo(Date.now());
  res.json({ ok: true });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

if (existsSync(DIST)) {
  app.use(express.static(DIST, {
    index: false,
    maxAge: '1h',
    setHeaders(res, filePath) {
      if (filePath.endsWith('index.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(DIST, 'index.html'));
  });
} else {
  app.get('/', (req, res) => {
    res.status(200).type('text/plain').send('RigShare API is running. Build the web app with "npm run build" first, or run "npm run dev".');
  });
}

app.use((err, req, res, next) => {
  if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) return res.status(400).json({ error: 'Invalid JSON body' });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });
  console.error('[server] request error:', err);
  res.status(500).json({ error: 'Server error' });
});

// ---------- WebSocket ----------
const server = createServer(app);
const liveWss = new WebSocketServer({ noServer: true });
const agentWss = new WebSocketServer({ noServer: true });
const liveClients = new Set();

function broadcast(message) {
  const data = JSON.stringify(message);
  for (const client of liveClients) {
    if (client.readyState === 1) {
      try { client.send(data); } catch { /* ignore */ }
    }
  }
}

liveWss.on('connection', (ws) => {
  liveClients.add(ws);
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (msg?.type === 'ping') ws.send(JSON.stringify({ type: 'pong', serverTime: Date.now() }));
    } catch { /* ignore malformed client messages */ }
  });
  ws.on('close', () => liveClients.delete(ws));
  ws.on('error', () => liveClients.delete(ws));
  ws.send(JSON.stringify({ type: 'hello', serverTime: Date.now() }));
});

const livePing = setInterval(() => {
  for (const ws of liveWss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 30_000);
livePing.unref?.();

const engine = new PoolEngine(store, {
  broadcast,
  offlineMs: OFFLINE_MS,
  log: (...args) => console.log('[engine]', ...args),
});

agentWss.on('connection', (ws, token) => {
  let nodeId = null;
  const helloTimer = setTimeout(() => {
    if (!nodeId) ws.close(1008, 'hello timeout');
  }, 12_000);

  const send = (payload) => {
    if (ws.readyState === 1) {
      try { ws.send(JSON.stringify(payload)); } catch { /* ignore */ }
    }
  };

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(String(raw)); } catch { return send({ type: 'error', error: 'Invalid JSON' }); }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'hello') {
      if (nodeId) return;
      try {
        const hardware = readHardware(msg.hardware);
        const location = readLocation(msg.location);
        const agentName = cleanText(msg.name, 40, '');
        const result = engine.registerAgent(ws, token, {
          hardware, location, dryRun: msg.dryRun === true, name: agentName, mining: msg.mining,
        }, Date.now());
        nodeId = result.node.id;
        clearTimeout(helloTimer);
        send({
          type: 'registered', nodeId, name: result.node.name, dryRun: Boolean(result.node.dry_run), kind: 'agent',
          created: result.created, upgraded: result.upgraded, pricePerGpuHour: store.getRate(),
          ownerSharePct: 85, networkSharePct: 15, serverTime: Date.now(),
        });
        console.log(`[agent] ${result.node.name} ${result.created ? 'joined' : result.upgraded ? 'upgraded to agent' : 'reconnected'}${result.node.dry_run ? ' (dry run)' : ''} · ${result.node.cpu_cores} cores, ${result.node.ram_gb} GB RAM, ${result.node.gpu_name || 'no GPU'} ${result.node.vram_gb || 0} GB VRAM`);
      } catch (error) {
        send({ type: 'error', error: error.message || 'Bad hello message' });
        ws.close(1008, 'bad hello');
      }
      return;
    }

    if (!nodeId) return send({ type: 'error', error: 'Send hello first' });

    if (msg.type === 'heartbeat') {
      engine.agentHeartbeat(nodeId, Date.now());
      send({ type: 'heartbeat_ack', serverTime: Date.now() });
      return;
    }

    if (msg.type === 'result') {
      if (typeof msg.jobId !== 'string' || typeof msg.resultHash !== 'string') return;
      const outcome = engine.completeJob(msg.jobId, msg.resultHash, { now: Date.now(), expectedNodeId: nodeId });
      if (outcome.changed) console.log(`[agent] job ${msg.jobId} finished on ${nodeId} · owner +${outcome.split.ownerCredits} cr`);
      else if (outcome.error && outcome.error !== 'not_running') send({ type: 'error', error: `Result rejected: ${outcome.error}` });
      return;
    }

    if (msg.type === 'job_declined') {
      if (typeof msg.jobId !== 'string') return;
      engine.failJob(msg.jobId, cleanText(msg.reason, 80, 'Agent declined the job'), { now: Date.now(), expectedNodeId: nodeId });
      return;
    }
  });

  ws.on('close', () => {
    clearTimeout(helloTimer);
    engine.unregisterAgent(ws, nodeId);
  });
  ws.on('error', () => { /* close follows */ });
});

server.on('upgrade', (req, socket, head) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { socket.destroy(); return; }
  if (url.pathname === '/live') {
    liveWss.handleUpgrade(req, socket, head, (ws) => liveWss.emit('connection', ws, req));
    return;
  }
  if (url.pathname === '/agent') {
    const token = url.searchParams.get('token') || '';
    if (!/^[A-Za-z0-9_.:-]{8,128}$/.test(token)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    agentWss.handleUpgrade(req, socket, head, (ws) => agentWss.emit('connection', ws, token));
    return;
  }
  socket.destroy();
});

engine.start();

server.listen(PORT, HOST, () => {
  console.log(`RigShare server listening on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  console.log(`Database: ${DB_PATH}`);
  console.log(`GPU-hour rate: ${store.getRate()} credits (demo credits: 100 credits = $1.00 estimated)`);
  if (!existsSync(DIST)) console.log('Web build not found at web/dist. Run "npm run build" (or use "npm run dev").');
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] ${signal} received, closing…`);
  engine.stop();
  clearInterval(livePing);
  for (const ws of [...liveWss.clients, ...agentWss.clients]) {
    try { ws.terminate(); } catch { /* ignore */ }
  }
  liveWss.close();
  agentWss.close();
  server.close(() => {
    try { store.close(); } catch { /* ignore */ }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
