// Pure job-matching and reputation logic. No database code here, so it is
// simple to test and reason about.

export const ONLINE_WINDOW_MS = 45_000;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function isOnline(node, now = Date.now(), offlineMs = ONLINE_WINDOW_MS) {
  if (!node || Number(node.offline_notified || 0) === 1) return false;
  return now - Number(node.last_seen || 0) <= offlineMs;
}

function isRunning(job) {
  return !job.status || job.status === 'running';
}

export function reservedVramGb(nodeId, runningJobs = []) {
  let total = 0;
  for (const job of runningJobs) {
    if (job.node_id === nodeId && isRunning(job)) total += Number(job.vram_gb) || 0;
  }
  return total;
}

export function freeVramGb(node, runningJobs = []) {
  return Math.max(0, (Number(node?.vram_gb) || 0) - reservedVramGb(node?.id, runningJobs));
}

export function nodeUptimePct(node, now = Date.now(), offlineMs = ONLINE_WINDOW_MS) {
  const joined = Number(node?.joined_at) || now;
  const ageSec = Math.max(0, (now - joined) / 1000);
  if (ageSec < 60) return isOnline(node, now, offlineMs) ? 100 : 0;
  return clamp(((Number(node.uptime_seconds) || 0) / ageSec) * 100, 0, 100);
}

// Trust score: 60% uptime, 25% job completion, 15% member rating.
// A new node gets a neutral 60% on the parts it has not earned yet.
export function trustScore(node, now = Date.now(), offlineMs = ONLINE_WINDOW_MS) {
  const uptime = nodeUptimePct(node, now, offlineMs);
  const done = Number(node.jobs_done) || 0;
  const failed = Number(node.jobs_failed) || 0;
  const completion = done + failed > 0 ? (done / (done + failed)) * 100 : 60;
  const ratingCount = Number(node.rating_count) || 0;
  const rating = ratingCount > 0 ? clamp((Number(node.rating_sum) || 0) / ratingCount, 0, 5) / 5 : 0.6;
  return Math.round(clamp(uptime * 0.6 + completion * 0.25 + rating * 100 * 0.15, 0, 100));
}

export function isNodeEligible(node, job, runningJobs = [], opts = {}) {
  const { now = Date.now(), offlineMs = ONLINE_WINDOW_MS } = opts;
  if (!node || !job) return false;
  if (Boolean(node.is_demo) !== Boolean(job.is_demo)) return false;
  if (!isOnline(node, now, offlineMs)) return false;
  if (Number(node.dry_run) === 1) return false;
  if (Number(node.jobs_enabled) === 0) return false;
  const need = Number(job.vram_gb);
  if (!Number.isFinite(need) || need <= 0) return false;
  return freeVramGb(node, runningJobs) + 1e-9 >= need;
}

// Best fit first (smallest free VRAM that still fits), then higher trust,
// then lower id, so matching is stable and easy to test.
export function pickNodeForJob(nodes = [], job, runningJobs = [], opts = {}) {
  const { now = Date.now(), offlineMs = ONLINE_WINDOW_MS } = opts;
  const candidates = nodes
    .filter((node) => isNodeEligible(node, job, runningJobs, { now, offlineMs }))
    .map((node) => ({
      node,
      free: freeVramGb(node, runningJobs),
      trust: trustScore(node, now, offlineMs),
    }))
    .sort((a, b) => a.free - b.free || b.trust - a.trust || String(a.node.id).localeCompare(String(b.node.id)));
  return candidates.length ? candidates[0].node : null;
}

// Match a queue of jobs in arrival order. Running jobs added by earlier
// matches are included, so the same VRAM is never promised twice.
export function matchQueuedJobs(nodes = [], queuedJobs = [], runningJobs = [], opts = {}) {
  const queue = [...queuedJobs].sort((a, b) => (a.created_at - b.created_at) || String(a.id).localeCompare(String(b.id)));
  const running = [...runningJobs];
  const assignments = [];
  for (const job of queue) {
    const node = pickNodeForJob(nodes, job, running, opts);
    if (!node) continue;
    assignments.push({ jobId: job.id, nodeId: node.id });
    running.push({ id: `match:${job.id}`, node_id: node.id, vram_gb: job.vram_gb, status: 'running' });
  }
  return assignments;
}
