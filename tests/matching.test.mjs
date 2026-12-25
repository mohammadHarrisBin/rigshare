import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ONLINE_WINDOW_MS, freeVramGb, isNodeEligible, matchQueuedJobs, pickNodeForJob, trustScore,
} from '../server/matching.mjs';

const NOW = 1_800_000_000_000;

function node(overrides = {}) {
  return {
    id: 'nd_a', name: 'rig-a', is_demo: 0, dry_run: 0, jobs_enabled: 1, vram_gb: 24,
    last_seen: NOW, joined_at: NOW - 3600_000, uptime_seconds: 3600,
    jobs_done: 10, jobs_failed: 0, rating_sum: 48, rating_count: 10,
    ...overrides,
  };
}

function job(overrides = {}) {
  return { id: 'job_a', vram_gb: 8, is_demo: 0, status: 'queued', created_at: NOW, ...overrides };
}

test('matches a queued job to a node with enough VRAM', () => {
  const picked = pickNodeForJob([node()], job({ vram_gb: 8 }), [], { now: NOW });
  assert.equal(picked.id, 'nd_a');
});

test('does not match a job that needs more VRAM than the node has', () => {
  const picked = pickNodeForJob([node({ vram_gb: 8 })], job({ vram_gb: 12 }), [], { now: NOW });
  assert.equal(picked, null);
});

test('running jobs reserve VRAM and free it for later matches', () => {
  const running = [{ id: 'job_r', node_id: 'nd_a', vram_gb: 8, status: 'running' }];
  assert.equal(freeVramGb(node(), running), 16);
  assert.equal(pickNodeForJob([node()], job({ vram_gb: 20 }), running, { now: NOW }), null);
  assert.equal(pickNodeForJob([node()], job({ vram_gb: 16 }), running, { now: NOW }).id, 'nd_a');
  // A finished job no longer reserves VRAM.
  const done = [{ id: 'job_d', node_id: 'nd_a', vram_gb: 24, status: 'done' }];
  assert.equal(pickNodeForJob([node()], job({ vram_gb: 24 }), done, { now: NOW }).id, 'nd_a');
});

test('dry-run nodes are never given jobs', () => {
  const dry = node({ dry_run: 1 });
  assert.equal(isNodeEligible(dry, job(), [], { now: NOW }), false);
  assert.equal(pickNodeForJob([dry], job(), [], { now: NOW }), null);
});

test('disabled nodes are skipped', () => {
  assert.equal(pickNodeForJob([node({ jobs_enabled: 0 })], job(), [], { now: NOW }), null);
});

test('offline nodes are skipped, online window is inclusive', () => {
  const offline = node({ last_seen: NOW - ONLINE_WINDOW_MS - 1, offline_notified: 1 });
  const edge = node({ id: 'nd_edge', last_seen: NOW - ONLINE_WINDOW_MS });
  assert.equal(pickNodeForJob([offline], job(), [], { now: NOW }), null);
  assert.equal(pickNodeForJob([edge], job(), [], { now: NOW }).id, 'nd_edge');
});

test('demo and real scopes never mix', () => {
  const demoNode = node({ id: 'nd_demo', is_demo: 1 });
  const realNode = node({ id: 'nd_real', is_demo: 0 });
  assert.equal(pickNodeForJob([demoNode], job({ is_demo: 0 }), [], { now: NOW }), null);
  assert.equal(pickNodeForJob([realNode], job({ is_demo: 1 }), [], { now: NOW }), null);
  assert.equal(pickNodeForJob([demoNode, realNode], job({ is_demo: 1 }), [], { now: NOW }).id, 'nd_demo');
  assert.equal(pickNodeForJob([demoNode, realNode], job({ is_demo: 0 }), [], { now: NOW }).id, 'nd_real');
});

test('best fit wins: smallest free VRAM that still fits', () => {
  const big = node({ id: 'nd_big', vram_gb: 48 });
  const medium = node({ id: 'nd_medium', vram_gb: 16 });
  const small = node({ id: 'nd_small', vram_gb: 8 });
  const picked = pickNodeForJob([big, medium, small], job({ vram_gb: 8 }), [], { now: NOW });
  assert.equal(picked.id, 'nd_small');
  const picked12 = pickNodeForJob([big, medium, small], job({ vram_gb: 12 }), [], { now: NOW });
  assert.equal(picked12.id, 'nd_medium');
});

test('when free VRAM is equal, higher trust wins', () => {
  const low = node({ id: 'nd_low', vram_gb: 24, uptime_seconds: 100, jobs_done: 0, jobs_failed: 5, rating_sum: 15, rating_count: 5 });
  const high = node({ id: 'nd_high', vram_gb: 24, uptime_seconds: 3600, jobs_done: 20, jobs_failed: 0, rating_sum: 98, rating_count: 20 });
  assert.ok(trustScore(high, NOW) > trustScore(low, NOW));
  assert.equal(pickNodeForJob([low, high], job({ vram_gb: 8 }), [], { now: NOW }).id, 'nd_high');
});

test('trust score stays between 0 and 100 and gives a neutral start', () => {
  const fresh = node({ joined_at: NOW - 1000, last_seen: NOW, uptime_seconds: 1, jobs_done: 0, jobs_failed: 0, rating_sum: 0, rating_count: 0 });
  assert.equal(trustScore(fresh, NOW), 84);
  const perfect = node({ uptime_seconds: 3600, jobs_done: 10, jobs_failed: 0, rating_sum: 50, rating_count: 10 });
  assert.equal(trustScore(perfect, NOW), 100);
  const bad = node({ uptime_seconds: 0, jobs_done: 0, jobs_failed: 10, rating_sum: 5, rating_count: 10 });
  assert.ok(trustScore(bad, NOW) >= 0 && trustScore(bad, NOW) <= 100);
});

test('matching a queue never promises the same VRAM twice', () => {
  const nodes = [node({ id: 'nd_only', vram_gb: 16 })];
  const queued = [
    job({ id: 'job_1', vram_gb: 10, created_at: NOW - 30 }),
    job({ id: 'job_2', vram_gb: 8, created_at: NOW - 20 }),
    job({ id: 'job_3', vram_gb: 6, created_at: NOW - 10 }),
    job({ id: 'job_4', vram_gb: 6, created_at: NOW }),
  ];
  const assignments = matchQueuedJobs(nodes, queued, [], { now: NOW });
  assert.deepEqual(assignments.map((a) => a.jobId), ['job_1', 'job_3']);
  assert.ok(assignments.every((a) => a.nodeId === 'nd_only'));
});

test('queue matching serves different nodes and leaves unmatched jobs queued', () => {
  const nodes = [
    node({ id: 'nd_small', vram_gb: 8 }),
    node({ id: 'nd_big', vram_gb: 24 }),
  ];
  const queued = [
    job({ id: 'job_a', vram_gb: 8, created_at: NOW - 40 }),
    job({ id: 'job_b', vram_gb: 24, created_at: NOW - 30 }),
    job({ id: 'job_c', vram_gb: 12, created_at: NOW - 20 }),
    job({ id: 'job_d', vram_gb: 8, created_at: NOW - 10 }),
  ];
  const assignments = matchQueuedJobs(nodes, queued, [], { now: NOW });
  assert.deepEqual(assignments, [
    { jobId: 'job_a', nodeId: 'nd_small' },
    { jobId: 'job_b', nodeId: 'nd_big' },
    // nd_big has 0 free, nd_small has 0 free: job_c and job_d must wait
  ]);
});
