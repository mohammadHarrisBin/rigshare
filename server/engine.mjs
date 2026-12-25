// The pool engine: heartbeats, matching, simulated work, settlement and events.
// State lives in SQLite; this class is the only place that changes it.

import { buildPayoutEntries, creditsToUsd, jobCredits, OWNER_SHARE, splitPayment } from './ledger.mjs';
import { clamp, isOnline, pickNodeForJob } from './matching.mjs';
import {
  MINING_FLUSH_CREDITS, MINING_RATE_PER_CORE_HOUR, miningState, spareCpuCores, validateMiningSettings,
} from './mining.mjs';
import { simulatedResultHash } from '../shared/sim-hash.mjs';
import { makeId } from './store.mjs';

const BROWSER_RESULT_GRACE_MS = 9000;
const AGENT_RESULT_GRACE_MS = 13000;

export function runTimeForJob(vramGb, gpuHours) {
  return Math.round(clamp(3600 + Number(vramGb) * 110 + Number(gpuHours) * 1300, 4500, 11000));
}

export class PoolEngine {
  constructor(store, { broadcast = () => {}, offlineMs = 45_000, now = () => Date.now(), log = () => {} } = {}) {
    this.store = store;
    this.broadcast = broadcast;
    this.offlineMs = offlineMs;
    this.now = now;
    this.log = log;
    this.agentSockets = new Map();
    this.timer = null;
    this.lastDemoTouch = this.now();
    this.lastPrune = this.now();
    this.matching = false;
    this.ticking = false;
  }

  start() {
    if (this.timer) return;
    this.lastDemoTouch = this.now();
    this.timer = setInterval(() => {
      try { this.tick(); } catch (error) { console.error('[engine] tick failed:', error); }
    }, 1000);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  notify() {
    try { this.broadcast({ type: 'invalidate' }); } catch { /* a dead client must not stop the pool */ }
  }

  // ---------- agents ----------
  registerAgent(socket, token, hello, now = this.now()) {
    const previous = this.store.getNodeByToken(token);
    const wasOffline = Boolean(previous && (now - previous.last_seen > this.offlineMs || previous.offline_notified));
    const registered = this.store.upsertAgentNode({
      token,
      hardware: hello.hardware,
      location: hello.location,
      dryRun: hello.dryRun,
      agentName: hello.name,
      now,
    });
    let node = registered.node;
    const { created, upgraded } = registered;
    this.agentSockets.set(node.id, socket);

    // An agent started with --mine opts the node in to background mining.
    if (hello.mining && hello.mining.enabled) {
      try {
        const cfg = validateMiningSettings(node, hello.mining);
        node = this.store.updateNode(node.id, {
          mining_enabled: cfg.enabled, reserve_cpu_cores: cfg.reserveCpuCores, reserve_vram_gb: cfg.reserveVramGb,
        });
        const spare = spareCpuCores(node);
        this.store.insertEvent({
          type: 'mining_on',
          message: `${node.name} opted in to background mining · ${spare} spare core${spare === 1 ? '' : 's'} · ${cfg.reserveCpuCores} core${cfg.reserveCpuCores === 1 ? '' : 's'} + ${cfg.reserveVramGb} GB VRAM kept for buyers`,
          nodeId: node.id, isDemo: false, createdAt: now,
        });
      } catch (error) {
        this.log(`mining settings rejected for ${node.name}: ${error.message}`);
      }
    }

    let event = null;
    if (created) {
      event = {
        type: 'node_joined',
        message: hello.dryRun
          ? `${node.name} connected in dry-run mode · reports hardware, accepts no jobs`
          : `${node.name} joined the pool with the agent · ${node.city}${node.country ? `, ${node.country}` : ''}`,
        nodeId: node.id, isDemo: false,
      };
    } else if (upgraded) {
      event = {
        type: 'node_upgraded',
        message: `${node.name} switched from a browser tab to the RigShare agent${hello.dryRun ? ' (dry run: no jobs)' : ''}`,
        nodeId: node.id, isDemo: false,
      };
    } else if (wasOffline) {
      event = { type: 'node_online', message: `${node.name} is back online`, nodeId: node.id, isDemo: false };
    }
    if (event) this.store.insertEvent({ ...event, createdAt: now });
    this.notify();
    this.tryMatch(now);
    return { node, created, upgraded, wasOffline };
  }

  unregisterAgent(socket, nodeId) {
    if (!nodeId) return;
    if (this.agentSockets.get(nodeId) !== socket) return;
    this.agentSockets.delete(nodeId);
    const node = this.store.getNode(nodeId);
    if (!node || node.kind !== 'agent' || node.offline_notified) return;
    const now = this.now();
    this.store.markOffline(nodeId);
    this.store.insertEvent({ type: 'node_offline', message: `${node.name} went offline · agent disconnected`, nodeId, isDemo: false, createdAt: now });
    this.notify();
  }

  agentHeartbeat(nodeId, now = this.now()) {
    const node = this.store.getNode(nodeId);
    if (!node) return null;
    const wasOnline = isOnline(node, now, this.offlineMs);
    const result = this.store.touchNode(nodeId, now, 'agent');
    if (!wasOnline) {
      this.store.insertEvent({ type: 'node_online', message: `${node.name} is back online`, nodeId, isDemo: false, createdAt: now });
      this.notify();
      this.tryMatch(now);
    }
    return result?.node || null;
  }

  // Heartbeat from a browser tab. It also returns any job assigned to it.
  pollBrowser(node, now = this.now()) {
    const wasOnline = isOnline(node, now, this.offlineMs);
    const result = this.store.touchNode(node.id, now, 'browser');
    if (!wasOnline) {
      this.store.insertEvent({ type: 'node_online', message: `${node.name} is back online`, nodeId: node.id, isDemo: false, createdAt: now });
      this.notify();
      this.tryMatch(now);
    }
    const job = this.store.getNextJobForNode(node.id);
    return { node: result?.node || node, job, wasOnline };
  }

  // ---------- jobs ----------
  submitJob({ title, model, vramGb, gpuHours, isDemo, requester }, now = this.now()) {
    const job = this.store.insertJob({
      title,
      model,
      vram_gb: vramGb,
      gpu_hours: gpuHours,
      status: 'queued',
      is_demo: Boolean(isDemo),
      requester: requester || (isDemo ? 'Demo user' : 'Guest'),
      price_per_gpu_hour: this.store.getRate(),
      credits: 0,
      run_ms: runTimeForJob(vramGb, gpuHours),
      created_at: now,
    });
    this.store.insertEvent({
      type: 'job_submitted',
      message: `Job queued: ${title} · needs ${vramGb} GB VRAM`,
      jobId: job.id, isDemo: Boolean(isDemo), createdAt: now,
    });
    this.notify();
    // Leave matching to the one-second tick, so a new job is visible as
    // "queued" first and then moves to "running" over the live connection.
    return this.store.getJob(job.id);
  }

  agentReady(node) {
    if (node.is_demo || node.kind !== 'agent') return true;
    const socket = this.agentSockets.get(node.id);
    return Boolean(socket && socket.readyState === 1);
  }

  tryMatch(now = this.now()) {
    if (this.matching) return 0;
    this.matching = true;
    let assigned = 0;
    try {
      for (let guard = 0; guard < 60; guard++) {
        const queued = this.store.listQueuedJobs({ includeDemo: true });
        if (!queued.length) break;
        const running = this.store.listRunningJobs();
        const cache = new Map();
        let picked = null;
        for (const job of queued) {
          const scope = job.is_demo ? 'demo' : 'real';
          if (!cache.has(scope)) {
            const all = this.store.listNodes({ includeDemo: job.is_demo ? true : false });
            const nodes = job.is_demo
              ? all.filter((n) => n.is_demo === 1)
              : all.filter((n) => n.is_demo === 0 && this.agentReady(n));
            cache.set(scope, nodes);
          }
          const node = pickNodeForJob(cache.get(scope), job, running, { now, offlineMs: this.offlineMs });
          if (node) { picked = { job, node }; break; }
        }
        if (!picked) break;
        this.assignJob(picked.job, picked.node, now);
        assigned += 1;
      }
    } finally {
      this.matching = false;
    }
    if (assigned > 0) this.notify();
    return assigned;
  }

  assignJob(job, node, now) {
    this.store.tx(() => {
      this.store.updateJob(job.id, { status: 'running', node_id: node.id, started_at: now });
      this.store.insertEvent({
        type: 'job_started',
        message: `Job started: ${job.title} on ${node.name}`,
        nodeId: node.id, jobId: job.id, isDemo: Boolean(job.is_demo), createdAt: now,
      });
    });
    if (!job.is_demo && node.kind === 'agent') {
      const socket = this.agentSockets.get(node.id);
      if (socket && socket.readyState === 1) {
        socket.send(JSON.stringify({
          type: 'job',
          job: {
            id: job.id, title: job.title, model: job.model, vramGb: job.vram_gb, gpuHours: job.gpu_hours,
            runMs: job.run_ms, startedAt: now, simulated: true,
          },
        }));
      }
    }
  }

  // Finish a running job and write the payout ledger rows atomically.
  completeJob(jobId, resultHash, { now = this.now(), expectedNodeId = null, skipMatch = false } = {}) {
    const cleanHash = String(resultHash || '').toLowerCase();
    if (!/^[0-9a-f]{64}$/.test(cleanHash)) return { changed: false, error: 'invalid_hash' };

    const outcome = this.store.tx(() => {
      const job = this.store.getJob(jobId);
      if (!job) return { changed: false, error: 'not_found' };
      if (job.status === 'done') return { changed: false, alreadyDone: true, job };
      if (job.status !== 'running') return { changed: false, error: 'not_running', job };
      if (expectedNodeId && job.node_id !== expectedNodeId) return { changed: false, error: 'wrong_node', job };
      const node = job.node_id ? this.store.getNode(job.node_id) : null;
      if (!node) return { changed: false, error: 'no_node', job };

      const rating = 4.4 + (parseInt(cleanHash.slice(0, 2), 16) % 6) / 10;
      const total = job.credits > 0 ? job.credits : jobCredits(job.price_per_gpu_hour, job.gpu_hours);
      const split = splitPayment(total, OWNER_SHARE);
      this.store.updateJob(jobId, {
        status: 'done', result_hash: cleanHash, finished_at: now, credits: split.totalCredits, rating, error: null,
      });
      for (const entry of buildPayoutEntries({
        jobId, nodeId: node.id, totalCredits: split.totalCredits, ownerShare: OWNER_SHARE, isDemo: Boolean(job.is_demo), createdAt: now,
      })) {
        this.store.insertLedger(entry);
      }
      this.store.updateNode(node.id, {
        jobs_done: (node.jobs_done || 0) + 1,
        rating_sum: (node.rating_sum || 0) + rating,
        rating_count: (node.rating_count || 0) + 1,
      });
      const event = this.store.insertEvent({
        type: 'job_finished',
        message: `Job finished: ${job.title} on ${node.name} · +${split.ownerCredits} cr to owner`,
        nodeId: node.id, jobId, isDemo: Boolean(job.is_demo), createdAt: now,
      });
      return { changed: true, job: this.store.getJob(jobId), nodeId: node.id, split, rating, event };
    });

    if (outcome.changed) {
      this.notify();
      if (!skipMatch) this.tryMatch(now);
    }
    return outcome;
  }

  failJob(jobId, reason, { now = this.now(), expectedNodeId = null, skipMatch = false } = {}) {
    const outcome = this.store.tx(() => {
      const job = this.store.getJob(jobId);
      if (!job) return { changed: false, error: 'not_found' };
      if (job.status !== 'running') return { changed: false, error: 'not_running', job };
      if (expectedNodeId && job.node_id !== expectedNodeId) return { changed: false, error: 'wrong_node', job };
      this.store.updateJob(jobId, { status: 'failed', finished_at: now, error: String(reason || 'Job failed').slice(0, 160) });
      if (job.node_id) {
        const node = this.store.getNode(job.node_id);
        if (node) this.store.updateNode(node.id, { jobs_failed: (node.jobs_failed || 0) + 1 });
      }
      const event = this.store.insertEvent({
        type: 'job_failed',
        message: `Job failed: ${job.title} · ${reason || 'unknown error'}`,
        nodeId: job.node_id, jobId, isDemo: Boolean(job.is_demo), createdAt: now,
      });
      return { changed: true, job: this.store.getJob(jobId), event };
    });
    if (outcome.changed) {
      this.notify();
      if (!skipMatch) this.tryMatch(now);
    }
    return outcome;
  }

  resetDemo(now = this.now()) {
    this.store.resetDemo(now);
    this.lastDemoTouch = now;
    this.notify();
    this.tryMatch(now);
  }

  // Owner-controlled opt-in. The token check happens in the HTTP layer.
  setMining(nodeId, input, now = this.now()) {
    const node = this.store.getNode(nodeId);
    if (!node) return { ok: false, error: 'Node not found' };
    let cfg;
    try { cfg = validateMiningSettings(node, input); } catch (error) {
      return { ok: false, error: error.message || 'Invalid mining settings' };
    }
    const enabled = cfg.enabled ? 1 : 0;
    const unchanged = Number(node.mining_enabled) === enabled
      && Number(node.reserve_cpu_cores) === cfg.reserveCpuCores
      && Number(node.reserve_vram_gb) === cfg.reserveVramGb;
    if (unchanged) return { ok: true, node };

    const updated = this.store.updateNode(nodeId, {
      mining_enabled: cfg.enabled,
      reserve_cpu_cores: cfg.reserveCpuCores,
      reserve_vram_gb: cfg.reserveVramGb,
    });
    const spare = spareCpuCores(updated);
    this.store.insertEvent({
      type: cfg.enabled ? 'mining_on' : 'mining_off',
      message: cfg.enabled
        ? `${updated.name} opted in to background mining · ${spare} spare core${spare === 1 ? '' : 's'} · ${cfg.reserveCpuCores} core${cfg.reserveCpuCores === 1 ? '' : 's'} + ${cfg.reserveVramGb} GB VRAM kept for buyers`
        : `${updated.name} turned off background mining`,
      nodeId, isDemo: false, createdAt: now,
    });
    this.notify();
    return { ok: true, node: updated };
  }

  // Add estimated mining credits for idle opted-in nodes. Mining yields to
  // buyers: any running job on the node pauses accrual for that node.
  accrueMining(now, delta) {
    if (delta <= 0) return 0;
    const busyNodeIds = new Set(this.store.listRunningJobs().map((job) => job.node_id).filter(Boolean));
    let flushes = 0;
    for (const node of this.store.listNodes({ includeDemo: true })) {
      if (!Number(node.mining_enabled)) continue;
      const state = miningState(node, { now, offlineMs: this.offlineMs, hasRunningJob: busyNodeIds.has(node.id) });
      if (state !== 'mining') continue;
      const spare = spareCpuCores(node);
      if (spare < 1) continue;

      const earned = (MINING_RATE_PER_CORE_HOUR * spare * delta) / 3600;
      let pending = (Number(node.mining_pending_credits) || 0) + earned;
      const seconds = (Number(node.mining_seconds) || 0) + delta;
      if (pending + 1e-9 < MINING_FLUSH_CREDITS) {
        this.store.updateNode(node.id, { mining_pending_credits: pending, mining_seconds: seconds });
        continue;
      }

      const flush = Math.floor((pending + 1e-9) / MINING_FLUSH_CREDITS) * MINING_FLUSH_CREDITS;
      pending = Math.max(0, pending - flush);
      this.store.tx(() => {
        this.store.updateNode(node.id, {
          mining_pending_credits: pending,
          mining_credited_credits: (Number(node.mining_credited_credits) || 0) + flush,
          mining_seconds: seconds,
        });
        const jobId = `mine_${node.id}_${now}`;
        const split = splitPayment(flush, OWNER_SHARE);
        for (const entry of buildPayoutEntries({
          jobId, nodeId: node.id, totalCredits: flush, ownerShare: OWNER_SHARE, isDemo: Boolean(node.is_demo), createdAt: now,
        })) {
          this.store.insertLedger({ ...entry, source: 'mining' });
        }
        this.store.insertEvent({
          type: 'mining_paid',
          message: `Background mining: ${node.name} · +${split.ownerCredits} cr owner · +${split.networkCredits} cr network (estimated)`,
          nodeId: node.id, jobId, isDemo: Boolean(node.is_demo), createdAt: now,
        });
      });
      flushes += 1;
    }
    if (flushes > 0) this.notify();
    return flushes;
  }

  // ---------- one-second tick ----------
  tick(now = this.now()) {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const delta = clamp((now - this.lastDemoTouch) / 1000, 0, 5);
      this.lastDemoTouch = now;
      if (delta > 0) this.store.touchDemoNodes(now, delta);

      // Real nodes that stopped sending heartbeats go offline once.
      for (const node of this.store.listNodes({ includeDemo: false })) {
        if (node.is_demo || node.offline_notified) continue;
        if (now - node.last_seen > this.offlineMs) {
          this.store.markOffline(node.id);
          this.store.insertEvent({
            type: 'node_offline', message: `${node.name} went offline · no heartbeat for ${Math.round(this.offlineMs / 1000)}s`,
            nodeId: node.id, isDemo: false, createdAt: now,
          });
          this.notify();
        }
      }

      const running = this.store.listRunningJobs();
      // Demo jobs are simulated by the server. Agent and browser jobs must
      // return their own hash before the deadline.
      for (const job of running) {
        if (job.is_demo) {
          if (now >= job.started_at + job.run_ms) {
            this.completeJob(job.id, simulatedResultHash(job.id, job.node_id), { now, skipMatch: true });
          }
          continue;
        }
        const node = job.node_id ? this.store.getNode(job.node_id) : null;
        if (!node) continue;
        const grace = node.kind === 'agent' ? AGENT_RESULT_GRACE_MS : BROWSER_RESULT_GRACE_MS;
        if (now > job.started_at + job.run_ms + grace) {
          this.failJob(job.id, node.kind === 'agent' ? 'Agent did not return a result in time' : 'Browser tab did not return a result in time', { now, skipMatch: true });
        }
      }

      this.tryMatch(now);
      this.accrueMining(now, delta);

      if (now - this.lastPrune > 60_000) {
        this.lastPrune = now;
        this.store.prune(now);
      }
    } finally {
      this.ticking = false;
    }
  }
}

export { creditsToUsd };
