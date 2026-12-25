#!/usr/bin/env node
// RigShare node agent.
// Reports real hardware and heartbeats to a RigShare server.
// Jobs are SIMULATED workloads (wait + SHA-256). No AI model is executed.
//
//   node agent/index.mjs --token rig_... --server http://localhost:8787
//   node agent/index.mjs --token rig_... --server http://localhost:8787 --dry-run

import os from 'node:os';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import WebSocket from 'ws';
import { cleanGpuName, estimateVramGb, isSoftwareRenderer } from '../shared/gpu-models.mjs';
import { LOCATIONS, findLocation, guessLocationFromTimezone } from '../shared/locations.mjs';
import { simulatedResultHash } from '../shared/sim-hash.mjs';

const VERSION = '0.1.0';
const HEARTBEAT_MS = 10_000;
const SIMULATION_NOTE = 'Simulated workload: no AI model runs.';

const HELP = `
RigShare node agent v${VERSION}

Usage:
  node agent/index.mjs --token <token> --server <url> [options]

Required:
  --token <token>       Private node token (8+ chars). Copy one from "Your share"
                        after clicking "Share my machine", or pick your own.
  --server <url>        RigShare server, for example http://localhost:8787

Options:
  --dry-run             Report hardware and heartbeats only. Accept no jobs.
  --name <name>         Show this machine as <name> (default: hostname).
  --city <city>         Set the map location. Known cities get coordinates.
  --country <country>   Country label for the map and node list.
  --lat <lat>           Exact latitude (-90..90) for the map.
  --lon <lon>           Exact longitude (-180..180) for the map.
  --gpu-name <name>     Override the detected GPU name (for AMD/Intel rigs).
  --vram-gb <gb>        Override the detected VRAM in GB.
  --help                Show this help.

Examples:
  node agent/index.mjs --token rig_xxx --server http://localhost:8787 --dry-run
  node agent/index.mjs --token rig_xxx --server https://rigshare.example.com
  node agent/index.mjs --token rig_xxx --server http://localhost:8787 --name "office-4090"
`.trim();

function parseArgs(argv) {
  const args = {
    token: process.env.RIGSHARE_TOKEN || '',
    server: process.env.RIGSHARE_SERVER || 'http://localhost:8787',
    dryRun: false, name: '', city: '', country: '', lat: null, lon: null,
    gpuName: '', vramGb: null, help: false,
  };
  const valueOf = (i, flag) => {
    const value = argv[i + 1];
    if (value === undefined || String(value).startsWith('--')) throw new Error(`${flag} needs a value`);
    return value;
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    switch (arg) {
      case '--token': args.token = valueOf(i, arg); i++; break;
      case '--server': args.server = valueOf(i, arg); i++; break;
      case '--dry-run': args.dryRun = true; break;
      case '--name': args.name = valueOf(i, arg); i++; break;
      case '--city': args.city = valueOf(i, arg); i++; break;
      case '--country': args.country = valueOf(i, arg); i++; break;
      case '--lat': args.lat = Number(valueOf(i, arg)); i++; break;
      case '--lon': args.lon = Number(valueOf(i, arg)); i++; break;
      case '--gpu-name': args.gpuName = valueOf(i, arg); i++; break;
      case '--vram-gb': args.vramGb = Number(valueOf(i, arg)); i++; break;
      case '--help': case '-h': args.help = true; break;
      default:
        if (arg.startsWith('--')) throw new Error(`Unknown option: ${arg}`);
    }
  }
  return args;
}

function runCommand(file, args, timeout = 7000) {
  return new Promise((resolve) => {
    try {
      execFile(file, args, { timeout, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (error, stdout) => {
        resolve({ ok: !error, stdout: String(stdout || '') });
      });
    } catch {
      resolve({ ok: false, stdout: '' });
    }
  });
}

function prettyOs() {
  const type = os.type();
  const name = type === 'Darwin' ? 'macOS' : type === 'Windows_NT' ? 'Windows' : type;
  return `${name} ${os.release()} (${os.arch()})`.slice(0, 80);
}

async function detectGpu(ramGb) {
  // 1. NVIDIA cards: the most exact reading, straight from the driver.
  const smi = await runCommand('nvidia-smi', ['--query-gpu=name,memory.total', '--format=csv,noheader,nounits']);
  if (smi.ok) {
    const gpus = smi.stdout.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
      const [name, memory] = line.split(',').map((part) => part.trim());
      return { name, memoryMb: Number(memory) || 0 };
    }).filter((gpu) => gpu.name);
    if (gpus.length) {
      const totalMb = gpus.reduce((sum, gpu) => sum + gpu.memoryMb, 0);
      return {
        gpuName: gpus[0].name,
        gpuCount: gpus.length,
        vramGb: Math.round((totalMb / 1024) * 10) / 10,
        vramEstimated: false,
        source: 'nvidia-smi',
      };
    }
  }

  // 2. OS fallback: read the adapter name, then estimate VRAM from the model
  //    table. Unknown models stay at 0 GB unless --vram-gb is passed.
  const names = [];
  let source = 'OS fallback';
  if (process.platform === 'darwin') {
    source = 'system_profiler';
    const result = await runCommand('system_profiler', ['SPDisplaysDataType', '-json'], 9000);
    if (result.ok) {
      try {
        const data = JSON.parse(result.stdout);
        for (const item of data.SPDisplaysDataType || []) {
          const name = item.sppci_model || item._name || item.chipset || '';
          if (name) names.push(name);
        }
      } catch { /* ignore */ }
    }
  } else if (process.platform === 'linux') {
    source = 'lspci';
    const result = await runCommand('lspci', []);
    if (result.ok) {
      for (const line of result.stdout.split('\n')) {
        if (/VGA compatible controller|3D controller|Display controller/i.test(line)) {
          const match = line.match(/:\s*(.+)$/);
          if (match) names.push(match[1].trim());
        }
      }
    }
  } else if (process.platform === 'win32') {
    source = 'Win32_VideoController';
    const result = await runCommand('powershell.exe', ['-NoProfile', '-Command', 'Get-CimInstance Win32_VideoController | Select-Object Name | ConvertTo-Json -Compress'], 9000);
    if (result.ok) {
      try {
        let data = JSON.parse(result.stdout || '[]');
        if (!Array.isArray(data)) data = [data];
        for (const item of data) if (item?.Name) names.push(String(item.Name));
      } catch { /* ignore */ }
    }
  }

  const cleaned = names.map(cleanGpuName).filter((name) => name && !isSoftwareRenderer(name) && !/microsoft basic/i.test(name));
  if (!cleaned.length) {
    return { gpuName: 'No GPU detected (CPU only)', gpuCount: 0, vramGb: 0, vramEstimated: false, source: 'none' };
  }
  const primary = cleaned.find((name) => /nvidia|geforce|rtx|radeon|rx\s/i.test(name)) || cleaned[0];
  const estimate = estimateVramGb(primary, { ramGb });
  // Only trust the model table in the agent. Unknown adapters report 0 GB
  // instead of a made-up number; the member can pass --vram-gb.
  const perGpu = estimate.known ? estimate.vramGb : 0;
  return {
    gpuName: primary,
    gpuCount: estimate.gpu && perGpu > 0 ? cleaned.length : 0,
    vramGb: Math.round(perGpu * cleaned.length * 10) / 10,
    vramEstimated: true,
    source,
  };
}

function detectLocation(args) {
  if (args.city) {
    const known = findLocation(args.city.trim().toLowerCase().replace(/\s+/g, '-'))
      || findLocationByCity(args.city);
    const lat = Number.isFinite(args.lat) && args.lat >= -90 && args.lat <= 90 ? args.lat : (known ? known.lat : null);
    const lon = Number.isFinite(args.lon) && args.lon >= -180 && args.lon <= 180 ? args.lon : (known ? known.lon : null);
    return {
      city: known ? known.city : args.city.trim().slice(0, 60),
      country: args.country || (known ? known.country : ''),
      lat, lon,
    };
  }
  const guessed = guessLocationFromTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  const lat = Number.isFinite(args.lat) && args.lat >= -90 && args.lat <= 90 ? args.lat : guessed.lat;
  const lon = Number.isFinite(args.lon) && args.lon >= -180 && args.lon <= 180 ? args.lon : guessed.lon;
  return { city: guessed.city, country: args.country || guessed.country, lat, lon };
}

function findLocationByCity(city) {
  const wanted = String(city).trim().toLowerCase();
  return LOCATIONS.find((l) => l.city.toLowerCase() === wanted || l.id === wanted) || null;
}

async function detectHardware(args) {
  const cpuList = os.cpus();
  const cpuCores = typeof os.availableParallelism === 'function' ? os.availableParallelism() : cpuList.length;
  const cpuName = (cpuList[0]?.model || os.arch()).replace(/\s+/g, ' ').trim().slice(0, 80);
  const ramGb = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10;
  const gpu = await detectGpu(ramGb);

  if (args.gpuName) gpu.gpuName = args.gpuName.trim().slice(0, 80);
  if (Number.isFinite(args.vramGb)) {
    gpu.vramGb = Math.min(2048, Math.max(0, Math.round(args.vramGb * 10) / 10));
    gpu.vramEstimated = false;
    gpu.source = 'manual override';
    if (gpu.vramGb > 0) {
      if (!gpu.gpuCount) gpu.gpuCount = 1;
      if (!args.gpuName && (!gpu.gpuName || /No GPU/i.test(gpu.gpuName))) gpu.gpuName = 'GPU (set with --vram-gb)';
    } else {
      gpu.gpuCount = 0;
    }
  }
  if (gpu.gpuCount > 0 && gpu.vramGb <= 0) gpu.gpuCount = 0;

  return {
    hardware: {
      gpuName: gpu.gpuName,
      gpuCount: gpu.gpuCount,
      vramGb: gpu.vramGb,
      cpuCores: Math.max(1, cpuCores),
      cpuName,
      ramGb: Math.max(0.1, ramGb),
      os: prettyOs(),
    },
    gpuMeta: gpu,
    name: (args.name || os.hostname() || 'rig').trim().slice(0, 40),
    location: detectLocation(args),
  };
}

function toAgentWsUrl(server, token) {
  let url;
  try { url = new URL(server); } catch { throw new Error('--server must be a full URL, for example http://localhost:8787'); }
  if (url.protocol === 'http:') url.protocol = 'ws:';
  else if (url.protocol === 'https:') url.protocol = 'wss:';
  else if (url.protocol !== 'ws:' && url.protocol !== 'wss:') throw new Error('--server must start with http://, https://, ws:// or wss://');
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/agent`;
  url.searchParams.set('token', token);
  return url.toString();
}

function httpOrigin(server) {
  try {
    const url = new URL(server);
    if (url.protocol === 'ws:') url.protocol = 'http:';
    if (url.protocol === 'wss:') url.protocol = 'https:';
    return url.origin;
  } catch { return server; }
}

const log = (...args) => console.log('[rigshare-agent]', ...args);

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); } catch (error) {
    console.error(`Error: ${error.message}\n`);
    console.error(HELP);
    process.exit(2);
  }
  if (args.help) { console.log(HELP); return; }
  if (!args.token || args.token.length < 8) {
    console.error('Error: --token is required and must be at least 8 characters.');
    console.error('Copy the agent command from "Your share" in the dashboard, or pick your own private token.\n');
    console.error(HELP);
    process.exit(2);
  }
  if (!/^[A-Za-z0-9_.:-]{8,128}$/.test(args.token)) {
    console.error('Error: --token may only use letters, numbers, "_", ".", ":" and "-" (8 to 128 characters).');
    process.exit(2);
  }

  let agentUrl;
  try { agentUrl = toAgentWsUrl(args.server, args.token); } catch (error) {
    console.error(`Error: ${error.message}`);
    process.exit(2);
  }

  log(`RigShare agent v${VERSION} · ${args.dryRun ? 'DRY RUN (no jobs accepted)' : 'live (simulated jobs only)'}`);
  log('Reading hardware…');
  const { hardware, gpuMeta, name, location } = await detectHardware(args);
  log(`GPU: ${hardware.gpuName}${hardware.gpuCount > 1 ? ` × ${hardware.gpuCount}` : ''} · ${hardware.vramGb || 0} GB VRAM${gpuMeta.vramEstimated && hardware.vramGb ? ' (estimated from model)' : ''} · source: ${gpuMeta.source}`);
  log(`CPU: ${hardware.cpuName} · ${hardware.cpuCores} logical cores`);
  log(`RAM: ${hardware.ramGb} GB · OS: ${hardware.os}`);
  log(`Location: ${location.city}${location.country ? `, ${location.country}` : ''}${location.lat === null ? ' (no map point)' : ''}`);
  if (args.dryRun) log('DRY RUN is on. This agent reports heartbeats but will refuse every job.');

  let ws = null;
  let registeredNodeId = null;
  let stopping = false;
  let reconnectDelay = 1000;
  let heartbeatTimer = null;
  let reconnectTimer = null;
  const runningJobs = new Set();

  const send = (payload) => {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
  };

  const clearHeartbeat = () => {
    if (heartbeatTimer) clearInterval(heartbeatTimer);
    heartbeatTimer = null;
  };

  const handleJob = (job) => {
    if (!job || typeof job.id !== 'string') return;
    if (args.dryRun) {
      log(`job ${job.id} offered, declined: dry run never accepts jobs`);
      send({ type: 'job_declined', jobId: job.id, reason: 'Agent is in --dry-run mode' });
      return;
    }
    if (runningJobs.has(job.id)) return;
    runningJobs.add(job.id);
    const started = Date.now();
    const runMs = Math.max(0, Number(job.runMs) || 3000);
    const dueAt = (Number(job.startedAt) || started) + runMs;
    const wait = Math.max(0, dueAt - started);
    log(`job ${job.id} accepted: "${job.title}" · needs ${job.vramGb} GB VRAM · ${SIMULATION_NOTE}`);
    setTimeout(() => {
      const resultHash = simulatedResultHash(job.id, registeredNodeId);
      const elapsed = ((Date.now() - started) / 1000).toFixed(1);
      runningJobs.delete(job.id);
      send({ type: 'result', jobId: job.id, resultHash, simulated: true });
      log(`job ${job.id} finished in ${elapsed}s · sha256 ${resultHash.slice(0, 16)}… · returned to server`);
    }, wait);
  };

  const connect = () => {
    if (stopping) return;
    log(`connecting to ${httpOrigin(args.server)}…`);
    ws = new WebSocket(agentUrl, { handshakeTimeout: 10_000 });

    ws.on('open', () => {
      reconnectDelay = 1000;
      send({
        type: 'hello', name, agentVersion: VERSION, hostname: os.hostname(), dryRun: args.dryRun,
        hardware, location, simulated: true,
      });
    });

    ws.on('message', (raw) => {
      let msg;
      try { msg = JSON.parse(String(raw)); } catch { return; }
      if (msg.type === 'registered') {
        registeredNodeId = msg.nodeId;
        log(`registered as node ${msg.nodeId} ("${msg.name}")`);
        log(msg.dryRun ? 'Status: DRY RUN · no jobs will be accepted.' : 'Status: LIVE · ready for simulated jobs.');
        log(`Pool rate: ${msg.pricePerGpuHour} credits per GPU-hour · owner share ${msg.ownerSharePct}% · network share ${msg.networkSharePct}%`);
        log(`Dashboard: ${httpOrigin(args.server)}`);
        clearHeartbeat();
        heartbeatTimer = setInterval(() => send({ type: 'heartbeat' }), HEARTBEAT_MS);
      } else if (msg.type === 'heartbeat_ack') {
        // quiet: heartbeats are logged only when they fail
      } else if (msg.type === 'job') {
        handleJob(msg.job);
      } else if (msg.type === 'error') {
        console.error(`[rigshare-agent] server error: ${msg.error}`);
      }
    });

    ws.on('close', () => {
      clearHeartbeat();
      registeredNodeId = null;
      if (stopping) return;
      log(`disconnected from server · retrying in ${Math.round(reconnectDelay / 1000)}s`);
      reconnectTimer = setTimeout(connect, reconnectDelay);
      reconnectDelay = Math.min(reconnectDelay * 2, 15_000);
    });

    ws.on('error', (error) => {
      if (!stopping) console.error(`[rigshare-agent] connection error: ${error.message}`);
    });
  };

  const stop = (signal) => {
    if (stopping) return;
    stopping = true;
    clearHeartbeat();
    if (reconnectTimer) clearTimeout(reconnectTimer);
    try { ws?.close(1000, 'agent stopping'); } catch { /* ignore */ }
    log(`${signal} received, agent stopping.`);
    // Give the close handshake a moment, then exit with a ref'd timer.
    setTimeout(() => process.exit(0), 400);
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));

  connect();
}

main().catch((error) => {
  console.error('[rigshare-agent] fatal:', error.message || error);
  process.exit(1);
});
