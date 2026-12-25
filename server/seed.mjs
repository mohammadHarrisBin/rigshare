// Demo data. Everything created here is marked is_demo = 1, so the Demo
// toggle can hide it and the real network can be seen on its own.

import { buildPayoutEntries, DEFAULT_RATE, jobCredits } from './ledger.mjs';
import { simulatedResultHash } from '../shared/sim-hash.mjs';
import { LOCATIONS } from '../shared/locations.mjs';

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const DEMO_NODES = [
  { id: 'demo-blr-01', name: 'bengaluru-rig-01', gpu_name: 'NVIDIA GeForce RTX 4090', gpu_count: 1, vram_gb: 24, cpu_cores: 24, cpu_name: 'AMD Ryzen 9 7950X', ram_gb: 64, os: 'Ubuntu 24.04 (x64)', loc: 'bengaluru', days: 38, uptime: 0.988, mining: { reserveCpu: 8, reserveVram: 16 } },
  { id: 'demo-sin-02', name: 'singapore-edge-02', gpu_name: 'NVIDIA GeForce RTX 4080 SUPER', gpu_count: 1, vram_gb: 16, cpu_cores: 16, cpu_name: 'Intel Core i9-13900K', ram_gb: 32, os: 'Ubuntu 24.04 (x64)', loc: 'singapore', days: 34, uptime: 0.981, mining: { reserveCpu: 4, reserveVram: 8 } },
  { id: 'demo-fra-03', name: 'frankfurt-rig-03', gpu_name: 'NVIDIA GeForce RTX 3090', gpu_count: 1, vram_gb: 24, cpu_cores: 32, cpu_name: 'AMD Ryzen 9 5950X', ram_gb: 128, os: 'Debian 12 (x64)', loc: 'frankfurt', days: 29, uptime: 0.993, mining: { reserveCpu: 8, reserveVram: 16 } },
  { id: 'demo-aus-04', name: 'austin-dual-04', gpu_name: 'NVIDIA GeForce RTX 4090', gpu_count: 2, vram_gb: 48, cpu_cores: 24, cpu_name: 'Intel Core i9-14900K', ram_gb: 64, os: 'Windows 11 (x64)', loc: 'austin', days: 25, uptime: 0.974, mining: { reserveCpu: 12, reserveVram: 24 } },
  { id: 'demo-tor-05', name: 'toronto-a5000-05', gpu_name: 'NVIDIA RTX A5000', gpu_count: 1, vram_gb: 24, cpu_cores: 16, cpu_name: 'AMD Ryzen 7 5800X', ram_gb: 64, os: 'Ubuntu 22.04 (x64)', loc: 'toronto', days: 21, uptime: 0.985 },
  { id: 'demo-sao-06', name: 'saopaulo-4070-06', gpu_name: 'NVIDIA GeForce RTX 4070', gpu_count: 1, vram_gb: 12, cpu_cores: 12, cpu_name: 'Intel Core i5-13600K', ram_gb: 32, os: 'Fedora 41 (x64)', loc: 'sao-paulo', days: 17, uptime: 0.967, mining: { reserveCpu: 4, reserveVram: 6 } },
  { id: 'demo-tok-07', name: 'tokyo-3060-07', gpu_name: 'NVIDIA GeForce RTX 3060', gpu_count: 1, vram_gb: 12, cpu_cores: 16, cpu_name: 'AMD Ryzen 5 5600X', ram_gb: 32, os: 'Ubuntu 24.04 (x64)', loc: 'tokyo', days: 12, uptime: 0.971 },
  { id: 'demo-syd-08', name: 'sydney-7900xtx-08', gpu_name: 'AMD Radeon RX 7900 XTX', gpu_count: 1, vram_gb: 24, cpu_cores: 16, cpu_name: 'AMD Ryzen 7 7700X', ram_gb: 32, os: 'Arch Linux (x64)', loc: 'sydney', days: 8, uptime: 0.958, mining: { reserveCpu: 4, reserveVram: 16 } },
];

const DONE_TEMPLATES = [
  { title: 'Llama 3 8B · chat batch', model: 'meta-llama/Meta-Llama-3-8B-Instruct', vramGb: 8, gpuHours: 1 },
  { title: 'Mistral 7B · support replies', model: 'mistralai/Mistral-7B-Instruct-v0.3', vramGb: 6, gpuHours: 0.5 },
  { title: 'Whisper large-v3 · transcribe', model: 'openai/whisper-large-v3', vramGb: 6, gpuHours: 0.5 },
  { title: 'Stable Diffusion XL · 4 images', model: 'stabilityai/stable-diffusion-xl-base-1.0', vramGb: 10, gpuHours: 1.5 },
  { title: 'Qwen2.5 14B · code review', model: 'Qwen/Qwen2.5-14B-Instruct', vramGb: 12, gpuHours: 2 },
  { title: 'Gemma 2 9B · eval run', model: 'google/gemma-2-9b-it', vramGb: 10, gpuHours: 1 },
  { title: 'Flux.1 dev · 2 images', model: 'black-forest-labs/FLUX.1-dev', vramGb: 16, gpuHours: 2 },
  { title: 'Llama 3 8B · RAG answers', model: 'meta-llama/Meta-Llama-3-8B-Instruct', vramGb: 8, gpuHours: 1.5 },
  { title: 'Whisper large-v3 · 1h podcast', model: 'openai/whisper-large-v3', vramGb: 6, gpuHours: 1 },
  { title: 'Qwen2.5 32B · SQL helper', model: 'Qwen/Qwen2.5-32B-Instruct', vramGb: 24, gpuHours: 3 },
  { title: 'Llama 3 8B · ticket triage', model: 'meta-llama/Meta-Llama-3-8B-Instruct', vramGb: 8, gpuHours: 0.5 },
  { title: 'Mistral 7B · doc summaries', model: 'mistralai/Mistral-7B-Instruct-v0.3', vramGb: 6, gpuHours: 1 },
];

function locById(id) {
  return LOCATIONS.find((l) => l.id === id);
}

export function seedDemoData(store, now = Date.now()) {
  const loc = Object.fromEntries(DEMO_NODES.map((n) => [n.id, locById(n.loc)]));
  const nodes = DEMO_NODES.map((n) => {
    const joinedAt = now - n.days * DAY - 3 * HOUR;
    return {
      id: n.id,
      name: n.name,
      kind: 'demo',
      is_demo: true,
      token: null,
      gpu_name: n.gpu_name,
      gpu_count: n.gpu_count,
      vram_gb: n.vram_gb,
      cpu_cores: n.cpu_cores,
      cpu_name: n.cpu_name,
      ram_gb: n.ram_gb,
      os: n.os,
      city: loc[n.id].city,
      country: loc[n.id].country,
      lat: loc[n.id].lat,
      lon: loc[n.id].lon,
      last_seen: now,
      joined_at: joinedAt,
      uptime_seconds: ((now - joinedAt) / 1000) * n.uptime,
      jobs_done: 0,
      jobs_failed: 0,
      rating_sum: 0,
      rating_count: 0,
      transport: 'demo',
      mining_enabled: Boolean(n.mining),
      reserve_cpu_cores: n.mining ? n.mining.reserveCpu : Math.max(1, Math.floor(n.cpu_cores / 4)),
      reserve_vram_gb: n.mining ? n.mining.reserveVram : 0,
      mining_pending_credits: 0,
      mining_credited_credits: 0,
      mining_seconds: 0,
    };
  });

  store.tx(() => {
    for (const node of nodes) {
      store.createNode(node);
      store.insertEvent({
        type: 'node_joined',
        message: `${node.name} joined the pool · ${node.city}, ${node.country}`,
        nodeId: node.id,
        isDemo: true,
        createdAt: node.joined_at,
      });
    }

    // 32 finished jobs spread over the last week, so balances and ratings
    // come from the same ledger rows the UI shows.
    for (let i = 0; i < 32; i++) {
      const tpl = DONE_TEMPLATES[i % DONE_TEMPLATES.length];
      const eligible = nodes.filter((n) => n.vram_gb >= tpl.vramGb);
      const node = eligible[(i + Math.floor(i / DONE_TEMPLATES.length)) % eligible.length];
      const finishedAt = now - (i + 1) * 4.2 * HOUR - ((i * 7) % 5) * 17 * 60 * 1000;
      const total = jobCredits(DEFAULT_RATE, tpl.gpuHours);
      const hash = simulatedResultHash(`demo-done-${i + 1}`, node.id);
      const rating = 4.4 + (parseInt(hash.slice(0, 2), 16) % 6) / 10;
      const row = store.insertJob({
        id: `demo-done-${String(i + 1).padStart(2, '0')}`,
        title: tpl.title,
        model: tpl.model,
        vram_gb: tpl.vramGb,
        gpu_hours: tpl.gpuHours,
        status: 'done',
        is_demo: true,
        requester: 'Demo user',
        node_id: node.id,
        result_hash: hash,
        price_per_gpu_hour: DEFAULT_RATE,
        credits: total,
        rating,
        run_ms: 5200,
        created_at: finishedAt - 95_000,
        started_at: finishedAt - 75_000,
        finished_at: finishedAt,
      });
      for (const entry of buildPayoutEntries({ jobId: row.id, nodeId: node.id, totalCredits: total, isDemo: true, createdAt: finishedAt })) {
        store.insertLedger(entry);
      }
      node.jobs_done += 1;
      node.rating_sum += rating;
      node.rating_count += 1;
      store.insertEvent({
        type: 'job_finished',
        message: `Job finished: ${tpl.title} on ${node.name} · +${Math.round(total * 0.85)} cr to owner`,
        nodeId: node.id,
        jobId: row.id,
        isDemo: true,
        createdAt: finishedAt,
      });
    }

    // Estimated background-mining history for the opted-in demo nodes.
    // These are demo credits only; the same 85/15 owner/network split applies.
    const miningTotals = [20, 40, 60];
    for (const node of nodes) {
      if (!node.mining_enabled) continue;
      let credited = 0;
      for (let k = 0; k < miningTotals.length; k++) {
        const total = miningTotals[k];
        const paidAt = now - (k + 1) * 7.5 * HOUR - (node.cpu_cores % 5) * 60 * 1000;
        const jobId = `mine-seed-${node.id}-${k + 1}`;
        for (const entry of buildPayoutEntries({ jobId, nodeId: node.id, totalCredits: total, isDemo: true, createdAt: paidAt })) {
          store.insertLedger({ ...entry, source: 'mining' });
        }
        credited += total;
        store.insertEvent({
          type: 'mining_paid',
          message: `Background mining: ${node.name} · +${Math.round(total * 0.85)} cr owner · +${total - Math.round(total * 0.85)} cr network (estimated)`,
          nodeId: node.id,
          jobId,
          isDemo: true,
          createdAt: paidAt,
        });
      }
      store.updateNode(node.id, { mining_credited_credits: credited, mining_seconds: node.cpu_cores * 3600 });
    }

    for (const node of nodes) {
      store.updateNode(node.id, {
        jobs_done: node.jobs_done,
        rating_sum: node.rating_sum,
        rating_count: node.rating_count,
        last_seen: now,
      });
    }

    // Two running jobs. The engine finishes them after run_ms.
    const running = [
      { id: 'demo-run-01', nodeId: 'demo-sin-02', title: 'Run Llama 3 8B · chat batch', model: 'meta-llama/Meta-Llama-3-8B-Instruct', vramGb: 8, gpuHours: 1, runMs: 16000, startedAgo: 2500, createdAgo: 9000 },
      { id: 'demo-run-02', nodeId: 'demo-sao-06', title: 'Stable Diffusion XL · 4 images', model: 'stabilityai/stable-diffusion-xl-base-1.0', vramGb: 10, gpuHours: 1.5, runMs: 22000, startedAgo: 5000, createdAgo: 15000 },
    ];
    for (const r of running) {
      const node = nodes.find((n) => n.id === r.nodeId);
      store.insertJob({
        id: r.id, title: r.title, model: r.model, vram_gb: r.vramGb, gpu_hours: r.gpuHours, status: 'running',
        is_demo: true, requester: 'Demo user', node_id: node.id, price_per_gpu_hour: DEFAULT_RATE, credits: 0,
        run_ms: r.runMs, created_at: now - r.createdAgo, started_at: now - r.startedAgo,
      });
      store.insertEvent({ type: 'job_submitted', message: `Job queued: ${r.title} · needs ${r.vramGb} GB VRAM`, nodeId: null, jobId: r.id, isDemo: true, createdAt: now - r.createdAgo });
      store.insertEvent({ type: 'job_started', message: `Job started: ${r.title} on ${node.name}`, nodeId: node.id, jobId: r.id, isDemo: true, createdAt: now - r.startedAgo });
    }

    // One job that no node can take yet (no demo node has 64 GB free), so the
    // queue state is visible on first load.
    store.insertJob({
      id: 'demo-queued-01', title: 'Run Llama 3 70B · chat batch', model: 'meta-llama/Meta-Llama-3-70B-Instruct',
      vram_gb: 64, gpu_hours: 4, status: 'queued', is_demo: true, requester: 'Demo user', price_per_gpu_hour: DEFAULT_RATE,
      credits: 0, run_ms: 9000, created_at: now - 6 * 60 * 1000,
    });
    store.insertEvent({ type: 'job_submitted', message: 'Job queued: Run Llama 3 70B · chat batch · needs 64 GB VRAM', jobId: 'demo-queued-01', isDemo: true, createdAt: now - 6 * 60 * 1000 });
  });
}
