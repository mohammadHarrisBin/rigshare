import test from 'node:test';
import assert from 'node:assert/strict';
import { openStore } from '../server/store.mjs';
import { PoolEngine } from '../server/engine.mjs';
import { buildState } from '../server/state.mjs';
import {
  MINING_FLUSH_CREDITS, MINING_RATE_PER_CORE_HOUR, miningCreditsPerHour, miningState, spareCpuCores, validateMiningSettings,
} from '../server/mining.mjs';

const NOW = 1_800_000_000_000;

function node(overrides = {}) {
  return {
    id: 'nd_m', name: 'miner', cpu_cores: 8, vram_gb: 16, reserve_cpu_cores: 2, reserve_vram_gb: 4,
    mining_enabled: 1, dry_run: 0, last_seen: NOW, joined_at: NOW - 3600_000, offline_notified: 0,
    ...overrides,
  };
}

test('spare cores are what remains after the buyer reserve', () => {
  assert.equal(spareCpuCores(node()), 6);
  assert.equal(spareCpuCores(node({ reserve_cpu_cores: 8 })), 0);
  assert.equal(spareCpuCores(node({ reserve_cpu_cores: 99 })), 0);
  assert.equal(spareCpuCores(node({ cpu_cores: 16, reserve_cpu_cores: 4 })), 12);
  assert.equal(miningCreditsPerHour(node()), 6 * MINING_RATE_PER_CORE_HOUR);
});

test('mining state is opt-in, offline-aware and pauses for a buyer job', () => {
  assert.equal(miningState(node({ mining_enabled: 0 }), { now: NOW }), 'off');
  assert.equal(miningState(node({ offline_notified: 1 }), { now: NOW }), 'offline');
  assert.equal(miningState(node({ reserve_cpu_cores: 8 }), { now: NOW }), 'no-spare');
  assert.equal(miningState(node(), { now: NOW, hasRunningJob: true }), 'paused');
  assert.equal(miningState(node(), { now: NOW, hasRunningJob: false }), 'mining');
});

test('mining settings require a buyer reserve and keep at least one spare core', () => {
  assert.deepEqual(validateMiningSettings(node(), { enabled: true, reserveCpuCores: 2, reserveVramGb: 4 }), {
    enabled: true, reserveCpuCores: 2, reserveVramGb: 4,
  });
  assert.throws(() => validateMiningSettings(node(), { enabled: true, reserveCpuCores: 0, reserveVramGb: 0 }), /at least 1 CPU core/);
  assert.throws(() => validateMiningSettings(node(), { enabled: true, reserveCpuCores: 8, reserveVramGb: 0 }), /at most 7/);
  assert.throws(() => validateMiningSettings(node({ cpu_cores: 1 }), { enabled: true, reserveCpuCores: 1 }), /at least 2 CPU cores/);
  assert.throws(() => validateMiningSettings(node(), { enabled: true, reserveCpuCores: 2, reserveVramGb: 99 }), /cannot be more than/);
  assert.throws(() => validateMiningSettings(node({ dry_run: 1 }), { enabled: true, reserveCpuCores: 2 }), /Dry-run/);
  assert.equal(validateMiningSettings(node(), { enabled: false, reserveCpuCores: 2, reserveVramGb: 99 }).reserveVramGb, 16);
});

test('idle mining accrues, settles 85/15, and stops while a buyer job runs', () => {
  const store = openStore(':memory:', { seed: false, now: NOW });
  const engine = new PoolEngine(store, { now: () => NOW });
  let now = NOW;
  store.createNode({
    id: 'nd_m', name: 'miner', kind: 'browser', token: 'miner-token-12345', is_demo: false, gpu_name: '', gpu_count: 0,
    vram_gb: 16, cpu_cores: 8, cpu_name: 'Test CPU', ram_gb: 16, os: 'Linux', city: 'Test', last_seen: now,
    joined_at: now - 3600_000, transport: 'browser', reserve_cpu_cores: 2, reserve_vram_gb: 4,
  });
  const set = engine.setMining('nd_m', { enabled: true, reserveCpuCores: 2, reserveVramGb: 4 }, now);
  assert.equal(set.ok, true);

  // 6 spare cores × 40 cr/core-hour = 240 cr/hour. 20 credits need 300 seconds.
  const heartbeat = () => engine.pollBrowser(store.getNode('nd_m'), now);
  for (let i = 0; i < 299; i++) {
    now += 1000;
    heartbeat();
    engine.tick(now);
  }
  let state = buildState(store, { includeDemo: false, now, offlineMs: 45_000 });
  assert.equal(state.nodes[0].mining.creditedCredits, 0);
  assert.ok(state.nodes[0].mining.pendingCredits > 19.9 && state.nodes[0].mining.pendingCredits < 20);

  now += 1000;
  heartbeat();
  engine.tick(now);
  state = buildState(store, { includeDemo: false, now, offlineMs: 45_000 });
  assert.equal(state.nodes[0].mining.creditedCredits, MINING_FLUSH_CREDITS);
  assert.equal(state.nodes[0].balanceCredits, 17);
  assert.equal(state.mining.ownerCredits, 17);
  assert.equal(state.mining.networkCredits, 3);
  assert.equal(state.earnings.miningCredits, 20);
  const miningRows = state.earnings.payouts.filter((p) => p.source === 'mining');
  assert.equal(miningRows.length, 2);
  assert.equal(miningRows.reduce((sum, p) => sum + p.amountCredits, 0), 20);
  assert.equal(state.mining.activeNodes, 1);

  // A buyer job lands on the same mining node and pauses accrual at once.
  const job = engine.submitJob({ title: 'Buyer job', model: 'test/model', vramGb: 4, gpuHours: 1, isDemo: false, requester: 'Buyer' }, now);
  now += 1000;
  heartbeat();
  engine.tick(now);
  let paused = buildState(store, { includeDemo: false, now, offlineMs: 45_000 });
  assert.equal(paused.jobs.find((j) => j.id === job.id).status, 'running');
  assert.equal(paused.nodes[0].mining.state, 'paused');
  assert.equal(paused.mining.pausedNodes, 1);
  const pendingAtPause = paused.nodes[0].mining.pendingCredits;

  for (let i = 0; i < 9; i++) {
    now += 1000;
    heartbeat();
    engine.tick(now);
  }
  paused = buildState(store, { includeDemo: false, now, offlineMs: 45_000 });
  assert.equal(paused.nodes[0].mining.creditedCredits, MINING_FLUSH_CREDITS);
  assert.equal(paused.nodes[0].mining.pendingCredits, pendingAtPause);

  // Once the buyer job finishes, mining resumes on the spare cores.
  const done = engine.completeJob(job.id, 'a'.repeat(64), { now, expectedNodeId: 'nd_m' });
  assert.equal(done.changed, true);
  now += 1000;
  heartbeat();
  engine.tick(now);
  const resumed = buildState(store, { includeDemo: false, now, offlineMs: 45_000 });
  assert.equal(resumed.nodes[0].mining.state, 'mining');
  assert.ok(resumed.nodes[0].mining.pendingCredits > pendingAtPause);
  store.close();
});
