import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CREDITS_PER_USD, DEFAULT_RATE, buildPayoutEntries, creditsToUsd, jobCredits, normalizeRate, splitPayment,
} from '../server/ledger.mjs';
import { sha256Hex, simulatedResultHash } from '../shared/sim-hash.mjs';
import { estimateVramGb, cleanGpuName } from '../shared/gpu-models.mjs';

test('85/15 split pays the node owner and the network', () => {
  assert.deepEqual(splitPayment(100), { totalCredits: 100, ownerCredits: 85, networkCredits: 15 });
  assert.deepEqual(splitPayment(120), { totalCredits: 120, ownerCredits: 102, networkCredits: 18 });
  assert.deepEqual(splitPayment(180), { totalCredits: 180, ownerCredits: 153, networkCredits: 27 });
});

test('split rounds the owner share and never loses or creates a credit', () => {
  assert.deepEqual(splitPayment(150), { totalCredits: 150, ownerCredits: 128, networkCredits: 22 });
  assert.deepEqual(splitPayment(1), { totalCredits: 1, ownerCredits: 1, networkCredits: 0 });
  for (let total = 0; total <= 500; total++) {
    const split = splitPayment(total);
    assert.equal(split.ownerCredits + split.networkCredits, total, `total ${total}`);
    assert.ok(split.ownerCredits >= 0 && split.networkCredits >= 0);
    assert.ok(split.ownerCredits >= split.networkCredits, `owner should get the larger part at total ${total}`);
  }
});

test('job price uses the rate per GPU-hour and snapshot rounding', () => {
  assert.equal(jobCredits(DEFAULT_RATE, 1), 120);
  assert.equal(jobCredits(DEFAULT_RATE, 0.5), 60);
  assert.equal(jobCredits(DEFAULT_RATE, 1.5), 180);
  assert.equal(jobCredits(DEFAULT_RATE, 0.25), 30);
  assert.equal(jobCredits(95, 1.5), 143);
  assert.equal(jobCredits(0, 1), 0);
  assert.equal(jobCredits(DEFAULT_RATE, 0), 0);
});

test('payout ledger entries add up to the job total', () => {
  const entries = buildPayoutEntries({ jobId: 'job_1', nodeId: 'nd_1', totalCredits: 180, isDemo: true, createdAt: 123 });
  assert.equal(entries.length, 2);
  assert.deepEqual(entries[0], { jobId: 'job_1', nodeId: 'nd_1', accountType: 'node', amountCredits: 153, isDemo: true, createdAt: 123 });
  assert.deepEqual(entries[1], { jobId: 'job_1', nodeId: null, accountType: 'network', amountCredits: 27, isDemo: true, createdAt: 123 });
  assert.equal(entries[0].amountCredits + entries[1].amountCredits, 180);
});

test('credits convert to estimated USD at 100 credits = $1.00', () => {
  assert.equal(CREDITS_PER_USD, 100);
  assert.equal(creditsToUsd(153), 1.53);
  assert.equal(creditsToUsd(0), 0);
  assert.equal(creditsToUsd(27), 0.27);
});

test('rate validation accepts whole credits and rejects bad input', () => {
  assert.equal(normalizeRate(120), 120);
  assert.equal(normalizeRate('75.4'), 75);
  assert.throws(() => normalizeRate(0), RangeError);
  assert.throws(() => normalizeRate(-5), RangeError);
  assert.throws(() => normalizeRate(100001), RangeError);
  assert.throws(() => normalizeRate('free'), RangeError);
});

test('result hash is real SHA-256 and deterministic per job and node', () => {
  assert.equal(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  assert.equal(sha256Hex(''), 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  const first = simulatedResultHash('job_1', 'nd_1');
  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(simulatedResultHash('job_1', 'nd_1'), first);
  assert.notEqual(simulatedResultHash('job_1', 'nd_2'), first);
});

test('GPU model table and cleaner handle real-world renderer strings', () => {
  assert.equal(cleanGpuName('ANGLE (NVIDIA, NVIDIA GeForce RTX 4090 (0x00002684) Direct3D11 vs_5_0 ps_5_0, D3D11)'), 'NVIDIA GeForce RTX 4090');
  assert.equal(estimateVramGb('NVIDIA GeForce RTX 4090').vramGb, 24);
  assert.equal(estimateVramGb('ANGLE (AMD, AMD Radeon RX 7900 XTX (0x0000744C) Direct3D11 vs_5_0 ps_5_0, D3D11)').vramGb, 24);
  assert.equal(estimateVramGb('Apple M2 Pro').vramGb, 16);
  assert.equal(estimateVramGb('Google SwiftShader').gpu, false);
  assert.equal(estimateVramGb('Mystery Graphics Adapter').known, false);
});
