// Background mining rules. Mining is opt-in per node and always yields to
// buyers: only spare CPU cores are offered, and mining pauses while a buyer
// job runs on that node. Credits are demo estimates, not Monero payouts.

import { isOnline } from './matching.mjs';

export const MINING_RATE_PER_CORE_HOUR = 40; // demo credits per spare core-hour
export const MINING_FLUSH_CREDITS = 20; // settle whole blocks into the ledger

export function spareCpuCores(node) {
  const cpu = Math.max(0, Math.floor(Number(node?.cpu_cores) || 0));
  const reserve = Math.max(0, Math.floor(Number(node?.reserve_cpu_cores) || 0));
  return Math.max(0, cpu - Math.min(cpu, reserve));
}

export function miningCreditsPerHour(node) {
  return Math.round(spareCpuCores(node) * MINING_RATE_PER_CORE_HOUR * 10) / 10;
}

export function miningState(node, { now = Date.now(), offlineMs = 45_000, hasRunningJob = false } = {}) {
  if (!node || !Number(node.mining_enabled)) return 'off';
  if (!isOnline(node, now, offlineMs)) return 'offline';
  if (spareCpuCores(node) < 1) return 'no-spare';
  if (hasRunningJob) return 'paused';
  return 'mining';
}

export function validateMiningSettings(node, input = {}) {
  if (!node) throw new RangeError('Node not found');
  if (Number(node.dry_run) === 1) throw new RangeError('Dry-run nodes cannot mine');
  const cpu = Math.max(0, Math.floor(Number(node.cpu_cores) || 0));
  const vram = Math.max(0, Number(node.vram_gb) || 0);
  const enabled = input.enabled === true || input.enabled === 1 || input.enabled === '1';

  const rawCpu = input.reserveCpuCores ?? input.reserve_cpu_cores;
  let reserveCpu = rawCpu === undefined || rawCpu === '' ? Math.max(1, Math.floor(cpu / 4)) : Number(rawCpu);
  if (!Number.isFinite(reserveCpu) || !Number.isInteger(reserveCpu)) {
    throw new RangeError('Reserved CPU cores must be a whole number');
  }
  if (enabled) {
    if (cpu < 2) throw new RangeError('This node needs at least 2 CPU cores to mine: one stays reserved for buyers, one is spare');
    if (reserveCpu < 1) throw new RangeError('Reserve at least 1 CPU core for buyers');
    if (reserveCpu > cpu - 1) throw new RangeError(`Reserve at most ${cpu - 1} CPU core${cpu - 1 === 1 ? '' : 's'} so at least 1 core stays spare for mining`);
  } else {
    reserveCpu = Math.max(1, Math.min(cpu || 1, reserveCpu));
  }

  const rawVram = input.reserveVramGb ?? input.reserve_vram_gb;
  let reserveVram = rawVram === undefined || rawVram === '' ? 0 : Number(rawVram);
  if (!Number.isFinite(reserveVram) || reserveVram < 0) throw new RangeError('Reserved VRAM must be 0 or more GB');
  if (enabled && reserveVram > vram) throw new RangeError(`Reserved VRAM cannot be more than this node's ${vram} GB`);
  reserveVram = Math.round(Math.min(vram, reserveVram) * 10) / 10;

  return { enabled, reserveCpuCores: reserveCpu, reserveVramGb: reserveVram };
}
